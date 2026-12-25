import unittest
import os
import sys
import tempfile
import datetime

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'vendor')))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from app import create_app
from app.services.financial_service import FinancialService

class TestDashboardAnalyticsAndAlerts(unittest.TestCase):
    def setUp(self):
        self.temp_db = tempfile.NamedTemporaryFile(suffix='.db', delete=False)
        self.temp_db.close()
        self.app = create_app(self.temp_db.name)
        self.client = self.app.test_client()
        self.fin_service = FinancialService(self.temp_db.name)

    def tearDown(self):
        if os.path.exists(self.temp_db.name):
            os.remove(self.temp_db.name)

    def test_account_wise_financial_data_isolation(self):
        """Verify that every account generates individual, unmixed financial summaries."""
        # Seed has 3 accounts: Savings (id=1, is_default=1), Cash (id=2), Credit Card (id=3)
        accounts = self.fin_service.get_accounts(profile_id=1)
        self.assertGreaterEqual(len(accounts), 3)

        # Primary account is clearly identified
        primary_accounts = [a for a in accounts if a['is_primary']]
        self.assertEqual(len(primary_accounts), 1)
        self.assertEqual(primary_accounts[0]['name'], 'Main Savings Bank')

        # Get initial totals for Account 1 and Account 2
        init_acc1 = self.fin_service.get_ledger_totals(profile_id=1, account_id=1)
        init_acc2 = self.fin_service.get_ledger_totals(profile_id=1, account_id=2)

        # Add income to Account 1 (Savings)
        self.fin_service.add_transaction(
            profile_id=1,
            date='2026-11-01',
            description='Savings Deposit',
            category_name_or_id='Salary',
            tx_type='income',
            amount_rupees=10000,
            account_id=1
        )

        # Add expense to Account 2 (Cash)
        self.fin_service.add_transaction(
            profile_id=1,
            date='2026-11-02',
            description='Cash Grocery',
            category_name_or_id='Food & Dining',
            tx_type='expense',
            amount_rupees=1500,
            account_id=2
        )

        # Totals for Account 1 must have increased income by 10,000, but expenses unchanged
        acc1_totals = self.fin_service.get_ledger_totals(profile_id=1, account_id=1)
        self.assertEqual(acc1_totals['income'], init_acc1['income'] + 10000)
        self.assertEqual(acc1_totals['expenses'], init_acc1['expenses'])

        # Totals for Account 2 must have increased expenses by 1,500, but income unchanged
        acc2_totals = self.fin_service.get_ledger_totals(profile_id=1, account_id=2)
        self.assertEqual(acc2_totals['expenses'], init_acc2['expenses'] + 1500)
        self.assertEqual(acc2_totals['income'], init_acc2['income'])

    def test_account_wise_health_score_and_category_spending(self):
        """Verify Financial Health Score and category charts are account-specific."""
        # Account 1 health score
        acc1_health = self.fin_service.calculate_health_score(profile_id=1, account_id=1)
        self.assertIn('score', acc1_health)
        self.assertTrue(0 <= acc1_health['score'] <= 100)

        # Create a new empty account
        new_acc_id = self.fin_service.add_account(
            profile_id=1,
            name='Fresh Investment Account',
            account_type='investment',
            initial_balance=5000
        )
        # Empty account has 0 transactions, score must be 0 and status 'Getting Started'
        empty_health = self.fin_service.calculate_health_score(profile_id=1, account_id=new_acc_id)
        self.assertEqual(empty_health['score'], 0)
        self.assertEqual(empty_health['status'], 'Getting Started')

        # Category spending scoped to account
        self.fin_service.add_transaction(
            profile_id=1,
            date='2026-11-03',
            description='Fuel from Cash',
            category_name_or_id='Transport',
            tx_type='expense',
            amount_rupees=800,
            account_id=2
        )
        cat_spending_acc2 = self.fin_service.get_category_spending(profile_id=1, account_id=2)
        cat_names = [c['name'] for c in cat_spending_acc2]
        self.assertIn('Transport', cat_names)

    def test_category_budget_limits_crud_and_calculations(self):
        """Test category budget creation, updating, deletion, and remaining calculation."""
        current_month = datetime.date.today().strftime('%Y-%m')

        # 1. Create budget limit
        self.fin_service.set_budget(
            profile_id=1,
            category_name_or_id='Entertainment',
            monthly_limit_rupees=3000,
            month_year=current_month
        )

        # 2. Verify budget overview returns limit, spent, remaining, and pct
        budgets = self.fin_service.get_budget_overview(profile_id=1, month_year=current_month)
        ent_budget = next((b for b in budgets if b['name'] == 'Entertainment'), None)
        self.assertIsNotNone(ent_budget)
        self.assertEqual(ent_budget['limit'], 3000)
        self.assertEqual(ent_budget['spent'], 0)
        self.assertEqual(ent_budget['remaining'], 3000)
        self.assertEqual(ent_budget['pct'], 0)

        # 3. Add expense to Entertainment category
        self.fin_service.add_transaction(
            profile_id=1,
            date=datetime.date.today().strftime('%Y-%m-%d'),
            description='Movie Tickets',
            category_name_or_id='Entertainment',
            tx_type='expense',
            amount_rupees=1200,
            account_id=1
        )

        budgets_after = self.fin_service.get_budget_overview(profile_id=1, month_year=current_month)
        ent_after = next((b for b in budgets_after if b['name'] == 'Entertainment'), None)
        self.assertEqual(ent_after['spent'], 1200)
        self.assertEqual(ent_after['remaining'], 1800)
        self.assertEqual(ent_after['pct'], 40)

        # 4. Delete budget limit
        self.fin_service.delete_budget(profile_id=1, category_id=ent_after['category_id'], month_year=current_month)
        budgets_final = self.fin_service.get_budget_overview(profile_id=1, month_year=current_month)
        ent_final = next((b for b in budgets_final if b['name'] == 'Entertainment'), None)
        self.assertIsNone(ent_final)

    def test_dynamic_spending_insights(self):
        """Test dynamic spending insights generate without dummy or hardcoded text."""
        insight = self.fin_service.generate_spending_insights(profile_id=1)
        self.assertIsInstance(insight, str)
        self.assertGreater(len(insight), 10)
        # Must not contain dummy strings
        self.assertNotIn('Shopping increased 18% compared with last month. Food spending remains within expected parameters.', insight)

    def test_real_time_financial_alerts(self):
        """Test real-time financial alert generation from actual data."""
        current_month = datetime.date.today().strftime('%Y-%m')

        # Set a small budget of 500 for Shopping
        self.fin_service.set_budget(
            profile_id=1,
            category_name_or_id='Shopping',
            monthly_limit_rupees=500,
            month_year=current_month
        )

        # Log expense of 1000 to trigger budget exceeded danger alert
        self.fin_service.add_transaction(
            profile_id=1,
            date=datetime.date.today().strftime('%Y-%m-%d'),
            description='Excessive Shopping',
            category_name_or_id='Shopping',
            tx_type='expense',
            amount_rupees=1000,
            account_id=1
        )

        alerts = self.fin_service.get_financial_alerts(profile_id=1)
        danger_alerts = [a for a in alerts if a['type'] == 'danger']
        self.assertTrue(any('Budget Exceeded' in a['title'] for a in danger_alerts))

    def test_live_system_diagnostics(self):
        """Test live system diagnostics monitoring calculations, references, and SQLite WAL."""
        diagnostics = self.fin_service.run_system_diagnostics(profile_id=1)
        self.assertIn('status', diagnostics)
        self.assertIn('score', diagnostics)
        self.assertIn('checks', diagnostics)
        self.assertEqual(diagnostics['total_checks'], 5)
        # All 5 standard checks must pass on a healthy database
        self.assertEqual(diagnostics['status'], 'healthy')
        self.assertEqual(diagnostics['score'], 100)

    def test_api_dashboard_account_wise_endpoints(self):
        """Test /api/dashboard returns account summaries and accepts ?account_id= parameter."""
        res = self.client.get('/api/dashboard?account_id=1')
        self.assertEqual(res.status_code, 200)
        data = res.get_json()

        self.assertIn('selected_account_id', data)
        self.assertIn('primary_account_id', data)
        self.assertIn('account_summaries', data)
        self.assertIn('spending_insight', data)
        self.assertIn('diagnostics', data)
        self.assertIn('alerts', data)

        # Verify account summaries format
        summaries = data['account_summaries']
        self.assertGreaterEqual(len(summaries), 3)
        for s in summaries:
            self.assertIn('id', s)
            self.assertIn('name', s)
            self.assertIn('income', s)
            self.assertIn('expenses', s)
            self.assertIn('current_balance', s)
            self.assertIn('is_primary', s)
            self.assertIn('health_score', s)

        # Test GET /api/diagnostics
        diag_res = self.client.get('/api/diagnostics')
        self.assertEqual(diag_res.status_code, 200)
        self.assertIn('diagnostics', diag_res.get_json())

        # Test GET /api/accounts/summary
        acc_res = self.client.get('/api/accounts/summary')
        self.assertEqual(acc_res.status_code, 200)
        self.assertIn('account_summaries', acc_res.get_json())

    def test_api_dashboard_extended_widgets_and_all_scope(self):
        """Test /api/dashboard provides cashflow_trend, recent_transactions, goals, portfolio_summary, and ALL scope."""
        res_single = self.client.get('/api/dashboard?account_id=1')
        self.assertEqual(res_single.status_code, 200)
        data = res_single.get_json()

        self.assertIn('recent_transactions', data)
        self.assertIsInstance(data['recent_transactions'], list)
        self.assertLessEqual(len(data['recent_transactions']), 6)
        self.assertIn('cashflow_trend', data)
        self.assertEqual(len(data['cashflow_trend']), 6)
        self.assertIn('goals', data)
        self.assertIn('portfolio_summary', data)
        self.assertIn('net_worth', data['portfolio_summary'])

        # Test consolidated ALL scope
        res_all = self.client.get('/api/dashboard?account_id=ALL')
        self.assertEqual(res_all.status_code, 200)
        all_data = res_all.get_json()
        self.assertEqual(all_data['selected_account_id'], 'ALL')
        self.assertGreaterEqual(len(all_data['recent_transactions']), len(data['recent_transactions']))

        # Test index page renders modular dashboard sections
        page = self.client.get('/')
        self.assertEqual(page.status_code, 200)
        self.assertIn(b'Cashflow Overview', page.data)
        self.assertIn(b'Recent Transactions', page.data)
        self.assertIn(b'dashboard.js', page.data)

    def test_api_dashboard_spending_breakdown_and_ui_updates(self):
        """Test spending_breakdown API fields and targeted Dashboard UI updates."""
        self.fin_service.add_transaction(
            profile_id=1,
            date='2026-12-10',
            description='Monthly Rent',
            category_name_or_id='Housing',
            tx_type='expense',
            type_tag='necessary',
            amount_rupees=15000,
            account_id=1
        )
        self.fin_service.add_transaction(
            profile_id=1,
            date='2026-12-12',
            description='Weekend Movie',
            category_name_or_id='Entertainment',
            tx_type='expense',
            type_tag='optional',
            amount_rupees=800,
            account_id=1
        )

        # Service-level filtering & tx_count
        all_cats = self.fin_service.get_category_spending(profile_id=1, account_id=1)
        self.assertTrue(all('tx_count' in c and c['tx_count'] >= 1 for c in all_cats))

        needs_cats = self.fin_service.get_category_spending(profile_id=1, account_id=1, type_tag='necessary')
        self.assertIn('Housing', [c['name'] for c in needs_cats])
        self.assertNotIn('Entertainment', [c['name'] for c in needs_cats])

        wants_cats = self.fin_service.get_category_spending(profile_id=1, account_id=1, type_tag='optional')
        self.assertIn('Entertainment', [c['name'] for c in wants_cats])

        # API payload check
        res = self.client.get('/api/dashboard?account_id=1')
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertIn('spending_breakdown', data)
        sb = data['spending_breakdown']
        for key in ('all', 'necessary', 'optional', 'total_all', 'total_necessary', 'total_optional', 'needs_share_pct'):
            self.assertIn(key, sb)
        self.assertGreaterEqual(sb['total_necessary'], 15000)
        self.assertGreaterEqual(sb['total_optional'], 800)
        self.assertIn('mom_previous', data)
        self.assertIn('monthly_series_12m', data)
        self.assertEqual(len(data['monthly_series_12m']), 12)
        for key in ('month_year', 'short', 'full', 'income', 'expenses', 'net', 'necessary', 'optional', 'net_worth'):
            self.assertIn(key, data['monthly_series_12m'][-1])

        # Template assertions: full example Dashboard UI + redesigned breakdown + greeting + eye toggle
        page = self.client.get('/')
        self.assertEqual(page.status_code, 200)
        html = page.data.decode('utf-8')
        self.assertIn('dashboard.css', html)
        self.assertIn('id="mt-account-segmented"', html)
        self.assertIn('id="mt-line-chart-svg"', html)
        self.assertIn('id="mt-chart-mode-seg"', html)
        self.assertIn('id="mt-chart-range-seg"', html)
        self.assertIn('id="mt-spark-balance"', html)
        self.assertIn('id="mt-tx-search"', html)
        self.assertIn('id="breakdown-filter-tabs"', html)
        self.assertIn('id="breakdown-alloc-bar"', html)
        self.assertIn('id="breakdown-category-list"', html)
        self.assertNotIn('id="dash-spending-chart"', html)
        self.assertIn('id="user-greeting-heading"', html)
        self.assertIn('id="user-greeting-date"', html)
        self.assertIn('id="user-greeting-heading-mobile"', html)
        self.assertIn('id="user-greeting-date-mobile"', html)
        self.assertIn('id="dash-privacy-toggle-desktop"', html)
        self.assertIn('id="dash-privacy-toggle-mobile"', html)

        # Quick Actions (Add Income / Add Expense / Transfer) AND Report / Export removed from Dashboard view only
        dash_start = html.index('id="view-dashboard"')
        dash_end = html.index('id="view-money"')
        dash_html = html[dash_start:dash_end]
        self.assertNotIn('<span>Add Income</span>', dash_html)
        self.assertNotIn('<span>Add Expense</span>', dash_html)
        self.assertNotIn('<span>Transfer</span>', dash_html)
        self.assertNotIn('<span>Report</span>', dash_html)
        self.assertNotIn('<span>Export</span>', dash_html)
        # Underlying actions remain present in Money & Transactions / Settings views
        money_html = html[dash_end:]
        self.assertIn('<span>Add Income</span>', money_html)
        self.assertIn('<span>Add Expense</span>', money_html)
        self.assertIn('<span>Transfer</span>', money_html)

        # Ensure .mt-dash .hidden overrides scoped display rules (prevents empty-state overlap with graph)
        with self.client.get('/static/css/dashboard.css') as css_res:
            self.assertEqual(css_res.status_code, 200)
            self.assertIn(b'.mt-dash .hidden', css_res.data)
            self.assertIn(b'display: none !important', css_res.data)

    def test_goals_and_dashboard_handle_negative_wallet_without_500(self):
        """Regression: negative dedicated wallet balance must not raise IntegrityError in get_goals/dashboard."""
        gid = self.fin_service.add_goal(
            profile_id=1,
            name='Emergency Test Wallet',
            target_rupees=10000,
            current_rupees=1000,
            target_date='2027-06-30',
            account_id=1
        )
        goals = self.fin_service.get_goals(profile_id=1)
        goal = next(g for g in goals if str(g['id']) == str(gid))
        wallet_id = goal['wallet_account_id']
        self.assertIsNotNone(wallet_id)

        # Force wallet balance negative via an expense exceeding wallet funds
        self.fin_service.add_transaction(
            profile_id=1,
            date='2026-12-20',
            description='Overdraw Wallet Test',
            category_name_or_id='Shopping',
            tx_type='expense',
            amount_rupees=2500,
            account_id=wallet_id
        )

        # Neither /api/goals nor /api/dashboard should return 500
        g_res = self.client.get('/api/goals')
        self.assertEqual(g_res.status_code, 200)
        g_data = g_res.get_json()
        refreshed = next(g for g in g_data['goals'] if str(g['id']) == str(gid))
        self.assertGreaterEqual(refreshed['current_amount_paise'], 0)

        d_res = self.client.get('/api/dashboard?account_id=ALL')
        self.assertEqual(d_res.status_code, 200)
        self.assertIn('goals', d_res.get_json())

if __name__ == '__main__':
    unittest.main()
