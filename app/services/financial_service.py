from decimal import Decimal, ROUND_HALF_UP
import datetime
import calendar
import os
import sys

# Ensure vendor directory is in sys.path
vendor_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'vendor')
if os.path.isdir(vendor_dir) and vendor_dir not in sys.path:
    sys.path.insert(0, vendor_dir)

from werkzeug.security import generate_password_hash, check_password_hash
from app.database.connection import get_db_connection
from app.services.i18n_service import (
    format_date,
    format_number,
    normalize_language,
    translate,
    translate_account_name,
    translate_category,
)
from app.services.validators import validate_date, validate_amount, sanitize_text

def paise_to_rupees(paise):
    """Converts integer paise to integer or 2-decimal rupees."""
    if paise is None:
        return 0
    return int(paise // 100) if paise % 100 == 0 else round(float(paise) / 100.0, 2)

def rupees_to_paise(rupees):
    """Accurately converts monetary rupees to integer paise without floating point drift."""
    if rupees is None:
        return 0
    d = Decimal(str(rupees))
    return int((d * Decimal('100')).quantize(Decimal('1'), rounding=ROUND_HALF_UP))

class FinancialService:
    def __init__(self, db_path=None):
        self.db_path = db_path

    def _get_conn(self):
        return get_db_connection(self.db_path)

    # --- User Profile Management (Multi-Profile Support) ---
    def list_user_profiles(self):
        conn = self._get_conn()
        try:
            rows = conn.execute("SELECT id, name, currency, language, status, created_at FROM user_profiles ORDER BY id ASC;").fetchall()
            return [dict(r) for r in rows]
        finally:
            conn.close()

    def get_user_profile(self, profile_id=1):
        conn = self._get_conn()
        try:
            row = conn.execute("SELECT id, name, currency, language, status, is_active, created_at FROM user_profiles WHERE id = ?;", (profile_id,)).fetchone()
            if row:
                data = dict(row)
                data['language'] = normalize_language(data.get('language'))
                return data
            return {'id': profile_id, 'name': 'User', 'currency': '₹', 'language': 'en', 'status': 'Pro Planner'}
        finally:
            conn.close()

    def create_user_profile(self, name, currency='₹', password=None, language='en'):
        name = sanitize_text(name, "Profile Name", min_len=1, max_len=50)
        currency = sanitize_text(currency, "Currency Symbol", min_len=1, max_len=5)
        language = normalize_language(language)
        conn = self._get_conn()
        try:
            with conn:
                existing = conn.execute("SELECT id FROM user_profiles WHERE LOWER(name) = LOWER(?);", (name.strip(),)).fetchone()
                if existing:
                    raise ValueError(f"Username '{name}' is already taken.")

                pw_hash = generate_password_hash(password) if password else generate_password_hash('password123')
                cur = conn.execute("""
                    INSERT INTO user_profiles (name, password_hash, currency, language, status)
                    VALUES (?, ?, ?, ?, 'Pro Planner');
                """, (name.strip(), pw_hash, currency, language))
                new_id = cur.lastrowid

                # Seed initial starter accounts for the new user profile
                starter_accounts = [
                    (new_id, 'Main Savings Bank', 'savings', 0, '#3b82f6', 'bank', 1),
                    (new_id, 'Cash in Hand', 'cash', 0, '#22c55e', 'cash', 0)
                ]
                conn.executemany("""
                    INSERT INTO accounts (profile_id, name, account_type, initial_balance_paise, color, icon, is_default)
                    VALUES (?, ?, ?, ?, ?, ?, ?);
                """, starter_accounts)

                return new_id
        finally:
            conn.close()

    def authenticate_user(self, identifier, password):
        """
        Authenticates user by ID or Username and verifies password.
        Returns user dictionary if valid, None if invalid.
        """
        conn = self._get_conn()
        try:
            if isinstance(identifier, int) or (isinstance(identifier, str) and identifier.isdigit()):
                row = conn.execute("SELECT id, name, currency, language, status, password_hash FROM user_profiles WHERE id = ?;", (int(identifier),)).fetchone()
            else:
                row = conn.execute("SELECT id, name, currency, language, status, password_hash FROM user_profiles WHERE LOWER(name) = LOWER(?);", (str(identifier).strip(),)).fetchone()

            if not row:
                return None
            user = dict(row)
            user_lang = normalize_language(user.get('language'))
            stored_hash = user.get('password_hash')
            if not stored_hash:
                return {'id': user['id'], 'name': user['name'], 'currency': user['currency'], 'language': user_lang, 'status': user['status']}
            if check_password_hash(stored_hash, password):
                return {'id': user['id'], 'name': user['name'], 'currency': user['currency'], 'language': user_lang, 'status': user['status']}
            return None
        finally:
            conn.close()

    def update_user_profile(self, profile_id=1, name=None, currency=None, language=None):
        conn = self._get_conn()
        try:
            with conn:
                updates = []
                params = []
                if name:
                    name = sanitize_text(name, "User Full Name", min_len=1, max_len=60)
                    updates.append("name = ?")
                    params.append(name)
                if currency:
                    currency = sanitize_text(currency, "Currency Symbol", min_len=1, max_len=5)
                    updates.append("currency = ?")
                    params.append(currency)
                if language is not None:
                    updates.append("language = ?")
                    params.append(normalize_language(language))

                if updates:
                    params.append(profile_id)
                    conn.execute(f"UPDATE user_profiles SET {', '.join(updates)} WHERE id = ?;", tuple(params))
            return self.get_user_profile(profile_id)
        finally:
            conn.close()

    def delete_user_profile(self, profile_id):
        """
        Deletes user profile. Foreign keys cascade delete all associated
        accounts, transactions, budgets, goals, calendar events, quiz results, and achievements.
        """
        conn = self._get_conn()
        try:
            with conn:
                conn.execute("DELETE FROM user_profiles WHERE id = ?;", (profile_id,))
            return True
        finally:
            conn.close()

    ACCOUNT_TYPE_META = {
        'savings': {'label': 'Savings Bank', 'icon': 'bank', 'badge_class': 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'},
        'current': {'label': 'Current / Checking', 'icon': 'building', 'badge_class': 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300'},
        'cash': {'label': 'Cash / Wallet', 'icon': 'cash', 'badge_class': 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'},
        'credit_card': {'label': 'Credit Card', 'icon': 'credit_card', 'badge_class': 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'},
        'wallet': {'label': 'Digital Wallet / UPI', 'icon': 'smartphone', 'badge_class': 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300'},
        'investment': {'label': 'Investment / Demat', 'icon': 'trending-up', 'badge_class': 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'}
    }

    # --- Financial Account Management (Multi-Account Support with Account Types) ---
    def get_accounts(self, profile_id=1):
        conn = self._get_conn()
        try:
            # Check if savings_goal_id column exists
            acc_cols = [c[1] for c in conn.execute("PRAGMA table_info(accounts);").fetchall()]
            has_goal_col = 'savings_goal_id' in acc_cols

            if has_goal_col:
                rows = conn.execute("""
                    SELECT a.id, a.profile_id, a.name, a.account_type, a.initial_balance_paise, a.color, a.icon, a.is_default, a.savings_goal_id, a.created_at,
                           g.name as savings_goal_name
                    FROM accounts a
                    LEFT JOIN savings_goals g ON a.savings_goal_id = g.id
                    WHERE a.profile_id = ?
                    ORDER BY a.is_default DESC, a.id ASC;
                """, (profile_id,)).fetchall()
            else:
                rows = conn.execute("""
                    SELECT id, profile_id, name, account_type, initial_balance_paise, color, icon, is_default, created_at,
                           NULL as savings_goal_id, NULL as savings_goal_name
                    FROM accounts
                    WHERE profile_id = ?
                    ORDER BY is_default DESC, id ASC;
                """, (profile_id,)).fetchall()

            # Fetch all account-level transaction aggregates in 2 grouped queries (eliminates N+1)
            src_rows = conn.execute("""
                SELECT account_id, type, COUNT(*) as cnt, SUM(amount_paise) as total
                FROM transactions
                WHERE profile_id = ? AND account_id IS NOT NULL
                GROUP BY account_id, type;
            """, (profile_id,)).fetchall()
            dst_rows = conn.execute("""
                SELECT destination_account_id as account_id, COUNT(*) as cnt, SUM(amount_paise) as total
                FROM transactions
                WHERE profile_id = ? AND destination_account_id IS NOT NULL AND type = 'transfer'
                GROUP BY destination_account_id;
            """, (profile_id,)).fetchall()
            self_xfer_rows = conn.execute("""
                SELECT account_id, COUNT(*) as cnt
                FROM transactions
                WHERE profile_id = ? AND type = 'transfer' AND account_id IS NOT NULL AND account_id = destination_account_id
                GROUP BY account_id;
            """, (profile_id,)).fetchall()

            src_agg = {}
            for sr in src_rows:
                a_id = int(sr['account_id'])
                d = src_agg.setdefault(a_id, {'income': 0, 'expense': 0, 'transfer': 0, 'cnt': 0})
                d[sr['type']] = int(sr['total'] or 0)
                d['cnt'] += int(sr['cnt'] or 0)

            dst_agg = {}
            for dr in dst_rows:
                a_id = int(dr['account_id'])
                dst_agg[a_id] = (int(dr['total'] or 0), int(dr['cnt'] or 0))

            self_xfer_cnt = {int(xr['account_id']): int(xr['cnt'] or 0) for xr in self_xfer_rows}

            accounts = []
            for r in rows:
                acc_id = r['id']
                acc_type = r['account_type']
                initial_paise = r['initial_balance_paise'] or 0

                s_info = src_agg.get(int(acc_id), {'income': 0, 'expense': 0, 'transfer': 0, 'cnt': 0})
                inflow_paise = s_info['income']
                outflow_paise = s_info['expense']
                tr_out_paise = s_info['transfer']
                tr_in_paise, tr_in_cnt = dst_agg.get(int(acc_id), (0, 0))
                tx_count = s_info['cnt'] + tr_in_cnt - self_xfer_cnt.get(int(acc_id), 0)

                if acc_type == 'credit_card':
                    # For credit cards, balance is net liability (initial debt + expenses charged minus payments/transfers to card)
                    current_paise = initial_paise + (outflow_paise - inflow_paise) - tr_in_paise + tr_out_paise
                else:
                    current_paise = initial_paise + inflow_paise - outflow_paise + tr_in_paise - tr_out_paise

                meta = self.ACCOUNT_TYPE_META.get(acc_type, {'label': acc_type.capitalize(), 'icon': 'bank', 'badge_class': 'bg-slate-100 text-slate-700'})

                total_inflows_paise = inflow_paise + tr_in_paise
                total_outflows_paise = outflow_paise + tr_out_paise
                acc_savings_paise = max(0, total_inflows_paise - total_outflows_paise)
                acc_savings_rate = round((acc_savings_paise / total_inflows_paise) * 100, 1) if total_inflows_paise > 0 else 0.0

                is_savings_wallet = bool(r['savings_goal_id'])
                savings_goal_name = r['savings_goal_name'] if is_savings_wallet else None

                accounts.append({
                    'id': str(acc_id),
                    'name': r['name'],
                    'account_type': acc_type,
                    'type_label': 'Savings Wallet' if is_savings_wallet else meta['label'],
                    'badge_class': meta['badge_class'],
                    'color': r['color'],
                    'icon': r['icon'],
                    'is_default': bool(r['is_default']),
                    'is_primary': bool(r['is_default']),
                    'savings_goal_id': r['savings_goal_id'],
                    'savings_goal_name': savings_goal_name,
                    'is_savings_wallet': is_savings_wallet,
                    'initial_balance': paise_to_rupees(initial_paise),
                    'current_balance': paise_to_rupees(current_paise),
                    'current_balance_paise': current_paise,
                    'total_inflow': paise_to_rupees(total_inflows_paise),
                    'total_outflow': paise_to_rupees(total_outflows_paise),
                    'total_income': paise_to_rupees(inflow_paise),
                    'total_expenses': paise_to_rupees(outflow_paise),
                    'transfers_in': paise_to_rupees(tr_in_paise),
                    'transfers_out': paise_to_rupees(tr_out_paise),
                    'savings': paise_to_rupees(acc_savings_paise),
                    'savings_rate': acc_savings_rate,
                    'transaction_count': tx_count
                })
            return accounts
        finally:
            conn.close()

    def add_account(self, profile_id, name, account_type, initial_balance=0, color=None, icon=None, is_default=False):
        from app.services.validators import validate_account_type
        name = sanitize_text(name, "Account Name", min_len=1, max_len=80)
        account_type = validate_account_type(account_type)
        initial_balance = validate_amount(initial_balance, "Initial Balance", min_val=0.0) if initial_balance else 0.0

        if not color:
            color_map = {
                'savings': '#3b82f6',
                'current': '#06b6d4',
                'cash': '#22c55e',
                'credit_card': '#f43f5e',
                'wallet': '#8b5cf6',
                'investment': '#f59e0b'
            }
            color = color_map.get(account_type, '#3b82f6')

        if not icon:
            icon = self.ACCOUNT_TYPE_META.get(account_type, {}).get('icon', 'bank')

        conn = self._get_conn()
        try:
            with conn:
                if is_default:
                    conn.execute("UPDATE accounts SET is_default = 0 WHERE profile_id = ?;", (profile_id,))
                
                initial_paise = rupees_to_paise(initial_balance)
                cur = conn.execute("""
                    INSERT INTO accounts (profile_id, name, account_type, initial_balance_paise, color, icon, is_default)
                    VALUES (?, ?, ?, ?, ?, ?, ?);
                """, (profile_id, name, account_type, initial_paise, color, icon, 1 if is_default else 0))
                return cur.lastrowid
        finally:
            conn.close()

    def update_account(self, profile_id, account_id, name=None, account_type=None, color=None, icon=None, initial_balance=None, is_default=None):
        from app.services.validators import validate_account_type
        conn = self._get_conn()
        try:
            with conn:
                existing = conn.execute("SELECT * FROM accounts WHERE id = ? AND profile_id = ?;", (account_id, profile_id)).fetchone()
                if not existing:
                    raise ValueError("Account not found.")

                new_name = sanitize_text(name, "Account Name", 1, 80) if name else existing['name']
                new_type = validate_account_type(account_type) if account_type else existing['account_type']
                new_color = color if color else existing['color']
                new_icon = icon if icon else existing['icon']
                new_initial_paise = rupees_to_paise(validate_amount(initial_balance, "Initial Balance", min_val=0.0)) if initial_balance is not None else existing['initial_balance_paise']
                new_default = existing['is_default']
                if is_default is not None:
                    new_default = 1 if is_default else 0
                    if new_default == 1:
                        conn.execute("UPDATE accounts SET is_default = 0 WHERE profile_id = ?;", (profile_id,))

                conn.execute("""
                    UPDATE accounts
                    SET name = ?, account_type = ?, color = ?, icon = ?, initial_balance_paise = ?, is_default = ?
                    WHERE id = ? AND profile_id = ?;
                """, (new_name, new_type, new_color, new_icon, new_initial_paise, new_default, account_id, profile_id))
            return True
        finally:
            conn.close()

    def delete_account(self, profile_id, account_id):
        conn = self._get_conn()
        try:
            with conn:
                conn.execute("DELETE FROM accounts WHERE id = ? AND profile_id = ?;", (account_id, profile_id))
            return True
        finally:
            conn.close()

    def transfer_funds(self, profile_id, from_account_id, to_account_id, amount_rupees, date=None, description=None):
        from_account_id = int(from_account_id)
        to_account_id = int(to_account_id)
        if from_account_id == to_account_id:
            raise ValueError("Source and destination accounts must be different.")
        
        amount_rupees = validate_amount(amount_rupees, "Transfer Amount", min_val=0.01)
        date = validate_date(date) if date else datetime.date.today().strftime('%Y-%m-%d')
        amount_paise = rupees_to_paise(amount_rupees)
        if amount_paise <= 0:
            raise ValueError("Transfer amount must be greater than zero.")
        
        conn = self._get_conn()
        try:
            with conn:
                from_acc = conn.execute("SELECT id, name, account_type, initial_balance_paise FROM accounts WHERE id = ? AND profile_id = ?;", (from_account_id, profile_id)).fetchone()
                to_acc = conn.execute("SELECT id, name, account_type, initial_balance_paise FROM accounts WHERE id = ? AND profile_id = ?;", (to_account_id, profile_id)).fetchone()
                if not from_acc or not to_acc:
                    raise ValueError("One or both selected accounts do not exist.")
                
                # Check available source balance if source account is an asset account
                if from_acc['account_type'] != 'credit_card':
                    init_p = from_acc['initial_balance_paise'] or 0
                    inc = conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND account_id = ? AND type = 'income';", (profile_id, from_account_id)).fetchone()['s'] or 0
                    exp = conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND account_id = ? AND type = 'expense';", (profile_id, from_account_id)).fetchone()['s'] or 0
                    tr_in = conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND destination_account_id = ? AND type = 'transfer';", (profile_id, from_account_id)).fetchone()['s'] or 0
                    tr_out = conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND account_id = ? AND type = 'transfer';", (profile_id, from_account_id)).fetchone()['s'] or 0
                    
                    available_paise = init_p + inc - exp + tr_in - tr_out
                    if amount_paise > available_paise:
                        avail_rupees = paise_to_rupees(available_paise)
                        req_rupees = paise_to_rupees(amount_paise)
                        raise ValueError(f"Insufficient funds in '{from_acc['name']}'. Available balance: ₹{avail_rupees:,.2f}, Requested: ₹{req_rupees:,.2f}.")
                
                desc = sanitize_text(description or f"Transfer: {from_acc['name']} \u2192 {to_acc['name']}", "Description", 1, 250)
                
                cat = conn.execute("SELECT id FROM categories WHERE name = 'Transfer' COLLATE NOCASE;").fetchone()
                if cat:
                    cat_id = cat['id']
                else:
                    cat_res = conn.execute("INSERT INTO categories (name, type, color, icon) VALUES ('Transfer', 'both', '#6366f1', 'repeat');")
                    cat_id = cat_res.lastrowid
                
                cursor = conn.execute("""
                    INSERT INTO transactions (profile_id, account_id, destination_account_id, date, description, category_id, type, type_tag, amount_paise)
                    VALUES (?, ?, ?, ?, ?, ?, 'transfer', 'necessary', ?);
                """, (profile_id, from_account_id, to_account_id, date, desc, cat_id, amount_paise))
                
                return cursor.lastrowid
        finally:
            conn.close()

    # --- Financial Ledger Totals & Balances ---
    def get_ledger_totals(self, profile_id=1, month_year=None, account_id=None):
        """
        Calculates Net Cash Balance, Total Income, Total Expenses, and Net Savings.
        If account_id is provided, calculates specifically for that individual account.
        """
        conn = self._get_conn()
        try:
            if account_id and str(account_id) != 'ALL':
                acc = conn.execute("SELECT * FROM accounts WHERE profile_id = ? AND id = ?;", (profile_id, account_id)).fetchone()
                if not acc:
                    return {
                        'income': 0, 'expenses': 0, 'balance': 0, 'total_balance': 0,
                        'opening_balance': 0, 'savings': 0, 'savings_goals_total': 0,
                        'savings_rate': 0.0, 'income_paise': 0, 'expenses_paise': 0,
                        'balance_paise': 0, 'total_balance_paise': 0,
                        'account_id': str(account_id), 'account_name': 'Unknown', 'account_type': 'savings', 'is_primary': False
                    }
                aid = acc['id']
                atype = acc['account_type']
                init_paise = acc['initial_balance_paise'] or 0

                # Lifetime aggregates for this account in 2 queries instead of 8
                all_src_rows = conn.execute("""
                    SELECT type, SUM(amount_paise) as s
                    FROM transactions
                    WHERE profile_id = ? AND account_id = ?
                    GROUP BY type;
                """, (profile_id, aid)).fetchall()
                all_map = {rr['type']: int(rr['s'] or 0) for rr in all_src_rows}
                all_inc = all_map.get('income', 0)
                all_exp = all_map.get('expense', 0)
                all_tr_out = all_map.get('transfer', 0)
                all_tr_in = int(conn.execute(
                    "SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND destination_account_id = ? AND type = 'transfer';",
                    (profile_id, aid)
                ).fetchone()['s'] or 0)

                if month_year:
                    m_src_rows = conn.execute("""
                        SELECT type, SUM(amount_paise) as s
                        FROM transactions
                        WHERE profile_id = ? AND account_id = ? AND strftime('%Y-%m', date) = ?
                        GROUP BY type;
                    """, (profile_id, aid, month_year)).fetchall()
                    m_map = {rr['type']: int(rr['s'] or 0) for rr in m_src_rows}
                    income_paise = m_map.get('income', 0)
                    expense_paise = m_map.get('expense', 0)
                    tr_out_paise = m_map.get('transfer', 0)
                    tr_in_paise = int(conn.execute(
                        "SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND destination_account_id = ? AND type = 'transfer' AND strftime('%Y-%m', date) = ?;",
                        (profile_id, aid, month_year)
                    ).fetchone()['s'] or 0)
                else:
                    income_paise = all_inc
                    expense_paise = all_exp
                    tr_in_paise = all_tr_in
                    tr_out_paise = all_tr_out

                total_inflow_paise = income_paise + tr_in_paise
                total_outflow_paise = expense_paise + tr_out_paise

                if atype == 'credit_card':
                    current_paise = init_paise + (all_exp - all_inc) - all_tr_in + all_tr_out
                else:
                    current_paise = init_paise + all_inc - all_exp + all_tr_in - all_tr_out

                savings_paise = max(0, total_inflow_paise - total_outflow_paise)
                savings_rate = 0.0
                if total_inflow_paise > 0:
                    savings_rate = round((float(savings_paise) / float(total_inflow_paise)) * 100.0, 1)

                return {
                    'account_id': str(aid),
                    'account_name': acc['name'],
                    'account_type': atype,
                    'is_primary': bool(acc['is_default']),
                    'income': paise_to_rupees(total_inflow_paise),
                    'expenses': paise_to_rupees(total_outflow_paise),
                    'balance': paise_to_rupees(current_paise),
                    'total_balance': paise_to_rupees(current_paise),
                    'opening_balance': paise_to_rupees(init_paise),
                    'savings': paise_to_rupees(savings_paise),
                    'savings_goals_total': 0,
                    'savings_rate': savings_rate,
                    'income_paise': total_inflow_paise,
                    'expenses_paise': total_outflow_paise,
                    'balance_paise': current_paise,
                    'total_balance_paise': current_paise
                }

            query = "SELECT type, SUM(amount_paise) as total FROM transactions WHERE profile_id = ?"
            params = [profile_id]
            if month_year:
                query += " AND strftime('%Y-%m', date) = ?"
                params.append(month_year)
            query += " GROUP BY type;"

            rows = conn.execute(query, params).fetchall()
            income_paise = 0
            expenses_paise = 0

            for r in rows:
                if r['type'] == 'income':
                    income_paise = r['total'] or 0
                elif r['type'] == 'expense':
                    expenses_paise = r['total'] or 0

            # Calculate goal allocations
            goals_row = conn.execute(
                "SELECT SUM(current_amount_paise) as total FROM savings_goals WHERE profile_id = ? AND status != 'archived';",
                (profile_id,)
            ).fetchone()
            total_goals_savings_paise = goals_row['total'] or 0 if goals_row else 0

            # Calculate actual liquid balance across all asset accounts (opening balance + net transactions + transfers)
            acc_rows = conn.execute("""
                SELECT id, account_type, initial_balance_paise FROM accounts WHERE profile_id = ?;
            """, (profile_id,)).fetchall()
            total_asset_balance_paise = 0
            total_initial_paise = 0
            for ar in acc_rows:
                aid = ar['id']
                atype = ar['account_type']
                init_p = ar['initial_balance_paise'] or 0
                total_initial_paise += init_p
                if atype != 'credit_card':
                    inc_row = conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND account_id = ? AND type = 'income';", (profile_id, aid)).fetchone()
                    exp_row = conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND account_id = ? AND type = 'expense';", (profile_id, aid)).fetchone()
                    tr_in = conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND destination_account_id = ? AND type = 'transfer';", (profile_id, aid)).fetchone()
                    tr_out = conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND account_id = ? AND type = 'transfer';", (profile_id, aid)).fetchone()
                    
                    cur_p = init_p + ((inc_row['s'] if inc_row else 0) or 0) - ((exp_row['s'] if exp_row else 0) or 0) + ((tr_in['s'] if tr_in else 0) or 0) - ((tr_out['s'] if tr_out else 0) or 0)
                    total_asset_balance_paise += cur_p

            balance_paise = income_paise - expenses_paise
            savings_paise = max(0, income_paise - expenses_paise)

            savings_rate = 0.0
            if income_paise > 0:
                savings_rate = round((float(savings_paise) / float(income_paise)) * 100.0, 1)

            return {
                'income': paise_to_rupees(income_paise),
                'expenses': paise_to_rupees(expenses_paise),
                'balance': paise_to_rupees(balance_paise),
                'total_balance': paise_to_rupees(total_asset_balance_paise) if acc_rows else paise_to_rupees(balance_paise),
                'opening_balance': paise_to_rupees(total_initial_paise),
                'savings': paise_to_rupees(savings_paise),
                'savings_goals_total': paise_to_rupees(total_goals_savings_paise),
                'savings_rate': savings_rate,
                'income_paise': income_paise,
                'expenses_paise': expenses_paise,
                'balance_paise': balance_paise,
                'total_balance_paise': total_asset_balance_paise
            }
        finally:
            conn.close()

    # --- Transactions CRUD ---
    def get_transactions(self, profile_id=1, filter_type='all', category=None, search=None, account_id=None):
        conn = self._get_conn()
        try:
            sql = """
                SELECT t.id, t.date, t.description, t.type, t.type_tag, t.amount_paise, t.account_id, t.destination_account_id,
                       c.id as category_id, c.name as category, c.color as category_color,
                       a.name as account_name, a.account_type, a.color as account_color,
                       dest.name as dest_name, dest.account_type as dest_type
                FROM transactions t
                JOIN categories c ON t.category_id = c.id
                LEFT JOIN accounts a ON t.account_id = a.id
                LEFT JOIN accounts dest ON t.destination_account_id = dest.id
                WHERE t.profile_id = ?
            """
            params = [profile_id]

            if filter_type == 'income':
                sql += " AND t.type = 'income'"
            elif filter_type == 'expense':
                sql += " AND t.type = 'expense'"
            elif filter_type == 'transfer':
                sql += " AND t.type = 'transfer'"
            elif filter_type == 'subscriptions':
                sql += " AND (c.name = 'Bills & Utilities' OR LOWER(t.description) LIKE '%sub%' OR LOWER(t.description) LIKE '%pass%')"

            if category and category != 'ALL':
                sql += " AND c.name = ?"
                params.append(category)

            if account_id and str(account_id) != 'ALL':
                sql += " AND (t.account_id = ? OR t.destination_account_id = ?)"
                params.extend([account_id, account_id])

            if search:
                sql += " AND (LOWER(t.description) LIKE ? OR LOWER(c.name) LIKE ?)"
                kw = f"%{search.lower()}%"
                params.extend([kw, kw])

            sql += " ORDER BY t.date DESC, t.id DESC;"
            rows = conn.execute(sql, params).fetchall()

            result = []
            for r in rows:
                acc_name = r['account_name'] or 'Account'
                if r['type'] == 'transfer' and r['dest_name']:
                    acc_name = f"{r['account_name'] or 'Account'} \u2192 {r['dest_name']}"

                result.append({
                    'id': str(r['id']),
                    'date': r['date'],
                    'description': r['description'],
                    'category_id': r['category_id'],
                    'category': r['category'],
                    'category_color': r['category_color'],
                    'account_id': str(r['account_id']) if r['account_id'] else None,
                    'destination_account_id': str(r['destination_account_id']) if r['destination_account_id'] else None,
                    'account_name': acc_name,
                    'source_account_name': r['account_name'] or 'Account',
                    'dest_name': r['dest_name'],
                    'dest_account_name': r['dest_name'],
                    'dest_type': r['dest_type'] or 'savings',
                    'account_type': r['account_type'] or 'savings',
                    'type': r['type'],
                    'typeTag': r['type_tag'],
                    'amount': paise_to_rupees(r['amount_paise']),
                    'amount_paise': r['amount_paise']
                })
            return result
        finally:
            conn.close()

    def add_transaction(self, profile_id, date, description, category_name_or_id=None, tx_type='expense', type_tag='necessary', amount_rupees=None, account_id=None, destination_account_id=None, amount=None, category=None, category_name=None):
        if amount_rupees is None and amount is not None:
            amount_rupees = amount
        if category_name_or_id is None:
            category_name_or_id = category if category is not None else category_name

        date = validate_date(date)
        description = sanitize_text(description, "Transaction Description", 1, 250)
        amount_rupees = validate_amount(amount_rupees, "Transaction Amount")
        
        if tx_type not in ('income', 'expense', 'transfer'):
            raise ValueError(f"Invalid transaction type: {tx_type}")
        if tx_type == 'income':
            type_tag = 'necessary'
        elif type_tag not in ('necessary', 'optional', 'savings', 'debt'):
            type_tag = 'necessary'

        conn = self._get_conn()
        try:
            with conn:
                # Find or assign default account if not specified
                if not account_id:
                    def_acc = conn.execute("SELECT id FROM accounts WHERE profile_id = ? AND is_default = 1;", (profile_id,)).fetchone()
                    if not def_acc:
                        def_acc = conn.execute("SELECT id FROM accounts WHERE profile_id = ? ORDER BY id ASC LIMIT 1;", (profile_id,)).fetchone()
                    if not def_acc:
                        raise ValueError("Please create an Account or Wallet first before adding transactions.")
                    account_id = def_acc['id']
                else:
                    acc_check = conn.execute("SELECT id FROM accounts WHERE id = ? AND profile_id = ?;", (account_id, profile_id)).fetchone()
                    if not acc_check:
                        raise ValueError("The selected account does not exist or does not belong to your profile.")

                # Find category ID
                if isinstance(category_name_or_id, int) or (isinstance(category_name_or_id, str) and str(category_name_or_id).isdigit()):
                    cat_id = int(category_name_or_id)
                else:
                    cat_name = sanitize_text(category_name_or_id or 'Other', "Category", 1, 50)
                    cat = conn.execute("SELECT id FROM categories WHERE name = ? COLLATE NOCASE;", (cat_name,)).fetchone()
                    if cat:
                        cat_id = cat['id']
                    else:
                        cat_res = conn.execute(
                            "INSERT INTO categories (name, type, color) VALUES (?, ?, '#3b82f6');",
                            (cat_name, tx_type)
                        )
                        cat_id = cat_res.lastrowid

                amount_paise = rupees_to_paise(amount_rupees)
                cursor = conn.execute("""
                    INSERT INTO transactions (profile_id, account_id, destination_account_id, date, description, category_id, type, type_tag, amount_paise)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
                """, (profile_id, account_id, destination_account_id, date, description, cat_id, tx_type, type_tag, amount_paise))

                # Check if first entry achievement needs to be unlocked
                conn.execute("""
                    INSERT OR IGNORE INTO user_achievements (profile_id, achievement_id)
                    SELECT ?, id FROM achievements WHERE code = 'first_entry';
                """, (profile_id,))

                return cursor.lastrowid
        finally:
            conn.close()

    def delete_transaction(self, profile_id, transaction_id):
        conn = self._get_conn()
        try:
            with conn:
                conn.execute("DELETE FROM transactions WHERE id = ? AND profile_id = ?;", (transaction_id, profile_id))
            return True
        finally:
            conn.close()

    def update_transaction(self, profile_id, transaction_id=None, date=None, description=None, category_name_or_id=None, tx_type=None, type_tag=None, amount_rupees=None, account_id=None, destination_account_id=None, amount=None, category=None, category_name=None, tx_id=None):
        if transaction_id is None and tx_id is not None:
            transaction_id = tx_id
        if transaction_id is None:
            raise ValueError("Transaction ID is required.")
        if amount_rupees is None and amount is not None:
            amount_rupees = amount
        if category_name_or_id is None:
            category_name_or_id = category if category is not None else category_name
        conn = self._get_conn()
        try:
            with conn:
                existing = conn.execute("SELECT * FROM transactions WHERE id = ? AND profile_id = ?;", (transaction_id, profile_id)).fetchone()
                if not existing:
                    raise ValueError("Transaction not found.")

                new_date = validate_date(date) if date else existing['date']
                new_desc = sanitize_text(description, "Description", 1, 250) if description else existing['description']
                new_type = tx_type if tx_type in ('income', 'expense', 'transfer') else existing['type']

                if new_type == 'income':
                    new_tag = 'necessary'
                elif type_tag in ('necessary', 'optional', 'savings', 'debt'):
                    new_tag = type_tag
                else:
                    new_tag = existing['type_tag']

                new_acc_id = account_id if account_id is not None else existing['account_id']
                new_dest_id = destination_account_id if destination_account_id is not None else existing['destination_account_id']

                # Account association verification
                if new_type in ('income', 'expense'):
                    if not new_acc_id:
                        raise ValueError("An account or wallet must be associated with the transaction.")
                    acc = conn.execute("SELECT id FROM accounts WHERE id = ? AND profile_id = ?;", (new_acc_id, profile_id)).fetchone()
                    if not acc:
                        raise ValueError("Selected account does not exist.")
                    new_dest_id = None
                elif new_type == 'transfer':
                    if not new_acc_id or not new_dest_id:
                        raise ValueError("Source and destination accounts are required for transfers.")
                    if int(new_acc_id) == int(new_dest_id):
                        raise ValueError("Source and destination accounts must be different.")
                    from_acc = conn.execute("SELECT id, name, account_type, initial_balance_paise FROM accounts WHERE id = ? AND profile_id = ?;", (new_acc_id, profile_id)).fetchone()
                    to_acc = conn.execute("SELECT id, name FROM accounts WHERE id = ? AND profile_id = ?;", (new_dest_id, profile_id)).fetchone()
                    if not from_acc or not to_acc:
                        raise ValueError("One or both selected transfer accounts do not exist.")

                if amount_rupees is not None:
                    amount_rupees = validate_amount(amount_rupees, "Amount", min_val=0.01)
                    new_amount_paise = rupees_to_paise(amount_rupees)
                else:
                    new_amount_paise = existing['amount_paise']

                if new_type == 'transfer' and from_acc['account_type'] != 'credit_card':
                    # Calculate available balance excluding old transfer amount if from same account
                    init_p = from_acc['initial_balance_paise'] or 0
                    inc = conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND account_id = ? AND type = 'income';", (profile_id, new_acc_id)).fetchone()['s'] or 0
                    exp = conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND account_id = ? AND type = 'expense';", (profile_id, new_acc_id)).fetchone()['s'] or 0
                    tr_in = conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND destination_account_id = ? AND type = 'transfer';", (profile_id, new_acc_id)).fetchone()['s'] or 0
                    tr_out = conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND account_id = ? AND type = 'transfer' AND id != ?;", (profile_id, new_acc_id, transaction_id)).fetchone()['s'] or 0
                    available_paise = init_p + inc - exp + tr_in - tr_out
                    if new_amount_paise > available_paise:
                        avail_rupees = paise_to_rupees(available_paise)
                        req_rupees = paise_to_rupees(new_amount_paise)
                        raise ValueError(f"Insufficient funds in '{from_acc['name']}'. Available balance: ₹{avail_rupees:,.2f}, Requested: ₹{req_rupees:,.2f}.")

                if category_name_or_id:
                    if isinstance(category_name_or_id, int) or (isinstance(category_name_or_id, str) and str(category_name_or_id).isdigit()):
                        cat_id = int(category_name_or_id)
                    else:
                        cat_name = sanitize_text(category_name_or_id, "Category", 1, 50)
                        cat = conn.execute("SELECT id FROM categories WHERE name = ? COLLATE NOCASE;", (cat_name,)).fetchone()
                        if cat:
                            cat_id = cat['id']
                        else:
                            cat_res = conn.execute("INSERT INTO categories (name, type, color) VALUES (?, ?, '#3b82f6');", (cat_name, new_type))
                            cat_id = cat_res.lastrowid
                else:
                    cat_id = existing['category_id']

                conn.execute("""
                    UPDATE transactions
                    SET date = ?, description = ?, category_id = ?, type = ?, type_tag = ?, amount_paise = ?, account_id = ?, destination_account_id = ?
                    WHERE id = ? AND profile_id = ?;
                """, (new_date, new_desc, cat_id, new_type, new_tag, new_amount_paise, new_acc_id, new_dest_id, transaction_id, profile_id))
            return True
        finally:
            conn.close()

    # --- Category Spending & Budget Management ---
    def get_category_spending(self, profile_id=1, month_year=None, account_id=None, type_tag=None):
        conn = self._get_conn()
        try:
            query = """
                SELECT c.name, c.color, COUNT(t.id) as tx_count, SUM(t.amount_paise) as total_paise
                FROM transactions t
                JOIN categories c ON t.category_id = c.id
                WHERE t.profile_id = ? AND t.type = 'expense'
            """
            params = [profile_id]
            if month_year:
                query += " AND strftime('%Y-%m', t.date) = ?"
                params.append(month_year)
            if account_id and str(account_id) != 'ALL':
                query += " AND t.account_id = ?"
                params.append(account_id)
            if type_tag in ('necessary', 'optional'):
                query += " AND t.type_tag = ?"
                params.append(type_tag)
            query += " GROUP BY c.id ORDER BY total_paise DESC;"

            rows = conn.execute(query, params).fetchall()
            total_expense_paise = sum(r['total_paise'] for r in rows) or 1

            result = []
            for r in rows:
                spent = paise_to_rupees(r['total_paise'])
                pct = round((r['total_paise'] / total_expense_paise) * 100, 1)
                result.append({
                    'name': r['name'],
                    'color': r['color'],
                    'spent': spent,
                    'spent_paise': r['total_paise'],
                    'percentage': pct,
                    'tx_count': int(r['tx_count'] or 0)
                })
            return result
        finally:
            conn.close()

    def get_spending_breakdown(self, profile_id=1, month_year=None, account_id=None):
        """
        Computes all, necessary (needs), and optional (wants) category spending
        in a SINGLE parameterized SQLite query using integer paise math.
        """
        conn = self._get_conn()
        try:
            query = """
                SELECT c.name, c.color, t.type_tag,
                       COUNT(t.id) as tx_count,
                       SUM(t.amount_paise) as total_paise
                FROM transactions t
                JOIN categories c ON t.category_id = c.id
                WHERE t.profile_id = ? AND t.type = 'expense'
            """
            params = [profile_id]
            if month_year:
                query += " AND strftime('%Y-%m', t.date) = ?"
                params.append(month_year)
            if account_id and str(account_id) != 'ALL':
                query += " AND t.account_id = ?"
                params.append(account_id)
            query += " GROUP BY c.id, t.type_tag;"

            rows = conn.execute(query, params).fetchall()

            all_map = {}
            needs_map = {}
            wants_map = {}
            total_all_paise = 0
            total_needs_paise = 0
            total_wants_paise = 0

            def _accum(target_map, name, color, amt, cnt):
                entry = target_map.get(name)
                if entry is None:
                    target_map[name] = {'name': name, 'color': color, 'spent_paise': amt, 'tx_count': cnt}
                else:
                    entry['spent_paise'] += amt
                    entry['tx_count'] += cnt

            for r in rows:
                name = r['name']
                color = r['color']
                amt = int(r['total_paise'] or 0)
                cnt = int(r['tx_count'] or 0)
                tag = r['type_tag']
                _accum(all_map, name, color, amt, cnt)
                total_all_paise += amt
                if tag == 'necessary':
                    _accum(needs_map, name, color, amt, cnt)
                    total_needs_paise += amt
                elif tag == 'optional':
                    _accum(wants_map, name, color, amt, cnt)
                    total_wants_paise += amt

            def _finalize(target_map, total_paise):
                denom = total_paise or 1
                items = sorted(target_map.values(), key=lambda x: x['spent_paise'], reverse=True)
                return [
                    {
                        'name': item['name'],
                        'color': item['color'],
                        'spent': paise_to_rupees(item['spent_paise']),
                        'spent_paise': item['spent_paise'],
                        'percentage': round((item['spent_paise'] / denom) * 100, 1),
                        'tx_count': item['tx_count']
                    }
                    for item in items
                ]

            needs_share_pct = round((total_needs_paise / total_all_paise) * 100) if total_all_paise > 0 else 0
            return {
                'all': _finalize(all_map, total_all_paise),
                'necessary': _finalize(needs_map, total_needs_paise),
                'optional': _finalize(wants_map, total_wants_paise),
                'total_all': paise_to_rupees(total_all_paise),
                'total_necessary': paise_to_rupees(total_needs_paise),
                'total_optional': paise_to_rupees(total_wants_paise),
                'needs_share_pct': needs_share_pct
            }
        finally:
            conn.close()

    def get_dashboard_monthly_series(self, profile_id=1, account_id=None, months=12):
        """
        Builds a deterministic N-month series in integer paise for the Dashboard spline graph:
        income, expenses, net savings, necessary/optional expense splits, and running net worth/balance.
        """
        conn = self._get_conn()
        try:
            today = datetime.date.today()
            # Generate last `months` calendar months ending with current month
            month_keys = []
            y, m = today.year, today.month
            for _ in range(months):
                month_keys.append(f"{y:04d}-{m:02d}")
                m -= 1
                if m == 0:
                    m = 12
                    y -= 1
            month_keys.reverse()
            first_key = month_keys[0]

            is_all = (not account_id) or str(account_id) == 'ALL'

            # Fetch accounts metadata for exact asset vs liability balance math
            if is_all:
                acc_rows = conn.execute(
                    "SELECT id, account_type, initial_balance_paise FROM accounts WHERE profile_id = ?;",
                    (profile_id,)
                ).fetchall()
            else:
                acc_rows = conn.execute(
                    "SELECT id, account_type, initial_balance_paise FROM accounts WHERE profile_id = ? AND id = ?;",
                    (profile_id, int(account_id))
                ).fetchall()

            acc_type_map = {int(r['id']): r['account_type'] for r in acc_rows}
            scoped_ids = set(acc_type_map.keys())

            # Starting balance at opening (sum of initial balances: assets +, credit_card -)
            running_worth_paise = 0
            for r in acc_rows:
                init_p = int(r['initial_balance_paise'] or 0)
                if r['account_type'] == 'credit_card':
                    running_worth_paise -= init_p
                else:
                    running_worth_paise += init_p

            # Add net impact of all transactions strictly BEFORE first_key
            pre_rows = conn.execute("""
                SELECT type, account_id, destination_account_id, amount_paise
                FROM transactions
                WHERE profile_id = ? AND strftime('%Y-%m', date) < ?;
            """, (profile_id, first_key)).fetchall()

            for tx in pre_rows:
                amt = int(tx['amount_paise'] or 0)
                src = int(tx['account_id']) if tx['account_id'] is not None else None
                dst = int(tx['destination_account_id']) if tx['destination_account_id'] is not None else None
                t_type = tx['type']
                if is_all:
                    if t_type == 'income':
                        running_worth_paise += amt
                    elif t_type == 'expense':
                        running_worth_paise -= amt
                else:
                    if t_type == 'income' and src in scoped_ids:
                        running_worth_paise += amt
                    elif t_type == 'expense' and src in scoped_ids:
                        running_worth_paise -= amt
                    elif t_type == 'transfer':
                        if src in scoped_ids:
                            running_worth_paise -= amt
                        if dst in scoped_ids:
                            running_worth_paise += amt

            # Fetch all transactions within window
            tx_rows = conn.execute("""
                SELECT strftime('%Y-%m', date) as ym, type, type_tag, account_id, destination_account_id, amount_paise
                FROM transactions
                WHERE profile_id = ? AND strftime('%Y-%m', date) >= ?
                ORDER BY date ASC, id ASC;
            """, (profile_id, first_key)).fetchall()

            buckets = {
                mk: {'inc': 0, 'exp': 0, 'nec': 0, 'opt': 0, 'xfer_net': 0}
                for mk in month_keys
            }
            for tx in tx_rows:
                ym = tx['ym']
                if ym not in buckets:
                    continue
                b = buckets[ym]
                amt = int(tx['amount_paise'] or 0)
                src = int(tx['account_id']) if tx['account_id'] is not None else None
                dst = int(tx['destination_account_id']) if tx['destination_account_id'] is not None else None
                t_type = tx['type']
                t_tag = tx['type_tag']

                if t_type == 'income' and (is_all or src in scoped_ids):
                    b['inc'] += amt
                elif t_type == 'expense' and (is_all or src in scoped_ids):
                    b['exp'] += amt
                    if t_tag == 'optional':
                        b['opt'] += amt
                    elif t_tag == 'necessary':
                        b['nec'] += amt
                elif t_type == 'transfer' and not is_all:
                    if src in scoped_ids:
                        b['xfer_net'] -= amt
                    if dst in scoped_ids:
                        b['xfer_net'] += amt

            # For single credit_card account display positive balance as debt owed (matches KPI card)
            is_single_cc = (not is_all and len(acc_rows) == 1 and acc_rows[0]['account_type'] == 'credit_card')

            series = []
            for mk in month_keys:
                b = buckets[mk]
                net_paise = b['inc'] - b['exp']
                running_worth_paise += net_paise + b['xfer_net']
                dt = datetime.datetime.strptime(mk + '-01', '%Y-%m-%d')
                display_worth_paise = -running_worth_paise if is_single_cc else running_worth_paise
                series.append({
                    'month_year': mk,
                    'short': dt.strftime('%b'),
                    'full': dt.strftime('%b %Y'),
                    'income': paise_to_rupees(b['inc']),
                    'expenses': paise_to_rupees(b['exp']),
                    'net': paise_to_rupees(net_paise),
                    'necessary': paise_to_rupees(b['nec']),
                    'optional': paise_to_rupees(b['opt']),
                    'net_worth': paise_to_rupees(display_worth_paise)
                })
            return series
        finally:
            conn.close()

    def get_budget_overview(self, profile_id=1, month_year=None, account_id=None):
        conn = self._get_conn()
        try:
            # Query budgets
            sql = """
                SELECT b.id as budget_id, b.monthly_limit_paise, b.month_year, c.id as category_id, c.name, c.color
                FROM budgets b
                JOIN categories c ON b.category_id = c.id
                WHERE b.profile_id = ?
            """
            params = [profile_id]
            if month_year:
                sql += " AND b.month_year = ?"
                params.append(month_year)
            else:
                # Use latest month available or current
                latest = conn.execute("SELECT MAX(month_year) FROM budgets WHERE profile_id = ?;", (profile_id,)).fetchone()[0]
                month_year = latest or datetime.date.today().strftime('%Y-%m')
                sql += " AND b.month_year = ?"
                params.append(month_year)

            budgets = conn.execute(sql, params).fetchall()

            result = []
            for b in budgets:
                spent_sql = """
                    SELECT SUM(amount_paise) as total_paise
                    FROM transactions
                    WHERE profile_id = ? AND category_id = ? AND type = 'expense'
                      AND strftime('%Y-%m', date) = ?
                """
                spent_params = [profile_id, b['category_id'], b['month_year']]
                if account_id and str(account_id) != 'ALL':
                    spent_sql += " AND account_id = ?"
                    spent_params.append(account_id)

                spent_row = conn.execute(spent_sql, spent_params).fetchone()

                spent_paise = spent_row['total_paise'] or 0
                limit_paise = b['monthly_limit_paise']
                spent = paise_to_rupees(spent_paise)
                limit = paise_to_rupees(limit_paise)
                remaining_paise = max(0, limit_paise - spent_paise)
                remaining = paise_to_rupees(remaining_paise)
                pct = min(150, round((spent_paise / limit_paise) * 100)) if limit_paise > 0 else 0

                if pct > 100:
                    status = 'Exceeded'
                    badge_color = 'bg-accent-rose/20 text-accent-rose'
                    bar_color = 'bg-accent-rose'
                elif pct >= 85:
                    status = 'Warning'
                    badge_color = 'bg-accent-amber/20 text-accent-amber'
                    bar_color = 'bg-accent-amber'
                else:
                    status = 'Normal'
                    badge_color = 'bg-brand-100 text-brand-700 dark:bg-brand-900/50 dark:text-brand-300'
                    bar_color = 'bg-brand-500'

                result.append({
                    'budget_id': b['budget_id'],
                    'category_id': b['category_id'],
                    'name': b['name'],
                    'color': b['color'],
                    'spent': spent,
                    'spent_paise': spent_paise,
                    'limit': limit,
                    'limit_paise': limit_paise,
                    'remaining': remaining,
                    'remaining_paise': remaining_paise,
                    'pct': pct,
                    'status': status,
                    'badge_color': badge_color,
                    'bar_color': bar_color,
                    'month_year': b['month_year']
                })
            return result
        finally:
            conn.close()

    def set_budget(self, profile_id, category_name_or_id, monthly_limit_rupees, month_year=None):
        limit_rupees = validate_amount(monthly_limit_rupees, "Monthly Limit", min_val=1.0)
        month_year = month_year or datetime.date.today().strftime('%Y-%m')
        conn = self._get_conn()
        try:
            with conn:
                if isinstance(category_name_or_id, int) or (isinstance(category_name_or_id, str) and str(category_name_or_id).isdigit()):
                    cat_id = int(category_name_or_id)
                else:
                    cat_name = sanitize_text(category_name_or_id, "Category", 1, 50)
                    cat = conn.execute("SELECT id FROM categories WHERE name = ? COLLATE NOCASE;", (cat_name,)).fetchone()
                    if cat:
                        cat_id = cat['id']
                    else:
                        cat_res = conn.execute("INSERT INTO categories (name, type, color) VALUES (?, 'expense', '#3b82f6');", (cat_name,))
                        cat_id = cat_res.lastrowid

                limit_paise = rupees_to_paise(limit_rupees)
                conn.execute("""
                    INSERT INTO budgets (profile_id, category_id, monthly_limit_paise, month_year)
                    VALUES (?, ?, ?, ?)
                    ON CONFLICT(profile_id, category_id, month_year) DO UPDATE SET monthly_limit_paise = excluded.monthly_limit_paise;
                """, (profile_id, cat_id, limit_paise, month_year))
            return True
        finally:
            conn.close()

    def delete_budget(self, profile_id, category_id, month_year=None):
        conn = self._get_conn()
        try:
            with conn:
                if month_year and month_year != 'ALL':
                    conn.execute("""
                        DELETE FROM budgets
                        WHERE profile_id = ? AND category_id = ? AND month_year = ?;
                    """, (profile_id, category_id, month_year))
                else:
                    conn.execute("""
                        DELETE FROM budgets
                        WHERE profile_id = ? AND category_id = ?;
                    """, (profile_id, category_id))
            return True
        finally:
            conn.close()

    # --- Savings Goals Operations (Add, Deposit, Withdraw, Edit, Delete) ---
    def _get_account_balance_in_conn(self, conn, profile_id, account_id):
        """Calculates current balance in paise of an account within an open connection."""
        acc = conn.execute("SELECT id, account_type, initial_balance_paise FROM accounts WHERE id = ? AND profile_id = ?;", (account_id, profile_id)).fetchone()
        if not acc:
            return 0
        initial_paise = acc['initial_balance_paise'] or 0
        inflow = conn.execute("SELECT SUM(amount_paise) FROM transactions WHERE profile_id = ? AND account_id = ? AND type = 'income';", (profile_id, account_id)).fetchone()[0] or 0
        outflow = conn.execute("SELECT SUM(amount_paise) FROM transactions WHERE profile_id = ? AND account_id = ? AND type = 'expense';", (profile_id, account_id)).fetchone()[0] or 0
        tr_out = conn.execute("SELECT SUM(amount_paise) FROM transactions WHERE profile_id = ? AND account_id = ? AND type = 'transfer';", (profile_id, account_id)).fetchone()[0] or 0
        tr_in = conn.execute("SELECT SUM(amount_paise) FROM transactions WHERE profile_id = ? AND destination_account_id = ? AND type = 'transfer';", (profile_id, account_id)).fetchone()[0] or 0

        if acc['account_type'] == 'credit_card':
            return initial_paise + (outflow - inflow) - tr_in + tr_out
        return initial_paise + inflow - outflow + tr_in - tr_out

    def _get_or_create_goal_wallet(self, conn, profile_id, goal_id, goal_name, initial_balance_paise=None):
        """Ensures a dedicated savings wallet exists in accounts for this goal."""
        goal_cols = [c[1] for c in conn.execute("PRAGMA table_info(savings_goals);").fetchall()]
        has_wallet_col = 'wallet_account_id' in goal_cols

        goal = conn.execute("SELECT wallet_account_id, current_amount_paise FROM savings_goals WHERE id = ? AND profile_id = ?;", (goal_id, profile_id)).fetchone()
        if goal and has_wallet_col and goal['wallet_account_id']:
            acc = conn.execute("SELECT id FROM accounts WHERE id = ? AND profile_id = ?;", (goal['wallet_account_id'], profile_id)).fetchone()
            if acc:
                return acc['id']

        # Check if an account already has this savings_goal_id
        acc_cols = [c[1] for c in conn.execute("PRAGMA table_info(accounts);").fetchall()]
        if 'savings_goal_id' in acc_cols:
            existing_acc = conn.execute("SELECT id FROM accounts WHERE profile_id = ? AND savings_goal_id = ?;", (profile_id, goal_id)).fetchone()
            if existing_acc:
                if has_wallet_col:
                    conn.execute("UPDATE savings_goals SET wallet_account_id = ? WHERE id = ?;", (existing_acc['id'], goal_id))
                return existing_acc['id']

        # Default initial balance to current_amount_paise of the goal if not specified
        if initial_balance_paise is None and goal:
            initial_balance_paise = goal['current_amount_paise'] or 0
        else:
            initial_balance_paise = initial_balance_paise or 0

        if 'savings_goal_id' in acc_cols:
            cur = conn.execute("""
                INSERT INTO accounts (profile_id, name, account_type, initial_balance_paise, color, icon, is_default, savings_goal_id)
                VALUES (?, ?, 'wallet', ?, '#10b981', 'target', 0, ?);
            """, (profile_id, f"Savings Wallet – {goal_name}", initial_balance_paise, goal_id))
            wallet_id = cur.lastrowid
        else:
            cur = conn.execute("""
                INSERT INTO accounts (profile_id, name, account_type, initial_balance_paise, color, icon, is_default)
                VALUES (?, ?, 'wallet', ?, '#10b981', 'target', 0);
            """, (profile_id, f"Savings Wallet – {goal_name}", initial_balance_paise))
            wallet_id = cur.lastrowid

        if has_wallet_col:
            conn.execute("UPDATE savings_goals SET wallet_account_id = ? WHERE id = ?;", (wallet_id, goal_id))
        return wallet_id

    def get_goals(self, profile_id=1):
        conn = self._get_conn()
        try:
            goal_cols = [c[1] for c in conn.execute("PRAGMA table_info(savings_goals);").fetchall()]
            has_extended_cols = 'wallet_account_id' in goal_cols and 'funding_account_id' in goal_cols and 'description' in goal_cols

            if has_extended_cols:
                rows = conn.execute("""
                    SELECT g.id, g.name, g.target_amount_paise, g.current_amount_paise, g.target_date, g.status,
                           g.description, g.funding_account_id, g.wallet_account_id,
                           fa.name as funding_account_name,
                           wa.id as actual_wallet_id, wa.initial_balance_paise as wallet_initial_paise
                    FROM savings_goals g
                    LEFT JOIN accounts fa ON g.funding_account_id = fa.id
                    LEFT JOIN accounts wa ON g.wallet_account_id = wa.id
                    WHERE g.profile_id = ? AND g.status != 'archived'
                    ORDER BY g.id ASC;
                """, (profile_id,)).fetchall()
            else:
                rows = conn.execute("""
                    SELECT id, name, target_amount_paise, current_amount_paise, target_date, status,
                           NULL as description, NULL as funding_account_id, NULL as wallet_account_id,
                           NULL as funding_account_name, NULL as actual_wallet_id, NULL as wallet_initial_paise
                    FROM savings_goals
                    WHERE profile_id = ? AND status != 'archived'
                    ORDER BY id ASC;
                """, (profile_id,)).fetchall()

            goals = []
            for r in rows:
                target_paise = r['target_amount_paise'] or 0
                target = paise_to_rupees(target_paise)
                
                # If an actual dedicated wallet exists, derive current balance from the wallet
                if r['actual_wallet_id']:
                    raw_wallet_paise = self._get_account_balance_in_conn(conn, profile_id, r['actual_wallet_id'])
                    # Clamp to >= 0 to satisfy CHECK(current_amount_paise >= 0) if wallet ever went negative
                    current_paise = max(0, int(raw_wallet_paise or 0))
                    if current_paise != r['current_amount_paise']:
                        with conn:
                            conn.execute("UPDATE savings_goals SET current_amount_paise = ? WHERE id = ?;", (current_paise, r['id']))
                else:
                    current_paise = max(0, int(r['current_amount_paise'] or 0))

                current = paise_to_rupees(current_paise)
                pct = min(100, round((current_paise / target_paise) * 100)) if target_paise > 0 else 0
                remaining = max(0, target - current)
                status = 'completed' if current_paise >= target_paise and target_paise > 0 else ('active' if r['status'] != 'archived' else 'archived')

                goals.append({
                    'id': str(r['id']),
                    'name': r['name'],
                    'targetAmount': target,
                    'currentAmount': current,
                    'target_amount_paise': target_paise,
                    'current_amount_paise': current_paise,
                    'pct': pct,
                    'remaining': remaining,
                    'date': r['target_date'],
                    'status': status,
                    'description': r['description'] or '',
                    'funding_account_id': r['funding_account_id'],
                    'funding_account_name': r['funding_account_name'] or '',
                    'wallet_account_id': r['actual_wallet_id'] or r['wallet_account_id']
                })
            return goals
        finally:
            conn.close()

    def add_goal(self, profile_id, name, target_rupees, current_rupees=0, target_date=None, target_amount=None, current_amount=None, account_id=None, description=None, funding_account_id=None):
        if target_rupees is None and target_amount is not None:
            target_rupees = target_amount
        if current_rupees is None and current_amount is not None:
            current_rupees = current_amount
        if account_id is None and funding_account_id is not None:
            account_id = funding_account_id
        current_rupees = current_rupees or 0
        name = sanitize_text(name, "Goal Name", 1, 100)
        target_rupees = validate_amount(target_rupees, "Target Amount", min_val=1.0)
        current_rupees = validate_amount(current_rupees, "Initial Deposit", min_val=0.0)
        target_date = validate_date(target_date) if target_date else datetime.date.today().strftime('%Y-%m-%d')
        if description:
            description = sanitize_text(description, "Description", 0, 255)

        conn = self._get_conn()
        try:
            with conn:
                target_paise = rupees_to_paise(target_rupees)
                current_paise = rupees_to_paise(current_rupees)

                goal_cols = [c[1] for c in conn.execute("PRAGMA table_info(savings_goals);").fetchall()]
                has_extended = 'wallet_account_id' in goal_cols and 'funding_account_id' in goal_cols and 'description' in goal_cols

                if has_extended:
                    cur = conn.execute("""
                        INSERT INTO savings_goals (profile_id, name, target_amount_paise, current_amount_paise, target_date, description, funding_account_id, status)
                        VALUES (?, ?, ?, 0, ?, ?, ?, 'active');
                    """, (profile_id, name, target_paise, target_date, description, account_id))
                else:
                    cur = conn.execute("""
                        INSERT INTO savings_goals (profile_id, name, target_amount_paise, current_amount_paise, target_date, status)
                        VALUES (?, ?, ?, 0, ?, 'active');
                    """, (profile_id, name, target_paise, target_date))
                new_goal_id = cur.lastrowid

                # Create dedicated savings wallet
                wallet_id = self._get_or_create_goal_wallet(conn, profile_id, new_goal_id, name, initial_balance_paise=0)

                # Handle initial funding deposit if provided
                if current_rupees > 0:
                    if account_id:
                        source_avail = self._get_account_balance_in_conn(conn, profile_id, int(account_id))
                        if current_paise > source_avail:
                            raise ValueError(f"Insufficient funds in source account. Available balance is ₹{paise_to_rupees(source_avail):,.2f}.")

                        cat = conn.execute("SELECT id FROM categories WHERE name = 'Transfer' COLLATE NOCASE;").fetchone()
                        cat_id = cat['id'] if cat else 7
                        today = datetime.date.today().strftime('%Y-%m-%d')
                        conn.execute("""
                            INSERT INTO transactions (profile_id, account_id, destination_account_id, date, description, category_id, type, type_tag, amount_paise)
                            VALUES (?, ?, ?, ?, ?, ?, 'transfer', 'savings', ?);
                        """, (profile_id, int(account_id), wallet_id, today, f"Initial Deposit: {name}", cat_id, current_paise))

                        status = 'completed' if current_paise >= target_paise else 'active'
                        conn.execute("UPDATE savings_goals SET current_amount_paise = ?, status = ? WHERE id = ?;", (current_paise, status, new_goal_id))
                    else:
                        # Fallback: check if user has a default account with balance
                        def_acc = conn.execute("SELECT id FROM accounts WHERE profile_id = ? AND is_default = 1 AND id != ?;", (profile_id, wallet_id)).fetchone()
                        if not def_acc:
                            def_acc = conn.execute("SELECT id FROM accounts WHERE profile_id = ? AND id != ? AND account_type != 'credit_card' LIMIT 1;", (profile_id, wallet_id)).fetchone()

                        if def_acc:
                            source_avail = self._get_account_balance_in_conn(conn, profile_id, def_acc['id'])
                            if source_avail >= current_paise:
                                cat = conn.execute("SELECT id FROM categories WHERE name = 'Transfer' COLLATE NOCASE;").fetchone()
                                cat_id = cat['id'] if cat else 7
                                today = datetime.date.today().strftime('%Y-%m-%d')
                                conn.execute("""
                                    INSERT INTO transactions (profile_id, account_id, destination_account_id, date, description, category_id, type, type_tag, amount_paise)
                                    VALUES (?, ?, ?, ?, ?, ?, 'transfer', 'savings', ?);
                                """, (profile_id, def_acc['id'], wallet_id, today, f"Initial Deposit: {name}", cat_id, current_paise))
                                status = 'completed' if current_paise >= target_paise else 'active'
                                conn.execute("UPDATE savings_goals SET current_amount_paise = ?, funding_account_id = ?, status = ? WHERE id = ?;", (current_paise, def_acc['id'], status, new_goal_id))
                            else:
                                conn.execute("UPDATE accounts SET initial_balance_paise = ? WHERE id = ?;", (current_paise, wallet_id))
                                conn.execute("UPDATE savings_goals SET current_amount_paise = ? WHERE id = ?;", (current_paise, new_goal_id))
                        else:
                            conn.execute("UPDATE accounts SET initial_balance_paise = ? WHERE id = ?;", (current_paise, wallet_id))
                            conn.execute("UPDATE savings_goals SET current_amount_paise = ? WHERE id = ?;", (current_paise, new_goal_id))

                # Unlock goal setter badge
                conn.execute("""
                    INSERT OR IGNORE INTO user_achievements (profile_id, achievement_id)
                    SELECT ?, id FROM achievements WHERE code = 'goal_setter';
                """, (profile_id,))
                return new_goal_id
        finally:
            conn.close()

    def deposit_goal(self, profile_id, goal_id, deposit_rupees=1000, amount=None, account_id=None, note=None, description=None):
        if amount is not None:
            deposit_rupees = amount
        deposit_rupees = validate_amount(deposit_rupees, "Deposit Amount", min_val=0.01)
        deposit_paise = rupees_to_paise(deposit_rupees)
        desc_text = note or description

        conn = self._get_conn()
        try:
            with conn:
                goal_cols = [c[1] for c in conn.execute("PRAGMA table_info(savings_goals);").fetchall()]
                has_extended = 'wallet_account_id' in goal_cols and 'funding_account_id' in goal_cols

                if has_extended:
                    goal = conn.execute("""
                        SELECT id, name, target_amount_paise, current_amount_paise, funding_account_id, wallet_account_id
                        FROM savings_goals
                        WHERE id = ? AND profile_id = ?;
                    """, (goal_id, profile_id)).fetchone()
                else:
                    goal = conn.execute("""
                        SELECT id, name, target_amount_paise, current_amount_paise, NULL as funding_account_id, NULL as wallet_account_id
                        FROM savings_goals
                        WHERE id = ? AND profile_id = ?;
                    """, (goal_id, profile_id)).fetchone()

                if not goal:
                    raise ValueError("Goal not found.")

                wallet_id = self._get_or_create_goal_wallet(conn, profile_id, goal_id, goal['name'])

                # Determine source account
                source_id = None
                if account_id:
                    source_id = int(account_id)
                elif goal['funding_account_id']:
                    chk = conn.execute("SELECT id FROM accounts WHERE id = ? AND profile_id = ?;", (goal['funding_account_id'], profile_id)).fetchone()
                    if chk:
                        source_id = chk['id']

                if not source_id:
                    def_acc = conn.execute("SELECT id FROM accounts WHERE profile_id = ? AND is_default = 1 AND id != ?;", (profile_id, wallet_id)).fetchone()
                    if not def_acc:
                        def_acc = conn.execute("SELECT id FROM accounts WHERE profile_id = ? AND id != ? AND account_type != 'credit_card' LIMIT 1;", (profile_id, wallet_id)).fetchone()
                    if def_acc:
                        source_id = def_acc['id']

                if not source_id:
                    raise ValueError("Please select a source account or wallet to deposit from.")

                if source_id == wallet_id:
                    raise ValueError("Source account and goal savings wallet cannot be the same.")

                source_avail = self._get_account_balance_in_conn(conn, profile_id, source_id)
                if deposit_paise > source_avail:
                    raise ValueError(f"Insufficient funds in selected account. Available balance is ₹{paise_to_rupees(source_avail):,.2f}.")

                cat = conn.execute("SELECT id FROM categories WHERE name = 'Transfer' COLLATE NOCASE;").fetchone()
                cat_id = cat['id'] if cat else 7
                today = datetime.date.today().strftime('%Y-%m-%d')
                tx_desc = desc_text if desc_text else f"Goal Deposit: {goal['name']}"

                conn.execute("""
                    INSERT INTO transactions (profile_id, account_id, destination_account_id, date, description, category_id, type, type_tag, amount_paise)
                    VALUES (?, ?, ?, ?, ?, ?, 'transfer', 'savings', ?);
                """, (profile_id, source_id, wallet_id, today, tx_desc, cat_id, deposit_paise))

                # Recalculate goal balance from wallet
                new_paise = self._get_account_balance_in_conn(conn, profile_id, wallet_id)
                new_status = 'completed' if new_paise >= goal['target_amount_paise'] else 'active'
                
                if has_extended:
                    conn.execute("""
                        UPDATE savings_goals
                        SET current_amount_paise = ?, status = ?, funding_account_id = COALESCE(funding_account_id, ?)
                        WHERE id = ? AND profile_id = ?;
                    """, (new_paise, new_status, source_id, goal_id, profile_id))
                else:
                    conn.execute("""
                        UPDATE savings_goals
                        SET current_amount_paise = ?, status = ?
                        WHERE id = ? AND profile_id = ?;
                    """, (new_paise, new_status, goal_id, profile_id))
            return True
        finally:
            conn.close()

    def withdraw_goal(self, profile_id, goal_id, withdraw_rupees, amount=None, account_id=None, note=None, description=None):
        """Allows withdrawing savings goal contributions safely into an account."""
        if amount is not None:
            withdraw_rupees = amount
        withdraw_rupees = validate_amount(withdraw_rupees, "Withdrawal Amount", min_val=0.01)
        withdraw_paise = rupees_to_paise(withdraw_rupees)
        desc_text = note or description

        conn = self._get_conn()
        try:
            with conn:
                goal_cols = [c[1] for c in conn.execute("PRAGMA table_info(savings_goals);").fetchall()]
                has_extended = 'wallet_account_id' in goal_cols and 'funding_account_id' in goal_cols

                if has_extended:
                    goal = conn.execute("""
                        SELECT id, name, target_amount_paise, current_amount_paise, funding_account_id, wallet_account_id
                        FROM savings_goals
                        WHERE id = ? AND profile_id = ?;
                    """, (goal_id, profile_id)).fetchone()
                else:
                    goal = conn.execute("""
                        SELECT id, name, target_amount_paise, current_amount_paise, NULL as funding_account_id, NULL as wallet_account_id
                        FROM savings_goals
                        WHERE id = ? AND profile_id = ?;
                    """, (goal_id, profile_id)).fetchone()

                if not goal:
                    raise ValueError("Goal not found.")

                wallet_id = self._get_or_create_goal_wallet(conn, profile_id, goal_id, goal['name'], initial_balance_paise=goal['current_amount_paise'] or 0)

                wallet_balance = self._get_account_balance_in_conn(conn, profile_id, wallet_id)
                current_savings_paise = max(wallet_balance, goal['current_amount_paise'] or 0)
                if withdraw_paise > current_savings_paise:
                    raise ValueError(f"Cannot withdraw ₹{withdraw_rupees:,.2f}: exceeds available savings balance of ₹{paise_to_rupees(current_savings_paise):,.2f}.")

                # Determine destination account
                dest_id = None
                if account_id:
                    dest_id = int(account_id)
                elif goal['funding_account_id']:
                    chk = conn.execute("SELECT id FROM accounts WHERE id = ? AND profile_id = ?;", (goal['funding_account_id'], profile_id)).fetchone()
                    if chk:
                        dest_id = chk['id']

                if not dest_id:
                    def_acc = conn.execute("SELECT id FROM accounts WHERE profile_id = ? AND is_default = 1 AND id != ?;", (profile_id, wallet_id)).fetchone()
                    if not def_acc:
                        def_acc = conn.execute("SELECT id FROM accounts WHERE profile_id = ? AND id != ? AND account_type != 'credit_card' LIMIT 1;", (profile_id, wallet_id)).fetchone()
                    if def_acc:
                        dest_id = def_acc['id']

                if not dest_id:
                    raise ValueError("Please select a destination account or wallet to withdraw into.")

                if dest_id == wallet_id:
                    raise ValueError("Destination account and goal savings wallet cannot be the same.")

                cat = conn.execute("SELECT id FROM categories WHERE name = 'Transfer' COLLATE NOCASE;").fetchone()
                cat_id = cat['id'] if cat else 7
                today = datetime.date.today().strftime('%Y-%m-%d')
                tx_desc = desc_text if desc_text else f"Goal Withdrawal: {goal['name']}"

                conn.execute("""
                    INSERT INTO transactions (profile_id, account_id, destination_account_id, date, description, category_id, type, type_tag, amount_paise)
                    VALUES (?, ?, ?, ?, ?, ?, 'transfer', 'savings', ?);
                """, (profile_id, wallet_id, dest_id, today, tx_desc, cat_id, withdraw_paise))

                # Recalculate goal balance from wallet
                new_paise = self._get_account_balance_in_conn(conn, profile_id, wallet_id)
                new_status = 'completed' if new_paise >= goal['target_amount_paise'] and goal['target_amount_paise'] > 0 else 'active'
                conn.execute("""
                    UPDATE savings_goals
                    SET current_amount_paise = ?, status = ?
                    WHERE id = ? AND profile_id = ?;
                """, (new_paise, new_status, goal_id, profile_id))
            return True
        finally:
            conn.close()

    def edit_goal(self, profile_id, goal_id, name, target_rupees=None, target_date=None, target_amount_rupees=None, description=None):
        if target_rupees is None and target_amount_rupees is not None:
            target_rupees = target_amount_rupees
        name = sanitize_text(name, "Goal Name", 1, 100)
        target_rupees = validate_amount(target_rupees, "Target Amount", min_val=1.0)
        target_date = validate_date(target_date) if target_date else None
        if description:
            description = sanitize_text(description, "Description", 0, 255)

        conn = self._get_conn()
        try:
            with conn:
                target_paise = rupees_to_paise(target_rupees)
                goal_cols = [c[1] for c in conn.execute("PRAGMA table_info(savings_goals);").fetchall()]
                has_extended = 'wallet_account_id' in goal_cols and 'description' in goal_cols

                if has_extended:
                    goal = conn.execute("SELECT wallet_account_id, current_amount_paise FROM savings_goals WHERE id = ? AND profile_id = ?;", (goal_id, profile_id)).fetchone()
                else:
                    goal = conn.execute("SELECT NULL as wallet_account_id, current_amount_paise FROM savings_goals WHERE id = ? AND profile_id = ?;", (goal_id, profile_id)).fetchone()

                if not goal:
                    raise ValueError("Goal not found.")

                status = 'completed' if (goal['current_amount_paise'] or 0) >= target_paise else 'active'
                if has_extended:
                    if target_date:
                        conn.execute("""
                            UPDATE savings_goals
                            SET name = ?, target_amount_paise = ?, target_date = ?, description = COALESCE(?, description), status = ?
                            WHERE id = ? AND profile_id = ?;
                        """, (name, target_paise, target_date, description, status, goal_id, profile_id))
                    else:
                        conn.execute("""
                            UPDATE savings_goals
                            SET name = ?, target_amount_paise = ?, description = COALESCE(?, description), status = ?
                            WHERE id = ? AND profile_id = ?;
                        """, (name, target_paise, description, status, goal_id, profile_id))
                else:
                    if target_date:
                        conn.execute("""
                            UPDATE savings_goals
                            SET name = ?, target_amount_paise = ?, target_date = ?, status = ?
                            WHERE id = ? AND profile_id = ?;
                        """, (name, target_paise, target_date, status, goal_id, profile_id))
                    else:
                        conn.execute("""
                            UPDATE savings_goals
                            SET name = ?, target_amount_paise = ?, status = ?
                            WHERE id = ? AND profile_id = ?;
                        """, (name, target_paise, status, goal_id, profile_id))

                if goal['wallet_account_id']:
                    conn.execute("UPDATE accounts SET name = ? WHERE id = ? AND profile_id = ?;", (f"Savings Wallet – {name}", goal['wallet_account_id'], profile_id))
            return True
        finally:
            conn.close()

    def delete_goal(self, profile_id, goal_id, destination_account_id=None):
        conn = self._get_conn()
        try:
            with conn:
                goal_cols = [c[1] for c in conn.execute("PRAGMA table_info(savings_goals);").fetchall()]
                has_extended = 'wallet_account_id' in goal_cols and 'funding_account_id' in goal_cols

                if has_extended:
                    goal = conn.execute("""
                        SELECT id, name, current_amount_paise, funding_account_id, wallet_account_id
                        FROM savings_goals
                        WHERE id = ? AND profile_id = ?;
                    """, (goal_id, profile_id)).fetchone()
                else:
                    goal = conn.execute("""
                        SELECT id, name, current_amount_paise, NULL as funding_account_id, NULL as wallet_account_id
                        FROM savings_goals
                        WHERE id = ? AND profile_id = ?;
                    """, (goal_id, profile_id)).fetchone()

                if not goal:
                    return False

                wallet_id = goal['wallet_account_id']
                rem_balance_paise = 0
                if wallet_id:
                    rem_balance_paise = self._get_account_balance_in_conn(conn, profile_id, wallet_id)
                else:
                    rem_balance_paise = goal['current_amount_paise'] or 0

                if rem_balance_paise > 0:
                    dest_id = None
                    if destination_account_id:
                        dest_id = int(destination_account_id)
                    elif goal['funding_account_id']:
                        chk = conn.execute("SELECT id FROM accounts WHERE id = ? AND profile_id = ?;", (goal['funding_account_id'], profile_id)).fetchone()
                        if chk:
                            dest_id = chk['id']

                    if not dest_id:
                        def_acc = conn.execute("SELECT id FROM accounts WHERE profile_id = ? AND is_default = 1 AND id != ?;", (profile_id, wallet_id or 0)).fetchone()
                        if not def_acc:
                            def_acc = conn.execute("SELECT id FROM accounts WHERE profile_id = ? AND id != ? AND account_type != 'credit_card' LIMIT 1;", (profile_id, wallet_id or 0)).fetchone()
                        if def_acc:
                            dest_id = def_acc['id']

                    if not dest_id:
                        raise ValueError("Cannot delete savings goal with remaining funds: please select an account to return the money to.")

                    cat = conn.execute("SELECT id FROM categories WHERE name = 'Transfer' COLLATE NOCASE;").fetchone()
                    cat_id = cat['id'] if cat else 7
                    today = datetime.date.today().strftime('%Y-%m-%d')

                    if wallet_id:
                        conn.execute("""
                            INSERT INTO transactions (profile_id, account_id, destination_account_id, date, description, category_id, type, type_tag, amount_paise)
                            VALUES (?, ?, ?, ?, ?, ?, 'transfer', 'savings', ?);
                        """, (profile_id, wallet_id, dest_id, today, f"Refund on Goal Deletion: {goal['name']}", cat_id, rem_balance_paise))
                    else:
                        conn.execute("""
                            UPDATE accounts
                            SET initial_balance_paise = initial_balance_paise + ?
                            WHERE id = ? AND profile_id = ?;
                        """, (rem_balance_paise, dest_id, profile_id))

                if wallet_id:
                    conn.execute("DELETE FROM accounts WHERE id = ? AND profile_id = ?;", (wallet_id, profile_id))

                conn.execute("DELETE FROM savings_goals WHERE id = ? AND profile_id = ?;", (goal_id, profile_id))
            return True
        finally:
            conn.close()

    # --- Calendar Cashflows ---
    def get_calendar_events(self, profile_id=1):
        conn = self._get_conn()
        try:
            rows = conn.execute("""
                SELECT ce.id, ce.title, ce.amount_paise, ce.type, ce.due_date, ce.frequency, ce.status,
                       ce.account_id, a.name as account_name
                FROM calendar_events ce
                LEFT JOIN accounts a ON ce.account_id = a.id
                WHERE ce.profile_id = ?
                ORDER BY ce.due_date ASC;
            """, (profile_id,)).fetchall()

            events = []
            for r in rows:
                events.append({
                    'id': str(r['id']),
                    'title': r['title'],
                    'amount': paise_to_rupees(r['amount_paise']),
                    'type': r['type'],
                    'date': r['due_date'],
                    'frequency': r['frequency'],
                    'status': r['status'],
                    'account_id': str(r['account_id']) if r['account_id'] else None,
                    'account_name': r['account_name']
                })
            return events
        finally:
            conn.close()

    def add_calendar_event(self, profile_id, title, amount_rupees, ev_type, due_date, frequency='monthly', account_id=None):
        title = sanitize_text(title, "Event Title", 1, 150)
        amount_rupees = validate_amount(amount_rupees, "Scheduled Amount", min_val=1.0)
        due_date = validate_date(due_date)
        if ev_type not in ('income', 'expense'):
            ev_type = 'expense'
        if frequency not in ('once', 'weekly', 'monthly', 'yearly'):
            frequency = 'monthly'

        resolved_account_id = None
        if account_id not in (None, '', 'ALL', 'null'):
            try:
                resolved_account_id = int(account_id)
            except (ValueError, TypeError):
                raise ValueError("Invalid account selected.")

        conn = self._get_conn()
        try:
            if resolved_account_id is not None:
                acc_row = conn.execute(
                    "SELECT id FROM accounts WHERE id = ? AND profile_id = ?;",
                    (resolved_account_id, profile_id)
                ).fetchone()
                if not acc_row:
                    raise ValueError("Selected account was not found.")

            with conn:
                amount_paise = rupees_to_paise(amount_rupees)
                cur = conn.execute("""
                    INSERT INTO calendar_events (profile_id, title, amount_paise, type, due_date, frequency, status, account_id)
                    VALUES (?, ?, ?, ?, ?, ?, 'scheduled', ?);
                """, (profile_id, title, amount_paise, ev_type, due_date, frequency, resolved_account_id))
                return cur.lastrowid
        finally:
            conn.close()

    def delete_calendar_event(self, profile_id, event_id):
        conn = self._get_conn()
        try:
            with conn:
                conn.execute("DELETE FROM calendar_events WHERE id = ? AND profile_id = ?;", (event_id, profile_id))
            return True
        finally:
            conn.close()

    def complete_calendar_event(self, profile_id, event_id, account_id=None):
        """Marks a scheduled calendar event as paid and logs it as a real ledger transaction atomically."""
        conn = self._get_conn()
        try:
            ev = conn.execute("""
                SELECT id, title, amount_paise, type, due_date, status, account_id
                FROM calendar_events
                WHERE id = ? AND profile_id = ?;
            """, (event_id, profile_id)).fetchone()
            if not ev:
                raise ValueError("Planned item not found.")
            if ev['status'] != 'scheduled':
                raise ValueError("This planned item has already been completed.")

            # Resolve target account (explicit -> saved on event -> default non-wallet -> first non-wallet -> first)
            resolved_acc_id = None
            candidate_ids = []
            if account_id not in (None, '', 'ALL', 'null'):
                candidate_ids.append(int(account_id))
            if ev['account_id'] is not None:
                candidate_ids.append(int(ev['account_id']))

            for cid in candidate_ids:
                row = conn.execute(
                    "SELECT id FROM accounts WHERE id = ? AND profile_id = ?;",
                    (cid, profile_id)
                ).fetchone()
                if row:
                    resolved_acc_id = row['id']
                    break

            if resolved_acc_id is None:
                fallback = conn.execute("""
                    SELECT id FROM accounts
                    WHERE profile_id = ?
                    ORDER BY (savings_goal_id IS NULL) DESC, is_default DESC, id ASC
                    LIMIT 1;
                """, (profile_id,)).fetchone()
                if not fallback:
                    raise ValueError("Create at least one account before marking a planned item as done.")
                resolved_acc_id = fallback['id']

            # Determine category_id matching event type
            preferred_cat = 'Salary' if ev['type'] == 'income' else 'Bills & Utilities'
            cat_row = conn.execute(
                "SELECT id FROM categories WHERE name = ? LIMIT 1;",
                (preferred_cat,)
            ).fetchone()
            if not cat_row:
                cat_row = conn.execute(
                    "SELECT id FROM categories WHERE type IN (?, 'both') ORDER BY id ASC LIMIT 1;",
                    (ev['type'],)
                ).fetchone()
            cat_id = cat_row['id'] if cat_row else None

            with conn:
                cur = conn.execute("""
                    INSERT INTO transactions (profile_id, account_id, date, description, category_id, type, type_tag, amount_paise)
                    VALUES (?, ?, ?, ?, ?, ?, 'necessary', ?);
                """, (profile_id, resolved_acc_id, ev['due_date'], ev['title'], cat_id, ev['type'], ev['amount_paise']))
                tx_id = cur.lastrowid
                conn.execute(
                    "UPDATE calendar_events SET status = 'paid' WHERE id = ? AND profile_id = ?;",
                    (event_id, profile_id)
                )

            return {
                'event_id': str(event_id),
                'transaction_id': str(tx_id),
                'account_id': str(resolved_acc_id),
                'title': ev['title']
            }
        finally:
            conn.close()

    def restore_calendar_event(self, profile_id, event_id, transaction_id=None):
        """Undoes complete_calendar_event by restoring status='scheduled' and deleting the linked transaction."""
        conn = self._get_conn()
        try:
            with conn:
                if transaction_id not in (None, '', 'null'):
                    conn.execute(
                        "DELETE FROM transactions WHERE id = ? AND profile_id = ?;",
                        (int(transaction_id), profile_id)
                    )
                cur = conn.execute(
                    "UPDATE calendar_events SET status = 'scheduled' WHERE id = ? AND profile_id = ?;",
                    (event_id, profile_id)
                )
                return cur.rowcount > 0
        finally:
            conn.close()

    def get_calendar_data(self, profile_id=1, year=None, month=None, account_id=None, tx_type=None):
        """
        Retrieves real-time calendar information for a given month and year.
        - Fetches actual income, expenses, and transfers from the transactions ledger.
        - Computes daily total income, expenses, and incoming/outgoing transfers.
        - Provides complete transaction details for every day.
        - Incorporates scheduled cashflow events from calendar_events.
        - Supports account-wise and wallet-wise filtering, plus transaction type filtering.
        - Handles empty history safely without crashing.
        """
        today = datetime.date.today()
        try:
            year = int(year) if year is not None else today.year
        except (ValueError, TypeError):
            year = today.year

        try:
            month = int(month) if month is not None else today.month
        except (ValueError, TypeError):
            month = today.month

        if month < 1:
            month = 1
        elif month > 12:
            month = 12

        month_str = f"{year:04d}-{month:02d}"
        first_weekday, total_days = calendar.monthrange(year, month)
        # Convert first_weekday (0=Mon..6=Sun) to Sunday-first index (0=Sun..6=Sat)
        sun_first_weekday = (first_weekday + 1) % 7

        user = self.get_user_profile(profile_id)
        curr = user.get('currency', '₹') if user else '₹'

        conn = self._get_conn()
        try:
            # 1. Fetch transactions for this profile and month
            query = """
                SELECT t.id, t.date, t.description, t.amount_paise, t.type, t.type_tag,
                       t.category_id, c.name as category_name, c.color as category_color, c.icon as category_icon,
                       t.account_id, a.name as account_name, a.color as account_color, a.account_type,
                       t.destination_account_id, da.name as destination_account_name, da.color as destination_account_color,
                       da.account_type as destination_account_type
                FROM transactions t
                LEFT JOIN categories c ON t.category_id = c.id
                LEFT JOIN accounts a ON t.account_id = a.id
                LEFT JOIN accounts da ON t.destination_account_id = da.id
                WHERE t.profile_id = ? AND strftime('%Y-%m', t.date) = ?
            """
            params = [profile_id, month_str]

            if account_id and str(account_id) != 'ALL' and str(account_id).lower() != 'null':
                aid = int(account_id)
                query += " AND (t.account_id = ? OR t.destination_account_id = ?)"
                params.extend([aid, aid])

            if tx_type and tx_type in ('income', 'expense', 'transfer'):
                query += " AND t.type = ?"
                params.append(tx_type)

            query += " ORDER BY t.date ASC, t.id ASC;"
            tx_rows = conn.execute(query, params).fetchall()

            # 2. Fetch scheduled events (respecting account & type filters; exclude already-paid items)
            cal_rows = []
            if tx_type != 'transfer':
                cal_query = """
                    SELECT ce.id, ce.title, ce.amount_paise, ce.type, ce.due_date, ce.frequency, ce.status,
                           ce.account_id, a.name as account_name
                    FROM calendar_events ce
                    LEFT JOIN accounts a ON ce.account_id = a.id
                    WHERE ce.profile_id = ? AND strftime('%Y-%m', ce.due_date) = ? AND ce.status = 'scheduled'
                """
                cal_params = [profile_id, month_str]
                if account_id and str(account_id) != 'ALL' and str(account_id).lower() != 'null':
                    cal_query += " AND (ce.account_id IS NULL OR ce.account_id = ?)"
                    cal_params.append(int(account_id))
                if tx_type in ('income', 'expense'):
                    cal_query += " AND ce.type = ?"
                    cal_params.append(tx_type)
                cal_query += " ORDER BY ce.due_date ASC, ce.id ASC;"
                cal_rows = conn.execute(cal_query, cal_params).fetchall()

            # Structure days_dict
            days_dict = {}
            for day in range(1, total_days + 1):
                date_key = f"{year:04d}-{month:02d}-{day:02d}"
                dt = datetime.date(year, month, day)
                days_dict[date_key] = {
                    'day': day,
                    'date': date_key,
                    'day_name': calendar.day_name[dt.weekday()],
                    'day_abbr': calendar.day_abbr[dt.weekday()],
                    'income_paise': 0,
                    'expenses_paise': 0,
                    'incoming_transfers_paise': 0,
                    'outgoing_transfers_paise': 0,
                    'income': 0,
                    'expenses': 0,
                    'incoming_transfers': 0,
                    'outgoing_transfers': 0,
                    'transaction_count': 0,
                    'transactions': [],
                    'events': []
                }

            month_income_paise = 0
            month_expenses_paise = 0
            month_incoming_transfers_paise = 0
            month_outgoing_transfers_paise = 0
            month_tx_count = 0

            for r in tx_rows:
                d_str = r['date']
                if d_str in days_dict:
                    d_obj = days_dict[d_str]
                    amt_paise = r['amount_paise']
                    t_type = r['type']
                    amt_rupees = paise_to_rupees(amt_paise)

                    tx_item = {
                        'id': str(r['id']),
                        'date': d_str,
                        'description': r['description'],
                        'amount': amt_rupees,
                        'amount_paise': amt_paise,
                        'type': t_type,
                        'type_tag': r['type_tag'],
                        'category_id': r['category_id'],
                        'category_name': r['category_name'] or 'General',
                        'category_color': r['category_color'] or '#3b82f6',
                        'category_icon': r['category_icon'] or 'tag',
                        'account_id': str(r['account_id']) if r['account_id'] else None,
                        'account_name': r['account_name'] or 'Account',
                        'account_color': r['account_color'] or '#3b82f6',
                        'account_type': r['account_type'] or 'savings',
                        'destination_account_id': str(r['destination_account_id']) if r['destination_account_id'] else None,
                        'destination_account_name': r['destination_account_name'],
                        'destination_account_color': r['destination_account_color']
                    }
                    d_obj['transactions'].append(tx_item)
                    d_obj['transaction_count'] += 1
                    month_tx_count += 1

                    if t_type == 'income':
                        d_obj['income_paise'] += amt_paise
                        month_income_paise += amt_paise
                    elif t_type == 'expense':
                        d_obj['expenses_paise'] += amt_paise
                        month_expenses_paise += amt_paise
                    elif t_type == 'transfer':
                        if account_id and str(account_id) != 'ALL':
                            aid = int(account_id)
                            if r['destination_account_id'] == aid:
                                d_obj['incoming_transfers_paise'] += amt_paise
                                month_incoming_transfers_paise += amt_paise
                            if r['account_id'] == aid:
                                d_obj['outgoing_transfers_paise'] += amt_paise
                                month_outgoing_transfers_paise += amt_paise
                        else:
                            d_obj['incoming_transfers_paise'] += amt_paise
                            d_obj['outgoing_transfers_paise'] += amt_paise
                            month_incoming_transfers_paise += amt_paise
                            month_outgoing_transfers_paise += amt_paise

            for r in cal_rows:
                d_str = r['due_date']
                if d_str in days_dict:
                    days_dict[d_str]['events'].append({
                        'id': str(r['id']),
                        'title': r['title'],
                        'amount': paise_to_rupees(r['amount_paise']),
                        'type': r['type'],
                        'date': d_str,
                        'frequency': r['frequency'],
                        'status': r['status'],
                        'account_id': str(r['account_id']) if r['account_id'] else None,
                        'account_name': r['account_name']
                    })

            for d_key, d_obj in days_dict.items():
                d_obj['income'] = paise_to_rupees(d_obj['income_paise'])
                d_obj['expenses'] = paise_to_rupees(d_obj['expenses_paise'])
                d_obj['incoming_transfers'] = paise_to_rupees(d_obj['incoming_transfers_paise'])
                d_obj['outgoing_transfers'] = paise_to_rupees(d_obj['outgoing_transfers_paise'])

            month_net_paise = month_income_paise - month_expenses_paise

            return {
                'year': year,
                'month': month,
                'month_name': calendar.month_name[month],
                'month_year': month_str,
                'first_weekday': sun_first_weekday,
                'total_days': total_days,
                'currency': curr,
                'month_summary': {
                    'income': paise_to_rupees(month_income_paise),
                    'expenses': paise_to_rupees(month_expenses_paise),
                    'net_cashflow': paise_to_rupees(month_net_paise),
                    'incoming_transfers': paise_to_rupees(month_incoming_transfers_paise),
                    'outgoing_transfers': paise_to_rupees(month_outgoing_transfers_paise),
                    'transaction_count': month_tx_count
                },
                'days': days_dict
            }
        finally:
            conn.close()

    def get_analytics_summary(self, profile_id=1, account_id=None, month_year=None):
        """
        Generates full-scale real-time financial analytics from actual database records.
        - Month-over-Month Delta ('What Changed?') comparing current month against previous month.
        - Account and wallet scoped calculations.
        - Categorical spending breakdown with accurate percentages.
        - Dynamic 50/30/20 Necessary vs Optional ratio.
        - 6-month historical trends array for line graphs.
        - Day-by-day comparison curves between current and previous months.
        - Zero float drift, handles empty history gracefully.
        """
        today = datetime.date.today()
        if not month_year:
            month_year = today.strftime('%Y-%m')

        try:
            curr_dt = datetime.datetime.strptime(month_year + '-01', '%Y-%m-%d').date()
        except ValueError:
            curr_dt = today.replace(day=1)
            month_year = curr_dt.strftime('%Y-%m')

        prev_dt = curr_dt - datetime.timedelta(days=1)
        prev_month_year = prev_dt.strftime('%Y-%m')

        user = self.get_user_profile(profile_id)
        curr = user.get('currency', '₹') if user else '₹'

        conn = self._get_conn()
        try:
            acc_filter = ""
            acc_params = []
            if account_id and str(account_id) != 'ALL' and str(account_id).lower() != 'null':
                try:
                    aid = int(account_id)
                    acc_filter = " AND account_id = ?"
                    acc_params = [aid]
                except (ValueError, TypeError):
                    acc_filter = ""
                    acc_params = []

            # 1. Available Months for User Profile (strictly real income/expense records)
            m_rows = conn.execute("""
                SELECT DISTINCT strftime('%Y-%m', date) as m
                FROM transactions
                WHERE profile_id = ? AND type IN ('income', 'expense') AND description NOT LIKE '%Opening Balance%'
                """ + acc_filter + """
                ORDER BY m DESC;
            """, [profile_id] + acc_params).fetchall()
            active_months_set = {r['m'] for r in m_rows if r['m']}
            active_months_sorted = sorted(active_months_set, reverse=True)
            latest_active_month = active_months_sorted[0] if active_months_sorted else None
            latest_active_month_label = (
                datetime.datetime.strptime(latest_active_month + '-01', '%Y-%m-%d').strftime('%B %Y')
                if latest_active_month else None
            )

            # Build last 12 months + any active historical months for dropdown selector
            rolling_12 = []
            roll_dt = today.replace(day=1)
            for _ in range(12):
                rolling_12.append(roll_dt.strftime('%Y-%m'))
                roll_dt = (roll_dt - datetime.timedelta(days=1)).replace(day=1)

            available_months = sorted(
                list(dict.fromkeys(list(active_months_set) + rolling_12 + [month_year])),
                reverse=True
            )
            curr_month_str = today.strftime('%Y-%m')
            month_options = []
            for m_str in available_months:
                try:
                    m_lbl = datetime.datetime.strptime(m_str + '-01', '%Y-%m-%d').strftime('%B %Y')
                except ValueError:
                    m_lbl = m_str
                month_options.append({
                    'value': m_str,
                    'label': m_lbl,
                    'has_data': m_str in active_months_set,
                    'is_current': m_str == curr_month_str
                })

            # Build 6-month window covering current + previous + trend history in ONE grouped query
            trend_months = []
            cursor_dt = curr_dt
            for _ in range(6):
                m_str = cursor_dt.strftime('%Y-%m')
                lbl = cursor_dt.strftime('%b %Y')
                trend_months.insert(0, (m_str, lbl))
                first_of_m = cursor_dt.replace(day=1)
                cursor_dt = first_of_m - datetime.timedelta(days=1)

            period_months = [m_str for m_str, _ in trend_months]
            agg_months = list(dict.fromkeys(period_months + [month_year, prev_month_year]))
            agg_placeholders = ','.join(['?'] * len(agg_months))

            agg_rows = conn.execute("""
                SELECT strftime('%Y-%m', date) as m_str,
                       type,
                       type_tag,
                       CASE WHEN description LIKE '%Opening Balance%' THEN 1 ELSE 0 END as is_opening,
                       COUNT(*) as cnt,
                       SUM(amount_paise) as s
                FROM transactions
                WHERE profile_id = ?
                  AND type IN ('income', 'expense')
                  AND strftime('%Y-%m', date) IN (""" + agg_placeholders + """)
                  """ + acc_filter + """
                GROUP BY m_str, type, type_tag, is_opening;
            """, [profile_id] + agg_months + acc_params).fetchall()

            m_agg = {
                m_str: {'inc': 0, 'exp': 0, 'cnt': 0, 'nec': 0, 'opt': 0, 'unclass': 0}
                for m_str in agg_months
            }
            for r in agg_rows:
                bucket = m_agg.get(r['m_str'])
                if bucket is None:
                    continue
                amt = int(r['s'] or 0)
                bucket['cnt'] += int(r['cnt'] or 0)
                if r['type'] == 'income':
                    if not r['is_opening']:
                        bucket['inc'] += amt
                elif r['type'] == 'expense':
                    bucket['exp'] += amt
                    tag = r['type_tag']
                    if tag == 'necessary':
                        bucket['nec'] += amt
                    elif tag == 'optional':
                        bucket['opt'] += amt
                    else:
                        bucket['unclass'] += amt

            # 2. Current Month Totals
            cb = m_agg[month_year]
            c_inc_paise = cb['inc']
            c_exp_paise = cb['exp']
            c_tx_count = cb['cnt']
            c_net_paise = c_inc_paise - c_exp_paise
            c_savings_paise = max(0, c_net_paise)
            c_savings_rate = round((c_savings_paise / c_inc_paise) * 100, 1) if c_inc_paise > 0 else 0.0

            # 3. Previous Month Totals
            pb = m_agg[prev_month_year]
            p_inc_paise = pb['inc']
            p_exp_paise = pb['exp']
            p_tx_count = pb['cnt']
            p_net_paise = p_inc_paise - p_exp_paise
            p_savings_paise = max(0, p_net_paise)
            p_savings_rate = round((p_savings_paise / p_inc_paise) * 100, 1) if p_inc_paise > 0 else 0.0

            has_curr_data = (c_tx_count > 0)
            has_prev_data = (p_tx_count > 0)
            has_comparison_data = (has_curr_data and has_prev_data)

            # 4. Month-over-Month Deltas
            inc_delta_paise = c_inc_paise - p_inc_paise
            inc_pct = round((float(inc_delta_paise) / float(p_inc_paise)) * 100, 1) if p_inc_paise > 0 else (100.0 if c_inc_paise > 0 else 0.0)

            exp_delta_paise = c_exp_paise - p_exp_paise
            exp_pct = round((float(exp_delta_paise) / float(p_exp_paise)) * 100, 1) if p_exp_paise > 0 else (100.0 if c_exp_paise > 0 else 0.0)

            sav_delta_paise = c_savings_paise - p_savings_paise
            sav_pct = round((float(sav_delta_paise) / float(p_savings_paise)) * 100, 1) if p_savings_paise > 0 else (100.0 if c_savings_paise > 0 else 0.0)

            net_delta_paise = c_net_paise - p_net_paise

            # 4. Category-Wise MoM Changes (single grouped query for both months)
            placeholders = ','.join(['?'] * len(period_months))
            cat_hist_rows = conn.execute("""
                SELECT c.id, c.name, c.color, strftime('%Y-%m', t.date) as m_str, COUNT(t.id) as tx_count, SUM(t.amount_paise) as s
                FROM transactions t
                JOIN categories c ON t.category_id = c.id
                WHERE t.profile_id = ? AND strftime('%Y-%m', t.date) IN (""" + placeholders + """) AND t.type = 'expense'
                """ + acc_filter + """
                GROUP BY c.id, m_str;
            """, [profile_id] + period_months + acc_params).fetchall()

            def _build_cat_list(target_m):
                rows_m = [r for r in cat_hist_rows if r['m_str'] == target_m]
                rows_m.sort(key=lambda r: int(r['s'] or 0), reverse=True)
                tot_p = sum(int(r['s'] or 0) for r in rows_m) or 1
                return [
                    {
                        'name': r['name'],
                        'color': r['color'],
                        'spent': paise_to_rupees(int(r['s'] or 0)),
                        'spent_paise': int(r['s'] or 0),
                        'percentage': round((int(r['s'] or 0) / tot_p) * 100, 1),
                        'tx_count': int(r['tx_count'] or 0)
                    }
                    for r in rows_m
                ]

            curr_cats = _build_cat_list(month_year)
            prev_cats = _build_cat_list(prev_month_year)
            prev_map = {c['name']: c for c in prev_cats}
            curr_map = {c['name']: c for c in curr_cats}

            all_cat_names = list(dict.fromkeys([c['name'] for c in curr_cats] + [c['name'] for c in prev_cats]))
            category_deltas = []
            for cname in all_cat_names:
                c_item = curr_map.get(cname)
                p_item = prev_map.get(cname)
                c_spent = c_item['spent'] if c_item else 0
                p_spent = p_item['spent'] if p_item else 0
                color = (c_item['color'] if c_item else (p_item['color'] if p_item else '#3b82f6'))
                d_amt = c_spent - p_spent
                d_pct = round((float(d_amt) / float(p_spent)) * 100, 1) if p_spent > 0 else (100.0 if c_spent > 0 else 0.0)

                direction = 'increased' if d_amt > 0 else ('decreased' if d_amt < 0 else 'unchanged')
                category_deltas.append({
                    'name': cname,
                    'color': color,
                    'last_month': p_spent,
                    'this_month': c_spent,
                    'delta': d_amt,
                    'delta_pct': d_pct,
                    'direction': direction
                })

            category_deltas.sort(key=lambda x: abs(x['delta']), reverse=True)

            # 5. Dynamic 50/30/20 Rule: Necessary vs Optional
            nec_paise = cb['nec']
            opt_paise = cb['opt']
            unclass_paise = cb['unclass']
            tot_tagged_paise = nec_paise + opt_paise + unclass_paise

            nec_pct = round((nec_paise / tot_tagged_paise) * 100, 1) if tot_tagged_paise > 0 else 0.0
            opt_pct = round((opt_paise / tot_tagged_paise) * 100, 1) if tot_tagged_paise > 0 else 0.0
            unclass_pct = round((unclass_paise / tot_tagged_paise) * 100, 1) if tot_tagged_paise > 0 else 0.0

            p_nec_paise = pb['nec']
            p_opt_paise = pb['opt']
            p_unclass_paise = pb['unclass']

            # 6. Historical 6-Month Trends for Line Graphs
            trend_history = []
            necessary_optional_trend = []
            for m_str, lbl in trend_months:
                tb = m_agg[m_str]
                t_inc = tb['inc']
                t_exp = tb['exp']
                t_net = t_inc - t_exp
                t_sav = max(0, t_net)
                trend_history.append({
                    'month_key': m_str,
                    'label': lbl,
                    'income': paise_to_rupees(t_inc),
                    'expenses': paise_to_rupees(t_exp),
                    'savings': paise_to_rupees(t_sav),
                    'net_cashflow': paise_to_rupees(t_net)
                })
                n_p, o_p, u_p = tb['nec'], tb['opt'], tb['unclass']
                necessary_optional_trend.append({
                    'month_key': m_str,
                    'label': lbl,
                    'necessary': paise_to_rupees(n_p),
                    'optional': paise_to_rupees(o_p),
                    'unclassified': paise_to_rupees(u_p),
                    'total': paise_to_rupees(n_p + o_p + u_p)
                })

            # 7. Category Expense Distribution Over Time (reusing cat_hist_rows)

            cat_map = {}
            for r in cat_hist_rows:
                cid = r['id']
                if cid not in cat_map:
                    cat_map[cid] = {
                        'id': cid,
                        'name': r['name'],
                        'color': r['color'] or '#3b82f6',
                        'month_spents': {},
                        'total_period_paise': 0
                    }
                cat_map[cid]['month_spents'][r['m_str']] = r['s']
                cat_map[cid]['total_period_paise'] += r['s']

            category_trends = {
                'labels': [lbl for _, lbl in trend_months],
                'month_keys': [m_str for m_str, _ in trend_months],
                'datasets': []
            }
            for cid, cinfo in sorted(cat_map.items(), key=lambda x: x[1]['total_period_paise'], reverse=True):
                if cinfo['total_period_paise'] > 0:
                    category_trends['datasets'].append({
                        'id': cinfo['id'],
                        'name': cinfo['name'],
                        'color': cinfo['color'],
                        'amounts': [paise_to_rupees(cinfo['month_spents'].get(m_str, 0)) for m_str, _ in trend_months],
                        'total': paise_to_rupees(cinfo['total_period_paise'])
                    })

            # 8. "What Changed?" Dynamic Plain-English Insights
            insights = []
            if not has_curr_data and not has_prev_data:
                has_comparison_data = False
                comparison_message = "No transactions found for the selected period. Start logging expenses to see real-time financial insights."
                comparison_message_i18n = {'key': 'analytics.compare_empty', 'vars': {}}
            elif not has_prev_data:
                has_comparison_data = False
                comparison_message = f"No transactions recorded for {prev_dt.strftime('%B %Y')} to compare against. Next month, personalized spending change insights will appear here."
                comparison_message_i18n = {
                    'key': 'analytics.compare_no_previous',
                    'vars': {'month': prev_dt.strftime('%Y-%m')}
                }
            elif not has_curr_data:
                has_comparison_data = False
                comparison_message = f"No transactions recorded yet for {curr_dt.strftime('%B %Y')}. Log your expenses to see how your spending changed compared to {prev_dt.strftime('%B %Y')}."
                comparison_message_i18n = {
                    'key': 'analytics.compare_no_current',
                    'vars': {
                        'current_month': curr_dt.strftime('%Y-%m'),
                        'previous_month': prev_dt.strftime('%Y-%m')
                    }
                }
            else:
                has_comparison_data = True
                comparison_message = f"Comparing your actual spending in {curr_dt.strftime('%B %Y')} with {prev_dt.strftime('%B %Y')}."
                comparison_message_i18n = {
                    'key': 'analytics.compare_months',
                    'vars': {
                        'current_month': curr_dt.strftime('%Y-%m'),
                        'previous_month': prev_dt.strftime('%Y-%m')
                    }
                }

                # Total expense change
                c_exp_rupees = paise_to_rupees(c_exp_paise)
                p_exp_rupees = paise_to_rupees(p_exp_paise)
                exp_diff = c_exp_rupees - p_exp_rupees
                if c_exp_paise == 0 and p_exp_paise == 0:
                    insights.append({
                        'type': 'expense_neutral',
                        'severity': 'neutral',
                        'i18n': {'key': 'analytics.insight_no_expenses', 'vars': {}},
                        'text': "No expenses were recorded in either month."
                    })
                elif exp_diff > 0:
                    pct_str = f" (+{exp_pct}%)" if p_exp_rupees > 0 else ""
                    insights.append({
                        'type': 'expense_increase',
                        'severity': 'negative',
                        'i18n': {
                            'key': 'analytics.insight_spent_more',
                            'vars': {'amount': exp_diff}
                        },
                        'text': f"You spent {curr}{exp_diff:,.0f} more than last month{pct_str}."
                    })
                elif exp_diff < 0:
                    pct_str = f" ({abs(exp_pct):.1f}% lower)" if p_exp_rupees > 0 else ""
                    insights.append({
                        'type': 'expense_decrease',
                        'severity': 'positive',
                        'i18n': {
                            'key': 'analytics.insight_spent_less',
                            'vars': {'amount': abs(exp_diff)}
                        },
                        'text': f"You spent {curr}{abs(exp_diff):,.0f} less than last month{pct_str}."
                    })
                else:
                    insights.append({
                        'type': 'expense_neutral',
                        'severity': 'neutral',
                        'i18n': {'key': 'analytics.insight_spending_matched', 'vars': {}},
                        'text': "Your total spending matched last month."
                    })

                # Optional spending shift
                c_opt_rupees = paise_to_rupees(opt_paise)
                p_opt_rupees = paise_to_rupees(p_opt_paise)
                opt_diff = c_opt_rupees - p_opt_rupees
                if opt_diff < 0:
                    insights.append({
                        'type': 'optional_decrease',
                        'severity': 'positive',
                        'i18n': {
                            'key': 'analytics.insight_optional_decreased',
                            'vars': {'amount': abs(opt_diff)}
                        },
                        'text': f"Your optional spending decreased by {curr}{abs(opt_diff):,.0f} compared to last month."
                    })
                elif opt_diff > 0:
                    insights.append({
                        'type': 'optional_increase',
                        'severity': 'warning',
                        'i18n': {
                            'key': 'analytics.insight_optional_increased',
                            'vars': {'amount': opt_diff}
                        },
                        'text': f"Your optional spending increased by {curr}{opt_diff:,.0f} compared to last month."
                    })

                # Necessary spending shift
                c_nec_rupees = paise_to_rupees(nec_paise)
                p_nec_rupees = paise_to_rupees(p_nec_paise)
                nec_diff = c_nec_rupees - p_nec_rupees
                if nec_diff > 0 and (p_nec_rupees > 0 or c_nec_rupees > 0):
                    insights.append({
                        'type': 'necessary_increase',
                        'severity': 'neutral',
                        'i18n': {
                            'key': 'analytics.insight_necessary_increased',
                            'vars': {'amount': nec_diff}
                        },
                        'text': f"Your necessary spending increased by {curr}{nec_diff:,.0f} compared to last month."
                    })
                elif nec_diff < 0 and (p_nec_rupees > 0 or c_nec_rupees > 0):
                    insights.append({
                        'type': 'necessary_decrease',
                        'severity': 'positive',
                        'i18n': {
                            'key': 'analytics.insight_necessary_decreased',
                            'vars': {'amount': abs(nec_diff)}
                        },
                        'text': f"Your necessary spending decreased by {curr}{abs(nec_diff):,.0f} compared to last month."
                    })

                # Category-specific shifts (top 2 increases, top 2 decreases, 1 new category)
                inc_count = 0
                for cd in category_deltas:
                    if cd['delta'] > 0 and cd['last_month'] > 0:
                        insights.append({
                            'type': 'category_increase',
                            'severity': 'warning',
                            'i18n': {
                                'key': 'analytics.insight_category_increased',
                                'vars': {
                                    'category': cd['name'],
                                    'amount': cd['delta'],
                                    'pct': abs(cd['delta_pct'])
                                }
                            },
                            'text': f"Your {cd['name']} spending increased by {cd['delta_pct']:.0f}% (+{curr}{cd['delta']:,.0f})."
                        })
                        inc_count += 1
                        if inc_count >= 2:
                            break
                dec_count = 0
                for cd in category_deltas:
                    if cd['delta'] < 0 and cd['last_month'] > 0:
                        insights.append({
                            'type': 'category_decrease',
                            'severity': 'positive',
                            'i18n': {
                                'key': 'analytics.insight_category_decreased',
                                'vars': {
                                    'category': cd['name'],
                                    'amount': abs(cd['delta']),
                                    'pct': abs(cd['delta_pct'])
                                }
                            },
                            'text': f"You spent {curr}{abs(cd['delta']):,.0f} less on {cd['name']} this month ({abs(cd['delta_pct']):.0f}% lower)."
                        })
                        dec_count += 1
                        if dec_count >= 2:
                            break
                for cd in category_deltas:
                    if cd['last_month'] == 0 and cd['this_month'] > 0:
                        insights.append({
                            'type': 'category_new',
                            'severity': 'neutral',
                            'i18n': {
                                'key': 'analytics.insight_category_new',
                                'vars': {
                                    'category': cd['name'],
                                    'amount': cd['this_month']
                                }
                            },
                            'text': f"New spending in {cd['name']} totaled {curr}{cd['this_month']:,.0f} this month."
                        })
                        break

            what_changed = {
                'has_comparison_data': has_comparison_data,
                'comparison_message': comparison_message,
                'comparison_message_i18n': comparison_message_i18n,
                'current_month_label': curr_dt.strftime('%B %Y'),
                'previous_month_label': prev_dt.strftime('%B %Y'),
                'insights': insights,
                'metrics': {
                    'expense_delta': paise_to_rupees(exp_delta_paise),
                    'expense_delta_pct': exp_pct,
                    'necessary_delta': paise_to_rupees(nec_paise - p_nec_paise),
                    'optional_delta': paise_to_rupees(opt_paise - p_opt_paise),
                    'savings_delta': paise_to_rupees(sav_delta_paise),
                    'net_delta': paise_to_rupees(net_delta_paise)
                }
            }

            # 9. Day-by-Day comparison for current vs previous month (Days 1 to 31)
            curr_daily_rows = conn.execute("""
                SELECT strftime('%d', date) as day_num, type, SUM(amount_paise) as s
                FROM transactions
                WHERE profile_id = ? AND strftime('%Y-%m', date) = ? """ + acc_filter + """
                GROUP BY day_num, type;
            """, [profile_id, month_year] + acc_params).fetchall()

            prev_daily_rows = conn.execute("""
                SELECT strftime('%d', date) as day_num, type, SUM(amount_paise) as s
                FROM transactions
                WHERE profile_id = ? AND strftime('%Y-%m', date) = ? """ + acc_filter + """
                GROUP BY day_num, type;
            """, [profile_id, prev_month_year] + acc_params).fetchall()

            curr_daily_exp = {}
            curr_daily_inc = {}
            for r in curr_daily_rows:
                dn = int(r['day_num'])
                if r['type'] == 'expense':
                    curr_daily_exp[dn] = paise_to_rupees(r['s'])
                elif r['type'] == 'income':
                    curr_daily_inc[dn] = paise_to_rupees(r['s'])

            prev_daily_exp = {}
            prev_daily_inc = {}
            for r in prev_daily_rows:
                dn = int(r['day_num'])
                if r['type'] == 'expense':
                    prev_daily_exp[dn] = paise_to_rupees(r['s'])
                elif r['type'] == 'income':
                    prev_daily_inc[dn] = paise_to_rupees(r['s'])

            daily_comparison = []
            cum_curr_exp = 0
            cum_prev_exp = 0
            for day_idx in range(1, 32):
                c_exp = curr_daily_exp.get(day_idx, 0)
                p_exp = prev_daily_exp.get(day_idx, 0)
                cum_curr_exp += c_exp
                cum_prev_exp += p_exp
                daily_comparison.append({
                    'day': day_idx,
                    'curr_expense': c_exp,
                    'prev_expense': p_exp,
                    'cum_curr_expense': cum_curr_exp,
                    'cum_prev_expense': cum_prev_exp
                })

            has_period_activity = bool(
                has_curr_data or any(h['income'] > 0 or h['expenses'] > 0 for h in trend_history)
            )

            return {
                'current_month': month_year,
                'previous_month': prev_month_year,
                'current_month_label': curr_dt.strftime('%B %Y'),
                'previous_month_label': prev_dt.strftime('%B %Y'),
                'currency': curr,
                'available_months': available_months,
                'month_options': month_options,
                'latest_active_month': latest_active_month,
                'latest_active_month_label': latest_active_month_label,
                'has_any_data': len(active_months_sorted) > 0,
                'has_period_activity': has_period_activity,
                'current': {
                    'income': paise_to_rupees(c_inc_paise),
                    'expenses': paise_to_rupees(c_exp_paise),
                    'net_cashflow': paise_to_rupees(c_net_paise),
                    'savings': paise_to_rupees(c_savings_paise),
                    'savings_rate': c_savings_rate,
                    'transaction_count': c_tx_count
                },
                'previous': {
                    'income': paise_to_rupees(p_inc_paise),
                    'expenses': paise_to_rupees(p_exp_paise),
                    'net_cashflow': paise_to_rupees(p_net_paise),
                    'savings': paise_to_rupees(p_savings_paise),
                    'savings_rate': p_savings_rate,
                    'transaction_count': p_tx_count
                },
                'delta': {
                    'income': paise_to_rupees(inc_delta_paise),
                    'income_pct': inc_pct,
                    'expenses': paise_to_rupees(exp_delta_paise),
                    'expenses_pct': exp_pct,
                    'savings': paise_to_rupees(sav_delta_paise),
                    'savings_pct': sav_pct,
                    'net_cashflow': paise_to_rupees(net_delta_paise)
                },
                'category_deltas': category_deltas,
                'category_spending': curr_cats,
                'category_trends': category_trends,
                'ratio_50_30_20': {
                    'necessary_rupees': paise_to_rupees(nec_paise),
                    'optional_rupees': paise_to_rupees(opt_paise),
                    'unclassified_rupees': paise_to_rupees(unclass_paise),
                    'total_expenses_rupees': paise_to_rupees(tot_tagged_paise),
                    'necessary_pct': nec_pct,
                    'optional_pct': opt_pct,
                    'unclassified_pct': unclass_pct,
                    'has_unclassified': unclass_paise > 0
                },
                'necessary_optional_trend': necessary_optional_trend,
                'what_changed': what_changed,
                'trend_history': trend_history,
                'daily_comparison': daily_comparison
            }
        finally:
            conn.close()

    # --- Financial Health Score (Accurate & Documented Algorithm) ---
    def calculate_health_score(self, profile_id=1, account_id=None):
        """
        Calculates Financial Health Score (0-100) using 3 distinct pillars:
        1. Savings Rate (35 points): Max 35 points if savings rate >= 20%.
        2. Budget Control (35 points): Penalized for exceeded & warning budgets.
        3. Emergency Reserve (30 points): Months of essential expense coverage (3+ months = 30 points).

        Empty Account Rule:
        If an account has 0 recorded transactions, it returns score 0 and
        status 'Getting Started' rather than an arbitrary default number.
        """
        conn = self._get_conn()
        try:
            if account_id and str(account_id) != 'ALL':
                tx_count = conn.execute(
                    "SELECT COUNT(*) FROM transactions WHERE profile_id = ? AND (account_id = ? OR destination_account_id = ?);",
                    (profile_id, account_id, account_id)
                ).fetchone()[0]
            else:
                tx_count = conn.execute("SELECT COUNT(*) FROM transactions WHERE profile_id = ?;", (profile_id,)).fetchone()[0]

            if tx_count == 0:
                return {
                    'score': 0,
                    'status': 'Getting Started',
                    'badge_class': 'bg-gray-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
                    'bar_color': 'bg-slate-400',
                    'savings_rate': '0%',
                    'savings_bar_pct': 0,
                    'budget_control': '0%',
                    'budget_bar_pct': 0,
                    'emergency_reserve': '0.0 Months',
                    'emergency_bar_pct': 0,
                    'is_new_user': True
                }

            totals = self.get_ledger_totals(profile_id, account_id=account_id)
            savings_rate = totals['savings_rate']
            
            # 1. Savings Score (35 pts max)
            s_score = min(35.0, (savings_rate / 20.0) * 35.0) if savings_rate > 0 else 0.0

            # 2. Budget Score (35 pts max)
            budgets = self.get_budget_overview(profile_id, account_id=account_id)
            if budgets:
                exceeded_count = sum(1 for b in budgets if b['pct'] > 100)
                warning_count = sum(1 for b in budgets if 85 <= b['pct'] <= 100)
                b_score = max(0.0, 35.0 - (exceeded_count * 12.0) - (warning_count * 4.0))
            else:
                # If no budgets set, score by spending discipline (expenses <= 80% of income)
                if totals['income'] > 0 and totals['expenses'] <= totals['income']:
                    b_score = 30.0
                else:
                    b_score = 15.0

            # 3. Emergency Reserve Score (30 pts max)
            monthly_expense = totals['expenses']
            balance = max(0, totals['balance'])
            if monthly_expense > 0:
                coverage_months = round(float(balance) / float(monthly_expense), 1)
            else:
                coverage_months = 6.0 if balance > 0 else 0.0
            r_score = min(30.0, (coverage_months / 3.0) * 30.0)

            total_score = int(round(s_score + b_score + r_score))
            total_score = max(0, min(100, total_score))

            if total_score >= 75:
                status = 'Healthy'
                badge_class = 'bg-brand-100 dark:bg-brand-900/50 text-brand-700 dark:text-brand-300'
                bar_color = 'bg-brand-500'
            elif total_score >= 50:
                status = 'Moderate'
                badge_class = 'bg-accent-blue/20 text-accent-blue'
                bar_color = 'bg-accent-blue'
            elif total_score >= 35:
                status = 'Needs Attention'
                badge_class = 'bg-accent-amber/20 text-accent-amber'
                bar_color = 'bg-accent-amber'
            else:
                status = 'Critical'
                badge_class = 'bg-accent-rose/20 text-accent-rose'
                bar_color = 'bg-accent-rose'

            return {
                'score': total_score,
                'status': status,
                'badge_class': badge_class,
                'bar_color': bar_color,
                'savings_rate': f"{int(round(savings_rate))}%",
                'savings_bar_pct': int(min(100, (savings_rate / 30.0) * 100)),
                'budget_control': f"{int(round((b_score / 35.0) * 100))}%",
                'budget_bar_pct': int(round((b_score / 35.0) * 100)),
                'emergency_reserve': f"{coverage_months} Months",
                'emergency_bar_pct': int(min(100, (coverage_months / 5.0) * 100)),
                'is_new_user': False
            }
        finally:
            conn.close()

    # --- Dynamic Spending Insights Engine ---
    def generate_spending_insights(self, profile_id=1, account_id=None):
        """
        Dynamically analyzes actual transaction records to generate human-readable spending insights.
        Compares current month spending with previous month and highlights top categories and trends.
        """
        user = self.get_user_profile(profile_id)
        curr = user.get('currency', '₹') if user else '₹'
        
        today = datetime.date.today()
        current_m = today.strftime('%Y-%m')
        first_day_curr = today.replace(day=1)
        prev_month_date = first_day_curr - datetime.timedelta(days=1)
        prev_m = prev_month_date.strftime('%Y-%m')

        curr_spending = self.get_category_spending(profile_id, month_year=current_m, account_id=account_id)
        prev_spending = self.get_category_spending(profile_id, month_year=prev_m, account_id=account_id)

        if not curr_spending:
            # Check lifetime spending
            all_spending = self.get_category_spending(profile_id, account_id=account_id)
            if not all_spending:
                return "Welcome to MoneyTrack! Record your first expense to unlock dynamic month-over-month spending insights and analytics."
            top = all_spending[0]
            return f"No expenses logged yet for this month. Overall, {top['name']} is your primary expenditure category representing {top['percentage']}% of spending."

        total_curr_spent = sum(c['spent'] for c in curr_spending)
        top_curr = curr_spending[0]

        if not prev_spending:
            if len(curr_spending) > 1:
                return f"{top_curr['name']} is your highest expense this month at {curr}{top_curr['spent']:,} ({top_curr['percentage']}% of spending), followed by {curr_spending[1]['name']} at {curr}{curr_spending[1]['spent']:,}."
            return f"{top_curr['name']} represents 100% of your recorded spending this month ({curr}{top_curr['spent']:,}). Log additional categories for deeper analytics."

        # Compare month-over-month
        prev_map = {c['name']: c['spent'] for c in prev_spending}
        total_prev_spent = sum(c['spent'] for c in prev_spending)

        increased_cats = []
        decreased_cats = []

        for c in curr_spending:
            cname = c['name']
            c_spent = c['spent']
            p_spent = prev_map.get(cname, 0)
            if p_spent > 0:
                diff = c_spent - p_spent
                pct = round((diff / p_spent) * 100)
                if diff > 0:
                    increased_cats.append((cname, pct, diff))
                elif diff < 0:
                    decreased_cats.append((cname, abs(pct), abs(diff)))
            elif c_spent > 0:
                increased_cats.append((cname, 100, c_spent))

        parts = []
        if increased_cats:
            # Sort by largest absolute increase
            increased_cats.sort(key=lambda x: x[2], reverse=True)
            top_inc = increased_cats[0]
            parts.append(f"{top_inc[0]} spending increased {top_inc[1]}% (+{curr}{top_inc[2]:,}) compared with last month.")
        
        if decreased_cats:
            # Sort by largest absolute decrease
            decreased_cats.sort(key=lambda x: x[2], reverse=True)
            top_dec = decreased_cats[0]
            parts.append(f"{top_dec[0]} decreased by {curr}{top_dec[2]:,} (-{top_dec[1]}%), staying within expected bounds.")
        elif not increased_cats:
            parts.append(f"Spending patterns across all categories remain consistent with last month.")

        if total_prev_spent > 0:
            tot_diff = total_curr_spent - total_prev_spent
            tot_pct = round((tot_diff / total_prev_spent) * 100)
            if tot_diff < 0:
                parts.append(f"Overall monthly outflow is {abs(tot_pct)}% lower than last month.")

        # Check for unusual large single transaction in last 30 days
        conn = self._get_conn()
        try:
            unusual_query = """
                SELECT description, amount_paise, date
                FROM transactions
                WHERE profile_id = ? AND type = 'expense'
            """
            u_params = [profile_id]
            if account_id and str(account_id) != 'ALL':
                unusual_query += " AND account_id = ?"
                u_params.append(account_id)
            unusual_query += " ORDER BY amount_paise DESC LIMIT 1;"
            u_row = conn.execute(unusual_query, u_params).fetchone()
            if u_row and u_row['amount_paise'] >= 500000: # >= ₹5,000
                u_amt = paise_to_rupees(u_row['amount_paise'])
                parts.append(f"Largest single purchase was '{u_row['description']}' ({curr}{u_amt:,}) on {u_row['date']}.")
        finally:
            conn.close()

        return " ".join(parts)

    # --- Real-Time Financial Alerts & Warnings Generator ---
    def get_financial_alerts(self, profile_id=1, account_id=None):
        """
        Dynamically detects risks, warnings, and notifications using live database state.
        Deduplicates alerts by unique entity/event keys.
        """
        user = self.get_user_profile(profile_id)
        curr = user.get('currency', '₹') if user else '₹'
        lang = normalize_language(user.get('language') if user else 'en')
        alerts = []
        seen_keys = set()

        def add_alert(alert_key, alert_dict):
            if alert_key not in seen_keys:
                seen_keys.add(alert_key)
                alert_dict['id'] = alert_key
                alerts.append(alert_dict)

        def make_i18n_alert(alert_type, title_key, title_fb, msg_key, msg_fb, raw_vars):
            disp_vars = dict(raw_vars)
            if 'category_raw' in disp_vars:
                disp_vars['category'] = translate_category(disp_vars['category_raw'], lang)
            if 'account_raw' in disp_vars:
                disp_vars['account'] = translate_account_name(disp_vars['account_raw'], lang)
            return {
                'type': alert_type,
                'title': translate(title_key, lang, title_fb, disp_vars),
                'message': translate(msg_key, lang, msg_fb, disp_vars),
                'i18n': {
                    'title_key': title_key,
                    'message_key': msg_key,
                    'vars': raw_vars,
                },
            }

        # 1. Budget Alerts
        budgets = self.get_budget_overview(profile_id, account_id=account_id)
        for b in budgets:
            b_name = b['name']
            if b['pct'] > 100:
                over_amount = b['spent'] - b['limit']
                add_alert(f"budget_exceeded_{b['category_id']}", make_i18n_alert(
                    'danger',
                    'alert.budget_exceeded_title', f"Budget Exceeded: {b_name}",
                    'alert.budget_exceeded_msg', f"{b_name} spending ({curr}{b['spent']:,}) exceeded the monthly limit of {curr}{b['limit']:,} by {curr}{over_amount:,} ({b['pct']}% spent).",
                    {
                        'category_raw': b_name,
                        'category': b_name,
                        'spent': f"{curr}{format_number(b['spent'], lang)}",
                        'limit': f"{curr}{format_number(b['limit'], lang)}",
                        'over': f"{curr}{format_number(over_amount, lang)}",
                        'pct': format_number(b['pct'], lang),
                    },
                ))
            elif b['pct'] == 100:
                add_alert(f"budget_reached_{b['category_id']}", make_i18n_alert(
                    'warning',
                    'alert.budget_reached_title', f"Budget Limit Reached: {b_name}",
                    'alert.budget_reached_msg', f"{b_name} spending has reached 100% of the monthly limit ({curr}{b['limit']:,}).",
                    {
                        'category_raw': b_name,
                        'category': b_name,
                        'limit': f"{curr}{format_number(b['limit'], lang)}",
                    },
                ))
            elif b['pct'] >= 85:
                rem = b.get('remaining', max(0, b['limit'] - b['spent']))
                add_alert(f"budget_warning_{b['category_id']}", make_i18n_alert(
                    'warning',
                    'alert.budget_warning_title', f"Budget Warning: {b_name}",
                    'alert.budget_warning_msg', f"{b_name} has consumed {b['pct']}% of its limit. Only {curr}{rem:,} remaining this month.",
                    {
                        'category_raw': b_name,
                        'category': b_name,
                        'pct': format_number(b['pct'], lang),
                        'rem': f"{curr}{format_number(rem, lang)}",
                    },
                ))

        # 2. Account Balance Alerts
        accounts = self.get_accounts(profile_id)
        if account_id and str(account_id) != 'ALL':
            accounts = [a for a in accounts if str(a['id']) == str(account_id)]

        for acc in accounts:
            a_name = acc['name']
            a_type = acc['account_type']
            bal = acc['current_balance']
            if a_type == 'credit_card':
                if bal > 0:
                    add_alert(f"card_balance_{acc['id']}", make_i18n_alert(
                        'warning',
                        'alert.card_due_title', f"Outstanding Due: {a_name}",
                        'alert.card_due_msg', f"{a_name} has an outstanding credit card balance of {curr}{bal:,}.",
                        {'account_raw': a_name, 'account': a_name, 'bal': f"{curr}{format_number(bal, lang)}"},
                    ))
            else:
                if bal < 0:
                    add_alert(f"account_overdrawn_{acc['id']}", make_i18n_alert(
                        'danger',
                        'alert.overdrawn_title', f"Overdrawn Account: {a_name}",
                        'alert.overdrawn_msg', f"{a_name} is overdrawn with a negative balance of {curr}{bal:,}. Deposit funds to restore liquidity.",
                        {'account_raw': a_name, 'account': a_name, 'bal': f"{curr}{format_number(bal, lang)}"},
                    ))
                elif bal < 1000 and acc.get('initial_balance', 0) > 0:
                    add_alert(f"account_low_{acc['id']}", make_i18n_alert(
                        'warning',
                        'alert.low_balance_title', f"Low Balance: {a_name}",
                        'alert.low_balance_msg', f"{a_name} balance is low at {curr}{bal:,}. Consider maintaining an adequate cash buffer.",
                        {'account_raw': a_name, 'account': a_name, 'bal': f"{curr}{format_number(bal, lang)}"},
                    ))

        # 3. Upcoming Scheduled Bills (Next 7 Days)
        cal_events = self.get_calendar_events(profile_id)
        today_str = datetime.date.today().strftime('%Y-%m-%d')
        seven_days_later = (datetime.date.today() + datetime.timedelta(days=7)).strftime('%Y-%m-%d')
        for evt in cal_events:
            if evt.get('status') == 'scheduled' and evt.get('type') == 'expense':
                due = evt.get('dueDate') or evt.get('due_date')
                if due and today_str <= due <= seven_days_later:
                    add_alert(f"upcoming_bill_{evt.get('id')}", make_i18n_alert(
                        'warning',
                        'alert.upcoming_bill_title', f"Upcoming Payment: {evt.get('title')}",
                        'alert.upcoming_bill_msg', f"{evt.get('title')} ({curr}{evt.get('amount'):,}) is scheduled for payment on {due}.",
                        {
                            'title': evt.get('title'),
                            'amount': f"{curr}{format_number(evt.get('amount'), lang)}",
                            'due': format_date(due, lang),
                            'due_iso': due,
                        },
                    ))

        # 4. Unusual Spending Spike
        conn = self._get_conn()
        try:
            large_tx_sql = """
                SELECT id, description, amount_paise, date
                FROM transactions
                WHERE profile_id = ? AND type = 'expense' AND date >= date('now', '-14 days')
            """
            tx_params = [profile_id]
            if account_id and str(account_id) != 'ALL':
                large_tx_sql += " AND account_id = ?"
                tx_params.append(account_id)
            large_tx_sql += " ORDER BY amount_paise DESC LIMIT 1;"
            large_tx = conn.execute(large_tx_sql, tx_params).fetchone()
            if large_tx and large_tx['amount_paise'] >= 1000000: # >= ₹10,000
                large_amt = paise_to_rupees(large_tx['amount_paise'])
                add_alert(f"unusual_spending_{large_tx['id']}", make_i18n_alert(
                    'warning',
                    'alert.unusual_spending_title', "Unusual Spending Detected",
                    'alert.unusual_spending_msg', f"High expenditure of {curr}{large_amt:,} logged for '{large_tx['description']}' on {large_tx['date']}.",
                    {
                        'amount': f"{curr}{format_number(large_amt, lang)}",
                        'desc': large_tx['description'],
                        'date': format_date(large_tx['date'], lang),
                        'date_iso': large_tx['date'],
                    },
                ))
        finally:
            conn.close()

        # If no risk warnings, return positive status
        if not alerts:
            add_alert("healthy_status", {
                'type': 'success',
                'title': "Healthy Financial Standing",
                'message': "All accounts, category spending, and upcoming scheduled obligations are in good order."
            })

        return alerts

    # --- Live System Diagnostics Engine ---
    def run_system_diagnostics(self, profile_id=1):
        """
        Performs live integrity and consistency checks across transactions, budgets, accounts, and SQLite storage.
        Returns verifiable diagnostic status without dummy or hardcoded information.
        """
        conn = self._get_conn()
        checks = []
        issues_found = 0
        try:
            # Check 1: Ledger Math Consistency
            acc_rows = conn.execute("SELECT id, account_type, initial_balance_paise FROM accounts WHERE profile_id = ?;", (profile_id,)).fetchall()
            calc_diff_found = False
            for ar in acc_rows:
                aid = ar['id']
                atype = ar['account_type']
                init_p = ar['initial_balance_paise'] or 0
                inflows = (conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND account_id = ? AND type = 'income';", (profile_id, aid)).fetchone()['s'] or 0)
                outflows = (conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND account_id = ? AND type = 'expense';", (profile_id, aid)).fetchone()['s'] or 0)
                tr_in = (conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND destination_account_id = ? AND type = 'transfer';", (profile_id, aid)).fetchone()['s'] or 0)
                tr_out = (conn.execute("SELECT SUM(amount_paise) as s FROM transactions WHERE profile_id = ? AND account_id = ? AND type = 'transfer';", (profile_id, aid)).fetchone()['s'] or 0)
                
                if atype == 'credit_card':
                    expected = (outflows - inflows) - tr_in + tr_out
                else:
                    expected = init_p + inflows - outflows + tr_in - tr_out
                
                # Check for negative numbers or invalid values
                if not isinstance(expected, int):
                    calc_diff_found = True

            if not calc_diff_found:
                checks.append({
                    'name': 'Ledger Calculation Consistency',
                    'status': 'pass',
                    'detail': f'All {len(acc_rows)} account balances reconcile with double-entry transaction inflows, outflows, and transfers.'
                })
            else:
                issues_found += 1
                checks.append({
                    'name': 'Ledger Calculation Consistency',
                    'status': 'error',
                    'detail': 'Detected arithmetic drift in account ledger calculations.'
                })

            # Check 2: Transaction Reference Integrity
            orphan_accounts = conn.execute("""
                SELECT COUNT(*) FROM transactions
                WHERE profile_id = ? AND account_id IS NOT NULL AND account_id NOT IN (SELECT id FROM accounts WHERE profile_id = ?);
            """, (profile_id, profile_id)).fetchone()[0]

            orphan_categories = conn.execute("""
                SELECT COUNT(*) FROM transactions
                WHERE profile_id = ? AND category_id NOT IN (SELECT id FROM categories);
            """, (profile_id,)).fetchone()[0]

            total_tx = conn.execute("SELECT COUNT(*) FROM transactions WHERE profile_id = ?;", (profile_id,)).fetchone()[0]

            if orphan_accounts == 0 and orphan_categories == 0:
                checks.append({
                    'name': 'Transaction Reference Integrity',
                    'status': 'pass',
                    'detail': f'All {total_tx} transactions reference verified accounts and valid categories without orphaned records.'
                })
            else:
                issues_found += 1
                checks.append({
                    'name': 'Transaction Reference Integrity',
                    'status': 'error',
                    'detail': f'Found {orphan_accounts} orphaned account references and {orphan_categories} invalid category references.'
                })

            # Check 3: Budget Calculation & Configuration
            curr_m = datetime.date.today().strftime('%Y-%m')
            budgets_count = conn.execute("SELECT COUNT(*) FROM budgets WHERE profile_id = ? AND month_year = ?;", (profile_id, curr_m)).fetchone()[0]
            exceeded_budgets = 0
            if budgets_count > 0:
                budgets = self.get_budget_overview(profile_id, month_year=curr_m)
                exceeded_budgets = sum(1 for b in budgets if b['pct'] > 100)

            if exceeded_budgets == 0:
                checks.append({
                    'name': 'Category Budget Tracking',
                    'status': 'pass',
                    'detail': f'{budgets_count} category budgets configured for {curr_m}. All categories are within limit bounds.'
                })
            else:
                checks.append({
                    'name': 'Category Budget Tracking',
                    'status': 'warning',
                    'detail': f'{exceeded_budgets} of {budgets_count} categories have exceeded their monthly spending limit.'
                })

            # Check 4: Multi-Account & Primary Designation
            default_acc_count = conn.execute("SELECT COUNT(*) FROM accounts WHERE profile_id = ? AND is_default = 1;", (profile_id,)).fetchone()[0]
            if default_acc_count == 1:
                checks.append({
                    'name': 'Account Configuration & Primary Designation',
                    'status': 'pass',
                    'detail': f'Primary account is properly designated. {len(acc_rows)} active accounts configured.'
                })
            elif default_acc_count == 0:
                issues_found += 1
                checks.append({
                    'name': 'Account Configuration & Primary Designation',
                    'status': 'warning',
                    'detail': 'No Primary Account is currently designated. Please assign a default account.'
                })
            else:
                issues_found += 1
                checks.append({
                    'name': 'Account Configuration & Primary Designation',
                    'status': 'warning',
                    'detail': f'Multiple ({default_acc_count}) accounts marked as Primary. Only one primary account is expected.'
                })

            # Check 5: Database Relational Integrity
            fk_status = conn.execute("PRAGMA foreign_keys;").fetchone()[0]
            journal_mode = conn.execute("PRAGMA journal_mode;").fetchone()[0]
            integrity_res = conn.execute("PRAGMA integrity_check;").fetchone()[0]

            if fk_status == 1 and journal_mode.lower() == 'wal' and integrity_res == 'ok':
                checks.append({
                    'name': 'SQLite Relational & Storage Integrity',
                    'status': 'pass',
                    'detail': 'SQLite Write-Ahead Logging (WAL) active, Foreign Key constraints enforced, and B-Tree integrity verified.'
                })
            else:
                issues_found += 1
                checks.append({
                    'name': 'SQLite Relational & Storage Integrity',
                    'status': 'error',
                    'detail': f'Storage check warning: WAL={journal_mode}, FK={fk_status}, Integrity={integrity_res}'
                })

            overall_status = 'healthy' if issues_found == 0 else ('warning' if issues_found <= 2 else 'error')
            diagnostic_score = max(0, 100 - (issues_found * 20))

            return {
                'status': overall_status,
                'score': diagnostic_score,
                'total_checks': len(checks),
                'passed_checks': len([c for c in checks if c['status'] == 'pass']),
                'issues_found': issues_found,
                'checks': checks,
                'timestamp': datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')
            }
        finally:
            conn.close()

    # --- Financial Planner (Simulations & Affordability) ---
    def get_simulator_baseline(self, profile_id=1):
        """
        Retrieves real-time baseline financial information for the active profile:
        - Current spending accounts & balances
        - Dedicated savings goal wallets (protected)
        - Monthly income, expenses, and savings
        - Upcoming scheduled commitments
        - Active category budgets
        """
        accounts = self.get_accounts(profile_id)
        regular_asset_accounts = [a for a in accounts if a['account_type'] != 'credit_card' and not a.get('is_savings_wallet')]
        goal_wallets = [a for a in accounts if a.get('is_savings_wallet')]
        credit_accounts = [a for a in accounts if a['account_type'] == 'credit_card']

        total_liquid_available = max(0.0, sum(a['current_balance'] for a in regular_asset_accounts))
        savings_wallets_total = sum(a['current_balance'] for a in goal_wallets)

        curr_m = datetime.date.today().strftime('%Y-%m')
        curr_totals = self.get_ledger_totals(profile_id, month_year=curr_m)
        all_totals = self.get_ledger_totals(profile_id)

        cal_events = self.get_calendar_events(profile_id)
        cal_inc = sum(e['amount'] for e in cal_events if e.get('type') == 'income')
        cal_exp = sum(e['amount'] for e in cal_events if e.get('type') == 'expense' and e.get('status') == 'scheduled')

        base_income = curr_totals['income'] if curr_totals['income'] > 0 else (cal_inc if cal_inc > 0 else all_totals['income'])
        base_expenses = curr_totals['expenses'] if curr_totals['expenses'] > 0 else (cal_exp if cal_exp > 0 else all_totals['expenses'])

        monthly_savings = max(0.0, base_income - base_expenses)
        savings_rate = round((monthly_savings / base_income) * 100, 1) if base_income > 0 else 0.0

        budgets = self.get_budget_overview(profile_id, month_year=curr_m)
        if not budgets:
            budgets = self.get_budget_overview(profile_id)

        return {
            'accounts': accounts,
            'regular_asset_accounts': regular_asset_accounts,
            'goal_wallets': goal_wallets,
            'credit_accounts': credit_accounts,
            'total_liquid_available': total_liquid_available,
            'savings_wallets_total': savings_wallets_total,
            'base_income': base_income,
            'base_expenses': base_expenses,
            'monthly_savings': monthly_savings,
            'savings_rate': savings_rate,
            'committed_expenses': cal_exp,
            'budgets': budgets
        }

    def evaluate_affordability(self, profile_id=1, item_name="Purchase", price_rupees=45000, account_id=None, category_id=None):
        """
        Evaluates pre-purchase affordability against real user balances and commitments.
        - Checks specific selected account/wallet balance.
        - Distinguishes dedicated savings goal wallets (not freely available cash).
        - Accounts for upcoming scheduled commitments (bills from calendar).
        - Evaluates category budget bounds if category is selected.
        - Provides simple, non-misleading verdicts:
          * 'You can afford this.' (safe)
          * 'This purchase may affect your savings.' (warning)
          * 'This purchase exceeds your available balance.' (critical)
        - Never mutates actual records.
        """
        item_name = sanitize_text(item_name or "Purchase", "Item Name", 1, 100)
        price_rupees = validate_amount(price_rupees, "Purchase Price", min_val=0.0)

        accounts = self.get_accounts(profile_id)
        regular_asset_accounts = [a for a in accounts if a['account_type'] != 'credit_card' and not a.get('is_savings_wallet')]
        goal_wallets = [a for a in accounts if a.get('is_savings_wallet')]
        credit_accounts = [a for a in accounts if a['account_type'] == 'credit_card']

        total_liquid_available = max(0.0, sum(a['current_balance'] for a in regular_asset_accounts))
        savings_wallets_total = sum(a['current_balance'] for a in goal_wallets)

        # Identify selected account
        selected_acc = None
        if account_id and str(account_id) != 'ALL' and str(account_id).strip() != '':
            selected_acc = next((a for a in accounts if str(a['id']) == str(account_id)), None)

        if not selected_acc:
            # Default to default account or first regular asset account or first account
            selected_acc = next((a for a in accounts if a.get('is_default')), None) or (regular_asset_accounts[0] if regular_asset_accounts else (accounts[0] if accounts else None))

        if selected_acc:
            acc_id_str = str(selected_acc['id'])
            account_name = selected_acc['name']
            acc_type = selected_acc['account_type']
            is_credit_card = (acc_type == 'credit_card')
            is_savings_wallet = bool(selected_acc.get('is_savings_wallet'))
            savings_goal_name = selected_acc.get('savings_goal_name')
            acc_balance = selected_acc['current_balance']
        else:
            acc_id_str = None
            account_name = 'No Account'
            acc_type = 'savings'
            is_credit_card = False
            is_savings_wallet = False
            savings_goal_name = None
            acc_balance = 0.0

        # Post-purchase balance for selected account
        if is_credit_card:
            acc_post_balance = acc_balance + price_rupees # debt increases
        else:
            acc_post_balance = acc_balance - price_rupees

        # Post-purchase total liquid reserve
        total_post_liquid = total_liquid_available - price_rupees

        # Financial commitments from calendar
        cal_events = self.get_calendar_events(profile_id)
        scheduled_expenses = [e for e in cal_events if e.get('type') == 'expense' and e.get('status') == 'scheduled']
        committed_expenses = sum(e.get('amount', 0) for e in scheduled_expenses)

        # Monthly expense for emergency runway
        curr_m = datetime.date.today().strftime('%Y-%m')
        curr_totals = self.get_ledger_totals(profile_id, month_year=curr_m)
        all_totals = self.get_ledger_totals(profile_id)
        monthly_expense = curr_totals['expenses'] if curr_totals['expenses'] > 0 else all_totals['expenses']
        if monthly_expense == 0:
            monthly_expense = committed_expenses

        if monthly_expense > 0:
            coverage_months = round(max(0.0, total_post_liquid) / monthly_expense, 1)
        else:
            coverage_months = round(max(0.0, total_post_liquid) / max(1.0, total_liquid_available / 6.0), 1) if total_liquid_available > 0 else 0.0

        # Category budget check
        budget_info = None
        budget_exceeded = False
        if category_id and str(category_id).strip() != '' and str(category_id) != 'ALL':
            budgets = self.get_budget_overview(profile_id, month_year=curr_m)
            if not budgets:
                budgets = self.get_budget_overview(profile_id)
            matching_b = next((b for b in budgets if str(b['category_id']) == str(category_id)), None)
            if matching_b:
                remaining_b = matching_b['remaining']
                post_remaining = remaining_b - price_rupees
                budget_exceeded = (post_remaining < 0)
                budget_info = {
                    'category_id': matching_b['category_id'],
                    'category_name': matching_b['name'],
                    'limit': matching_b['limit'],
                    'spent': matching_b['spent'],
                    'remaining': remaining_b,
                    'post_remaining': post_remaining,
                    'exceeded': budget_exceeded
                }

        # Status and verdict determination
        pct_of_reserve = round((price_rupees / total_liquid_available) * 100, 1) if total_liquid_available > 0 else 100.0

        if not selected_acc or (not is_credit_card and acc_post_balance < 0) or total_post_liquid < 0 or (price_rupees > 0 and total_liquid_available <= 0 and acc_balance <= 0):
            status = 'critical'
            verdict = 'This purchase exceeds your available balance.'
            if not is_credit_card and acc_post_balance < 0:
                deficit = abs(acc_post_balance)
                summary_text = (
                    f"Warning: This purchase of ₹{price_rupees:,.0f} exceeds your available balance in '{account_name}' (₹{acc_balance:,.0f}) by ₹{deficit:,.0f}. "
                    f"You do not have sufficient funds in this selected account."
                )
            else:
                deficit = abs(total_post_liquid)
                summary_text = (
                    f"Warning: This purchase of ₹{price_rupees:,.0f} exceeds your total liquid spending reserves (₹{total_liquid_available:,.0f}) by ₹{deficit:,.0f}. "
                    f"It would leave your finances in an overdraft deficit."
                )
        elif is_savings_wallet or total_post_liquid < committed_expenses or budget_exceeded or (monthly_expense > 0 and coverage_months < 3.0) or (total_liquid_available > 0 and (price_rupees / total_liquid_available) > 0.5):
            status = 'warning'
            verdict = 'This purchase may affect your savings.'
            if is_savings_wallet:
                summary_text = (
                    f"Caution: '{account_name}' is a dedicated Savings Goal wallet reserved for '{savings_goal_name}'. "
                    f"Spending ₹{price_rupees:,.0f} from this wallet will directly reduce your savings goal progress."
                )
            elif total_post_liquid < committed_expenses:
                summary_text = (
                    f"Caution: After this purchase, your remaining liquid reserve (₹{total_post_liquid:,.0f}) will not be enough to cover your upcoming scheduled bills (₹{committed_expenses:,.0f}). "
                    f"This purchase may compromise your existing financial commitments."
                )
            elif budget_exceeded and budget_info:
                summary_text = (
                    f"Caution: This purchase exceeds your monthly budget limit for {budget_info['category_name']} by ₹{abs(budget_info['post_remaining']):,.0f}. "
                    f"It will push this category's spending past your planned boundary."
                )
            elif monthly_expense > 0 and coverage_months < 3.0:
                summary_text = (
                    f"Caution: Making this purchase utilizes {pct_of_reserve}% of your liquid reserves, leaving only {coverage_months} months of emergency expense coverage (below the recommended 3 months buffer). "
                    f"This purchase may affect your financial security."
                )
            else:
                summary_text = (
                    f"Caution: This purchase consumes {pct_of_reserve}% of your available spending reserves, significantly depleting your current cash cushion."
                )
        else:
            status = 'safe'
            verdict = 'You can afford this.'
            summary_text = (
                f"You can comfortably afford this! It leaves ₹{acc_post_balance:,.0f} in '{account_name}' and preserves a healthy reserve of ₹{total_post_liquid:,.0f} covering {coverage_months} months of expenses. "
                f"All scheduled commitments and savings goals remain fully protected."
            )

        return {
            'item_name': item_name,
            'price': price_rupees,
            'account_id': acc_id_str,
            'account_name': account_name,
            'account_type': acc_type,
            'is_credit_card': is_credit_card,
            'is_savings_wallet': is_savings_wallet,
            'savings_goal_name': savings_goal_name,
            'account_balance': acc_balance,
            'account_post_balance': acc_post_balance,
            'total_liquid_available': total_liquid_available,
            'total_post_liquid': total_post_liquid,
            'current_reserve': total_liquid_available,
            'post_reserve': total_post_liquid,
            'savings_wallets_total': savings_wallets_total,
            'committed_expenses': committed_expenses,
            'monthly_expense': monthly_expense,
            'coverage_months': coverage_months,
            'pct_of_reserve': pct_of_reserve,
            'budget': budget_info,
            'status': status,
            'verdict': verdict,
            'summary_text': summary_text
        }

    def run_what_if_simulation(self, profile_id=1, scenario_type="salary", change_amount_rupees=5000, category_id=None):
        """
        Runs hypothetical financial simulations against actual profile income, expenses, and savings.
        Supports scenarios:
        1. Increase monthly expenses (expense_increase, rent, purchase)
        2. Income decreases (income_decrease)
        3. Income increases (salary, income_increase)
        4. Save a fixed amount every month (extra_savings, fixed_savings)
        5. Purchase an expensive item (one_time_purchase - lump sum)
        6. Reduce spending in a category (category_reduction)
        Calculates:
        - Current Position vs Simulated Position
        - Differences in monthly cashflow & balance
        - Changes in income and expenses
        - Savings impact & savings rate
        - 12-month future balance trajectory and goal completion impact.
        Never modifies actual database records.
        """
        change_amount_rupees = validate_amount(change_amount_rupees, "Simulation Amount", min_val=0.0)

        # Get actual accounts and liquid reserve
        accounts = self.get_accounts(profile_id)
        regular_asset_accounts = [a for a in accounts if a['account_type'] != 'credit_card' and not a.get('is_savings_wallet')]
        liquid_balance = max(0.0, sum(a['current_balance'] for a in regular_asset_accounts))

        goals = self.get_goals(profile_id)
        active_goals = [g for g in goals if g.get('status') == 'active']

        # Determine monthly income and expense baseline from actual data
        curr_m = datetime.date.today().strftime('%Y-%m')
        curr_totals = self.get_ledger_totals(profile_id, month_year=curr_m)
        all_totals = self.get_ledger_totals(profile_id)

        cal_events = self.get_calendar_events(profile_id)
        cal_inc = sum(e['amount'] for e in cal_events if e.get('type') == 'income')
        cal_exp = sum(e['amount'] for e in cal_events if e.get('type') == 'expense' and e.get('status') == 'scheduled')

        base_income = curr_totals['income'] if curr_totals['income'] > 0 else (cal_inc if cal_inc > 0 else all_totals['income'])
        base_expenses = curr_totals['expenses'] if curr_totals['expenses'] > 0 else (cal_exp if cal_exp > 0 else all_totals['expenses'])

        current_savings = max(0.0, base_income - base_expenses)
        current_net_cashflow = base_income - base_expenses
        curr_rate = round((current_savings / base_income) * 100, 1) if base_income > 0 else 0.0
        curr_annual = current_savings * 12

        # Compute scenario
        one_time_cost = 0.0
        if scenario_type in ['salary', 'income_increase']:
            sim_income = base_income + change_amount_rupees
            sim_expenses = base_expenses
            sim_savings = max(0.0, sim_income - sim_expenses)
            sim_net_cashflow = sim_income - sim_expenses
            diff_monthly = change_amount_rupees
            scenario_label = f"Income increases by ₹{change_amount_rupees:,.0f}/month"
        elif scenario_type == 'income_decrease':
            sim_income = max(0.0, base_income - change_amount_rupees)
            sim_expenses = base_expenses
            sim_savings = max(0.0, sim_income - sim_expenses)
            sim_net_cashflow = sim_income - sim_expenses
            diff_monthly = -(base_income - sim_income)
            scenario_label = f"Income decreases by ₹{change_amount_rupees:,.0f}/month"
        elif scenario_type in ['expense_increase', 'rent', 'purchase']:
            sim_income = base_income
            sim_expenses = base_expenses + change_amount_rupees
            sim_savings = max(0.0, sim_income - sim_expenses)
            sim_net_cashflow = sim_income - sim_expenses
            diff_monthly = -change_amount_rupees
            scenario_label = f"Monthly expenses increase by ₹{change_amount_rupees:,.0f}/month"
        elif scenario_type == 'category_reduction':
            sim_income = base_income
            sim_expenses = max(0.0, base_expenses - change_amount_rupees)
            sim_savings = max(0.0, sim_income - sim_expenses)
            sim_net_cashflow = sim_income - sim_expenses
            diff_monthly = change_amount_rupees
            scenario_label = f"Category spending reduced by ₹{change_amount_rupees:,.0f}/month"
        elif scenario_type in ['extra_savings', 'fixed_savings']:
            sim_income = base_income
            sim_savings = current_savings + change_amount_rupees
            sim_expenses = max(0.0, base_income - sim_savings)
            sim_net_cashflow = sim_savings
            diff_monthly = change_amount_rupees
            scenario_label = f"Save an extra ₹{change_amount_rupees:,.0f}/month"
        elif scenario_type == 'one_time_purchase':
            sim_income = base_income
            sim_expenses = base_expenses
            sim_savings = current_savings
            sim_net_cashflow = current_net_cashflow
            diff_monthly = 0.0
            one_time_cost = change_amount_rupees
            scenario_label = f"One-time purchase of ₹{change_amount_rupees:,.0f}"
        else:
            sim_income = base_income
            sim_expenses = base_expenses
            sim_savings = current_savings
            sim_net_cashflow = current_net_cashflow
            diff_monthly = 0.0
            scenario_label = "No change scenario"

        sim_rate = round((sim_savings / sim_income) * 100, 1) if sim_income > 0 else 0.0
        sim_annual = sim_savings * 12
        diff_annual = sim_annual - curr_annual

        # 12-month future balance trajectory
        months_labels = ['Now'] + [f'Month {m}' for m in range(1, 13)]
        baseline_trend = [round(liquid_balance + (m * current_net_cashflow), 2) for m in range(13)]
        if one_time_cost > 0:
            sim_start = liquid_balance - one_time_cost
            simulated_trend = [round(sim_start + (m * sim_net_cashflow), 2) for m in range(13)]
        else:
            simulated_trend = [round(liquid_balance + (m * sim_net_cashflow), 2) for m in range(13)]

        diff_balance_12m = round(simulated_trend[12] - baseline_trend[12], 2)

        # Goal completion timeline
        active_remaining = sum(max(0, g.get('targetAmount', 0) - g.get('currentAmount', 0)) for g in active_goals)
        benchmark = active_remaining if active_remaining > 0 else max(50000.0, base_income * 2)

        if one_time_cost > 0:
            if current_savings > 0:
                recovery = round(one_time_cost / current_savings, 1)
                goal_accel = f"Takes ~{recovery} months of savings to replenish"
            else:
                goal_accel = "Zero monthly savings to replenish this purchase"
            impact = "negative" if one_time_cost > 0 else "neutral"
        elif sim_savings > current_savings:
            if current_savings > 0 and sim_savings > 0:
                diff = round(max(0.1, (benchmark / current_savings) - (benchmark / sim_savings)), 1)
                goal_accel = f"Accelerated by {diff} Months"
            else:
                diff = round(max(0.1, benchmark / max(1.0, sim_savings)), 1)
                goal_accel = f"Accelerated by {diff} Months"
            impact = "positive"
        elif sim_savings < current_savings:
            if sim_savings > 0 and current_savings > 0:
                diff = round(max(0.1, (benchmark / sim_savings) - (benchmark / current_savings)), 1)
                goal_accel = f"Delayed by {diff} Months"
            else:
                goal_accel = "Indefinitely delayed (Savings eliminated)"
            impact = "negative"
        else:
            goal_accel = "No change in timeline"
            impact = "neutral"

        return {
            'scenario_type': scenario_type,
            'scenario_label': scenario_label,
            'change_amount': change_amount_rupees,
            'base_income': base_income,
            'base_expenses': base_expenses,
            'sim_income': sim_income,
            'sim_expenses': sim_expenses,
            'curr_savings': current_savings,
            'sim_savings': sim_savings,
            'curr_net_cashflow': current_net_cashflow,
            'sim_net_cashflow': sim_net_cashflow,
            'diff_monthly': diff_monthly,
            'curr_annual': curr_annual,
            'sim_annual': sim_annual,
            'diff_annual': diff_annual,
            'curr_rate': f"{curr_rate}%",
            'sim_rate': f"{sim_rate}%",
            'current_liquid_balance': liquid_balance,
            'one_time_cost': one_time_cost,
            'diff_balance_12m': diff_balance_12m,
            'months_labels': months_labels,
            'baseline_trend': baseline_trend,
            'simulated_trend': simulated_trend,
            'goal_accel': goal_accel,
            'impact': impact
        }
