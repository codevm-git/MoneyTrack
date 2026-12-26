"""
FinancialDataSource adapter layer for the MoneyTrack Life Scenario Planner.

Supports:
1. LiveSQLiteDataSource (implemented now): Live aggregation from local SQLite
   accounts, trailing 3-month transactions, and active recurring commitments,
   plus CSV bank statement import.
2. CasPdfDataSource (stub interface only): Future offline CAS PDF portfolio import.
3. AccountAggregatorDataSource (stub interface only): Future Account Aggregator
   adapter contract (Setu / Finvu / OneMoney / Anumati). Makes zero network calls.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
import datetime
from typing import Any, Dict, List, Literal, Optional

from app.database.connection import get_db_connection


AccountAggregatorProvider = Literal["setu", "finvu", "onemoney", "anumati"]

# Non-investment, non-credit-card account types counted as liquid savings pool
LIQUID_ACCOUNT_TYPES = ("savings", "current", "cash", "wallet")


@dataclass(frozen=True)
class RawFinancialSnapshot:
    """Raw integer-paise financial snapshot returned by any FinancialDataSource."""

    source_name: str
    monthly_income_paise: int
    monthly_expenses_paise: int
    existing_commitments_paise: int
    total_current_savings_paise: int
    emergency_reserve_accounts_paise: int
    investment_total_paise: int = 0
    goal_wallets_total_paise: int = 0
    months_averaged: int = 3
    transaction_count_in_window: int = 0
    accounts: List[Dict[str, Any]] = field(default_factory=list)


@dataclass(frozen=True)
class ImportResult:
    """Outcome summary for importing transactions from a FinancialDataSource."""

    source: str
    total_rows: int
    imported_count: int
    skipped_duplicates: int
    errors: List[Dict[str, Any]] = field(default_factory=list)
    preview_rows: List[Dict[str, Any]] = field(default_factory=list)


class FinancialDataSource(ABC):
    """Abstract adapter interface decoupling scenario planning from data ingestion."""

    @abstractmethod
    def get_snapshot(
        self,
        profile_id: int,
        today: Optional[datetime.date] = None,
    ) -> RawFinancialSnapshot:
        """Aggregates the user's real financial snapshot strictly in integer paise."""

    @abstractmethod
    def import_transactions(
        self,
        profile_id: int,
        payload: Any,
        account_id: Optional[int] = None,
        dry_run: bool = True,
    ) -> ImportResult:
        """Parses and optionally imports transactions from this source."""


def _trailing_three_months_bounds(ref: datetime.date) -> tuple[str, str, List[str]]:
    """Returns (start_date_iso, end_date_iso, ['YYYY-MM', ...]) for trailing 3 months."""
    months: List[str] = []
    year = ref.year
    month = ref.month
    for offset in (2, 1, 0):
        total = (year * 12 + (month - 1)) - offset
        m_year = total // 12
        m_month = (total % 12) + 1
        months.append(f"{m_year:04d}-{m_month:02d}")
    start_date = f"{months[0]}-01"
    # End date is last day of ref month
    if ref.month == 12:
        next_month = datetime.date(ref.year + 1, 1, 1)
    else:
        next_month = datetime.date(ref.year, ref.month + 1, 1)
    end_date = (next_month - datetime.timedelta(days=1)).isoformat()
    return start_date, end_date, months


