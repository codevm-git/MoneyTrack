"""
Service layer for the MoneyTrack Life Scenario Planner.

Enforces:
- Strict integer paise representation for all monetary amounts.
- Strict profile_id isolation across all queries.
- STRICT READ-ONLY ISOLATION: Planner drafts, saved plans, what-if versions,
  and settings NEVER mutate accounts balances or insert rows into transactions.
"""

from __future__ import annotations

import datetime
import json
import re
from typing import Any, Dict, List, Optional

from app.database.connection import get_db_connection
from app.services.financial_data_source import FinancialDataSource, LiveSQLiteDataSource
from app.services.scenario_engine import (
    DEFAULT_ANNUAL_RETURN_BPS,
    add_months_to_ym,
    compute_profile_derived,
    evaluate_plan,
    evaluate_what_if_versions,
    parse_year_month,
)


VALID_PLAN_STATUSES = ("active", "achieved", "archived")
VALID_COMMITMENT_KINDS = ("emi", "insurance", "recurring")


def _clean_text(val: Any, field: str, min_len: int = 1, max_len: int = 120) -> str:
    s = str(val if val is not None else "").strip()
    if len(s) < min_len:
        raise ValueError(f"{field} is required.")
    return s[:max_len]


def _clean_paise(val: Any, field: str, allow_zero: bool = True, max_val: int = 100_000_000_000) -> int:
    if val is None or val == "":
        return 0
    if isinstance(val, bool):
        raise ValueError(f"{field} must be a valid integer amount in paise.")
    try:
        n = int(round(float(val)))
    except (ValueError, TypeError):
        raise ValueError(f"{field} must be a valid integer amount in paise.")
    if allow_zero and n < 0:
        raise ValueError(f"{field} cannot be negative.")
    if not allow_zero and n <= 0:
        raise ValueError(f"{field} must be greater than zero.")
    if n > max_val:
        raise ValueError(f"{field} exceeds maximum supported amount.")
    return n


def _clean_optional_paise(val: Any, field: str) -> Optional[int]:
    if val is None or val == "":
        return None
    return _clean_paise(val, field, allow_zero=True)


def _clean_ym(val: Any, fallback_months: int = 18) -> str:
    s = str(val or "").strip()
    if parse_year_month(s) is not None:
        return s
    return add_months_to_ym(fallback_months)


def _clean_expenses(expenses: Any) -> List[Dict[str, Any]]:
    if not isinstance(expenses, list):
        return []
    cleaned: List[Dict[str, Any]] = []
    for idx, item in enumerate(expenses[:50]):
        if not isinstance(item, dict):
            continue
        name = str(item.get("name", "")).strip()[:80] or f"Item {idx + 1}"
        amt = _clean_paise(item.get("amount_paise", 0), "Expense amount", allow_zero=True)
        tag = "Optional" if str(item.get("tag", "Essential")).lower() == "optional" else "Essential"
        item_id = str(item.get("id") or f"exp-{idx + 1}")[:40]
        cleaned.append({
            "id": item_id,
            "name": name,
            "amount_paise": amt,
            "tag": tag,
        })
    return cleaned


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.strip().lower()).strip("-")
    return (base or "custom-scenario")[:48]


