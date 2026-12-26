"""
Pure deterministic financial engine and rule-based recommendations engine
for the MoneyTrack Life Scenario Planner.

ALL monetary values are represented as integer paise (1 INR = 100 paise).
Zero database access, zero HTTP/network calls, zero side effects.

Fixes over standalone HTML prototype:
1. Consistent compounding: when use_return_rate is True, starting goal_savings_paise
   compounds forward in BOTH required_monthly_savings_paise() AND
   future_value_series_paise() (and estimate_months_to_reach()).
2. Consistent return toggle: use_return_rate and annual_return_bps are accepted
   and applied identically in Analysis AND What-If Compare evaluations.
"""

from __future__ import annotations

import datetime
import math
from typing import Any, Dict, List, Optional


DEFAULT_ANNUAL_RETURN_BPS = 600  # 6.00% p.a.
PAISE_PER_RUPEE = 100
ROUND_TRIM_STEP_PAISE = 50_000  # Rs 500
MIN_SAFE_MONTHLY_PAISE = 100_000  # Rs 1,000
MAX_PROJECTION_MONTHS = 600  # 50 years

MONTH_NAMES_SHORT = (
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
)


def format_inr_from_paise(paise: int, show_sign: bool = False) -> str:
    """Formats integer paise as Indian Rupees (en-IN grouping, whole rupees)."""
    val = int(paise or 0)
    sign = "-" if val < 0 else ("+" if show_sign and val > 0 else "")
    rupees = int(round(abs(val) / PAISE_PER_RUPEE))
    s = str(rupees)
    if len(s) > 3:
        last3 = s[-3:]
        rest = s[:-3]
        groups: List[str] = []
        while len(rest) > 2:
            groups.append(rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.append(rest)
        groups.reverse()
        formatted = ",".join(groups) + "," + last3
    else:
        formatted = s
    return f"{sign}₹{formatted}"


def parse_year_month(ym: str) -> Optional[tuple[int, int]]:
    """Parses 'YYYY-MM' into (year, month) tuple, or None if invalid."""
    if not ym or not isinstance(ym, str):
        return None
    parts = ym.strip().split("-")
    if len(parts) != 2:
        return None
    try:
        year = int(parts[0])
        month = int(parts[1])
        if 1970 <= year <= 2200 and 1 <= month <= 12:
            return year, month
    except ValueError:
        return None
    return None


def months_between_now_and(
    target_ym: str,
    today: Optional[datetime.date] = None,
) -> int:
    """Returns whole calendar months between today and target 'YYYY-MM' (min 0)."""
    parsed = parse_year_month(target_ym)
    if parsed is None:
        return 0
    ref = today or datetime.date.today()
    t_year, t_month = parsed
    diff = (t_year - ref.year) * 12 + (t_month - ref.month)
    return max(0, diff)


def add_months_to_ym(
    months: int,
    today: Optional[datetime.date] = None,
) -> str:
    """Adds months to today and returns 'YYYY-MM' string."""
    ref = today or datetime.date.today()
    total = (ref.year * 12 + (ref.month - 1)) + max(0, int(months))
    year = total // 12
    month = (total % 12) + 1
    return f"{year:04d}-{month:02d}"


def format_month_label(ym: str) -> str:
    """Formats 'YYYY-MM' as 'Mon YYYY'."""
    parsed = parse_year_month(ym)
    if parsed is None:
        return str(ym or "")
    year, month = parsed
    return f"{MONTH_NAMES_SHORT[month - 1]} {year}"


def annual_rate_fraction(
    use_return_rate: bool,
    annual_return_bps: int = DEFAULT_ANNUAL_RETURN_BPS,
) -> float:
    """Returns annual interest rate as a decimal fraction (e.g. 600 bps -> 0.06)."""
    if not use_return_rate:
        return 0.0
    bps = max(0, min(5000, int(annual_return_bps)))
    return bps / 10000.0


def monthly_rate(
    use_return_rate: bool,
    annual_return_bps: int = DEFAULT_ANNUAL_RETURN_BPS,
) -> float:
    """Returns monthly nominal compounding rate."""
    return annual_rate_fraction(use_return_rate, annual_return_bps) / 12.0


def compute_compounded_start_paise(
    goal_savings_paise: int,
    months: int,
    use_return_rate: bool,
    annual_return_bps: int = DEFAULT_ANNUAL_RETURN_BPS,
) -> int:
    """
    Compounds starting goal savings forward over `months` periods.
    fv_start = goal_savings * (1 + r)^months
    """
    start = max(0, int(goal_savings_paise))
    n = max(0, int(months))
    r = monthly_rate(use_return_rate, annual_return_bps)
    if start == 0 or n == 0 or r == 0.0:
        return start
    return int(round(start * math.pow(1.0 + r, n)))


def required_monthly_savings_paise(
    budget_paise: int,
    goal_savings_paise: int,
    months: int,
    use_return_rate: bool,
    annual_return_bps: int = DEFAULT_ANNUAL_RETURN_BPS,
) -> int:
    """
    Calculates required monthly savings in integer paise to reach `budget_paise`
    within `months` given starting `goal_savings_paise`.

    When `use_return_rate` is True (`r = annual_return_bps / 10000 / 12`):
        fv_start = goal_savings * (1 + r)^n
        shortfall = max(0, budget - fv_start)
        required = ceil(shortfall / (((1 + r)^n - 1) / r))
    """
    budget = max(0, int(budget_paise))
    start = max(0, int(goal_savings_paise))
    n = max(0, int(months))
    r = monthly_rate(use_return_rate, annual_return_bps)

    fv_start = compute_compounded_start_paise(start, n, use_return_rate, annual_return_bps)
    shortfall = max(0, budget - fv_start)
    if shortfall <= 0:
        return 0
    if n <= 0:
        return shortfall
    if r == 0.0:
        return int(math.ceil(shortfall / n))
    factor = (math.pow(1.0 + r, n) - 1.0) / r
    if factor <= 0.0:
        return int(math.ceil(shortfall / n))
    return int(math.ceil(shortfall / factor))


def estimate_months_to_reach(
    budget_paise: int,
    goal_savings_paise: int,
    monthly_contrib_paise: int,
    use_return_rate: bool,
    annual_return_bps: int = DEFAULT_ANNUAL_RETURN_BPS,
) -> Optional[int]:
    """
    Estimates whole months required for starting `goal_savings_paise` + monthly
    contribution `monthly_contrib_paise` to reach `budget_paise` with consistent
    monthly compounding. Returns None if target is unreachable within 600 months.
    """
    budget = max(0, int(budget_paise))
    start = max(0, int(goal_savings_paise))
    contrib = max(0, int(monthly_contrib_paise))

    if start >= budget:
        return 0

    r = monthly_rate(use_return_rate, annual_return_bps)
    if r == 0.0:
        if contrib <= 0:
            return None
        return min(MAX_PROJECTION_MONTHS, int(math.ceil((budget - start) / contrib)))

    if start == 0 and contrib <= 0:
        return None

    c_over_r = contrib / r
    numerator = budget + c_over_r
    denominator = start + c_over_r
    if denominator <= 0.0 or numerator <= denominator:
        return 0
    n = math.log(numerator / denominator) / math.log(1.0 + r)
    if not math.isfinite(n):
        return None
    months = int(math.ceil(n))
    return months if months <= MAX_PROJECTION_MONTHS else None


def future_value_series_paise(
    start_savings_paise: int,
    monthly_contrib_paise: int,
    months_count: int,
    use_return_rate: bool,
    annual_return_bps: int = DEFAULT_ANNUAL_RETURN_BPS,
) -> List[int]:
    """
    Generates monthly balance series (length = months_count + 1) in integer paise.
    Uses exact same compounding as required_monthly_savings_paise:
        bal[0] = start_savings_paise
        bal[i] = bal[i-1] * (1 + r) + monthly_contrib_paise
    """
    start = max(0, int(start_savings_paise))
    contrib = max(0, int(monthly_contrib_paise))
    n = max(0, min(MAX_PROJECTION_MONTHS, int(months_count)))
    r = monthly_rate(use_return_rate, annual_return_bps)

    points: List[int] = [start]
    bal = float(start)
    for _ in range(n):
        bal = bal * (1.0 + r) + contrib
        points.append(int(round(bal)))
    return points


def compute_profile_derived(
    monthly_income_paise: int,
    monthly_expenses_paise: int,
    existing_commitments_paise: int,
    total_current_savings_paise: int,
    emergency_reserve_raw_paise: int,
    allocated_elsewhere_paise: int,
    emergency_reserve_override_paise: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Computes derived financial profile metrics strictly in integer paise.
    Preserves double-counting prevention (allocated_elsewhere excludes active editing plan).
    """
    income = max(0, int(monthly_income_paise))
    expenses = max(0, int(monthly_expenses_paise))
    commitments = max(0, int(existing_commitments_paise))
    available_monthly = income - expenses - commitments

    total_savings = max(0, int(total_current_savings_paise))
    reserve_target = (
        int(emergency_reserve_override_paise)
        if emergency_reserve_override_paise is not None
        else int(emergency_reserve_raw_paise)
    )
    emergency_reserve = min(total_savings, max(0, reserve_target))
    liquid_savings = max(0, total_savings - emergency_reserve)

    allocated_elsewhere = max(0, int(allocated_elsewhere_paise))
    unallocated_liquid = max(0, liquid_savings - allocated_elsewhere)

    core_monthly_burn = expenses + commitments
    if core_monthly_burn > 0:
        emergency_months = round(emergency_reserve / core_monthly_burn, 2)
    else:
        emergency_months = 12.0 if emergency_reserve > 0 else 0.0

    return {
        "monthly_income_paise": income,
        "monthly_expenses_paise": expenses,
        "existing_commitments_paise": commitments,
        "available_monthly_paise": available_monthly,
        "total_current_savings_paise": total_savings,
        "emergency_reserve_paise": emergency_reserve,
        "liquid_savings_paise": liquid_savings,
        "allocated_elsewhere_paise": allocated_elsewhere,
        "unallocated_liquid_paise": unallocated_liquid,
        "core_monthly_burn_paise": core_monthly_burn,
        "emergency_months": emergency_months,
    }


def assess_feasibility(
    required_monthly_paise: int,
    available_monthly_paise: int,
    income_paise: int,
    dips_into_emergency: bool,
    optional_monthly_reduction_paise: int = 0,
) -> Dict[str, Any]:
    """
    Applies the exact MoneyTrack feasibility rules:
    - Comfortable: income > 0, available > 0, reserve untouched, loadRatio <= 65%
    - Achievable with adjustments: loadRatio 66%-100%, OR <= 125% if trimming
      35% of Optional items brings required savings within 125% of availableMonthly
    - Financially challenging: income <= 0, available <= 0, dipsIntoEmergency, or
      exceeds thresholds above
    """
    req = max(0, int(required_monthly_paise))
    avail = int(available_monthly_paise)
    income = int(income_paise)
    opt_red = max(0, int(optional_monthly_reduction_paise))

    if income <= 0 or avail <= 0 or dips_into_emergency:
        reason = (
            "dip" if dips_into_emergency
            else ("no_income" if income <= 0 else "no_cashflow")
        )
        return {
            "key": "bad",
            "label": "Financially challenging",
            "badge_class": "badge-bad",
            "reason": reason,
            "load_ratio_pct": 999.0 if req > 0 else 0.0,
        }

    load_ratio = req / avail
    load_ratio_pct = round(load_ratio * 100.0, 1)

    if load_ratio <= 0.65:
        return {
            "key": "ok",
            "label": "Comfortable",
            "badge_class": "badge-ok",
            "reason": "comfortable",
            "load_ratio_pct": load_ratio_pct,
        }

    trimmed_req = max(0, req - opt_red)
    if load_ratio <= 1.0 or (trimmed_req <= avail * 1.25 and load_ratio <= 1.25):
        return {
            "key": "warn",
            "label": "Achievable with adjustments",
            "badge_class": "badge-warn",
            "reason": "tight_load",
            "load_ratio_pct": load_ratio_pct,
        }

    return {
        "key": "bad",
        "label": "Financially challenging",
        "badge_class": "badge-bad",
        "reason": "over_capacity",
        "load_ratio_pct": load_ratio_pct,
    }


def generate_recommendations(
    ev: Dict[str, Any],
    today: Optional[datetime.date] = None,
) -> List[Dict[str, Any]]:
    """
    Generates transparent, deterministic rule-based recommendations & one-click actions
    from an evaluated scenario dict.
    """
    recs: List[Dict[str, Any]] = []
    pd = ev["profile"]
    budget = ev["budget_paise"]
    goal_savings = ev["goal_savings_paise"]
    planned_monthly = ev["planned_monthly_paise"]
    months_remaining = ev["months_remaining"]
    remaining = ev["remaining_paise"]
    required_monthly = ev["required_monthly_paise"]
    optional_total = ev["optional_total_paise"]
    dips_into_emergency = ev["dips_into_emergency"]
    feas = ev["feasibility"]
    use_return_rate = ev["use_return_rate"]
    annual_return_bps = ev["annual_return_bps"]

    income = pd["monthly_income_paise"]
    available = pd["available_monthly_paise"]
    emergency_reserve = pd["emergency_reserve_paise"]
    liquid_savings = pd["liquid_savings_paise"]
    unallocated_liquid = pd["unallocated_liquid_paise"]
    emergency_months = pd["emergency_months"]
    core_burn = pd["core_monthly_burn_paise"]

    # 1. Cash-flow warning
    if income <= 0 or available <= 0:
        recs.append({
            "id": "cashflow_warning",
            "title": "Restore Positive Monthly Cash Flow First",
            "priority": "Warning",
            "badge_class": "badge-bad",
            "rule": f"Rule: Income ({format_inr_from_paise(income)}) or Available ({format_inr_from_paise(available)}) <= ₹0",
            "body": (
                f"Your current available monthly savings is {format_inr_from_paise(available)}. "
                "Pause non-essential goal contributions and focus on building stable income or "
                "reducing monthly commitments before committing to this target."
            ),
            "action_label": None,
            "action_type": None,
            "action_value": None,
        })

    # 2. Emergency reserve dip OR coverage < 4 months
    if dips_into_emergency:
        recs.append({
            "id": "emergency_dip",
            "title": "Protect Your Emergency Fund Reserve",
            "priority": "Warning",
            "badge_class": "badge-bad",
            "rule": (
                f"Rule: Allocated ({format_inr_from_paise(goal_savings)}) > "
                f"Liquid ({format_inr_from_paise(liquid_savings)})"
            ),
            "body": (
                f"This goal allocation dips into your protected Emergency Fund Reserve "
                f"({format_inr_from_paise(emergency_reserve)}). Keep emergency savings untouched "
                f"and cap allocation at {format_inr_from_paise(unallocated_liquid)}."
            ),
            "action_label": "Cap to Unallocated Liquid",
            "action_type": "capLiquid",
            "action_value": unallocated_liquid,
        })
    elif emergency_months < 4.0:
        recs.append({
            "id": "emergency_coverage",
            "title": "Strengthen Emergency Savings Coverage",
            "priority": "Tip",
            "badge_class": "badge-warn",
            "rule": f"Rule: Coverage ({emergency_months:.1f} mo) < 4.0 mo",
            "body": (
                f"Your emergency reserve covers {emergency_months:.1f} months of core expenses + "
                f"commitments. Aim for 4–6 months ({format_inr_from_paise(core_burn * 4)}–"
                f"{format_inr_from_paise(core_burn * 6)})."
            ),
            "action_label": None,
            "action_type": None,
            "action_value": None,
        })

    # 3. Optional share > 15% -> Trim Optional Items 25% (rounded to nearest Rs 500)
    if budget > 0 and (optional_total / budget) > 0.15:
        raw_trim = optional_total * 0.25
        rounded_trim = int(round(raw_trim / ROUND_TRIM_STEP_PAISE) * ROUND_TRIM_STEP_PAISE)
        trim_25 = rounded_trim if rounded_trim > 0 else int(round(raw_trim))
        monthly_save = int(round(trim_25 / months_remaining)) if months_remaining > 0 else trim_25
        pct = round((optional_total / budget) * 100)
        recs.append({
            "id": "trim_optional",
            "title": "Trim Optional Expense Categories",
            "priority": "Action",
            "badge_class": "badge-info",
            "rule": f"Rule: Optional Share ({pct}%) > 15%",
            "body": (
                f"Optional items total {format_inr_from_paise(optional_total)}. "
                f"Trimming them by 25% (rounded to nearest ₹500) lowers your goal by "
                f"{format_inr_from_paise(trim_25)} (~{format_inr_from_paise(monthly_save)}/mo less required)."
            ),
            "action_label": "Trim Optional Items 25%",
            "action_type": "trimOptional",
            "action_value": trim_25,
        })

    # 4. Planned < Required <= Available -> Match Required Contribution
    if available > 0 and planned_monthly < required_monthly and required_monthly <= available:
        gap = required_monthly - planned_monthly
        recs.append({
            "id": "match_required",
            "title": "Increase Monthly Contribution to Stay on Schedule",
            "priority": "Action",
            "badge_class": "badge-info",
            "rule": (
                f"Rule: Planned ({format_inr_from_paise(planned_monthly)}) < "
                f"Required ({format_inr_from_paise(required_monthly)}) <= Available"
            ),
            "body": (
                f"You have enough monthly capacity ({format_inr_from_paise(available)}/mo) to close the gap. "
                f"Raising your contribution by {format_inr_from_paise(gap)}/mo hits your target on time."
            ),
            "action_label": "Match Required Contribution",
            "action_type": "matchRequired",
            "action_value": required_monthly,
        })

    # 5. Load > 65% -> Extend Target Date (sized to ~65% safe load, min Rs 1,000/mo)
    if available > 0 and required_monthly > int(available * 0.65) and remaining > 0:
        safe_monthly = max(MIN_SAFE_MONTHLY_PAISE, int(math.floor(available * 0.65)))
        ideal_months = estimate_months_to_reach(
            budget_paise=budget,
            goal_savings_paise=goal_savings,
            monthly_contrib_paise=safe_monthly,
            use_return_rate=use_return_rate,
            annual_return_bps=annual_return_bps,
        )
        if ideal_months is not None and ideal_months > months_remaining:
            extra = ideal_months - months_remaining
            new_ym = add_months_to_ym(ideal_months, today=today)
            recs.append({
                "id": "extend_date",
                "title": f"Extend Target Date by {extra} Month{'s' if extra > 1 else ''}",
                "priority": "Action",
                "badge_class": "badge-warn",
                "rule": f"Rule: Load > 65% of Available ({format_inr_from_paise(safe_monthly)}/mo safe target)",
                "body": (
                    f"Extending to {format_month_label(new_ym)} brings required savings down to "
                    f"~{format_inr_from_paise(safe_monthly)}/mo, keeping your plan in the Comfortable zone."
                ),
                "action_label": "Extend Target Date",
                "action_type": "extendDate",
                "action_value": new_ym,
            })

    # 6. 25% / 50% / 75% / 100% milestone breakdown
    if budget > 0:
        recs.append({
            "id": "milestones",
            "title": "Break Goal Into 4 Structured Milestones",
            "priority": "Tip",
            "badge_class": "badge-neutral",
            "rule": "Rule: Milestone checkpointing for goals > ₹0",
            "body": (
                f"Track steady progress instead of one lump sum: "
                f"25% ({format_inr_from_paise(int(round(budget * 0.25)))}), "
                f"50% ({format_inr_from_paise(int(round(budget * 0.50)))}), "
                f"75% ({format_inr_from_paise(int(round(budget * 0.75)))}), "
                f"and 100% ({format_inr_from_paise(budget)})."
            ),
            "action_label": None,
            "action_type": None,
            "action_value": None,
        })

    # 7. Comfortable summary card when few issues
    if feas["key"] == "ok" and len(recs) < 3:
        cushion = available - required_monthly
        recs.insert(0, {
            "id": "comfortable_capacity",
            "title": "Goal Is Comfortably Within Capacity",
            "priority": "Tip",
            "badge_class": "badge-ok",
            "rule": "Rule: Load <= 65% & Emergency Reserve Intact",
            "body": (
                f"After saving {format_inr_from_paise(required_monthly)}/mo for this goal, you retain "
                f"{format_inr_from_paise(cushion)}/mo of unallocated monthly savings flexibility."
            ),
            "action_label": None,
            "action_type": None,
            "action_value": None,
        })

    return recs


def evaluate_plan(
    profile: Dict[str, Any],
    expenses: List[Dict[str, Any]],
    sync_budget: bool,
    target_budget_paise: int,
    goal_savings_paise: int,
    target_date: str,
    planned_monthly_paise: int,
    use_return_rate: bool = False,
    annual_return_bps: int = DEFAULT_ANNUAL_RETURN_BPS,
    today: Optional[datetime.date] = None,
) -> Dict[str, Any]:
    """
    Runs complete deterministic evaluation of a scenario plan.
    Returns all KPIs, chart series, milestones, feasibility, and recommendations.
    """
    clean_expenses = []
    essential_total = 0
    optional_total = 0
    for item in (expenses or []):
        amt = max(0, int(item.get("amount_paise", 0)))
        tag = "Optional" if str(item.get("tag", "Essential")).lower() == "optional" else "Essential"
        clean_expenses.append({
            "id": str(item.get("id", "")),
            "name": str(item.get("name", "")).strip() or "Expense Item",
            "amount_paise": amt,
            "tag": tag,
        })
        if tag == "Optional":
            optional_total += amt
        else:
            essential_total += amt

    expenses_total = essential_total + optional_total
    budget = expenses_total if sync_budget else max(0, int(target_budget_paise))
    goal_savings = max(0, int(goal_savings_paise))
    planned_monthly = max(0, int(planned_monthly_paise))
    bps = max(0, min(5000, int(annual_return_bps)))

    months_remaining = months_between_now_and(target_date, today=today)
    fv_start = compute_compounded_start_paise(
        goal_savings, months_remaining, use_return_rate, bps
    )
    remaining = max(0, budget - goal_savings)
    shortfall_after_growth = max(0, budget - fv_start)
    compounding_gain_on_start = max(0, fv_start - goal_savings)

    required_monthly = required_monthly_savings_paise(
        budget_paise=budget,
        goal_savings_paise=goal_savings,
        months=months_remaining,
        use_return_rate=use_return_rate,
        annual_return_bps=bps,
    )
    eta_months = estimate_months_to_reach(
        budget_paise=budget,
        goal_savings_paise=goal_savings,
        monthly_contrib_paise=planned_monthly,
        use_return_rate=use_return_rate,
        annual_return_bps=bps,
    )

    series_months = max(1, months_remaining) if months_remaining > 0 else 0
    projection_series = future_value_series_paise(
        start_savings_paise=goal_savings,
        monthly_contrib_paise=planned_monthly,
        months_count=series_months,
        use_return_rate=use_return_rate,
        annual_return_bps=bps,
    )
    projected_at_target = (
        projection_series[-1] if months_remaining > 0 else goal_savings
    )
    projection_labels = [
        "Now" if i == 0 else format_month_label(add_months_to_ym(i, today=today))
        for i in range(len(projection_series))
    ]

    optional_monthly_reduction = (
        int(round((optional_total * 0.35) / months_remaining))
        if months_remaining > 0 else 0
    )

    liquid_savings = profile["liquid_savings_paise"]
    unallocated_liquid = profile["unallocated_liquid_paise"]
    overlap_liquid = max(0, goal_savings - unallocated_liquid)
    dips_into_emergency = goal_savings > liquid_savings

    feasibility = assess_feasibility(
        required_monthly_paise=required_monthly,
        available_monthly_paise=profile["available_monthly_paise"],
        income_paise=profile["monthly_income_paise"],
        dips_into_emergency=dips_into_emergency,
        optional_monthly_reduction_paise=optional_monthly_reduction,
    )

    milestones = [
        {
            "pct": pct,
            "label": f"{pct}%",
            "target_paise": int(round(budget * (pct / 100.0))),
            "reached": goal_savings >= int(round(budget * (pct / 100.0))) if budget > 0 else True,
        }
        for pct in (25, 50, 75, 100)
    ]

    # Category share breakdown for doughnut chart
    category_distribution = [
        {
            "id": e["id"],
            "name": e["name"],
            "amount_paise": e["amount_paise"],
            "tag": e["tag"],
            "share_pct": round((e["amount_paise"] / expenses_total) * 100.0, 1) if expenses_total > 0 else 0.0,
        }
        for e in clean_expenses if e["amount_paise"] > 0
    ]
    category_distribution.sort(key=lambda x: x["amount_paise"], reverse=True)

    result: Dict[str, Any] = {
        "profile": profile,
        "expenses_total_paise": expenses_total,
        "essential_total_paise": essential_total,
        "optional_total_paise": optional_total,
        "budget_paise": budget,
        "goal_savings_paise": goal_savings,
        "planned_monthly_paise": planned_monthly,
        "target_date": target_date,
        "target_date_label": format_month_label(target_date),
        "months_remaining": months_remaining,
        "remaining_paise": remaining,
        "fv_start_paise": fv_start,
        "compounding_gain_on_start_paise": compounding_gain_on_start,
        "shortfall_after_growth_paise": shortfall_after_growth,
        "required_monthly_paise": required_monthly,
        "eta_months": eta_months,
        "eta_label": format_month_label(add_months_to_ym(eta_months, today=today)) if eta_months is not None else "Unreachable",
        "projected_at_target_paise": projected_at_target,
        "projection_gap_paise": projected_at_target - budget,
        "projection_labels": projection_labels,
        "projection_series_paise": projection_series,
        "use_return_rate": bool(use_return_rate),
        "annual_return_bps": bps,
        "overlap_liquid_paise": overlap_liquid,
        "dips_into_emergency": dips_into_emergency,
        "feasibility": feasibility,
        "savings_load_ratio_pct": feasibility["load_ratio_pct"],
        "progress_pct": round(min(100.0, (goal_savings / budget) * 100.0), 1) if budget > 0 else 100.0,
        "milestones": milestones,
        "category_distribution": category_distribution,
    }
    result["recommendations"] = generate_recommendations(result, today=today)
    return result


def evaluate_what_if_versions(
    versions: List[Dict[str, Any]],
    profile: Dict[str, Any],
    use_return_rate: bool = False,
    annual_return_bps: int = DEFAULT_ANNUAL_RETURN_BPS,
    today: Optional[datetime.date] = None,
) -> List[Dict[str, Any]]:
    """
    Evaluates a list of What-If versions using the exact same `use_return_rate`
    and `annual_return_bps` toggle as the active Analysis view (fixes prototype bug #2).
    """
    evaluated: List[Dict[str, Any]] = []
    available = profile["available_monthly_paise"]
    income = profile["monthly_income_paise"]
    liquid = profile["liquid_savings_paise"]
    bps = max(0, min(5000, int(annual_return_bps)))

    for v in (versions or []):
        budget = max(0, int(v.get("budget_paise", 0)))
        goal_savings = max(0, int(v.get("goal_savings_paise", 0)))
        planned = max(0, int(v.get("planned_monthly_paise", 0)))
        target_date = str(v.get("target_date", ""))
        months = months_between_now_and(target_date, today=today)
        req = required_monthly_savings_paise(
            budget_paise=budget,
            goal_savings_paise=goal_savings,
            months=months,
            use_return_rate=use_return_rate,
            annual_return_bps=bps,
        )
        eta = estimate_months_to_reach(
            budget_paise=budget,
            goal_savings_paise=goal_savings,
            monthly_contrib_paise=planned,
            use_return_rate=use_return_rate,
            annual_return_bps=bps,
        )
        series = future_value_series_paise(
            start_savings_paise=goal_savings,
            monthly_contrib_paise=planned,
            months_count=max(0, months),
            use_return_rate=use_return_rate,
            annual_return_bps=bps,
        )
        projected = series[-1] if months > 0 else goal_savings
        dips = goal_savings > liquid
        feas = assess_feasibility(
            required_monthly_paise=req,
            available_monthly_paise=available,
            income_paise=income,
            dips_into_emergency=dips,
            optional_monthly_reduction_paise=0,
        )
        evaluated.append({
            **v,
            "budget_paise": budget,
            "goal_savings_paise": goal_savings,
            "planned_monthly_paise": planned,
            "target_date_label": format_month_label(target_date),
            "months_remaining": months,
            "remaining_paise": max(0, budget - goal_savings),
            "required_monthly_paise": req,
            "eta_months": eta,
            "projected_at_target_paise": projected,
            "dips_into_emergency": dips,
            "feasibility": feas,
            "use_return_rate": bool(use_return_rate),
            "annual_return_bps": bps,
        })
    return evaluated
