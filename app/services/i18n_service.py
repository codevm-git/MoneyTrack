"""Lightweight offline internationalization (i18n) service for MoneyTrack.

Loads only the requested language dictionary from UTF-8 JSON files under
``app/translations/``, caches loaded dictionaries in memory, and falls back
safely to English when a language code is unknown or a key is missing.
The raw locale dictionary is exposed separately so frontend audits can
identify missing locale entries instead of mistaking English fallback text
for an intentional translation.
Also provides locale-aware number, percentage, account-type, category, and
date formatting helpers for server-rendered templates (e.g. monthly reports).
"""

import datetime
import json
import os
from typing import Any, Dict, Optional

SUPPORTED_LANGUAGES: Dict[str, str] = {
    'en': 'English',
    'kn': 'ಕನ್ನಡ (Kannada)',
    'hi': 'हिन्दी (Hindi)',
    'te': 'తెలుగు (Telugu)',
    'ta': 'தமிழ் (Tamil)',
    'ml': 'മലയാളം (Malayalam)',
}

LOCALE_MAP: Dict[str, str] = {
    'en': 'en-IN',
    'kn': 'kn-IN',
    'hi': 'hi-IN',
    'te': 'te-IN',
    'ta': 'ta-IN',
    'ml': 'ml-IN',
}

_DIGIT_MAPS: Dict[str, Dict[str, str]] = {
    'kn': str.maketrans('0123456789', '೦೧೨೩೪೫೬೭೮೯'),
    'hi': str.maketrans('0123456789', '०१२३४५६७८९'),
    'te': str.maketrans('0123456789', '౦౧౨౩౪౫౬౭౮౯'),
    'ta': str.maketrans('0123456789', '௦௧௨௩௪௫௬௭௮௯'),
    'ml': str.maketrans('0123456789', '൦൧൨൩൪൫൬൭൮൯'),
}

_ACCOUNT_TYPE_KEY_MAP: Dict[str, str] = {
    'savings': 'account_type.savings',
    'current': 'account_type.current',
    'cash': 'account_type.cash',
    'credit_card': 'account_type.credit_card',
    'wallet': 'account_type.wallet',
    'investment': 'account_type.investment',
    'savings bank': 'account_type.savings',
    'current / checking': 'account_type.current',
    'cash / wallet': 'account_type.cash',
    'credit card': 'account_type.credit_card',
    'digital wallet / upi': 'account_type.wallet',
    'investment / demat': 'account_type.investment',
}

_CATEGORY_KEY_MAP: Dict[str, str] = {
    'housing': 'category.housing',
    'food & dining': 'category.food_dining',
    'transport': 'category.transport',
    'transportation': 'category.transport',
    'bills & utilities': 'category.bills_utilities',
    'healthcare': 'category.healthcare',
    'entertainment': 'category.entertainment',
    'shopping': 'category.shopping',
    'personal': 'category.personal',
    'education': 'category.education',
    'debt & loans': 'category.debt_loans',
    'savings & investments': 'category.savings_investments',
    'salary': 'category.salary',
    'freelance / bonus': 'category.freelance_bonus',
    'other': 'category.other',
    'transfer': 'category.transfer',
}

_DEFAULT_ACCOUNT_NAME_KEY_MAP: Dict[str, str] = {
    'main savings bank': 'default_account.main_savings_bank',
    'cash in hand': 'default_account.cash_in_hand',
    'primary bank': 'default_account.primary_bank',
    'digital wallet': 'default_account.digital_wallet',
}

DEFAULT_LANGUAGE = 'en'

_TRANSLATIONS_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    'translations',
)

# Per-language in-memory cache: only requested languages are loaded.
_TRANSLATION_CACHE: Dict[str, Dict[str, str]] = {}
_RAW_TRANSLATION_CACHE: Dict[str, Dict[str, str]] = {}


def normalize_language(lang: Optional[str]) -> str:
    """Return a supported language code, falling back to English."""
    if not lang or not isinstance(lang, str):
        return DEFAULT_LANGUAGE
    code = lang.strip().lower().split('-')[0].split('_')[0]
    return code if code in SUPPORTED_LANGUAGES else DEFAULT_LANGUAGE


def get_locale(lang: Optional[str]) -> str:
    """Return the BCP-47 Indian locale identifier for ``lang``."""
    return LOCALE_MAP.get(normalize_language(lang), 'en-IN')


def _load_json_dict(lang: str) -> Dict[str, str]:
    """Load a single language JSON file safely from disk."""
    path = os.path.join(_TRANSLATIONS_DIR, f'{lang}.json')
    if not os.path.isfile(path):
        return {}
    try:
        with open(path, 'r', encoding='utf-8') as f:
            data = json.load(f)
        if not isinstance(data, dict):
            return {}
        return {str(k): str(v) for k, v in data.items() if isinstance(k, str) and v is not None}
    except (OSError, ValueError, TypeError):
        return {}


def get_translations(lang: Optional[str]) -> Dict[str, str]:
    """Return cached translations for ``lang``, merged over English fallback."""
    code = normalize_language(lang)
    cached = _TRANSLATION_CACHE.get(code)
    if cached is not None:
        return cached

    en_dict = _TRANSLATION_CACHE.get(DEFAULT_LANGUAGE)
    if en_dict is None:
        en_dict = _load_json_dict(DEFAULT_LANGUAGE)
        _TRANSLATION_CACHE[DEFAULT_LANGUAGE] = en_dict

    if code == DEFAULT_LANGUAGE:
        return en_dict

    lang_dict = get_language_translations(code)
    merged = dict(en_dict)
    merged.update(lang_dict)
    _TRANSLATION_CACHE[code] = merged
    return merged