class LiveSQLiteDataSource(FinancialDataSource):
    """
    Production offline data source aggregating live balances from SQLite.
    - Strictly READ-ONLY during get_snapshot().
    - Excludes dedicated Savings Goal wallets (savings_goal_id IS NOT NULL) from the
      liquid pool to prevent double-counting with existing Savings Goals.
    - Excludes investment accounts and credit card liabilities from total_current_savings_paise.
    """

    def __init__(self, db_path: Optional[str] = None):
        self.db_path = db_path

    def _get_conn(self):
        return get_db_connection(self.db_path)

    def get_snapshot(
        self,
        profile_id: int,
        today: Optional[datetime.date] = None,
    ) -> RawFinancialSnapshot:
        ref = today or datetime.date.today()
        start_date, end_date, window_months = _trailing_three_months_bounds(ref)

        conn = self._get_conn()
        try:
            # 1. Fetch accounts and compute exact integer-paise balances
            acc_rows = conn.execute(
                """
                SELECT id, name, account_type, initial_balance_paise, color, icon,
                       is_default, savings_goal_id,
                       COALESCE(is_protected_emergency, 0) AS is_protected_emergency
                FROM accounts
                WHERE profile_id = ?
                ORDER BY is_default DESC, id ASC;
                """,
                (profile_id,),
            ).fetchall()

            # Aggregate flows per account in a single query (no N+1)
            inflow_map: Dict[int, int] = {}
            outflow_map: Dict[int, int] = {}
            transfer_in_map: Dict[int, int] = {}
            transfer_out_map: Dict[int, int] = {}

            for r in conn.execute(
                """
                SELECT account_id, type, SUM(amount_paise) AS total
                FROM transactions
                WHERE profile_id = ? AND account_id IS NOT NULL
                GROUP BY account_id, type;
                """,
                (profile_id,),
            ).fetchall():
                aid = int(r["account_id"])
                total = int(r["total"] or 0)
                if r["type"] == "income":
                    inflow_map[aid] = inflow_map.get(aid, 0) + total
                elif r["type"] == "expense":
                    outflow_map[aid] = outflow_map.get(aid, 0) + total
                elif r["type"] == "transfer":
                    transfer_out_map[aid] = transfer_out_map.get(aid, 0) + total

            for r in conn.execute(
                """
                SELECT destination_account_id, SUM(amount_paise) AS total
                FROM transactions
                WHERE profile_id = ? AND type = 'transfer' AND destination_account_id IS NOT NULL
                GROUP BY destination_account_id;
                """,
                (profile_id,),
            ).fetchall():
                did = int(r["destination_account_id"])
                transfer_in_map[did] = transfer_in_map.get(did, 0) + int(r["total"] or 0)

            total_current_savings_paise = 0
            emergency_reserve_accounts_paise = 0
            investment_total_paise = 0
            goal_wallets_total_paise = 0
            accounts_out: List[Dict[str, Any]] = []

            for r in acc_rows:
                aid = int(r["id"])
                acc_type = r["account_type"]
                init_bal = int(r["initial_balance_paise"] or 0)
                inflow = inflow_map.get(aid, 0)
                outflow = outflow_map.get(aid, 0)
                t_in = transfer_in_map.get(aid, 0)
                t_out = transfer_out_map.get(aid, 0)

                if acc_type == "credit_card":
                    bal_paise = init_bal + outflow - inflow
                else:
                    bal_paise = init_bal + inflow - outflow + t_in - t_out

                is_goal_wallet = r["savings_goal_id"] is not None
                is_protected = bool(r["is_protected_emergency"])

                if is_goal_wallet:
                    goal_wallets_total_paise += max(0, bal_paise)
                elif acc_type == "investment":
                    investment_total_paise += max(0, bal_paise)
                elif acc_type in LIQUID_ACCOUNT_TYPES:
                    clamped = max(0, bal_paise)
                    total_current_savings_paise += clamped
                    if is_protected:
                        emergency_reserve_accounts_paise += clamped

                accounts_out.append({
                    "id": aid,
                    "name": r["name"],
                    "account_type": acc_type,
                    "balance_paise": bal_paise,
                    "is_default": bool(r["is_default"]),
                    "is_savings_wallet": is_goal_wallet,
                    "is_protected_emergency": is_protected,
                    "included_in_planner_pool": (not is_goal_wallet and acc_type in LIQUID_ACCOUNT_TYPES),
                })

            # 2. Trailing 3-month average of income and non-commitment expense transactions
            tx_rows = conn.execute(
                """
                SELECT substr(date, 1, 7) AS ym, type, SUM(amount_paise) AS total, COUNT(*) AS cnt
                FROM transactions
                WHERE profile_id = ?
                  AND date >= ?
                  AND date <= ?
                  AND type IN ('income', 'expense')
                GROUP BY ym, type;
                """,
                (profile_id, start_date, end_date),
            ).fetchall()

            total_inc_window = 0
            total_exp_window = 0
            tx_count_window = 0
            months_with_data = set()

            for r in tx_rows:
                total = int(r["total"] or 0)
                cnt = int(r["cnt"] or 0)
                tx_count_window += cnt
                months_with_data.add(r["ym"])
                if r["type"] == "income":
                    total_inc_window += total
                elif r["type"] == "expense":
                    total_exp_window += total

            # Average across number of active months in trailing window (1..3) so a brand-new
            # user with 1 month of transactions isn't artificially divided by 3.
            divisor = len(months_with_data) if months_with_data else 3
            monthly_income_paise = int(round(total_inc_window / divisor)) if total_inc_window > 0 else 0
            monthly_expenses_paise = int(round(total_exp_window / divisor)) if total_exp_window > 0 else 0

            # 3. Sum active recurring commitments (EMI / insurance / recurring)
            comm_row = conn.execute(
                """
                SELECT COALESCE(SUM(monthly_amount_paise), 0) AS total
                FROM recurring_commitments
                WHERE profile_id = ? AND active = 1;
                """,
                (profile_id,),
            ).fetchone()
            existing_commitments_paise = int(comm_row["total"] or 0) if comm_row else 0

            return RawFinancialSnapshot(
                source_name="live_sqlite",
                monthly_income_paise=monthly_income_paise,
                monthly_expenses_paise=monthly_expenses_paise,
                existing_commitments_paise=existing_commitments_paise,
                total_current_savings_paise=total_current_savings_paise,
                emergency_reserve_accounts_paise=emergency_reserve_accounts_paise,
                investment_total_paise=investment_total_paise,
                goal_wallets_total_paise=goal_wallets_total_paise,
                months_averaged=divisor,
                transaction_count_in_window=tx_count_window,
                accounts=accounts_out,
            )
        finally:
            conn.close()

    def import_transactions(
        self,
        profile_id: int,
        payload: Any,
        account_id: Optional[int] = None,
        dry_run: bool = True,
    ) -> ImportResult:
        from app.services.csv_import_service import import_csv_transactions

        return import_csv_transactions(
            profile_id=profile_id,
            csv_content=str(payload or ""),
            account_id=account_id,
            dry_run=dry_run,
            db_path=self.db_path,
        )


