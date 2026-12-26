"""
Safe offline CSV bank statement importer for MoneyTrack.
- Parses amounts strictly with Decimal -> integer paise (no float drift).
- Supports dry-run preview before writing to SQLite.
- Deduplicates using SHA-256 external_hash per profile.
- Marks imported rows with source='csv_import'.
"""

from __future__ import annotations

import csv
import datetime
import hashlib
import io
import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any, Dict, List, Optional

from app.database.connection import get_db_connection
from app.services.financial_data_source import ImportResult


DATE_FORMATS = (
    "%Y-%m-%d",
    "%d-%m-%Y",
    "%d/%m/%Y",
    "%Y/%m/%d",
    "%d %b %Y",
    "%d-%b-%Y",
)

HEADER_ALIASES = {
    "date": ("date", "transaction date", "txn date", "value date", "posting date"),
    "description": ("description", "narration", "particulars", "memo", "details", "remarks"),
    "amount": ("amount", "txn amount", "amount (inr)", "inr"),
    "debit": ("debit", "withdrawal", "withdrawal amt", "debit amount", "dr"),
    "credit": ("credit", "deposit", "deposit amt", "credit amount", "cr"),
    "type": ("type", "txn type", "dr/cr", "kind"),
    "category": ("category", "tag"),
}


