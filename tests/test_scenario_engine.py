import datetime
import unittest

from app.services.financial_data_source import (
    AccountAggregatorDataSource,
    CasPdfDataSource,
)
from app.services.scenario_engine import (
    add_months_to_ym,
    assess_feasibility,
    compute_compounded_start_paise,
    compute_profile_derived,
    estimate_months_to_reach,
    evaluate_plan,
    evaluate_what_if_versions,
    format_inr_from_paise,
    future_value_series_paise,
    required_monthly_savings_paise,
)


class TestScenarioEngine(unittest.TestCase):
    def setUp(self):
        self.today = datetime.date(2026, 12, 1)
        self.target_18m = add_months_to_ym(18, today=self.today)

    def _base_profile(
        self,
        income=12_000_000,       # Rs 1,20,000
        expenses=4_800_000,      # Rs 48,000
        commitments=2_700_000,   # Rs 27,000
        total_savings=48_000_000,    # Rs 4,80,000
        emergency_raw=25_000_000,    # Rs 2,50,000
        allocated_elsewhere=4_000_000,  # Rs 40,000
    ):
        return compute_profile_derived(
            monthly_income_paise=income,
            monthly_expenses_paise=expenses,
            existing_commitments_paise=commitments,
            total_current_savings_paise=total_savings,
            emergency_reserve_raw_paise=emergency_raw,
            allocated_elsewhere_paise=allocated_elsewhere,
        )

    def test_format_inr_indian_grouping(self):
        self.assertEqual(format_inr_from_paise(0), "₹0")
        self.assertEqual(format_inr_from_paise(50000), "₹500")
        self.assertEqual(format_inr_from_paise(12500000), "₹1,25,000")
        self.assertEqual(format_inr_from_paise(180000000), "₹18,00,000")
        self.assertEqual(format_inr_from_paise(-4500000), "-₹45,000")
        self.assertEqual(format_inr_from_paise(4500000, show_sign=True), "+₹45,000")

    def test_zero_percent_vs_six_percent_compounding_consistency(self):
        """
        Verifies prototype bug #1 is fixed:
        When use_return_rate=True (6% p.a.), starting goal_savings compounds forward
        in BOTH required_monthly_savings_paise AND future_value_series_paise.
        """
        budget = 85_000_000      # Rs 8,50,000
        start = 15_000_000       # Rs 1,50,000
        months = 18

        req_0 = required_monthly_savings_paise(budget, start, months, use_return_rate=False)
        req_6 = required_monthly_savings_paise(budget, start, months, use_return_rate=True, annual_return_bps=600)

        # With 6% compounding on BOTH starting savings and monthly contributions, required is strictly lower
        self.assertLess(req_6, req_0)

        # Plugging req_6 into future_value_series must reach >= budget at month 18
        series_6 = future_value_series_paise(start, req_6, months, use_return_rate=True, annual_return_bps=600)
        self.assertEqual(len(series_6), months + 1)
        self.assertEqual(series_6[0], start)
        self.assertGreaterEqual(series_6[-1], budget)
        # Should be tight (not overshooting by a huge margin due to uncompounded start bug)
        self.assertLess(series_6[-1] - budget, 50_000)  # within Rs 500 due to ceil rounding

        # Similarly, 0% series matches exactly
        series_0 = future_value_series_paise(start, req_0, months, use_return_rate=False)
        self.assertGreaterEqual(series_0[-1], budget)
        self.assertLess(series_0[-1] - budget, months + 100)

        # ETA matches months when contributing required monthly
        self.assertEqual(estimate_months_to_reach(budget, start, req_6, use_return_rate=True, annual_return_bps=600), months)
        self.assertEqual(estimate_months_to_reach(budget, start, req_0, use_return_rate=False), months)

    def test_start_savings_alone_can_cover_target_via_compounding(self):
        budget = 10_500_000
        start = 10_000_000
        fv_12 = compute_compounded_start_paise(start, 12, use_return_rate=True, annual_return_bps=600)
        self.assertGreater(fv_12, budget)
        self.assertEqual(required_monthly_savings_paise(budget, start, 12, use_return_rate=True, annual_return_bps=600), 0)
        eta = estimate_months_to_reach(budget, start, 0, use_return_rate=True, annual_return_bps=600)
        self.assertIsNotNone(eta)
        self.assertLessEqual(eta, 12)

    def test_zero_income_stress_test(self):
        profile = self._base_profile(income=0, expenses=4_000_000, commitments=1_000_000)
        self.assertEqual(profile["available_monthly_paise"], -5_000_000)

        ev = evaluate_plan(
            profile=profile,
            expenses=[{"id": "1", "name": "Venue", "amount_paise": 50_000_000, "tag": "Essential"}],
            sync_budget=True,
            target_budget_paise=50_000_000,
            goal_savings_paise=10_000_000,
            target_date=self.target_18m,
            planned_monthly_paise=2_000_000,
            use_return_rate=False,
            today=self.today,
        )
        self.assertEqual(ev["feasibility"]["key"], "bad")
        self.assertEqual(ev["feasibility"]["label"], "Financially challenging")
        rec_ids = [r["id"] for r in ev["recommendations"]]
        self.assertIn("cashflow_warning", rec_ids)

    def test_emergency_reserve_dip_triggers_bad_and_warning(self):
        # liquid = 4,80,000 - 2,50,000 = 2,30,000
        profile = self._base_profile()
        self.assertEqual(profile["liquid_savings_paise"], 23_000_000)
        self.assertEqual(profile["unallocated_liquid_paise"], 19_000_000)

        ev = evaluate_plan(
            profile=profile,
            expenses=[{"id": "1", "name": "House Down Payment", "amount_paise": 50_000_000, "tag": "Essential"}],
            sync_budget=True,
            target_budget_paise=50_000_000,
            goal_savings_paise=30_000_000,  # > Rs 2,30,000 liquid!
            target_date=self.target_18m,
            planned_monthly_paise=1_000_000,
            use_return_rate=False,
            today=self.today,
        )
        self.assertTrue(ev["dips_into_emergency"])
        self.assertEqual(ev["feasibility"]["key"], "bad")
        rec_ids = [r["id"] for r in ev["recommendations"]]
        self.assertIn("emergency_dip", rec_ids)
        dip_rec = next(r for r in ev["recommendations"] if r["id"] == "emergency_dip")
        self.assertEqual(dip_rec["action_value"], 19_000_000)

    def test_double_counting_exclusion(self):
        """
        If Plan A (Rs 40,000) is saved, editing Plan B sees allocated_elsewhere = Rs 40,000.
        When editing Plan A itself, Plan A is excluded so allocated_elsewhere = Rs 0.
        """
        profile_other = compute_profile_derived(
            monthly_income_paise=10_000_000,
            monthly_expenses_paise=4_000_000,
            existing_commitments_paise=1_000_000,
            total_current_savings_paise=30_000_000,
            emergency_reserve_raw_paise=10_000_000,
            allocated_elsewhere_paise=4_000_000,
        )
        profile_editing_self = compute_profile_derived(
            monthly_income_paise=10_000_000,
            monthly_expenses_paise=4_000_000,
            existing_commitments_paise=1_000_000,
            total_current_savings_paise=30_000_000,
            emergency_reserve_raw_paise=10_000_000,
            allocated_elsewhere_paise=0,
        )
        self.assertEqual(profile_other["unallocated_liquid_paise"], 16_000_000)
        self.assertEqual(profile_editing_self["unallocated_liquid_paise"], 20_000_000)

    def test_feasibility_thresholds(self):
        # 60% load -> Comfortable
        self.assertEqual(assess_feasibility(600_000, 1_000_000, 5_000_000, False)["key"], "ok")
        # 65% load -> Comfortable
        self.assertEqual(assess_feasibility(650_000, 1_000_000, 5_000_000, False)["key"], "ok")
        # 80% load -> Achievable with adjustments
        self.assertEqual(assess_feasibility(800_000, 1_000_000, 5_000_000, False)["key"], "warn")
        # 120% load WITH optional trim bringing <= 125% -> Achievable with adjustments
        self.assertEqual(assess_feasibility(1_200_000, 1_000_000, 5_000_000, False, 100_000)["key"], "warn")
        # 130% load -> Financially challenging
        self.assertEqual(assess_feasibility(1_300_000, 1_000_000, 5_000_000, False, 100_000)["key"], "bad")

    def test_what_if_respects_use_return_rate_toggle(self):
        """Verifies prototype bug #2 is fixed: What-If Compare honors use_return_rate."""
        profile = self._base_profile()
        versions = [
            {
                "id": 1,
                "name": "Standard",
                "budget_paise": 80_000_000,
                "goal_savings_paise": 12_000_000,
                "target_date": self.target_18m,
                "planned_monthly_paise": 3_500_000,
            }
        ]
        res_0 = evaluate_what_if_versions(versions, profile, use_return_rate=False, today=self.today)
        res_6 = evaluate_what_if_versions(versions, profile, use_return_rate=True, annual_return_bps=600, today=self.today)

        self.assertLess(res_6[0]["required_monthly_paise"], res_0[0]["required_monthly_paise"])
        self.assertGreater(res_6[0]["projected_at_target_paise"], res_0[0]["projected_at_target_paise"])
        self.assertFalse(res_0[0]["use_return_rate"])
        self.assertTrue(res_6[0]["use_return_rate"])

    def test_recommendations_actions_and_rounding(self):
        profile = self._base_profile()  # available = Rs 45,000, emergency = 3.3 mo
        expenses = [
            {"id": "1", "name": "Venue", "amount_paise": 40_000_000, "tag": "Essential"},
            {"id": "2", "name": "Jewellery", "amount_paise": 20_000_000, "tag": "Optional"},
            {"id": "3", "name": "Photo", "amount_paise": 10_000_000, "tag": "Optional"},
        ]
        ev = evaluate_plan(
            profile=profile,
            expenses=expenses,
            sync_budget=True,
            target_budget_paise=0,
            goal_savings_paise=10_000_000,
            target_date=self.target_18m,
            planned_monthly_paise=1_500_000,
            use_return_rate=False,
            today=self.today,
        )
        recs = {r["id"]: r for r in ev["recommendations"]}
        self.assertIn("emergency_coverage", recs)  # 250k / 75k = 3.3 mo < 4 mo
        self.assertIn("trim_optional", recs)       # 300k / 700k = 42.9% > 15%
        self.assertEqual(recs["trim_optional"]["action_value"] % 50_000, 0)  # rounded to Rs 500
        self.assertIn("match_required", recs)
        self.assertIn("extend_date", recs)
        self.assertIn("milestones", recs)

    def test_stub_data_sources_raise_not_implemented(self):
        cas = CasPdfDataSource()
        with self.assertRaises(NotImplementedError):
            cas.get_snapshot(1)
        aa = AccountAggregatorDataSource("setu")
        with self.assertRaises(NotImplementedError):
            aa.get_snapshot(1)
        with self.assertRaises(ValueError):
            AccountAggregatorDataSource("invalid_provider")  # type: ignore[arg-type]


if __name__ == "__main__":
    unittest.main()