class ScenarioPlannerService:
    """Coordinates live profile aggregation and scenario planning persistence."""

    def __init__(
        self,
        db_path: Optional[str] = None,
        data_source: Optional[FinancialDataSource] = None,
    ):
        self.db_path = db_path
        self.data_source = data_source or LiveSQLiteDataSource(db_path=db_path)

    def _get_conn(self):
        return get_db_connection(self.db_path)

    # ------------------------------------------------------------------
    # Settings & Overrides
    # ------------------------------------------------------------------
    def get_settings(self, profile_id: int) -> Dict[str, Any]:
        conn = self._get_conn()
        try:
            row = conn.execute(
                """
                SELECT profile_id, emergency_reserve_override_paise,
                       income_override_paise, expense_override_paise,
                       annual_return_bps, privacy_mask, updated_at
                FROM user_planner_settings
                WHERE profile_id = ?;
                """,
                (profile_id,),
            ).fetchone()
            if not row:
                return {
                    "profile_id": profile_id,
                    "emergency_reserve_override_paise": None,
                    "income_override_paise": None,
                    "expense_override_paise": None,
                    "annual_return_bps": DEFAULT_ANNUAL_RETURN_BPS,
                    "privacy_mask": False,
                    "updated_at": None,
                }
            return {
                "profile_id": int(row["profile_id"]),
                "emergency_reserve_override_paise": row["emergency_reserve_override_paise"],
                "income_override_paise": row["income_override_paise"],
                "expense_override_paise": row["expense_override_paise"],
                "annual_return_bps": int(row["annual_return_bps"]),
                "privacy_mask": bool(row["privacy_mask"]),
                "updated_at": row["updated_at"],
            }
        finally:
            conn.close()

    def update_settings(self, profile_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        existing = self.get_settings(profile_id)
        em_override = (
            _clean_optional_paise(payload["emergency_reserve_override_paise"], "Emergency reserve override")
            if "emergency_reserve_override_paise" in payload
            else existing["emergency_reserve_override_paise"]
        )
        inc_override = (
            _clean_optional_paise(payload["income_override_paise"], "Income override")
            if "income_override_paise" in payload
            else existing["income_override_paise"]
        )
        exp_override = (
            _clean_optional_paise(payload["expense_override_paise"], "Expense override")
            if "expense_override_paise" in payload
            else existing["expense_override_paise"]
        )
        bps = existing["annual_return_bps"]
        if "annual_return_bps" in payload and payload["annual_return_bps"] is not None:
            bps = max(0, min(5000, int(payload["annual_return_bps"])))
        privacy_mask = (
            bool(payload["privacy_mask"])
            if "privacy_mask" in payload and payload["privacy_mask"] is not None
            else existing["privacy_mask"]
        )

        conn = self._get_conn()
        try:
            with conn:
                conn.execute(
                    """
                    INSERT INTO user_planner_settings
                        (profile_id, emergency_reserve_override_paise, income_override_paise,
                         expense_override_paise, annual_return_bps, privacy_mask, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                    ON CONFLICT(profile_id) DO UPDATE SET
                        emergency_reserve_override_paise = excluded.emergency_reserve_override_paise,
                        income_override_paise = excluded.income_override_paise,
                        expense_override_paise = excluded.expense_override_paise,
                        annual_return_bps = excluded.annual_return_bps,
                        privacy_mask = excluded.privacy_mask,
                        updated_at = CURRENT_TIMESTAMP;
                    """,
                    (profile_id, em_override, inc_override, exp_override, bps, 1 if privacy_mask else 0),
                )
        finally:
            conn.close()
        return self.get_settings(profile_id)

    def clear_overrides(self, profile_id: int) -> Dict[str, Any]:
        return self.update_settings(
            profile_id,
            {
                "emergency_reserve_override_paise": None,
                "income_override_paise": None,
                "expense_override_paise": None,
            },
        )

    def set_account_emergency_flag(self, profile_id: int, account_id: int, is_protected: bool) -> bool:
        """Updates only the metadata flag is_protected_emergency — never mutates balance."""
        conn = self._get_conn()
        try:
            with conn:
                cur = conn.execute(
                    """
                    UPDATE accounts
                    SET is_protected_emergency = ?
                    WHERE id = ? AND profile_id = ? AND savings_goal_id IS NULL;
                    """,
                    (1 if is_protected else 0, account_id, profile_id),
                )
                return cur.rowcount > 0
        finally:
            conn.close()

    # ------------------------------------------------------------------
    # Real Financial Profile Aggregation (Server-Side)
    # ------------------------------------------------------------------
    def get_financial_profile(
        self,
        profile_id: int,
        editing_plan_id: Optional[int] = None,
        today: Optional[datetime.date] = None,
    ) -> Dict[str, Any]:
        snapshot = self.data_source.get_snapshot(profile_id, today=today)
        settings = self.get_settings(profile_id)

        conn = self._get_conn()
        try:
            if editing_plan_id is not None:
                alloc_row = conn.execute(
                    """
                    SELECT COALESCE(SUM(goal_savings_paise), 0) AS total
                    FROM saved_plans
                    WHERE profile_id = ? AND status = 'active' AND id != ?;
                    """,
                    (profile_id, int(editing_plan_id)),
                ).fetchone()
            else:
                alloc_row = conn.execute(
                    """
                    SELECT COALESCE(SUM(goal_savings_paise), 0) AS total
                    FROM saved_plans
                    WHERE profile_id = ? AND status = 'active';
                    """,
                    (profile_id,),
                ).fetchone()
            allocated_elsewhere = int(alloc_row["total"] or 0) if alloc_row else 0
        finally:
            conn.close()

        eff_income = (
            settings["income_override_paise"]
            if settings["income_override_paise"] is not None
            else snapshot.monthly_income_paise
        )
        eff_expenses = (
            settings["expense_override_paise"]
            if settings["expense_override_paise"] is not None
            else snapshot.monthly_expenses_paise
        )

        derived = compute_profile_derived(
            monthly_income_paise=eff_income,
            monthly_expenses_paise=eff_expenses,
            existing_commitments_paise=snapshot.existing_commitments_paise,
            total_current_savings_paise=snapshot.total_current_savings_paise,
            emergency_reserve_raw_paise=snapshot.emergency_reserve_accounts_paise,
            allocated_elsewhere_paise=allocated_elsewhere,
            emergency_reserve_override_paise=settings["emergency_reserve_override_paise"],
        )

        return {
            **derived,
            "source_name": snapshot.source_name,
            "months_averaged": snapshot.months_averaged,
            "transaction_count_in_window": snapshot.transaction_count_in_window,
            "investment_total_paise": snapshot.investment_total_paise,
            "goal_wallets_total_paise": snapshot.goal_wallets_total_paise,
            "accounts": snapshot.accounts,
            "live": {
                "monthly_income_paise": snapshot.monthly_income_paise,
                "monthly_expenses_paise": snapshot.monthly_expenses_paise,
                "existing_commitments_paise": snapshot.existing_commitments_paise,
                "total_current_savings_paise": snapshot.total_current_savings_paise,
                "emergency_reserve_paise": snapshot.emergency_reserve_accounts_paise,
            },
            "overrides": {
                "income_override_paise": settings["income_override_paise"],
                "expense_override_paise": settings["expense_override_paise"],
                "emergency_reserve_override_paise": settings["emergency_reserve_override_paise"],
                "has_overrides": any(
                    v is not None
                    for v in (
                        settings["income_override_paise"],
                        settings["expense_override_paise"],
                        settings["emergency_reserve_override_paise"],
                    )
                ),
            },
            "settings": settings,
            "editing_plan_id": editing_plan_id,
        }

    # ------------------------------------------------------------------
    # Recurring Commitments
    # ------------------------------------------------------------------
    def list_commitments(self, profile_id: int) -> List[Dict[str, Any]]:
        conn = self._get_conn()
        try:
            rows = conn.execute(
                """
                SELECT id, profile_id, name, kind, monthly_amount_paise, active, created_at, updated_at
                FROM recurring_commitments
                WHERE profile_id = ?
                ORDER BY active DESC, id ASC;
                """,
                (profile_id,),
            ).fetchall()
            return [
                {
                    "id": int(r["id"]),
                    "name": r["name"],
                    "kind": r["kind"],
                    "monthly_amount_paise": int(r["monthly_amount_paise"]),
                    "active": bool(r["active"]),
                    "created_at": r["created_at"],
                    "updated_at": r["updated_at"],
                }
                for r in rows
            ]
        finally:
            conn.close()

    def create_commitment(self, profile_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        name = _clean_text(payload.get("name"), "Commitment name", max_len=80)
        kind = str(payload.get("kind", "recurring")).lower()
        if kind not in VALID_COMMITMENT_KINDS:
            raise ValueError(f"Kind must be one of {VALID_COMMITMENT_KINDS}.")
        amt = _clean_paise(payload.get("monthly_amount_paise"), "Monthly amount", allow_zero=False)
        active = 1 if payload.get("active", True) else 0
        conn = self._get_conn()
        try:
            with conn:
                cur = conn.execute(
                    """
                    INSERT INTO recurring_commitments (profile_id, name, kind, monthly_amount_paise, active)
                    VALUES (?, ?, ?, ?, ?);
                    """,
                    (profile_id, name, kind, amt, active),
                )
                cid = cur.lastrowid
            return {
                "id": cid,
                "name": name,
                "kind": kind,
                "monthly_amount_paise": amt,
                "active": bool(active),
            }
        finally:
            conn.close()

    def update_commitment(self, profile_id: int, commitment_id: int, payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        conn = self._get_conn()
        try:
            row = conn.execute(
                "SELECT * FROM recurring_commitments WHERE id = ? AND profile_id = ?;",
                (commitment_id, profile_id),
            ).fetchone()
            if not row:
                return None
            name = _clean_text(payload["name"], "Commitment name", max_len=80) if "name" in payload else row["name"]
            kind = str(payload["kind"]).lower() if "kind" in payload else row["kind"]
            if kind not in VALID_COMMITMENT_KINDS:
                raise ValueError(f"Kind must be one of {VALID_COMMITMENT_KINDS}.")
            amt = (
                _clean_paise(payload["monthly_amount_paise"], "Monthly amount", allow_zero=False)
                if "monthly_amount_paise" in payload
                else int(row["monthly_amount_paise"])
            )
            active = 1 if (payload["active"] if "active" in payload else row["active"]) else 0
            with conn:
                conn.execute(
                    """
                    UPDATE recurring_commitments
                    SET name = ?, kind = ?, monthly_amount_paise = ?, active = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE id = ? AND profile_id = ?;
                    """,
                    (name, kind, amt, active, commitment_id, profile_id),
                )
            return {"id": commitment_id, "name": name, "kind": kind, "monthly_amount_paise": amt, "active": bool(active)}
        finally:
            conn.close()

    def delete_commitment(self, profile_id: int, commitment_id: int) -> bool:
        conn = self._get_conn()
        try:
            with conn:
                cur = conn.execute(
                    "DELETE FROM recurring_commitments WHERE id = ? AND profile_id = ?;",
                    (commitment_id, profile_id),
                )
                return cur.rowcount > 0
        finally:
            conn.close()

    def import_commitments_from_calendar(self, profile_id: int) -> int:
        """Copies scheduled monthly expense calendar_events into recurring_commitments (idempotent by name)."""
        conn = self._get_conn()
        try:
            existing_names = {
                r["name"].strip().lower()
                for r in conn.execute(
                    "SELECT name FROM recurring_commitments WHERE profile_id = ?;",
                    (profile_id,),
                ).fetchall()
            }
            cal_rows = conn.execute(
                """
                SELECT title, amount_paise FROM calendar_events
                WHERE profile_id = ? AND type = 'expense' AND frequency = 'monthly' AND status = 'scheduled';
                """,
                (profile_id,),
            ).fetchall()
            added = 0
            with conn:
                for r in cal_rows:
                    title = str(r["title"]).strip()
                    if not title or title.lower() in existing_names:
                        continue
                    lower_t = title.lower()
                    kind = "emi" if "emi" in lower_t or "loan" in lower_t else (
                        "insurance" if "insurance" in lower_t or "premium" in lower_t else "recurring"
                    )
                    conn.execute(
                        """
                        INSERT INTO recurring_commitments (profile_id, name, kind, monthly_amount_paise, active)
                        VALUES (?, ?, ?, ?, 1);
                        """,
                        (profile_id, title[:80], kind, int(r["amount_paise"])),
                    )
                    existing_names.add(title.lower())
                    added += 1
            return added
        finally:
            conn.close()

    # ------------------------------------------------------------------
    # Scenario Templates
    # ------------------------------------------------------------------
    def list_templates(self, profile_id: int) -> List[Dict[str, Any]]:
        conn = self._get_conn()
        try:
            rows = conn.execute(
                """
                SELECT id, profile_id, slug, name, icon, description,
                       default_expenses_json, is_system, sort_order
                FROM scenario_templates
                WHERE is_system = 1 OR profile_id = ?
                ORDER BY is_system DESC, sort_order ASC, id ASC;
                """,
                (profile_id,),
            ).fetchall()
            out: List[Dict[str, Any]] = []
            for r in rows:
                expenses = json.loads(r["default_expenses_json"] or "[]")
                total_paise = sum(int(e.get("amount_paise", 0)) for e in expenses)
                out.append({
                    "id": int(r["id"]),
                    "slug": r["slug"],
                    "name": r["name"],
                    "icon": r["icon"],
                    "description": r["description"],
                    "default_expenses": expenses,
                    "default_total_paise": total_paise,
                    "is_system": bool(r["is_system"]),
                    "sort_order": int(r["sort_order"]),
                })
            return out
        finally:
            conn.close()

    def get_template(self, profile_id: int, slug: str) -> Optional[Dict[str, Any]]:
        for t in self.list_templates(profile_id):
            if t["slug"] == slug:
                return t
        return None

    def create_custom_template(self, profile_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        name = _clean_text(payload.get("name"), "Scenario name", max_len=60)
        description = str(payload.get("description", "")).strip()[:240]
        expenses = _clean_expenses(payload.get("default_expenses") or payload.get("expenses") or [])
        if not expenses:
            expenses = [
                {"id": "cu1", "name": "Primary Expense", "amount_paise": 10000000, "tag": "Essential"},
                {"id": "cu2", "name": "Buffer / Miscellaneous", "amount_paise": 2500000, "tag": "Optional"},
            ]
        base_slug = f"u{profile_id}-{_slugify(name)}"
        conn = self._get_conn()
        try:
            slug = base_slug
            suffix = 2
            while conn.execute("SELECT 1 FROM scenario_templates WHERE slug = ?;", (slug,)).fetchone():
                slug = f"{base_slug}-{suffix}"
                suffix += 1
            with conn:
                cur = conn.execute(
                    """
                    INSERT INTO scenario_templates
                        (profile_id, slug, name, icon, description, default_expenses_json, is_system, sort_order)
                    VALUES (?, ?, ?, 'custom', ?, ?, 0, 100);
                    """,
                    (profile_id, slug, name, description, json.dumps(expenses)),
                )
            return {
                "id": cur.lastrowid,
                "slug": slug,
                "name": name,
                "icon": "custom",
                "description": description,
                "default_expenses": expenses,
                "default_total_paise": sum(e["amount_paise"] for e in expenses),
                "is_system": False,
            }
        finally:
            conn.close()

    # ------------------------------------------------------------------
    # Active Planner Drafts (Debounced Server Auto-Save)
    # ------------------------------------------------------------------
    def _default_draft_from_template(self, profile_id: int, slug: str) -> Dict[str, Any]:
        tpl = self.get_template(profile_id, slug) or self.get_template(profile_id, "custom")
        if not tpl:
            raise ValueError(f"Scenario template '{slug}' not found.")
        expenses = tpl["default_expenses"]
        total_paise = sum(int(e.get("amount_paise", 0)) for e in expenses)
        target_date = add_months_to_ym(18)
        default_goal = 0
        default_planned = int(round(total_paise / 18)) if total_paise > 0 else 0
        return {
            "scenario_slug": tpl["slug"],
            "editing_saved_plan_id": None,
            "expenses": expenses,
            "sync_budget": True,
            "target_budget_paise": total_paise,
            "target_date": target_date,
            "goal_savings_paise": default_goal,
            "planned_monthly_paise": default_planned,
            "use_return_rate": False,
            "is_persisted": False,
            "updated_at": None,
        }

    def get_draft(self, profile_id: int, slug: str) -> Dict[str, Any]:
        conn = self._get_conn()
        try:
            row = conn.execute(
                """
                SELECT * FROM planner_drafts
                WHERE profile_id = ? AND scenario_slug = ?;
                """,
                (profile_id, slug),
            ).fetchone()
            if not row:
                return self._default_draft_from_template(profile_id, slug)
            return {
                "id": int(row["id"]),
                "scenario_slug": row["scenario_slug"],
                "editing_saved_plan_id": row["editing_saved_plan_id"],
                "expenses": json.loads(row["expenses_json"] or "[]"),
                "sync_budget": bool(row["sync_budget"]),
                "target_budget_paise": int(row["target_budget_paise"]),
                "target_date": row["target_date"],
                "goal_savings_paise": int(row["goal_savings_paise"]),
                "planned_monthly_paise": int(row["planned_monthly_paise"]),
                "use_return_rate": bool(row["use_return_rate"]),
                "is_persisted": True,
                "updated_at": row["updated_at"],
            }
        finally:
            conn.close()

    def save_draft(self, profile_id: int, slug: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        expenses = _clean_expenses(payload.get("expenses", []))
        sync_budget = 1 if payload.get("sync_budget", True) else 0
        expenses_sum = sum(e["amount_paise"] for e in expenses)
        target_budget = (
            expenses_sum
            if sync_budget
            else _clean_paise(payload.get("target_budget_paise", expenses_sum), "Target budget")
        )
        target_date = _clean_ym(payload.get("target_date"), 18)
        goal_savings = _clean_paise(payload.get("goal_savings_paise", 0), "Goal savings")
        planned_monthly = _clean_paise(payload.get("planned_monthly_paise", 0), "Planned monthly")
        use_return_rate = 1 if payload.get("use_return_rate", False) else 0
        editing_id = payload.get("editing_saved_plan_id")
        if editing_id is not None and str(editing_id).isdigit():
            editing_id = int(editing_id)
        else:
            editing_id = None

        conn = self._get_conn()
        try:
            with conn:
                conn.execute(
                    """
                    INSERT INTO planner_drafts
                        (profile_id, scenario_slug, editing_saved_plan_id, expenses_json,
                         sync_budget, target_budget_paise, target_date, goal_savings_paise,
                         planned_monthly_paise, use_return_rate, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                    ON CONFLICT(profile_id, scenario_slug) DO UPDATE SET
                        editing_saved_plan_id = excluded.editing_saved_plan_id,
                        expenses_json = excluded.expenses_json,
                        sync_budget = excluded.sync_budget,
                        target_budget_paise = excluded.target_budget_paise,
                        target_date = excluded.target_date,
                        goal_savings_paise = excluded.goal_savings_paise,
                        planned_monthly_paise = excluded.planned_monthly_paise,
                        use_return_rate = excluded.use_return_rate,
                        updated_at = CURRENT_TIMESTAMP;
                    """,
                    (
                        profile_id, slug, editing_id, json.dumps(expenses),
                        sync_budget, target_budget, target_date, goal_savings,
                        planned_monthly, use_return_rate,
                    ),
                )
        finally:
            conn.close()
        return self.get_draft(profile_id, slug)

    def reset_draft(self, profile_id: int, slug: str) -> Dict[str, Any]:
        conn = self._get_conn()
        try:
            with conn:
                conn.execute(
                    "DELETE FROM planner_drafts WHERE profile_id = ? AND scenario_slug = ?;",
                    (profile_id, slug),
                )
        finally:
            conn.close()
        return self._default_draft_from_template(profile_id, slug)

    # ------------------------------------------------------------------
    # Authoritative Server Evaluation
    # ------------------------------------------------------------------
    def evaluate(self, profile_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        editing_id = payload.get("editing_saved_plan_id")
        editing_int = int(editing_id) if editing_id is not None and str(editing_id).isdigit() else None
        profile = self.get_financial_profile(profile_id, editing_plan_id=editing_int)
        expenses = _clean_expenses(payload.get("expenses", []))
        sync_budget = bool(payload.get("sync_budget", True))
        target_budget = _clean_paise(payload.get("target_budget_paise", 0), "Target budget")
        goal_savings = _clean_paise(payload.get("goal_savings_paise", 0), "Goal savings")
        target_date = _clean_ym(payload.get("target_date"), 18)
        planned_monthly = _clean_paise(payload.get("planned_monthly_paise", 0), "Planned monthly")
        use_return_rate = bool(payload.get("use_return_rate", False))
        annual_bps = profile["settings"]["annual_return_bps"]

        return evaluate_plan(
            profile=profile,
            expenses=expenses,
            sync_budget=sync_budget,
            target_budget_paise=target_budget,
            goal_savings_paise=goal_savings,
            target_date=target_date,
            planned_monthly_paise=planned_monthly,
            use_return_rate=use_return_rate,
            annual_return_bps=annual_bps,
        )

    # ------------------------------------------------------------------
    # What-If Comparison Versions
    # ------------------------------------------------------------------
    def _seed_default_what_if_if_empty(self, profile_id: int, slug: str) -> None:
        conn = self._get_conn()
        try:
            cnt = conn.execute(
                "SELECT COUNT(*) FROM what_if_versions WHERE profile_id = ? AND scenario_slug = ?;",
                (profile_id, slug),
            ).fetchone()[0]
            if cnt > 0:
                return
            tpl = self.get_template(profile_id, slug)
            total_paise = tpl["default_total_paise"] if tpl else 50000000
            if slug == "marriage":
                defaults = [
                    ("Scenario A: Intimate", 50000000, 10000000, add_months_to_ym(18), 2250000),
                    ("Scenario B: Standard", 80000000, 12000000, add_months_to_ym(18), 3500000),
                    ("Scenario C: Grand", 100000000, 15000000, add_months_to_ym(18), 4200000),
                ]
            else:
                def _round_5k(p: float) -> int:
                    step = 500_000  # Rs 5,000
                    return max(2_500_000, int(round(p / step) * step))
                b1 = _round_5k(total_paise * 0.7)
                b2 = _round_5k(total_paise)
                b3 = _round_5k(total_paise * 1.25)
                short = (tpl["name"].split(" ")[0] if tpl else "Plan")
                defaults = [
                    (f"Budget ({short})", b1, 0, add_months_to_ym(18), int(round(b1 / 18))),
                    (f"Standard ({short})", b2, 0, add_months_to_ym(18), int(round(b2 / 18))),
                    (f"Premium ({short})", b3, 0, add_months_to_ym(24), int(round(b3 / 24))),
                ]
            with conn:
                for idx, (name, budget, gs, tdate, pm) in enumerate(defaults, start=1):
                    conn.execute(
                        """
                        INSERT INTO what_if_versions
                            (profile_id, scenario_slug, name, budget_paise, goal_savings_paise,
                             target_date, planned_monthly_paise, sort_order)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?);
                        """,
                        (profile_id, slug, name, budget, gs, tdate, pm, idx),
                    )
        finally:
            conn.close()

    def list_what_if(
        self,
        profile_id: int,
        slug: str,
        use_return_rate: bool = False,
        seed_defaults: bool = True,
    ) -> List[Dict[str, Any]]:
        if seed_defaults:
            self._seed_default_what_if_if_empty(profile_id, slug)
        conn = self._get_conn()
        try:
            rows = conn.execute(
                """
                SELECT * FROM what_if_versions
                WHERE profile_id = ? AND scenario_slug = ?
                ORDER BY sort_order ASC, id ASC;
                """,
                (profile_id, slug),
            ).fetchall()
            raw = [
                {
                    "id": int(r["id"]),
                    "scenario_slug": r["scenario_slug"],
                    "name": r["name"],
                    "budget_paise": int(r["budget_paise"]),
                    "goal_savings_paise": int(r["goal_savings_paise"]),
                    "target_date": r["target_date"],
                    "planned_monthly_paise": int(r["planned_monthly_paise"]),
                    "sort_order": int(r["sort_order"]),
                }
                for r in rows
            ]
        finally:
            conn.close()

        profile = self.get_financial_profile(profile_id)
        return evaluate_what_if_versions(
            versions=raw,
            profile=profile,
            use_return_rate=use_return_rate,
            annual_return_bps=profile["settings"]["annual_return_bps"],
        )

    def create_what_if(self, profile_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        slug = _clean_text(payload.get("scenario_slug", "marriage"), "Scenario slug", max_len=60)
        name = _clean_text(payload.get("name"), "Version name", max_len=80)
        budget = _clean_paise(payload.get("budget_paise"), "Budget")
        gs = _clean_paise(payload.get("goal_savings_paise", 0), "Goal savings")
        tdate = _clean_ym(payload.get("target_date"), 18)
        pm = _clean_paise(payload.get("planned_monthly_paise", 0), "Planned monthly")
        conn = self._get_conn()
        try:
            with conn:
                cur = conn.execute(
                    """
                    INSERT INTO what_if_versions
                        (profile_id, scenario_slug, name, budget_paise, goal_savings_paise,
                         target_date, planned_monthly_paise, sort_order)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 99);
                    """,
                    (profile_id, slug, name, budget, gs, tdate, pm),
                )
                vid = cur.lastrowid
            return {
                "id": vid,
                "scenario_slug": slug,
                "name": name,
                "budget_paise": budget,
                "goal_savings_paise": gs,
                "target_date": tdate,
                "planned_monthly_paise": pm,
            }
        finally:
            conn.close()

    def update_what_if(self, profile_id: int, version_id: int, payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        conn = self._get_conn()
        try:
            row = conn.execute(
                "SELECT * FROM what_if_versions WHERE id = ? AND profile_id = ?;",
                (version_id, profile_id),
            ).fetchone()
            if not row:
                return None
            name = _clean_text(payload["name"], "Version name", max_len=80) if "name" in payload else row["name"]
            budget = _clean_paise(payload["budget_paise"], "Budget") if "budget_paise" in payload else int(row["budget_paise"])
            gs = _clean_paise(payload["goal_savings_paise"], "Goal savings") if "goal_savings_paise" in payload else int(row["goal_savings_paise"])
            tdate = _clean_ym(payload["target_date"]) if "target_date" in payload else row["target_date"]
            pm = _clean_paise(payload["planned_monthly_paise"], "Planned monthly") if "planned_monthly_paise" in payload else int(row["planned_monthly_paise"])
            with conn:
                conn.execute(
                    """
                    UPDATE what_if_versions
                    SET name = ?, budget_paise = ?, goal_savings_paise = ?, target_date = ?,
                        planned_monthly_paise = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE id = ? AND profile_id = ?;
                    """,
                    (name, budget, gs, tdate, pm, version_id, profile_id),
                )
            return {
                "id": version_id,
                "scenario_slug": row["scenario_slug"],
                "name": name,
                "budget_paise": budget,
                "goal_savings_paise": gs,
                "target_date": tdate,
                "planned_monthly_paise": pm,
            }
        finally:
            conn.close()

    def delete_what_if(self, profile_id: int, version_id: int) -> bool:
        conn = self._get_conn()
        try:
            with conn:
                cur = conn.execute(
                    "DELETE FROM what_if_versions WHERE id = ? AND profile_id = ?;",
                    (version_id, profile_id),
                )
                return cur.rowcount > 0
        finally:
            conn.close()

    # ------------------------------------------------------------------
    # Saved Plans (STRICT READ-ONLY w.r.t. accounts & transactions)
    # ------------------------------------------------------------------
    def _row_to_saved_plan(self, r: Any) -> Dict[str, Any]:
        return {
            "id": int(r["id"]),
            "scenario_slug": r["scenario_slug"],
            "name": r["name"],
            "description": r["description"],
            "expenses": json.loads(r["expenses_json"] or "[]"),
            "target_budget_paise": int(r["target_budget_paise"]),
            "goal_savings_paise": int(r["goal_savings_paise"]),
            "target_date": r["target_date"],
            "planned_monthly_paise": int(r["planned_monthly_paise"]),
            "use_return_rate": bool(r["use_return_rate"]),
            "status": r["status"],
            "created_at": r["created_at"],
            "updated_at": r["updated_at"],
        }

    def list_saved_plans(self, profile_id: int) -> List[Dict[str, Any]]:
        conn = self._get_conn()
        try:
            rows = conn.execute(
                """
                SELECT * FROM saved_plans
                WHERE profile_id = ?
                ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'achieved' THEN 1 ELSE 2 END,
                         updated_at DESC, id DESC;
                """,
                (profile_id,),
            ).fetchall()
            return [self._row_to_saved_plan(r) for r in rows]
        finally:
            conn.close()

    def save_plan(self, profile_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Creates or updates a saved plan. NEVER touches accounts or transactions."""
        plan_id = payload.get("id")
        slug = _clean_text(payload.get("scenario_slug", "custom"), "Scenario slug", max_len=60)
        name = _clean_text(payload.get("name"), "Plan name", max_len=80)
        description = str(payload.get("description", "")).strip()[:240]
        expenses = _clean_expenses(payload.get("expenses", []))
        target_budget = _clean_paise(payload.get("target_budget_paise", 0), "Target budget")
        goal_savings = _clean_paise(payload.get("goal_savings_paise", 0), "Goal savings")
        target_date = _clean_ym(payload.get("target_date"), 18)
        planned_monthly = _clean_paise(payload.get("planned_monthly_paise", 0), "Planned monthly")
        use_return_rate = 1 if payload.get("use_return_rate", False) else 0
        status = str(payload.get("status", "active")).lower()
        if status not in VALID_PLAN_STATUSES:
            status = "active"

        conn = self._get_conn()
        try:
            with conn:
                if plan_id is not None and str(plan_id).isdigit():
                    pid = int(plan_id)
                    existing = conn.execute(
                        "SELECT id FROM saved_plans WHERE id = ? AND profile_id = ?;",
                        (pid, profile_id),
                    ).fetchone()
                    if not existing:
                        raise ValueError("Saved plan not found.")
                    conn.execute(
                        """
                        UPDATE saved_plans
                        SET scenario_slug = ?, name = ?, description = ?, expenses_json = ?,
                            target_budget_paise = ?, goal_savings_paise = ?, target_date = ?,
                            planned_monthly_paise = ?, use_return_rate = ?, status = ?,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE id = ? AND profile_id = ?;
                        """,
                        (
                            slug, name, description, json.dumps(expenses),
                            target_budget, goal_savings, target_date,
                            planned_monthly, use_return_rate, status,
                            pid, profile_id,
                        ),
                    )
                else:
                    cur = conn.execute(
                        """
                        INSERT INTO saved_plans
                            (profile_id, scenario_slug, name, description, expenses_json,
                             target_budget_paise, goal_savings_paise, target_date,
                             planned_monthly_paise, use_return_rate, status)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                        """,
                        (
                            profile_id, slug, name, description, json.dumps(expenses),
                            target_budget, goal_savings, target_date,
                            planned_monthly, use_return_rate, status,
                        ),
                    )
                    pid = int(cur.lastrowid)
                row = conn.execute("SELECT * FROM saved_plans WHERE id = ?;", (pid,)).fetchone()
                return self._row_to_saved_plan(row)
        finally:
            conn.close()

    def update_saved_plan(self, profile_id: int, plan_id: int, payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        conn = self._get_conn()
        try:
            row = conn.execute(
                "SELECT * FROM saved_plans WHERE id = ? AND profile_id = ?;",
                (plan_id, profile_id),
            ).fetchone()
            if not row:
                return None
            name = _clean_text(payload["name"], "Plan name", max_len=80) if "name" in payload else row["name"]
            desc = str(payload["description"]).strip()[:240] if "description" in payload else row["description"]
            status = str(payload.get("status", row["status"])).lower()
            if status not in VALID_PLAN_STATUSES:
                raise ValueError(f"Status must be one of {VALID_PLAN_STATUSES}.")
            with conn:
                conn.execute(
                    """
                    UPDATE saved_plans
                    SET name = ?, description = ?, status = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE id = ? AND profile_id = ?;
                    """,
                    (name, desc, status, plan_id, profile_id),
                )
                updated = conn.execute("SELECT * FROM saved_plans WHERE id = ?;", (plan_id,)).fetchone()
                return self._row_to_saved_plan(updated)
        finally:
            conn.close()

    def duplicate_saved_plan(self, profile_id: int, plan_id: int) -> Optional[Dict[str, Any]]:
        conn = self._get_conn()
        try:
            row = conn.execute(
                "SELECT * FROM saved_plans WHERE id = ? AND profile_id = ?;",
                (plan_id, profile_id),
            ).fetchone()
            if not row:
                return None
            copy_name = f"{row['name']} (Copy)"[:80]
            with conn:
                cur = conn.execute(
                    """
                    INSERT INTO saved_plans
                        (profile_id, scenario_slug, name, description, expenses_json,
                         target_budget_paise, goal_savings_paise, target_date,
                         planned_monthly_paise, use_return_rate, status)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active');
                    """,
                    (
                        profile_id, row["scenario_slug"], copy_name, row["description"],
                        row["expenses_json"], row["target_budget_paise"],
                        row["goal_savings_paise"], row["target_date"],
                        row["planned_monthly_paise"], row["use_return_rate"],
                    ),
                )
                copied = conn.execute("SELECT * FROM saved_plans WHERE id = ?;", (cur.lastrowid,)).fetchone()
                return self._row_to_saved_plan(copied)
        finally:
            conn.close()

    def delete_saved_plan(self, profile_id: int, plan_id: int) -> bool:
        conn = self._get_conn()
        try:
            with conn:
                cur = conn.execute(
                    "DELETE FROM saved_plans WHERE id = ? AND profile_id = ?;",
                    (plan_id, profile_id),
                )
                return cur.rowcount > 0
        finally:
            conn.close()

    # ------------------------------------------------------------------
    # CSV Bank Statement Import (via FinancialDataSource adapter)
    # ------------------------------------------------------------------
    def import_csv(
        self,
        profile_id: int,
        csv_content: str,
        account_id: Optional[int] = None,
        dry_run: bool = True,
    ) -> Dict[str, Any]:
        result = self.data_source.import_transactions(
            profile_id=profile_id,
            payload=csv_content,
            account_id=account_id,
            dry_run=dry_run,
        )
        return {
            "source": result.source,
            "dry_run": dry_run,
            "total_rows": result.total_rows,
            "imported_count": result.imported_count,
            "skipped_duplicates": result.skipped_duplicates,
            "errors": result.errors,
            "preview_rows": result.preview_rows,
        }