class CasPdfDataSource(FinancialDataSource):
    """
    Stub adapter for future offline CAMS / KFintech CAS PDF portfolio import.
    Not implemented in the current release.
    """

    def get_snapshot(
        self,
        profile_id: int,
        today: Optional[datetime.date] = None,
    ) -> RawFinancialSnapshot:
        raise NotImplementedError(
            "CAS PDF portfolio import is a stub interface for a future offline release."
        )

    def import_transactions(
        self,
        profile_id: int,
        payload: Any,
        account_id: Optional[int] = None,
        dry_run: bool = True,
    ) -> ImportResult:
        raise NotImplementedError(
            "CAS PDF portfolio import is not yet implemented."
        )


class AccountAggregatorDataSource(FinancialDataSource):
    """
    Stub adapter interface for Account Aggregator providers
    (Setu / Finvu / OneMoney / Anumati).

    MoneyTrack operates strictly offline; this class performs ZERO network calls
    and exists solely to preserve a clean extensible adapter boundary.
    """

    SUPPORTED_PROVIDERS = ("setu", "finvu", "onemoney", "anumati")

    def __init__(self, provider: AccountAggregatorProvider = "setu"):
        if provider not in self.SUPPORTED_PROVIDERS:
            raise ValueError(
                f"Unsupported AA provider '{provider}'. "
                f"Expected one of {self.SUPPORTED_PROVIDERS}."
            )
        self.provider = provider

    def get_snapshot(
        self,
        profile_id: int,
        today: Optional[datetime.date] = None,
    ) -> RawFinancialSnapshot:
        raise NotImplementedError(
            f"Account Aggregator sync ({self.provider}) is disabled in offline mode (stub interface)."
        )

    def import_transactions(
        self,
        profile_id: int,
        payload: Any,
        account_id: Optional[int] = None,
        dry_run: bool = True,
    ) -> ImportResult:
        raise NotImplementedError(
            f"Account Aggregator import ({self.provider}) is disabled in offline mode (stub interface)."
        )
