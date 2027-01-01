/**
 * MoneyTrack Lightweight Offline i18n Engine
 * - Loads only the active language dictionary (lazy per-language in-memory cache)
 * - Zero overhead on initial English load (skips DOM walk when English is active)
 * - Provides locale-aware number, currency, percentage, date, account-type, and category formatters
 * - Updates UI text in-place without reloading financial data, calculations, or Chart.js instances
 */
(function (window) {
  'use strict';

  const SUPPORTED = ['en', 'kn', 'hi', 'te', 'ta', 'ml'];

  const LOCALE_MAP = {
    en: 'en-IN',
    kn: 'kn-IN',
    hi: 'hi-IN',
    te: 'te-IN',
    ta: 'ta-IN',
    ml: 'ml-IN'
  };

  const NUMBER_LOCALE_MAP = {
    en: 'en-IN',
    kn: 'kn-IN-u-nu-knda',
    hi: 'hi-IN-u-nu-deva',
    te: 'te-IN-u-nu-telu',
    ta: 'ta-IN-u-nu-tamldec',
    ml: 'ml-IN-u-nu-mlym'
  };

  const ACCOUNT_TYPE_KEYS = {
    savings: 'account_type.savings',
    current: 'account_type.current',
    cash: 'account_type.cash',
    credit_card: 'account_type.credit_card',
    wallet: 'account_type.wallet',
    investment: 'account_type.investment',
    'savings bank': 'account_type.savings',
    'current / checking': 'account_type.current',
    'cash / wallet': 'account_type.cash',
    'credit card': 'account_type.credit_card',
    'digital wallet / upi': 'account_type.wallet',
    'investment / demat': 'account_type.investment'
  };

  const CATEGORY_KEYS = {
    housing: 'category.housing',
    'food & dining': 'category.food_dining',
    transport: 'category.transport',
    transportation: 'category.transport',
    'bills & utilities': 'category.bills_utilities',
    healthcare: 'category.healthcare',
    entertainment: 'category.entertainment',
    shopping: 'category.shopping',
    personal: 'category.personal',
    education: 'category.education',
    'debt & loans': 'category.debt_loans',
    'savings & investments': 'category.savings_investments',
    salary: 'category.salary',
    'freelance / bonus': 'category.freelance_bonus',
    other: 'category.other',
    transfer: 'category.transfer'
  };

  const DEFAULT_ACCOUNT_NAME_KEYS = {
    'main savings bank': 'default_account.main_savings_bank',
    'cash in hand': 'default_account.cash_in_hand',
    'primary bank': 'default_account.primary_bank',
    'digital wallet': 'default_account.digital_wallet'
  };

  const MoneyTrackI18n = {
    currentLang: 'en',
    _appliedLang: 'en',
    _cache: {},
    _dict: {},
    _inflight: {},
    _numFmtCache: {},
    _dateFmtCache: {},
    _missingKeys: Object.create(null),
    _observer: null,

    normalize: function (lang) {
      if (!lang || typeof lang !== 'string') return 'en';
      const code = lang.trim().toLowerCase().split(/[-_]/)[0];
      return SUPPORTED.indexOf(code) !== -1 ? code : 'en';
    },

    getLocale: function (lang) {
      return LOCALE_MAP[this.normalize(lang || this.currentLang)] || 'en-IN';
    },

    getNumberLocale: function (lang) {
      return NUMBER_LOCALE_MAP[this.normalize(lang || this.currentLang)] || 'en-IN';
    },

    init: function () {
      const initial = this.normalize(
        window.__MT_INITIAL_LANG__ ||
        localStorage.getItem('moneytrack_language') ||
        'en'
      );
      this.currentLang = initial;
      this.debug = Boolean(window.__MT_I18N_DEBUG__);

      if (window.__MT_INITIAL_I18N__ && typeof window.__MT_INITIAL_I18N__ === 'object') {
        this._cache[initial] = window.__MT_INITIAL_I18N__;
        this._dict = this._cache[initial];
        delete window.__MT_INITIAL_I18N__;
      }

      this._syncSelectors(initial);

      // Zero DOM walk overhead when English is active on initial load
      if (initial !== 'en') {
        if (this._cache[initial]) {
          this.applyTranslations();
        } else {
          this.setLanguage(initial, { persist: false, silent: true });
        }
      } else {
        document.documentElement.lang = 'en-IN';
      }
      this._observeTranslatedNodes();
    },

    t: function (key, fallback, vars) {
      let text;
      if (this._dict && Object.prototype.hasOwnProperty.call(this._dict, key)) {
        text = this._dict[key];
      } else {
        this._recordMissingKey(key);
        text = fallback !== undefined ? fallback : key;
      }
      if (vars && typeof vars === 'object' && typeof text === 'string') {
        Object.keys(vars).forEach(function (k) {
          text = text.split('{' + k + '}').join(String(vars[k]));
        });
      }
      return text;
    },

    _recordMissingKey: function (key) {
      if (!key || this.currentLang === 'en') return;
      this._missingKeys[key] = true;
      if (this.debug && window.console && typeof window.console.warn === 'function') {
        window.console.warn('[MoneyTrack i18n] Missing ' + this.currentLang + ' translation: ' + key);
      }
    },

    getMissingKeys: function () {
      return Object.keys(this._missingKeys).sort();
    },

    auditKeys: function (keys) {
      const dict = this._dict || {};
      return Array.from(new Set(keys || []))
        .filter((key) => !Object.prototype.hasOwnProperty.call(dict, key))
        .sort();
    },

    formatNumber: function (value, options) {
      const num = Number(value);
      if (!Number.isFinite(num)) return String(value ?? '0');
      const opts = options || {};
      const numLoc = this.getNumberLocale();
      const cacheKey = numLoc + '|' + (opts.minimumFractionDigits ?? '') + '|' + (opts.maximumFractionDigits ?? '');
      let fmt = this._numFmtCache[cacheKey];
      if (!fmt) {
        try {
          fmt = new Intl.NumberFormat(numLoc, opts);
        } catch (_) {
          fmt = new Intl.NumberFormat('en-IN', opts);
        }
        this._numFmtCache[cacheKey] = fmt;
      }
      return fmt.format(num);
    },

    formatCurrency: function (value, currency, options) {
      const curr = currency || (window.MoneyTrackApp && window.MoneyTrackApp.state && window.MoneyTrackApp.state.user ? window.MoneyTrackApp.state.user.currency : '₹') || '₹';
      const num = Number(value) || 0;
      const absFormatted = this.formatNumber(Math.abs(num), options);
      return (num < 0 ? '-' : '') + curr + absFormatted;
    },

    formatPercent: function (value, decimals) {
      const d = decimals === undefined ? 1 : decimals;
      const num = Number(value) || 0;
      return this.formatNumber(num, { minimumFractionDigits: d, maximumFractionDigits: d }) + '%';
    },

    formatDate: function (dateInput, options) {
      if (!dateInput) return '';
      let dt;
      if (dateInput instanceof Date) {
        dt = dateInput;
      } else if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateInput)) {
        const parts = dateInput.slice(0, 10).split('-');
        dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      } else {
        dt = new Date(dateInput);
      }
      if (Number.isNaN(dt.getTime())) return String(dateInput);

      const opts = options || { year: 'numeric', month: 'short', day: 'numeric' };
      const loc = this.getLocale();
      const cacheKey = loc + '|' + JSON.stringify(opts);
      let fmt = this._dateFmtCache[cacheKey];
      if (!fmt) {
        try {
          fmt = new Intl.DateTimeFormat(loc, opts);
        } catch (_) {
          fmt = new Intl.DateTimeFormat('en-IN', opts);
        }
        this._dateFmtCache[cacheKey] = fmt;
      }
      return fmt.format(dt);
    },

    translateAccountType: function (accTypeOrLabel, fallback) {
      if (!accTypeOrLabel) return fallback || '';
      const key = ACCOUNT_TYPE_KEYS[String(accTypeOrLabel).trim().toLowerCase()];
      if (key) return this.t(key, fallback || accTypeOrLabel);
      return fallback || accTypeOrLabel;
    },

    translateCategory: function (categoryName) {
      if (!categoryName) return '';
      const raw = String(categoryName).trim();
      const key = CATEGORY_KEYS[raw.toLowerCase()];
      if (key) return this.t(key, raw);
      return raw;
    },

    translateAccountName: function (accountName) {
      if (!accountName) return '';
      const raw = String(accountName).trim();
      const key = DEFAULT_ACCOUNT_NAME_KEYS[raw.toLowerCase()];
      if (key) return this.t(key, raw);
      return raw;
    },

    _syncSelectors: function (lang) {
      const regSel = document.getElementById('reg-language-input');
      if (regSel && regSel.value !== lang) regSel.value = lang;
      const setSel = document.getElementById('setting-language-select');
      if (setSel && setSel.value !== lang) setSel.value = lang;
    },

    _loadDictionary: function (lang) {
      const norm = this.normalize(lang);
      if (this._cache[norm]) {
        return Promise.resolve(this._cache[norm]);
      }
      if (this._inflight[norm]) {
        return this._inflight[norm];
      }
      const req = fetch('/api/i18n/' + encodeURIComponent(norm))
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then((data) => {
          const dict = (data && data.translations) ? data.translations : {};
          this._cache[norm] = dict;
          delete this._inflight[norm];
          return dict;
        })
        .catch((error) => {
          delete this._inflight[norm];
          if (this.debug && window.console && typeof window.console.error === 'function') {
            window.console.error('[MoneyTrack i18n] Could not load ' + norm + ' dictionary.', error);
          }
          return {};
        });

      this._inflight[norm] = req;
      return req;
    },

    syncWithUser: function (user) {
      if (!user || !user.language) return;
      const userLang = this.normalize(user.language);
      if (userLang !== this.currentLang || this._appliedLang !== userLang) {
        this.setLanguage(userLang, { persist: false, silent: true });
      } else {
        this._syncSelectors(userLang);
      }
    },

    previewLanguage: function (lang) {
      this.setLanguage(lang, { persist: false, silent: true });
    },

    setLanguage: function (lang, opts) {
      const options = opts || {};
      const norm = this.normalize(lang);
      this.currentLang = norm;
      try {
        localStorage.setItem('moneytrack_language', norm);
      } catch (_) {}
      this._syncSelectors(norm);

      // Fast path: switching back to English using cached original DOM text
      if (norm === 'en' && !this._cache.en) {
        this._dict = {};
        if (this._appliedLang !== 'en') {
          this.applyTranslations();
        } else {
          document.documentElement.lang = this.getLocale('en');
        }
        return this._finalizeSwitch(norm, options);
      }

      if (this._cache[norm]) {
        this._dict = this._cache[norm];
        if (this._appliedLang !== norm) {
          this.applyTranslations();
        }
        return this._finalizeSwitch(norm, options);
      }

      return this._loadDictionary(norm).then((dict) => {
        if (this.currentLang !== norm) return;
        this._dict = dict;
        this.applyTranslations();
        return this._finalizeSwitch(norm, options);
      });
    },

    _finalizeSwitch: function (norm, options) {
      const app = window.MoneyTrackApp;
      if (app) {
        if (typeof app.updateGreetingAndDate === 'function') {
          app.updateGreetingAndDate();
        }
        if (typeof app.populateAccountSelects === 'function') {
          app.populateAccountSelects();
        }
        if (app.state && app.state.activeDashboardData && typeof app.renderDashboard === 'function') {
          app.renderDashboard(app.state.activeDashboardData);
        }
        if (typeof app.renderTransactionsTable === 'function') {
          app.renderTransactionsTable();
        }
        if (typeof app.renderAccountsGrid === 'function') {
          app.renderAccountsGrid();
        }
        if (typeof app.renderGoalsGrid === 'function') {
          app.renderGoalsGrid();
        }
      }
      if (window.MoneyTrackCalendar && typeof window.MoneyTrackCalendar.renderCurrent === 'function') {
        window.MoneyTrackCalendar.renderCurrent(app);
      }
      if (app && app.state && app.state.analyticsState && app.state.analyticsState.data && window.MoneyTrackAnalytics) {
        const analyticsData = app.state.analyticsState.data;
        if (analyticsData.has_period_activity) {
          window.MoneyTrackAnalytics.renderAll(app, analyticsData);
        } else {
          window.MoneyTrackAnalytics._renderEmptyState(app, analyticsData);
        }
      }
      if (window.MoneyTrackCalculators && typeof window.MoneyTrackCalculators.onLanguageChanged === 'function') {
        window.MoneyTrackCalculators.onLanguageChanged(app);
      }
      if (window.LifeScenarioPlanner && window.LifeScenarioPlanner.state && window.LifeScenarioPlanner.state.initialized) {
        try {
          if (typeof window.LifeScenarioPlanner.onLanguageChanged === 'function') {
            window.LifeScenarioPlanner.onLanguageChanged();
          } else {
            window.LifeScenarioPlanner.renderScenarios();
            window.LifeScenarioPlanner.renderProfileStrip();
            window.LifeScenarioPlanner.renderAnalysis();
            window.LifeScenarioPlanner.renderWhatIf();
          }
        } catch (_) {}
      }
      if (app && app.state && app.state.currentTab === 'simulator') {
        if (typeof app.populateSimulatorAccounts === 'function') app.populateSimulatorAccounts();
      }
      this._refreshChartInstancesInPlace();

      if (options.persist !== false && app && app.currentUserProfileId > 0) {
        if (app.state && app.state.user) {
          app.state.user.language = norm;
        }
        fetch('/api/settings/profile', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Profile-ID': String(app.currentUserProfileId)
          },
          body: JSON.stringify({ language: norm })
        }).catch(function () {});
      }

      if (!options.silent && app && typeof app.showToast === 'function') {
        app.showToast(
          this.t('toast.language_updated', 'Language Updated'),
          this.t('toast.language_updated_desc', 'Interface language updated.'),
          'success',
          2200
        );
      }
      return Promise.resolve(norm);
    },

    applyTranslations: function () {
      const isEnglish = this.currentLang === 'en';
      const dict = this._dict || {};
      const nodes = document.querySelectorAll('[data-i18n], [data-i18n-placeholder], [data-i18n-title], [data-i18n-aria]');

      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];

        const textKey = el.getAttribute('data-i18n');
        if (textKey) {
          if (el.dataset.i18nOrig === undefined) {
            el.dataset.i18nOrig = el.textContent;
          }
          if (!isEnglish && !Object.prototype.hasOwnProperty.call(dict, textKey)) {
            this._recordMissingKey(textKey);
          }
          const nextText = isEnglish ? (dict[textKey] || el.dataset.i18nOrig) : (dict[textKey] || el.dataset.i18nOrig);
          if (el.textContent !== nextText) {
            el.textContent = nextText;
          }
        }

        const phKey = el.getAttribute('data-i18n-placeholder');
        if (phKey) {
          if (el.dataset.i18nOrigPh === undefined) {
            el.dataset.i18nOrigPh = el.getAttribute('placeholder') || '';
          }
          if (!isEnglish && !Object.prototype.hasOwnProperty.call(dict, phKey)) {
            this._recordMissingKey(phKey);
          }
          const nextPh = isEnglish ? (dict[phKey] || el.dataset.i18nOrigPh) : (dict[phKey] || el.dataset.i18nOrigPh);
          if (el.getAttribute('placeholder') !== nextPh) {
            el.setAttribute('placeholder', nextPh);
          }
        }

        const titleKey = el.getAttribute('data-i18n-title');
        if (titleKey) {
          if (el.dataset.i18nOrigTitle === undefined) {
            el.dataset.i18nOrigTitle = el.getAttribute('title') || '';
          }
          if (!isEnglish && !Object.prototype.hasOwnProperty.call(dict, titleKey)) {
            this._recordMissingKey(titleKey);
          }
          const nextTitle = isEnglish ? (dict[titleKey] || el.dataset.i18nOrigTitle) : (dict[titleKey] || el.dataset.i18nOrigTitle);
          if (el.getAttribute('title') !== nextTitle) {
            el.setAttribute('title', nextTitle);
          }
        }

        const ariaKey = el.getAttribute('data-i18n-aria');
        if (ariaKey) {
          if (el.dataset.i18nOrigAria === undefined) {
            el.dataset.i18nOrigAria = el.getAttribute('aria-label') || '';
          }
          if (!isEnglish && !Object.prototype.hasOwnProperty.call(dict, ariaKey)) {
            this._recordMissingKey(ariaKey);
          }
          const nextAria = isEnglish ? (dict[ariaKey] || el.dataset.i18nOrigAria) : (dict[ariaKey] || el.dataset.i18nOrigAria);
          if (el.getAttribute('aria-label') !== nextAria) {
            el.setAttribute('aria-label', nextAria);
          }
        }
      }

      document.documentElement.lang = this.getLocale(this.currentLang);
      this._appliedLang = this.currentLang;
    },

    _observeTranslatedNodes: function () {
      if (this._observer || typeof MutationObserver === 'undefined' || !document.body) return;
      this._observer = new MutationObserver((mutations) => {
        const hasNewTranslationNodes = mutations.some((mutation) =>
          Array.from(mutation.addedNodes).some((node) =>
            node.nodeType === 1 && (
              node.matches('[data-i18n], [data-i18n-placeholder], [data-i18n-title], [data-i18n-aria]') ||
              node.querySelector('[data-i18n], [data-i18n-placeholder], [data-i18n-title], [data-i18n-aria]')
            )
          )
        );
        if (hasNewTranslationNodes) this.applyTranslations();
      });
      this._observer.observe(document.body, { childList: true, subtree: true });
    },

    _refreshChartInstancesInPlace: function () {
      if (!window.Chart || !window.Chart.instances) return;
      const instances = window.Chart.instances;
      Object.keys(instances).forEach(function (id) {
        const chart = instances[id];
        if (chart && typeof chart.update === 'function') {
          try {
            chart.update('none');
          } catch (_) {}
        }
      });
    }
  };

  window.MoneyTrackI18n = MoneyTrackI18n;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      MoneyTrackI18n.init();
    });
  } else {
    MoneyTrackI18n.init();
  }
})(window);
