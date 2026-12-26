import json
import os
import tempfile
import unittest

from app import create_app
from app.database.connection import get_db_connection
from app.services.financial_service import FinancialService


class TestScenarioPlannerAPI(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmp_dir.name, "test_planner.db")
        os.environ["MONEYTRACK_TESTING"] = "1"
        os.environ["MONEYTRACK_DB_PATH"] = self.db_path
        self.app = create_app(db_path=self.db_path)
        self.client = self.app.test_client()
        self.headers = {"X-Profile-ID": "1"}

    def tearDown(self):
        os.environ.pop("MONEYTRACK_DB_PATH", None)
        os.environ.pop("MONEYTRACK_TESTING", None)
        self.tmp_dir.cleanup()

    def _snapshot_ledger(self):
        conn = get_db_connection(self.db_path)
        try:
            accs = [
                dict(r)
                for r in conn.execute(
                    "SELECT id, initial_balance_paise FROM accounts ORDER BY id ASC;"
                ).fetchall()
            ]
            tx_rows = [
                dict(r)
                for r in conn.execute(
                    "SELECT id, profile_id, account_id, type, amount_paise, date FROM transactions ORDER BY id ASC;"
                ).fetchall()
            ]
            return accs, tx_rows
        finally:
            conn.close()

    def test_index_renders_life_scenario_planner_offline(self):
        res = self.client.get("/")
        self.assertEqual(res.status_code, 200)
        html = res.get_data(as_text=True)
        self.assertIn('id="lsp-root"', html)
        self.assertIn("Life Scenario Planner", html)
        self.assertIn("Check Before You Buy", html)
        self.assertIn("scenario_planner.js", html)
        self.assertIn("planner.css", html)
        # Verify air-gap: zero CDN references
        self.assertNotIn("https://cdn.", html)
        self.assertNotIn("fonts.googleapis.com", html)

    def test_seeded_templates_and_custom_template_creation(self):
        res = self.client.get("/api/planner/templates", headers=self.headers)
        self.assertEqual(res.status_code, 200)
        templates = res.get_json()["templates"]
        slugs = {t["slug"] for t in templates}
        expected = {
            "marriage", "house", "car", "education", "trip",
            "business", "renovation", "medical", "electronics", "custom",
        }
        self.assertTrue(expected.issubset(slugs))

        # Create custom template
        create_res = self.client.post(
            "/api/planner/templates",
            headers=self.headers,
            json={
                "name": "Solar Rooftop Setup",
                "description": "5kW rooftop panels and inverter.",
                "default_expenses": [
                    {"id": "s1", "name": "Panels", "amount_paise": 18000000, "tag": "Essential"},
                    {"id": "s2", "name": "Battery", "amount_paise": 4000000, "tag": "Optional"},
                ],
            },
        )
        self.assertEqual(create_res.status_code, 201)
        created = create_res.get_json()["template"]
        self.assertEqual(created["default_total_paise"], 22000000)

    def test_full_e2e_draft_persistence_save_allocation_and_readonly_isolation(self):
        """
        Mirrors Phase 5 E2E:
        pick scenario -> edit expense -> reload (draft persists) -> save plan ->
        verify unallocated_liquid_paise drops -> verify double-counting exclusion ->
        verify real accounts balances & transactions are completely UNCHANGED.
        """
        accs_before, tx_before = self._snapshot_ledger()

        # 1. Baseline profile
        prof0 = self.client.get("/api/planner/profile", headers=self.headers).get_json()
        base_unalloc = prof0["unallocated_liquid_paise"]
        self.assertGreater(base_unalloc, 0)

        # 2. Load marriage draft default
        d0 = self.client.get("/api/planner/drafts/marriage", headers=self.headers).get_json()
        self.assertFalse(d0["is_persisted"])
        expenses = d0["expenses"]
        expenses[0]["amount_paise"] = 25000000  # edit Venue from 2.2L to 2.5L

        # 3. Auto-save draft
        save_draft = self.client.put(
            "/api/planner/drafts/marriage",
            headers=self.headers,
            json={
                "expenses": expenses,
                "sync_budget": True,
                "target_date": "2028-06",
                "goal_savings_paise": 500000,  # Rs 5,000
                "planned_monthly_paise": 1000000,
                "use_return_rate": True,
            },
        )
        self.assertEqual(save_draft.status_code, 200)

        # 4. "Refresh": re-fetch draft and assert persistence
        d1 = self.client.get("/api/planner/drafts/marriage", headers=self.headers).get_json()
        self.assertTrue(d1["is_persisted"])
        self.assertEqual(d1["expenses"][0]["amount_paise"], 25000000)
        self.assertEqual(d1["goal_savings_paise"], 500000)
        self.assertTrue(d1["use_return_rate"])

        # 5. Save plan (allocates Rs 5,000 = 500,000 paise)
        sp_res = self.client.post(
            "/api/planner/saved-plans",
            headers=self.headers,
            json={
                "scenario_slug": "marriage",
                "name": "My Wedding Plan",
                "description": "Independent plan",
                "expenses": expenses,
                "target_budget_paise": d1["target_budget_paise"],
                "goal_savings_paise": 500000,
                "target_date": "2028-06",
                "planned_monthly_paise": 1000000,
                "use_return_rate": True,
            },
        )
        self.assertEqual(sp_res.status_code, 201)
        plan_id = sp_res.get_json()["plan"]["id"]

        # 6. Verify unallocated_liquid_paise dropped by exactly 500,000 paise
        prof1 = self.client.get("/api/planner/profile", headers=self.headers).get_json()
        self.assertEqual(prof1["allocated_elsewhere_paise"], 500000)
        self.assertEqual(prof1["unallocated_liquid_paise"], base_unalloc - 500000)

        # 7. Verify double-counting exclusion when editing THAT saved plan
        prof_edit = self.client.get(
            f"/api/planner/profile?editing_plan_id={plan_id}", headers=self.headers
        ).get_json()
        self.assertEqual(prof_edit["allocated_elsewhere_paise"], 0)
        self.assertEqual(prof_edit["unallocated_liquid_paise"], base_unalloc)

        # 8. Duplicate, Archive, Delete
        dup = self.client.post(f"/api/planner/saved-plans/{plan_id}/duplicate", headers=self.headers)
        self.assertEqual(dup.status_code, 201)
        dup_id = dup.get_json()["plan"]["id"]
        self.client.put(
            f"/api/planner/saved-plans/{dup_id}",
            headers=self.headers,
            json={"status": "archived"},
        )
        # Archived plan should NOT count in allocated_elsewhere
        prof2 = self.client.get("/api/planner/profile", headers=self.headers).get_json()
        self.assertEqual(prof2["allocated_elsewhere_paise"], 500000)

        # Reset draft
        rst = self.client.delete("/api/planner/drafts/marriage", headers=self.headers)
        self.assertEqual(rst.status_code, 200)
        self.assertFalse(rst.get_json()["draft"]["is_persisted"])

        # 9. STRICT READ-ONLY ISOLATION: accounts & transactions MUST be identical
        accs_after, tx_after = self._snapshot_ledger()
        self.assertEqual(accs_before, accs_after)
        self.assertEqual(tx_before, tx_after)

    def test_what_if_crud_and_return_toggle(self):
        res0 = self.client.get(
            "/api/planner/what-if?scenario_slug=marriage&use_return_rate=false",
            headers=self.headers,
        ).get_json()
        res6 = self.client.get(
            "/api/planner/what-if?scenario_slug=marriage&use_return_rate=true",
            headers=self.headers,
        ).get_json()
        self.assertEqual(len(res0["versions"]), 3)
        self.assertLess(
            res6["versions"][0]["required_monthly_paise"],
            res0["versions"][0]["required_monthly_paise"],
        )

        # Create, update, delete
        c = self.client.post(
            "/api/planner/what-if",
            headers=self.headers,
            json={
                "scenario_slug": "marriage",
                "name": "Scenario D",
                "budget_paise": 60000000,
                "goal_savings_paise": 5000000,
                "target_date": "2028-12",
                "planned_monthly_paise": 2000000,
            },
        )
        self.assertEqual(c.status_code, 201)
        vid = c.get_json()["version"]["id"]
        u = self.client.put(
            f"/api/planner/what-if/{vid}",
            headers=self.headers,
            json={"name": "Scenario D Updated", "budget_paise": 62000000},
        )
        self.assertEqual(u.status_code, 200)
        self.assertEqual(u.get_json()["version"]["budget_paise"], 62000000)
        d = self.client.delete(f"/api/planner/what-if/{vid}", headers=self.headers)
        self.assertEqual(d.status_code, 200)

    def test_csv_import_preview_commit_and_dedup(self):
        csv_data = "\n".join([
            "Date,Description,Amount,Type,Category",
            "2026-12-01,Freelance Bonus,15000.50,income,Salary",
            "2026-12-02,Metro Card,450.25,expense,Transport",
        ])
        # Dry run preview writes nothing
        preview = self.client.post(
            "/api/planner/import/csv",
            headers=self.headers,
            json={"csv_content": csv_data, "dry_run": True},
        ).get_json()
        self.assertEqual(preview["total_rows"], 2)
        self.assertEqual(preview["imported_count"], 0)
        self.assertEqual(len(preview["preview_rows"]), 2)
        self.assertEqual(preview["preview_rows"][0]["amount_paise"], 1500050)
        self.assertEqual(preview["preview_rows"][1]["amount_paise"], 45025)

        # Commit import
        commit = self.client.post(
            "/api/planner/import/csv",
            headers=self.headers,
            json={"csv_content": csv_data, "dry_run": False},
        ).get_json()
        self.assertEqual(commit["imported_count"], 2)
        self.assertEqual(commit["skipped_duplicates"], 0)

        # Re-import skips duplicates
        reimport = self.client.post(
            "/api/planner/import/csv",
            headers=self.headers,
            json={"csv_content": csv_data, "dry_run": False},
        ).get_json()
        self.assertEqual(reimport["imported_count"], 0)
        self.assertEqual(reimport["skipped_duplicates"], 2)

        # Verify source='csv_import' in SQLite
        conn = get_db_connection(self.db_path)
        try:
            cnt = conn.execute(
                "SELECT COUNT(*) FROM transactions WHERE source = 'csv_import';"
            ).fetchone()[0]
            self.assertEqual(cnt, 2)
        finally:
            conn.close()

    def test_profile_isolation_and_commitments(self):
        # Create second user profile
        fin = FinancialService(db_path=self.db_path)
        u2_id = fin.create_user_profile("second_user", "₹", "pass1234")
        u2_headers = {"X-Profile-ID": str(u2_id)}

        # User 1 creates commitment & saved plan
        c1 = self.client.post(
            "/api/planner/commitments",
            headers=self.headers,
            json={"name": "Car Loan EMI", "kind": "emi", "monthly_amount_paise": 1200000},
        )
        self.assertEqual(c1.status_code, 201)
        p1 = self.client.post(
            "/api/planner/saved-plans",
            headers=self.headers,
            json={
                "scenario_slug": "car",
                "name": "Private Car Plan",
                "target_budget_paise": 45000000,
                "goal_savings_paise": 2000000,
                "target_date": "2028-01",
                "planned_monthly_paise": 2000000,
            },
        )
        p1_id = p1.get_json()["plan"]["id"]

        # User 2 cannot see or delete User 1's records
        u2_plans = self.client.get("/api/planner/saved-plans", headers=u2_headers).get_json()["plans"]
        self.assertEqual(len(u2_plans), 0)
        u2_del = self.client.delete(f"/api/planner/saved-plans/{p1_id}", headers=u2_headers)
        self.assertEqual(u2_del.status_code, 404)
        u2_comms = self.client.get("/api/planner/commitments", headers=u2_headers).get_json()["commitments"]
        self.assertEqual(len(u2_comms), 0)

        # User 1 calendar import works
        imp = self.client.post("/api/planner/commitments/import-calendar", headers=self.headers).get_json()
        self.assertGreaterEqual(imp["added_count"], 1)


if __name__ == "__main__":
    unittest.main()