def get_language_translations(lang: Optional[str]) -> Dict[str, str]:
    """Return only strings explicitly present in the requested locale file."""
    code = normalize_language(lang)
    cached = _RAW_TRANSLATION_CACHE.get(code)
    if cached is None:
        cached = _load_json_dict(code)
        _RAW_TRANSLATION_CACHE[code] = cached
    return cached


def audit_translation_catalogs() -> Dict[str, Dict[str, object]]:
    """Report missing, blank, and English-identical entries for every locale."""
    english = get_language_translations(DEFAULT_LANGUAGE)
    report: Dict[str, Dict[str, object]] = {}
    for code in SUPPORTED_LANGUAGES:
        catalog = get_language_translations(code)
        report[code] = {
            'missing': sorted(set(english) - set(catalog)),
            'extra': sorted(set(catalog) - set(english)),
            'blank': sorted(key for key, value in catalog.items() if not value.strip()),
            'english_identical': sorted(
                key for key, value in catalog.items()
                if code != DEFAULT_LANGUAGE and value == english.get(key)
            ),
        }
    return report


def translate(
    key: str,
    lang: Optional[str] = None,
    default: Optional[str] = None,
    vars_map: Optional[Dict[str, Any]] = None,
) -> str:
    """Translate a single key for ``lang`` with English/default fallback and optional {var} substitution."""
    translations = get_translations(lang)
    text = translations.get(key)
    if text is None:
        text = default if default is not None else key
    if vars_map:
        for k, v in vars_map.items():
            text = text.replace(f'{{{k}}}', str(v))
    return text


def localize_digits(text: Any, lang: Optional[str]) -> str:
    """Convert ASCII digits in ``text`` to the script digits for ``lang``."""
    s = str(text)
    code = normalize_language(lang)
    trans_table = _DIGIT_MAPS.get(code)
    return s.translate(trans_table) if trans_table else s


def format_number(value: Any, lang: Optional[str] = None, decimals: int = 0) -> str:
    """Format a numeric value using Indian grouping and localized script digits."""
    try:
        num = float(value or 0)
    except (TypeError, ValueError):
        return localize_digits(value, lang)

    neg = num < 0
    num = abs(num)
    if decimals > 0:
        formatted = f'{num:.{decimals}f}'
        int_part, dec_part = formatted.split('.')
    else:
        int_part = str(int(round(num)))
        dec_part = ''

    # Indian grouping: last 3 digits, then groups of 2
    if len(int_part) > 3:
        last3 = int_part[-3:]
        rest = int_part[:-3]
        groups = []
        while len(rest) > 2:
            groups.append(rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.append(rest)
        int_grouped = ','.join(reversed(groups)) + ',' + last3
    else:
        int_grouped = int_part

    out = f'-{int_grouped}' if neg else int_grouped
    if dec_part:
        out = f'{out}.{dec_part}'
    return localize_digits(out, lang)


def format_date(date_str: Any, lang: Optional[str] = None) -> str:
    """Format an ISO YYYY-MM-DD date string with localized month/digits."""
    if not date_str:
        return ''
    s = str(date_str).strip()
    try:
        dt = datetime.date.fromisoformat(s[:10])
        month_key = f'month.short.{dt.month}'
        month_lbl = translate(month_key, lang, dt.strftime('%b'))
        day_lbl = localize_digits(dt.day, lang)
        year_lbl = localize_digits(dt.year, lang)
        return f'{day_lbl} {month_lbl} {year_lbl}'
    except ValueError:
        return localize_digits(s, lang)


def translate_account_type(acc_type: Optional[str], lang: Optional[str] = None, default: Optional[str] = None) -> str:
    """Translate a predefined account type identifier without altering custom names."""
    if not acc_type:
        return default or ''
    key = _ACCOUNT_TYPE_KEY_MAP.get(str(acc_type).strip().lower())
    if key:
        return translate(key, lang, default or str(acc_type))
    return default or str(acc_type)


def translate_category(category_name: Optional[str], lang: Optional[str] = None) -> str:
    """Translate predefined categories while preserving user-defined custom categories."""
    if not category_name:
        return ''
    raw = str(category_name).strip()
    key = _CATEGORY_KEY_MAP.get(raw.lower())
    if key:
        return translate(key, lang, raw)
    return raw


def translate_account_name(account_name: Optional[str], lang: Optional[str] = None) -> str:
    """Translate seeded default account names while preserving custom user account names."""
    if not account_name:
        return ''
    raw = str(account_name).strip()
    key = _DEFAULT_ACCOUNT_NAME_KEY_MAP.get(raw.lower())
    if key:
        return translate(key, lang, raw)
    return raw


def clear_cache() -> None:
    """Clear the in-memory translation cache (primarily for testing)."""
    _TRANSLATION_CACHE.clear()
    _RAW_TRANSLATION_CACHE.clear()


def get_cache_stats() -> Dict[str, object]:
    """Return currently cached language codes and key counts."""
    return {
        'cached_languages': list(_TRANSLATION_CACHE.keys()),
        'counts': {k: len(v) for k, v in _TRANSLATION_CACHE.items()},
    }