def _parse_decimal_paise(raw: Any) -> int:
    """Parses currency string like '1,250.50' or '₹ 4,000' strictly to integer paise."""
    if raw is None:
        return 0
    s = str(raw).strip()
    if not s or s == "-":
        return 0
    cleaned = re.sub(r"[₹$,\s]", "", s)
    # Handle trailing DR/CR markers if present
    cleaned = re.sub(r"(dr|cr)$", "", cleaned, flags=re.IGNORECASE).strip()
    try:
        dec = Decimal(cleaned)
    except InvalidOperation:
        return 0
    return int((dec * Decimal("100")).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def _parse_date(raw: Any) -> Optional[str]:
    if not raw:
        return None
    s = str(raw).strip()
    for fmt in DATE_FORMATS:
        try:
            return datetime.datetime.strptime(s, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def _compute_row_hash(profile_id: int, date_iso: str, tx_type: str, amount_paise: int, desc: str) -> str:
    norm_desc = re.sub(r"\s+", " ", desc.strip().lower())
    raw = f"{profile_id}|{date_iso}|{tx_type}|{amount_paise}|{norm_desc}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:32]


def _match_header_map(fieldnames: List[str]) -> Dict[str, str]:
    lower_map = {fn.strip().lower(): fn for fn in fieldnames if fn}
    resolved: Dict[str, str] = {}
    for canonical, aliases in HEADER_ALIASES.items():
        for alias in aliases:
            if alias in lower_map:
                resolved[canonical] = lower_map[alias]
                break
    return resolved


def import_csv_transactions(
    profile_id: int,
    csv_content: str,
    account_id: Optional[int] = None,
    dry_run: bool = True,
    db_path: Optional[str] = None,
    max_rows: int = 2000,
) -> ImportResult:
    """
    Parses CSV bank statement content and either previews (dry_run=True) or
    atomically imports deduplicated rows into transactions (source='csv_import').
    """
    content = (csv_content or "").lstrip("\ufeff").strip()
    if not content:
        return ImportResult(
            source="csv_import",
            total_rows=0,
            imported_count=0,
            skipped_duplicates=0,
            errors=[{"row": 0, "error": "CSV file is empty."}],
        )

    reader = csv.DictReader(io.StringIO(content))
    if not reader.fieldnames:
        return ImportResult(
            source="csv_import",
            total_rows=0,
            imported_count=0,
            skipped_duplicates=0,
            errors=[{"row": 0, "error": "Missing CSV header row."}],
        )

    hmap = _match_header_map(list(reader.fieldnames))
    if "date" not in hmap or ("amount" not in hmap and "debit" not in hmap and "credit" not in hmap):
        return ImportResult(
            source="csv_import",
            total_rows=0,
            imported_count=0,
            skipped_duplicates=0,
            errors=[{
                "row": 0,
                "error": "CSV must contain a Date column and either an Amount column or Debit/Credit columns.",
            }],
        )

    conn = get_db_connection(db_path)
    try:
        # Resolve default account if none specified
        resolved_account_id = account_id
        if resolved_account_id is not None:
            own = conn.execute(
                "SELECT id FROM accounts WHERE id = ? AND profile_id = ?;",
                (resolved_account_id, profile_id),
            ).fetchone()
            if not own:
                raise ValueError("Selected account not found for this user profile.")
        else:
            default_acc = conn.execute(
                "SELECT id FROM accounts WHERE profile_id = ? AND savings_goal_id IS NULL ORDER BY is_default DESC, id ASC LIMIT 1;",
                (profile_id,),
            ).fetchone()
            resolved_account_id = int(default_acc["id"]) if default_acc else None

        # Map category names (case-insensitive)
        cat_rows = conn.execute("SELECT id, name, type FROM categories;").fetchall()
        cat_by_name = {r["name"].strip().lower(): int(r["id"]) for r in cat_rows}
        default_expense_cat = cat_by_name.get("other", int(cat_rows[0]["id"]) if cat_rows else 6)
        default_income_cat = cat_by_name.get("salary", default_expense_cat)

        # Preload existing hashes for fast dedup
        existing_hashes = {
            r["external_hash"]
            for r in conn.execute(
                "SELECT external_hash FROM transactions WHERE profile_id = ? AND external_hash IS NOT NULL;",
                (profile_id,),
            ).fetchall()
        }

        parsed_rows: List[Dict[str, Any]] = []
        errors: List[Dict[str, Any]] = []
        skipped_duplicates = 0
        seen_in_batch = set()
        total_rows = 0

        for idx, row in enumerate(reader, start=2):
            if total_rows >= max_rows:
                errors.append({"row": idx, "error": f"Exceeded maximum {max_rows} rows per import."})
                break
            total_rows += 1

            date_iso = _parse_date(row.get(hmap["date"]))
            if not date_iso:
                errors.append({"row": idx, "error": f"Invalid date: '{row.get(hmap['date'])}'"})
                continue

            desc = str(row.get(hmap["description"], "") if "description" in hmap else "CSV Imported Transaction").strip()
            if not desc:
                desc = "CSV Imported Transaction"
            desc = desc[:120]

            tx_type = "expense"
            amount_paise = 0

            if "debit" in hmap or "credit" in hmap:
                dr = _parse_decimal_paise(row.get(hmap["debit"])) if "debit" in hmap else 0
                cr = _parse_decimal_paise(row.get(hmap["credit"])) if "credit" in hmap else 0
                if cr > 0 and dr <= 0:
                    tx_type = "income"
                    amount_paise = cr
                elif dr > 0:
                    tx_type = "expense"
                    amount_paise = dr
            if amount_paise == 0 and "amount" in hmap:
                raw_amt = _parse_decimal_paise(row.get(hmap["amount"]))
                raw_type = str(row.get(hmap["type"], "") if "type" in hmap else "").strip().lower()
                if raw_amt < 0:
                    tx_type = "expense"
                    amount_paise = abs(raw_amt)
                elif raw_type in ("income", "credit", "cr", "deposit"):
                    tx_type = "income"
                    amount_paise = abs(raw_amt)
                elif raw_type in ("expense", "debit", "dr", "withdrawal"):
                    tx_type = "expense"
                    amount_paise = abs(raw_amt)
                else:
                    tx_type = "expense"
                    amount_paise = abs(raw_amt)

            if amount_paise <= 0:
                errors.append({"row": idx, "error": "Amount must be greater than zero."})
                continue

            raw_cat = str(row.get(hmap["category"], "") if "category" in hmap else "").strip().lower()
            category_id = cat_by_name.get(raw_cat, default_income_cat if tx_type == "income" else default_expense_cat)

            ext_hash = _compute_row_hash(profile_id, date_iso, tx_type, amount_paise, desc)
            is_dup = ext_hash in existing_hashes or ext_hash in seen_in_batch
            if is_dup:
                skipped_duplicates += 1
                continue
            seen_in_batch.add(ext_hash)

            parsed_rows.append({
                "date": date_iso,
                "description": desc,
                "type": tx_type,
                "amount_paise": amount_paise,
                "category_id": category_id,
                "type_tag": "necessary",
                "external_hash": ext_hash,
            })

        imported_count = 0
        if not dry_run and parsed_rows:
            with conn:
                for pr in parsed_rows:
                    conn.execute(
                        """
                        INSERT OR IGNORE INTO transactions
                            (profile_id, account_id, date, description, category_id, type, type_tag, amount_paise, source, external_hash)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'csv_import', ?);
                        """,
                        (
                            profile_id,
                            resolved_account_id,
                            pr["date"],
                            pr["description"],
                            pr["category_id"],
                            pr["type"],
                            pr["type_tag"],
                            pr["amount_paise"],
                            pr["external_hash"],
                        ),
                    )
                    imported_count += 1

        return ImportResult(
            source="csv_import",
            total_rows=total_rows,
            imported_count=imported_count,
            skipped_duplicates=skipped_duplicates,
            errors=errors,
            preview_rows=parsed_rows[:25],
        )
    finally:
        conn.close()
