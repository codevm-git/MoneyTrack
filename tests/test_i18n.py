import json
import os
import re
import tempfile
import time
import unittest

from app import create_app
from app.services import i18n_service


class TestI18nSystem(unittest.TestCase):
    def setUp(self):
        self.db_fd, self.db_path = tempfile.mkstemp(suffix='.db')
        os.close(self.db_fd)
        os.environ['MONEYTRACK_TESTING'] = '1'
        i18n_service.clear_cache()
        self.app = create_app(db_path=self.db_path)
        self.client = self.app.test_client()

    def tearDown(self):
        i18n_service.clear_cache()
        if os.path.exists(self.db_path):
            os.remove(self.db_path)

    def test_all_translation_files_valid_utf8_no_duplicates_and_complete(self):
        trans_dir = os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
            'app',
            'translations',
        )
        expected = {'en', 'kn', 'hi', 'te', 'ta', 'ml'}

        def no_dup_pairs(pairs):
            d = {}
            for k, v in pairs:
                if k in d:
                    raise AssertionError(f'Duplicate key {k}')
                d[k] = v
            return d

        loaded = {}
        for code in expected:
            path = os.path.join(trans_dir, f'{code}.json')
            self.assertTrue(os.path.isfile(path), f'Missing {path}')
            with open(path, 'r', encoding='utf-8') as f:
                loaded[code] = json.load(f, object_pairs_hook=no_dup_pairs)

        en_keys = set(loaded['en'].keys())
        self.assertGreater(len(en_keys), 100)
        for code, d in loaded.items():
            self.assertEqual(set(d.keys()), en_keys, f'Key mismatch in {code}.json')
            self.assertFalse(
                [key for key, value in d.items() if not isinstance(value, str) or not value.strip()],
                f'Blank translation in {code}.json',
            )

        audit = i18n_service.audit_translation_catalogs()
        for code, result in audit.items():
            self.assertEqual(result['missing'], [], f'Missing {code} keys')
            self.assertEqual(result['extra'], [], f'Unexpected {code} keys')
            self.assertEqual(result['blank'], [], f'Blank {code} values')

    def test_application_translation_calls_reference_catalog_keys(self):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        english = i18n_service.get_language_translations('en')
        source_files = (
            'static/js/app.js',
            'static/js/dashboard.js',
            'static/js/scenario_planner.js',
            'static/js/calendar.js',
            'static/js/analytics.js',
            'static/js/calculators.js',
        )
        referenced = set()
        for rel_path in source_files:
            with open(os.path.join(root, rel_path), 'r', encoding='utf-8') as f:
                source = f.read()
            referenced.update(
                key for key in re.findall(
                    r"\b(?:tr|t)\(\s*['\"]([^'\"]+)['\"]", source
                )
                if not key.endswith('.')
            )

        template_keys = set()
        for base, _, files in os.walk(os.path.join(root, 'templates')):
            for name in files:
                if not name.endswith('.html'):
                    continue
                with open(os.path.join(base, name), 'r', encoding='utf-8') as f:
                    template_keys.update(
                        re.findall(
                            r'data-i18n(?:-[a-z]+)?=["\']([^"\']+)', f.read()
                        )
                    )

        missing = sorted((referenced | template_keys) - set(english))
        self.assertEqual(missing, [], f'Application references missing keys: {missing}')

        required_localized = (
            'kpi.card_balance_due',
            'planner.next',
            'planner.done',
            'planner.add_version_title',
            'scenario.house.name',
            'planner.save_scenario',
            'cal.mon',
            'cal.add_modal_title',
            'cal.undo',
            'cal.mark_done_toast',
            'analytics.net_cashflow',
            'analytics.loading',
            'aff.analysis_title',
            'aff.purchase_amount',
            'sim.actual_baseline',
            'sim.type_expense_inc',
            'goals.deposit_amount',
            'goals.withdraw_sub',
            'modals.confirm_perm_delete',
            'modals.do_not_close',
            'accounts.type_credit',
            'budgets.active_title',
            'report.account_holder',
        )
        for code in ('kn', 'hi', 'te', 'ta', 'ml'):
            locale = i18n_service.get_language_translations(code)
            for key in required_localized:
                self.assertNotEqual(
                    locale[key],
                    english[key],
                    f'{code} still uses English for {key}',
                )

    def test_lazy_loading_and_in_memory_cache_reuse(self):
        i18n_service.clear_cache()
        self.assertEqual(i18n_service.get_cache_stats()['cached_languages'], [])

        en_dict = i18n_service.get_translations('en')
        self.assertEqual(i18n_service.get_cache_stats()['cached_languages'], ['en'])
        self.assertIs(i18n_service.get_translations('en'), en_dict)

        kn_dict = i18n_service.get_translations('kn')
        self.assertEqual(set(i18n_service.get_cache_stats()['cached_languages']), {'en', 'kn'})
        self.assertIs(i18n_service.get_translations('kn'), kn_dict)
        self.assertNotEqual(kn_dict['nav.dashboard'], en_dict['nav.dashboard'])

    def test_fallback_for_invalid_language_and_missing_key(self):
        fallback_dict = i18n_service.get_translations('xx_INVALID')
        self.assertEqual(fallback_dict, i18n_service.get_translations('en'))
        self.assertEqual(i18n_service.translate('nonexistent.key', 'kn', 'Fallback'), 'Fallback')

    def test_api_i18n_endpoint_and_cache_headers(self):
        for code in ('en', 'kn', 'hi', 'te', 'ta', 'ml'):
            res = self.client.get(f'/api/i18n/{code}')
            self.assertEqual(res.status_code, 200)
            self.assertIn('max-age', res.headers.get('Cache-Control', ''))
            payload = res.get_json()
            self.assertEqual(payload['language'], code)
            self.assertIn('nav.dashboard', payload['translations'])

        bad = self.client.get('/api/i18n/unknown_lang')
        self.assertEqual(bad.status_code, 200)
        self.assertEqual(bad.get_json()['language'], 'en')

    def test_profile_language_persistence_and_isolation(self):
        # Register user 1 with Kannada
        r1 = self.client.post('/api/auth/register', json={
            'username': 'kannada_user',
            'password': 'secret123',
            'currency': '₹',
            'language': 'kn',
        })
        self.assertEqual(r1.status_code, 201)
        u1 = r1.get_json()['user']
        self.assertEqual(u1['language'], 'kn')

        # Register user 2 with default (English)
        r2 = self.client.post('/api/auth/register', json={
            'username': 'english_user',
            'password': 'secret123',
            'currency': '₹',
        })
        self.assertEqual(r2.status_code, 201)
        u2 = r2.get_json()['user']
        self.assertEqual(u2['language'], 'en')

        # Update user 2 language to Hindi via settings endpoint
        upd = self.client.post(
            '/api/settings/profile',
            headers={'X-Profile-ID': str(u2['id'])},
            json={'language': 'hi'},
        )
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.get_json()['user']['language'], 'hi')

        # Logout and re-login as user 1 -> still Kannada
        self.client.post('/api/auth/logout')
        login1 = self.client.post('/api/auth/login', json={
            'username': 'kannada_user',
            'password': 'secret123',
        })
        self.assertEqual(login1.status_code, 200)
        self.assertEqual(login1.get_json()['user']['language'], 'kn')

    def test_financial_data_not_translated_on_language_switch(self):
        reg = self.client.post('/api/auth/register', json={
            'username': 'finance_guard',
            'password': 'secret123',
            'currency': '₹',
            'language': 'en',
        })
        pid = reg.get_json()['profile_id']
        headers = {'X-Profile-ID': str(pid)}

        # Verify new profile starts with 0 accounts, then create one before adding transactions
        self.assertEqual(self.client.get('/api/accounts', headers=headers).get_json()['accounts'], [])
        acc_res = self.client.post('/api/accounts', headers=headers, json={
            'name': 'My Wallet',
            'account_type': 'cash',
            'initial_balance': 1000,
            'is_default': True,
        })
        self.assertEqual(acc_res.status_code, 201)

        # Add a transaction with user-entered description
        tx_res = self.client.post('/api/transactions', headers=headers, json={
            'date': '2026-01-15',
            'description': 'Fresh Farm Groceries',
            'category': 'Food & Dining',
            'type': 'expense',
            'type_tag': 'necessary',
            'amount': 450,
        })
        self.assertIn(tx_res.status_code, (200, 201))

        # Switch language to Tamil
        self.client.post('/api/settings/profile', headers=headers, json={'language': 'ta'})

        # Verify transaction description and amount remain untouched
        txs = self.client.get('/api/transactions', headers=headers).get_json()['transactions']
        self.assertEqual(len(txs), 1)
        self.assertEqual(txs[0]['description'], 'Fresh Farm Groceries')
        self.assertEqual(txs[0]['amount'], 450)

    def test_initial_render_and_dictionary_performance(self):
        # Warm up Jinja2 template compilation before measuring render latency
        self.client.get('/')

        # Measure English vs Kannada index render time
        t0 = time.perf_counter()
        res_en = self.client.get('/')
        en_ms = (time.perf_counter() - t0) * 1000.0
        self.assertEqual(res_en.status_code, 200)
        self.assertNotIn(b'window.__MT_INITIAL_I18N__', res_en.data)

        self.client.post('/api/settings/profile', json={'language': 'kn'})
        t1 = time.perf_counter()
        res_kn = self.client.get('/')
        kn_ms = (time.perf_counter() - t1) * 1000.0
        self.assertEqual(res_kn.status_code, 200)
        self.assertIn(b'window.__MT_INITIAL_I18N__', res_kn.data)

        # Both renders should be fast (< 250ms in test client)
        self.assertLess(en_ms, 250.0)
        self.assertLess(kn_ms, 250.0)

    def test_report_monthly_renders_selected_language(self):
        self.client.post('/api/settings/profile', json={'language': 'kn'})
        res = self.client.get('/report/monthly')
        self.assertEqual(res.status_code, 200)
        html = res.data.decode('utf-8')
        self.assertIn('<html lang="kn-IN">', html)
        kn_title = i18n_service.translate('report.title', 'kn')
        self.assertIn(kn_title, html)

    def test_required_module_key_prefixes_present_in_all_languages(self):
        required_prefixes = (
            'app.', 'auth.', 'nav.', 'kpi.', 'dashboard.', 'tx.',
            'accounts.', 'goals.', 'budgets.', 'sim.', 'aff.', 'cal.',
            'analytics.', 'tools.', 'planner.', 'settings.', 'modals.',
            'report.', 'toast.', 'account_type.', 'category.', 'month.short.',
        )
        for code in ('en', 'kn', 'hi', 'te', 'ta', 'ml'):
            d = i18n_service.get_translations(code)
            for prefix in required_prefixes:
                self.assertTrue(
                    any(k.startswith(prefix) for k in d.keys()),
                    f'Missing prefix {prefix} in {code}',
                )

    def test_invalid_json_handling_falls_back_to_english(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            orig_dir = i18n_service._TRANSLATIONS_DIR
            try:
                i18n_service._TRANSLATIONS_DIR = tmpdir
                with open(os.path.join(tmpdir, 'en.json'), 'w', encoding='utf-8') as f:
                    json.dump({'hello': 'Hello'}, f)
                with open(os.path.join(tmpdir, 'kn.json'), 'w', encoding='utf-8') as f:
                    f.write('{broken json')
                i18n_service.clear_cache()
                res = i18n_service.get_translations('kn')
                self.assertEqual(res['hello'], 'Hello')
            finally:
                i18n_service._TRANSLATIONS_DIR = orig_dir
                i18n_service.clear_cache()

    def test_numerical_and_date_localization_all_six_locales(self):
        expected_zero = {'en': '0', 'kn': '೦', 'hi': '०', 'te': '౦', 'ta': '௦', 'ml': '൦'}
        for code, zero_ch in expected_zero.items():
            self.assertEqual(i18n_service.get_locale(code), f'{code}-IN')
            num_pos = i18n_service.format_number(123456, code)
            num_neg = i18n_service.format_number(-1234.5, code, decimals=2)
            self.assertTrue(num_neg.startswith('-'))
            self.assertIn(',', num_pos)
            self.assertIn(zero_ch, i18n_service.format_number(10, code))
            dt_str = i18n_service.format_date('2027-01-01', code)
            self.assertTrue(len(dt_str) > 0)

    def test_predefined_account_types_and_categories_and_user_content_preserved(self):
        # Predefined entities translate
        self.assertNotEqual(i18n_service.translate_account_type('savings', 'kn'), 'Savings Bank')
        self.assertNotEqual(i18n_service.translate_account_type('credit_card', 'hi'), 'Credit Card')
        self.assertNotEqual(i18n_service.translate_category('Food & Dining', 'kn'), 'Food & Dining')
        self.assertNotEqual(i18n_service.translate_account_name('Main Savings Bank', 'kn'), 'Main Savings Bank')
        self.assertNotEqual(i18n_service.translate_account_name('Cash in Hand', 'hi'), 'Cash in Hand')
        # Custom user entities stay untouched
        self.assertEqual(i18n_service.translate_category('My Custom Hobby', 'kn'), 'My Custom Hobby')
        self.assertEqual(i18n_service.translate_account_name('My Personal Savings', 'kn'), 'My Personal Savings')

        # Dynamic template substitution
        msg = i18n_service.translate('dashboard.top_category', 'kn', vars_map={'category': 'ಇತರೆ', 'pct': '64.8'})
        self.assertIn('64.8', msg)
        self.assertIn('ಇತರೆ', msg)

        # User-created account name stays unchanged across language switches
        reg = self.client.post('/api/auth/register', json={
            'username': 'custom_name_guard',
            'password': 'secret123',
            'currency': '₹',
            'language': 'en',
        })
        pid = reg.get_json()['profile_id']
        headers = {'X-Profile-ID': str(pid)}
        self.client.post('/api/accounts', headers=headers, json={
            'name': 'My Personal Savings',
            'account_type': 'savings',
            'initial_balance': 5000,
        })
        for lang in ('kn', 'hi', 'te', 'ta', 'ml'):
            self.client.post('/api/settings/profile', headers=headers, json={'language': lang})
            accs = self.client.get('/api/accounts', headers=headers).get_json()['accounts']
            names = [a['name'] for a in accs]
            self.assertIn('My Personal Savings', names)

    def test_js_i18n_initialization_and_navigation(self):
        res_en = self.client.get('/')
        html_en = res_en.data.decode('utf-8')
        self.assertIn('window.__MT_INITIAL_LANG__ = "en"', html_en)
        self.assertIn('/static/js/i18n.js', html_en)

        self.client.post('/api/settings/profile', json={'language': 'hi'})
        res_hi = self.client.get('/')
        html_hi = res_hi.data.decode('utf-8')
        self.assertIn('window.__MT_INITIAL_LANG__ = "hi"', html_hi)
        self.assertIn('window.__MT_INITIAL_I18N__', html_hi)

    def test_financial_planner_tags_and_keys_in_all_six_languages(self):
        res = self.client.get('/')
        html = res.data.decode('utf-8')
        required_planner_attrs = [
            'data-i18n="planner.scenarios"',
            'data-i18n="planner.customize_goal"',
            'data-i18n="planner.analysis"',
            'data-i18n="planner.what_if_compare"',
            'data-i18n="planner.saved_plans_tab"',
            'data-i18n="planner.assumptions"',
            'data-i18n="planner.goal_timeline"',
            'data-i18n="planner.feasibility"',
            'data-i18n="planner.recommendations"',
            'data-i18n="sim.params"',
            'data-i18n="sim.run_sim"',
            'data-i18n="aff.evaluator"',
            'data-i18n="aff.evaluate_btn"',
        ]
        for attr in required_planner_attrs:
            self.assertIn(attr, html)

        for code in ('en', 'kn', 'hi', 'te', 'ta', 'ml'):
            d = i18n_service.get_translations(code)
            for key in (
                'planner.scenarios',
                'planner.customize_goal',
                'planner.feas_comfortable',
                'sim.run_sim',
                'aff.verdict_can',
            ):
                self.assertIn(key, d)
                if code != 'en':
                    self.assertNotEqual(d[key], i18n_service.get_translations('en')[key])

    def test_backend_notifications_and_scenario_keys_localized(self):
        # Register user with Kannada and add a low-balance / budget alert
        reg = self.client.post('/api/auth/register', json={
            'username': 'alert_kn_user',
            'password': 'secret123',
            'currency': '₹',
            'language': 'kn',
        })
        pid = reg.get_json()['profile_id']
        headers = {'X-Profile-ID': str(pid)}
        self.client.post('/api/accounts', headers=headers, json={
            'name': 'Alert Test Bank',
            'account_type': 'savings',
            'initial_balance': 5000,
            'is_default': True,
        })
        self.client.post('/api/budgets', headers=headers, json={
            'category': 'Food & Dining',
            'limit': 500,
        })
        self.client.post('/api/transactions', headers=headers, json={
            'date': '2027-01-01',
            'description': 'Dinner Out',
            'category': 'Food & Dining',
            'type': 'expense',
            'type_tag': 'necessary',
            'amount': 800,
        })
        dash = self.client.get('/api/dashboard', headers=headers).get_json()
        alerts = dash.get('alerts', [])
        self.assertTrue(len(alerts) > 0)
        budget_alert = next((a for a in alerts if a['id'].startswith('budget_exceeded_')), None)
        self.assertIsNotNone(budget_alert)
        self.assertIn('i18n', budget_alert)
        self.assertNotIn('Budget Exceeded:', budget_alert['title'])

        # Verify all 10 scenario template keys exist in all 6 languages
        for code in ('en', 'kn', 'hi', 'te', 'ta', 'ml'):
            d = i18n_service.get_translations(code)
            for slug in ('marriage', 'house', 'car', 'education', 'trip', 'business', 'renovation', 'medical', 'electronics', 'custom'):
                self.assertIn(f'scenario.{slug}.name', d)
                self.assertIn(f'scenario.{slug}.desc', d)
                if code != 'en':
                    self.assertNotEqual(d[f'scenario.{slug}.name'], i18n_service.get_translations('en')[f'scenario.{slug}.name'])


if __name__ == '__main__':
    unittest.main()
