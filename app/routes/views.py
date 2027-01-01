import os
from flask import Blueprint, current_app, render_template, request, send_from_directory, session
from app.services.financial_service import FinancialService
from app.services.i18n_service import (
    SUPPORTED_LANGUAGES,
    format_date,
    format_number,
    get_language_translations,
    get_locale,
    localize_digits,
    normalize_language,
    translate,
    translate_account_name,
    translate_account_type,
    translate_category,
)
import datetime

views_bp = Blueprint('views', __name__)
fin_service = FinancialService()

@views_bp.route('/favicon.ico')
def favicon():
    logo_dir = os.path.join(current_app.static_folder, 'logo')
    return send_from_directory(logo_dir, 'favicon.ico', mimetype='image/vnd.microsoft.icon')

@views_bp.route('/')
def index():
    all_profiles = fin_service.list_user_profiles()
    active_id = session.get('profile_id') or (all_profiles[0]['id'] if all_profiles else 1)
    user = fin_service.get_user_profile(active_id) or {'id': active_id, 'name': 'User', 'currency': '₹', 'language': 'en', 'status': 'Pro Planner'}
    user_lang = normalize_language(user.get('language'))
    # Only embed non-English dictionary on initial HTML render; English needs zero payload.
    initial_i18n = get_language_translations(user_lang) if user_lang != 'en' else None
    totals = fin_service.get_ledger_totals(active_id)
    return render_template(
        'index.html',
        user=user,
        totals=totals,
        user_lang=user_lang,
        supported_languages=SUPPORTED_LANGUAGES,
        initial_i18n=initial_i18n,
        i18n_debug=bool(current_app.testing or os.environ.get('MONEYTRACK_TESTING') == '1'),
    )

@views_bp.route('/report/monthly')
def monthly_report():
    raw_pid = request.args.get('profile_id')
    if raw_pid and raw_pid.isdigit():
        profile_id = int(raw_pid)
    elif 'profile_id' in session:
        profile_id = session['profile_id']
    else:
        all_profiles = fin_service.list_user_profiles()
        profile_id = all_profiles[0]['id'] if all_profiles else 1
    
    month_year = request.args.get('month', datetime.date.today().strftime('%Y-%m'))
    
    user = fin_service.get_user_profile(profile_id)
    if not user:
        all_profiles = fin_service.list_user_profiles()
        if all_profiles:
            profile_id = all_profiles[0]['id']
            user = fin_service.get_user_profile(profile_id)
        else:
            user = {'id': 1, 'name': 'MoneyTrack User', 'currency': '₹', 'status': 'Standard'}

    totals = fin_service.get_ledger_totals(profile_id, month_year=month_year)
    accounts = fin_service.get_accounts(profile_id)
    category_spending = fin_service.get_category_spending(profile_id, month_year=month_year)
    budgets = fin_service.get_budget_overview(profile_id, month_year=month_year)
    goals = fin_service.get_goals(profile_id)
    transactions = fin_service.get_transactions(profile_id=profile_id)
    health = fin_service.calculate_health_score(profile_id)
    
    total_assets = sum(a['current_balance'] for a in accounts if a['account_type'] != 'credit_card')
    total_liabilities = sum(a['current_balance'] for a in accounts if a['account_type'] == 'credit_card')
    net_worth = total_assets - total_liabilities
    
    now = datetime.datetime.now()
    user_lang = normalize_language((user or {}).get('language'))
    return render_template(
        'report.html',
        user=user,
        user_lang=user_lang,
        user_locale=get_locale(user_lang),
        t=lambda key, default=None, **kw: translate(key, user_lang, default, kw or None),
        fmt_num=lambda val, decimals=0: format_number(val, user_lang, decimals),
        fmt_digits=lambda val: localize_digits(val, user_lang),
        fmt_date=lambda val: format_date(val, user_lang),
        t_acc_type=lambda val, fb=None: translate_account_type(val, user_lang, fb),
        t_acc_name=lambda val: translate_account_name(val, user_lang),
        t_cat=lambda val: translate_category(val, user_lang),
        totals=totals,
        accounts=accounts,
        total_assets=total_assets,
        total_liabilities=total_liabilities,
        net_worth=net_worth,
        category_spending=category_spending,
        budgets=budgets,
        goals=goals,
        transactions=transactions,
        health=health,
        report_month=month_year,
        generated_date=format_date(now.date().isoformat(), user_lang),
        generated_time=localize_digits(now.strftime('%H:%M:%S'), user_lang)
    )
