/**
 * MoneyTrack Dashboard Engine (Fast, Clean, 100% Offline)
 * - Direct app reference binding (fixes window.MoneyTrackApp undefined bug)
 * - Component-scoped instant updates (no unnecessary full-dashboard re-renders)
 * - Cached theme tokens & zero-allocation pointermove hover scrubbing
 * - Guarded ResizeObserver (only redraws on real >=2px size changes when visible)
 * - Monotone Cubic Hermite Spline SVG line graph + inline KPI sparklines
 * - Redesigned Spending Breakdown (All | Needs | Wants proportional bar)
 * - Persistent eye/eye-off privacy masking across all Dashboard values
 */
(function(global) {
  'use strict';

  const MASK_TEXT = '••••••';
  const PRIVACY_STORAGE_KEY = 'moneytrack_dashboard_privacy';
  const inrFull = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  const inrExact = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function loadPrivacyPref() {
    try {
      return localStorage.getItem(PRIVACY_STORAGE_KEY) === 'true';
    } catch (_) {
      return false;
    }
  }

  function savePrivacyPref(val) {
    try {
      localStorage.setItem(PRIVACY_STORAGE_KEY, val ? 'true' : 'false');
    } catch (_) { /* ignore */ }
  }

  function _i18n() {
    return global.MoneyTrackI18n || null;
  }

  function tr(key, fallback, vars) {
    const i = _i18n();
    return i ? i.t(key, fallback, vars) : (fallback !== undefined ? fallback : key);
  }

  function fmtNum(val, opts) {
    const i = _i18n();
    if (i && typeof i.formatNumber === 'function') return i.formatNumber(val, opts);
    return Number(val || 0).toLocaleString('en-IN', opts);
  }

  function formatMoney(currency, val, decimals = 0) {
    const i = _i18n();
    if (i && typeof i.formatCurrency === 'function') {
      return i.formatCurrency(val, currency, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    }
    const num = Number(val || 0);
    const abs = Math.abs(num);
    const formatted = decimals > 0 ? inrExact.format(abs) : inrFull.format(Math.round(abs));
    return `${num < 0 ? '-' : ''}${currency}${formatted}`;
  }

  function formatCompact(currency, val) {
    const num = Number(val || 0);
    const sign = num < 0 ? '-' : '';
    const abs = Math.abs(num);
    if (abs >= 10000000) return `${sign}${currency}${fmtNum(abs / 10000000, { maximumFractionDigits: 1 })}Cr`;
    if (abs >= 100000) return `${sign}${currency}${fmtNum(abs / 100000, { maximumFractionDigits: 1 })}L`;
    if (abs >= 1000) return `${sign}${currency}${fmtNum(abs / 1000, { maximumFractionDigits: abs >= 10000 ? 0 : 1 })}k`;
    return `${sign}${currency}${fmtNum(Math.round(abs))}`;
  }

  function formatDateShort(iso) {
    if (!iso || typeof iso !== 'string') return '';
    const i = _i18n();
    if (i && typeof i.formatDate === 'function') {
      return i.formatDate(iso, { month: 'short', day: 'numeric', year: 'numeric' });
    }
    const parts = iso.split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return iso;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[parts[1] - 1] || ''} ${parts[2]}, ${parts[0]}`;
  }

  function pctDelta(curr, prev) {
    if (!prev) return curr === 0 ? 0 : null;
    return ((curr - prev) / Math.abs(prev)) * 100;
  }

  function maskCurrencyInText(text) {
    if (!text) return '';
    return String(text).replace(/(?:₹|\$|€|£|¥|Rs\.?)\s?[\d,]+(?:\.\d+)?/gi, MASK_TEXT);
  }

  // Monotone Cubic Hermite Spline (Fritsch-Carlson)
  function buildMonotonePath(pts) {
    const n = pts.length;
    if (n === 0) return '';
    if (n === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    if (n === 2) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;

    const dx = new Array(n - 1);
    const dy = new Array(n - 1);
    const m = new Array(n - 1);
    for (let i = 0; i < n - 1; i++) {
      dx[i] = pts[i + 1].x - pts[i].x;
      dy[i] = pts[i + 1].y - pts[i].y;
      m[i] = dx[i] === 0 ? 0 : dy[i] / dx[i];
    }

    const tangents = new Array(n).fill(0);
    tangents[0] = m[0];
    tangents[n - 1] = m[n - 2];

    for (let i = 1; i < n - 1; i++) {
      tangents[i] = (m[i - 1] * m[i] <= 0) ? 0 : (m[i - 1] + m[i]) / 2;
    }

    for (let i = 0; i < n - 1; i++) {
      if (m[i] === 0) {
        tangents[i] = 0;
        tangents[i + 1] = 0;
      } else {
        const a = tangents[i] / m[i];
        const b = tangents[i + 1] / m[i];
        const s = a * a + b * b;
        if (s > 9) {
          const t = 3 / Math.sqrt(s);
          tangents[i] = t * a * m[i];
          tangents[i + 1] = t * b * m[i];
        }
      }
    }

    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      d += ` C ${(pts[i].x + h).toFixed(1)} ${(pts[i].y + tangents[i] * h).toFixed(1)}, ${(pts[i + 1].x - h).toFixed(1)} ${(pts[i + 1].y - tangents[i + 1] * h).toFixed(1)}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
    }
    return d;
  }

  function niceTicks(maxVal, count = 4) {
    if (maxVal <= 0) return { max: 10000, ticks: [0, 2500, 5000, 7500, 10000] };
    const rough = maxVal / count;
    const pow = Math.pow(10, Math.floor(Math.log10(rough)));
    const frac = rough / pow;
    const niceFrac = frac <= 1 ? 1 : (frac <= 2 ? 2 : (frac <= 2.5 ? 2.5 : (frac <= 5 ? 5 : 10)));
    const step = niceFrac * pow;
    const max = Math.ceil(maxVal / step) * step;
    const ticks = [];
    for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(Math.round(v));
    return { max, ticks };
  }

  function positionSegmentThumb(container) {
    if (!container) return;
    const thumb = container.querySelector('.mt-segmented__thumb');
    const active = container.querySelector('.mt-segmented__btn.is-active');
    if (!thumb || !active || active.offsetWidth === 0) return;
    thumb.style.width = `${active.offsetWidth}px`;
    thumb.style.transform = `translateX(${active.offsetLeft - 3}px)`;
  }

  function syncAllThumbs() {
    document.querySelectorAll('.mt-dash .mt-segmented').forEach(positionSegmentThumb);
  }

  function txIconSVG(type) {
    if (type === 'income') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
    }
    if (type === 'transfer') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M7 16V4m0 0L3 8m4-4l4 4M17 8v12m0 0l4-4m-4 4l-4-4"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M6 13l6 6 6-6"/></svg>';
  }

  const MoneyTrackDashboard = {
    privacyMasked: loadPrivacyPref(),
    chartMode: 'cashflow',   // 'cashflow' | 'networth' | 'expenses'
    chartRange: 6,           // 3 | 6 | 12
    hiddenSeries: new Set(),
    breakdownFilter: 'all',  // 'all' | 'necessary' | 'optional'
    highlightedCategory: null,
    searchQuery: '',
    lastChartGeom: null,
    _app: null,
    _data: null,
    _themeTokens: null,
    _lastRenderedAccountId: null,
    _accountsSig: null,
    _lastHoverIdx: -1,
    _lastStageW: 0,
    _lastStageH: 0,
    _resizeObserver: null,
    _chartHitboxBound: false,
    _chartAnimRaf: null,

    getApp: function() {
      return this._app || global.MoneyTrackApp || null;
    },

    getData: function() {
      if (this._data) return this._data;
      const app = this.getApp();
      return (app && app.state && app.state.activeDashboardData) || null;
    },

    getThemeTokens: function(forceRefresh = false) {
      if (this._themeTokens && !forceRefresh) return this._themeTokens;
      const isDark = document.documentElement.classList.contains('dark');
      this._themeTokens = isDark
        ? { brand: '#10b981', expense: '#fb7185', sky: '#38bdf8', violet: '#a78bfa', amber: '#fbbf24' }
        : { brand: '#059669', expense: '#e11d48', sky: '#0284c7', violet: '#7c3aed', amber: '#d97706' };
      return this._themeTokens;
    },

    maskMoney: function(currency, value, decimals = 0) {
      if (this.privacyMasked) return MASK_TEXT;
      return formatMoney(currency, value, decimals);
    },

    togglePrivacyMask: function() {
      this.privacyMasked = !this.privacyMasked;
      savePrivacyPref(this.privacyMasked);
      this.syncPrivacyButtons();
      const app = this.getApp();
      const data = this.getData();
      if (app && data) {
        this.render(app, data);
      }
    },

    syncPrivacyButtons: function() {
      const app = this.getApp();
      const isDashboard = !app || !app.state || app.state.currentTab === 'dashboard';
      ['dash-privacy-toggle-desktop', 'dash-privacy-toggle-mobile'].forEach(id => {
        const btn = document.getElementById(id);
        if (!btn) return;
        btn.classList.toggle('hidden', !isDashboard);
        const eyeOpen = btn.querySelector('.icon-eye-open');
        const eyeOff = btn.querySelector('.icon-eye-off');
        if (eyeOpen) eyeOpen.classList.toggle('hidden', this.privacyMasked);
        if (eyeOff) eyeOff.classList.toggle('hidden', !this.privacyMasked);
        btn.setAttribute('aria-pressed', this.privacyMasked ? 'true' : 'false');
        btn.setAttribute('title', this.privacyMasked ? 'Show amounts' : 'Hide amounts');
      });
    },

    // Component-scoped control handlers (instant response, zero full-dashboard re-render)
    setChartMode: function(mode) {
      if (!['cashflow', 'networth', 'expenses'].includes(mode)) return;
      if (this.chartMode === mode && this.hiddenSeries.size === 0) return;
      this.chartMode = mode;
      this.hiddenSeries.clear();
      document.querySelectorAll('#mt-chart-mode-seg .mt-segmented__btn').forEach(btn => {
        const active = btn.dataset.chartMode === mode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      positionSegmentThumb(document.getElementById('mt-chart-mode-seg'));
      const app = this.getApp();
      const data = this.getData();
      if (app && data) {
        this.renderHeroLineGraph(app, data, true);
      }
    },

    setChartRange: function(range) {
      const r = Number(range);
      if (![3, 6, 12].includes(r) || this.chartRange === r) return;
      this.chartRange = r;
      document.querySelectorAll('#mt-chart-range-seg .mt-segmented__btn').forEach(btn => {
        const active = Number(btn.dataset.range) === r;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      positionSegmentThumb(document.getElementById('mt-chart-range-seg'));
      const app = this.getApp();
      const data = this.getData();
      if (app && data) {
        this.renderHeroLineGraph(app, data, true);
      }
    },

    setBreakdownFilter: function(filter) {
      if (!['all', 'necessary', 'optional'].includes(filter) || this.breakdownFilter === filter) return;
      this.breakdownFilter = filter;
      this.highlightedCategory = null;
      this.syncBreakdownTabs();
      const app = this.getApp();
      const data = this.getData();
      if (app && data) {
        this.renderSpendingBreakdown(app, data);
      }
    },

    syncBreakdownTabs: function() {
      document.querySelectorAll('#breakdown-filter-tabs .mt-segmented__btn').forEach(btn => {
        const active = btn.dataset.bf === this.breakdownFilter;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      positionSegmentThumb(document.getElementById('breakdown-filter-tabs'));
    },

    setTransactionSearch: function(query) {
      const next = String(query || '');
      if (this.searchQuery === next) return;
      this.searchQuery = next;
      const app = this.getApp();
      const data = this.getData();
      if (app && data) {
        const selectedAid = String(data.selected_account_id || app.state.selectedDashboardAccountId || 'ALL');
        const activeAcc = selectedAid === 'ALL'
          ? null
          : (data.account_summaries || []).find(a => String(a.id) === selectedAid) || null;
        this.renderRecentTransactions(app, data, selectedAid, activeAcc);
      }
    },

    restoreAlerts: function() {
      const app = this.getApp();
      const data = this.getData();
      if (app && app.state) {
        app.state.dismissedAlertIds.clear();
        if (data) this.renderAlertsAndNotifications(app, data);
      }
    },

    getMonthlySeries: function(data) {
      const source = Array.isArray(data.monthly_series_12m) && data.monthly_series_12m.length > 0
        ? data.monthly_series_12m
        : (data.cashflow_trend || []).map(m => ({
            month: m.month_year || m.label,
            month_year: m.month_year || m.label,
            short: (m.label || '').split(' ')[0],
            full: m.label || '',
            income: Number(m.income || 0),
            expenses: Number(m.expenses || 0),
            net: Number(m.savings || (Number(m.income || 0) - Number(m.expenses || 0))),
            necessary: 0,
            optional: 0,
            net_worth: 0
          }));
      const i18n = _i18n();
      return source.map(item => {
        const month = item.month || item.month_year;
        if (!i18n || !/^\d{4}-\d{2}$/.test(String(month || ''))) return item;
        const firstDay = month + '-01';
        return {
          ...item,
          short: i18n.formatDate(firstDay, { month: 'short' }),
          full: i18n.formatDate(firstDay, { month: 'long', year: 'numeric' })
        };
      });
    },

    ensureResizeObserver: function() {
      if (this._resizeObserver) return;
      const stage = document.getElementById('mt-line-chart-stage');
      if (!stage || typeof ResizeObserver === 'undefined') return;
      let raf = null;
      this._resizeObserver = new ResizeObserver(() => {
        if (raf) cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          if (stage.offsetParent === null) return;
          const rect = stage.getBoundingClientRect();
          const w = Math.round(rect.width);
          const h = Math.round(rect.height);
          if (w < 100 || (Math.abs(w - this._lastStageW) < 2 && Math.abs(h - this._lastStageH) < 2)) {
            return;
          }
          const app = this.getApp();
          const data = this.getData();
          if (app && data) {
            this.renderHeroLineGraph(app, data);
          }
          syncAllThumbs();
        });
      });
      this._resizeObserver.observe(stage);
    },

    onShown: function() {
      requestAnimationFrame(() => {
        syncAllThumbs();
        const app = this.getApp();
        const data = this.getData();
        if (app && data) {
          this.renderHeroLineGraph(app, data);
        }
      });
    },

    render: function(app, data) {
      if (!app || !data) return;
      this._app = app;
      this._data = data;
      this.getThemeTokens(true);

      const selectedAid = String(data.selected_account_id || app.state.selectedDashboardAccountId || 'ALL');
      if (this._lastRenderedAccountId !== selectedAid) {
        this.highlightedCategory = null;
        this._lastRenderedAccountId = selectedAid;
      }

      const summaries = data.account_summaries || [];
      const activeAcc = selectedAid === 'ALL'
        ? null
        : summaries.find(a => String(a.id) === selectedAid) || null;

      this.syncPrivacyButtons();
      this.renderAccountSwitcher(app, data, selectedAid, activeAcc);
      this.renderKpiCards(app, data, activeAcc, selectedAid);
      this.renderHeroLineGraph(app, data);
      this.renderHealthScore(app, data);
      this.renderSpendingBreakdown(app, data);
      this.renderBudgets(app, data);
      this.renderRecentTransactions(app, data, selectedAid, activeAcc);
      this.renderGoalsSnapshot(app, data);
      this.renderAlertsAndNotifications(app, data);

      this.ensureResizeObserver();
    },

    renderAccountSwitcher: function(app, data, selectedAid, activeAcc) {
      const currency = (app.state.user && app.state.user.currency) || '₹';
      const summaries = data.account_summaries || [];

      const activeBadge = document.getElementById('dash-active-account-badge');
      const subtitleEl = document.getElementById('dash-account-subtitle');
      const healthScore = (data.health && data.health.score !== undefined) ? data.health.score : 0;
      const txTotal = activeAcc
        ? activeAcc.transaction_count
        : summaries.reduce((s, a) => s + Number(a.transaction_count || 0), 0);

      if (activeBadge) {
        activeBadge.textContent = selectedAid === 'ALL'
          ? 'All Accounts'
          : (activeAcc ? `${activeAcc.name}${activeAcc.is_primary ? ' · Primary' : ''}` : 'Account');
      }
      if (subtitleEl) {
        const scopeText = selectedAid === 'ALL'
          ? `${summaries.length} accounts combined`
          : (activeAcc ? `Scoped to ${activeAcc.name}` : 'Selected account');
        subtitleEl.textContent = `${scopeText} · Health ${healthScore}/100 · ${txTotal} ${txTotal === 1 ? 'entry' : 'entries'}`;
      }

      const netWorthEl = document.getElementById('dash-portfolio-networth');
      if (netWorthEl && data.portfolio_summary) {
        const nw = Number(data.portfolio_summary.net_worth || 0);
        netWorthEl.textContent = this.privacyMasked ? MASK_TEXT : formatMoney(currency, nw);
        netWorthEl.className = `mt-tabular ${!this.privacyMasked && nw < 0 ? 'is-neg' : ''}`;
      }

      // Rebuild segmented tabs only if the account list actually changed
      const segContainer = document.getElementById('mt-account-segmented');
      if (segContainer) {
        const sig = summaries.map(a => `${a.id}:${a.name}`).join('|');
        if (this._accountsSig !== sig) {
          this._accountsSig = sig;
          let html = '<span class="mt-segmented__thumb" aria-hidden="true"></span>';
          html += `<button type="button" class="mt-segmented__btn" data-account="ALL" role="tab" aria-selected="false" onclick="MoneyTrackApp.selectDashboardAccount('ALL')">All Accounts</button>`;
          summaries.forEach(acc => {
            const safeId = app.escapeHtml(String(acc.id));
            html += `<button type="button" class="mt-segmented__btn" data-account="${safeId}" role="tab" aria-selected="false" onclick="MoneyTrackApp.selectDashboardAccount('${safeId}')">${app.escapeHtml(acc.name)}</button>`;
          });
          segContainer.innerHTML = html;
        }
        segContainer.querySelectorAll('.mt-segmented__btn').forEach(btn => {
          const isSel = btn.dataset.account === selectedAid;
          btn.classList.toggle('is-active', isSel);
          btn.setAttribute('aria-selected', isSel ? 'true' : 'false');
        });
        positionSegmentThumb(segContainer);
      }

      // Account mini-cards strip
      const strip = document.getElementById('dash-accounts-summary-grid');
      if (strip) {
        if (summaries.length === 0) {
          strip.innerHTML = '<div class="mt-empty-inline" style="grid-column: 1 / -1;">No accounts yet. Create one in Money &amp; Transactions.</div>';
        } else {
          strip.innerHTML = summaries.map(acc => {
            const isSel = String(acc.id) === selectedAid;
            const isCredit = acc.account_type === 'credit_card';
            const bal = Number(acc.current_balance || 0);
            const isNeg = isCredit ? bal > 0 : bal < 0;
            const tag = acc.is_primary
              ? '<span class="mt-account-tag">Primary</span>'
              : (acc.is_savings_wallet ? '<span class="mt-account-tag mt-account-tag--goal">Goal</span>' : '');
            const targetScope = isSel ? 'ALL' : String(acc.id);
            return `
              <button type="button" class="mt-account-card ${isSel ? 'is-selected' : ''}" onclick="MoneyTrackApp.selectDashboardAccount('${app.escapeHtml(targetScope)}')">
                <div class="mt-account-card__left">
                  <span class="mt-account-dot" style="background: ${app.escapeHtml(acc.color || '#10b981')};"></span>
                  <div style="min-width:0;">
                    <div class="mt-account-card__name">
                      <span>${app.escapeHtml(_i18n() ? _i18n().translateAccountName(acc.name) : acc.name)}</span>
                      ${tag}
                    </div>
                    <div class="mt-account-card__type">${app.escapeHtml(_i18n() ? _i18n().translateAccountType(acc.account_type, acc.type_label) : (acc.type_label || acc.account_type))}</div>
                  </div>
                </div>
                <strong class="mt-account-card__bal mt-tabular ${!this.privacyMasked && isNeg ? 'is-neg' : ''}">${this.maskMoney(currency, bal, 2)}</strong>
              </button>
            `;
          }).join('');
        }
      }
    },

    renderSparkline: function(svgId, values, color, fillId) {
      const svg = document.getElementById(svgId);
      if (!svg) return;
      const w = 88;
      const h = 24;
      const pad = 3;
      if (!values || values.length === 0) {
        svg.innerHTML = '';
        return;
      }
      const min = Math.min(...values);
      const max = Math.max(...values);
      const span = max - min || 1;
      const pts = values.map((v, i) => ({
        x: pad + (i / Math.max(1, values.length - 1)) * (w - pad * 2),
        y: h - pad - ((v - min) / span) * (h - pad * 2)
      }));
      const d = buildMonotonePath(pts);
      const areaD = `${d} L ${pts[pts.length - 1].x.toFixed(1)} ${h} L ${pts[0].x.toFixed(1)} ${h} Z`;
      const last = pts[pts.length - 1];
      svg.innerHTML = `
        <defs>
          <linearGradient id="${fillId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${color}" stop-opacity="0.22"/>
            <stop offset="100%" stop-color="${color}" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <path d="${areaD}" fill="url(#${fillId})" />
        <path d="${d}" fill="none" stroke="${color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" />
        <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="2" fill="${color}" />
      `;
    },

    renderKpiCards: function(app, data, activeAcc, selectedAid) {
      const totals = data.totals || {};
      const netBalance = Number(totals.total_balance !== undefined ? totals.total_balance : (totals.balance || 0));
      const income = Number(totals.income || 0);
      const expenses = Number(totals.expenses || 0);
      const savings = Number(totals.savings || 0);
      const savRate = Number(totals.savings_rate || 0);

      document.querySelectorAll('.dash-kpi-currency').forEach(el => {
        el.classList.toggle('hidden', this.privacyMasked);
      });

      const setText = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = this.privacyMasked ? MASK_TEXT : fmtNum(Math.round(val));
      };
      setText('dash-balance-val', netBalance);
      setText('dash-income-val', income);
      setText('dash-expense-val', expenses);
      setText('dash-savings-val', savings);

      const isCredit = activeAcc && activeAcc.account_type === 'credit_card';
      const balLabel = document.getElementById('dash-balance-label');
      const balSub = document.getElementById('dash-balance-subtext');
      const balPill = document.getElementById('dash-balance-pill');
      if (balLabel) balLabel.textContent = isCredit ? tr('kpi.outstanding_due', 'Outstanding Due') : (activeAcc ? activeAcc.name : tr('kpi.net_balance', 'Net Balance'));
      if (balSub) {
        balSub.textContent = isCredit
          ? (netBalance > 0 ? tr('kpi.card_balance_due', 'Card balance due') : tr('kpi.paid_in_full', 'Paid in full'))
          : (activeAcc ? (_i18n() ? _i18n().translateAccountType(activeAcc.account_type, activeAcc.type_label) : (activeAcc.type_label || 'Account balance')) : tr('kpi.liquid_across_accounts', 'Liquid across accounts'));
      }
      if (balPill) {
        balPill.textContent = isCredit ? tr('kpi.liability', 'Liability') : tr('kpi.available', 'Available');
        balPill.className = `mt-delta-pill ${isCredit ? 'mt-delta-pill--neg' : 'mt-delta-pill--neutral'}`;
      }

      const incSub = document.getElementById('dash-income-subtext');
      const expSub = document.getElementById('dash-expense-subtext');
      if (incSub) incSub.textContent = tr('kpi.account_inflows', 'Account inflows');
      if (expSub) expSub.textContent = tr('kpi.account_outflows', 'Account outflows');

      const mom = data.mom_delta || {};
      const momPrev = data.mom_previous || {};
      const incPill = document.getElementById('dash-income-trend-pill');
      if (incPill) {
        if (Number(momPrev.income || 0) > 0 && mom.income_pct !== undefined && mom.income_pct !== 0) {
          const pos = Number(mom.income_pct) > 0;
          incPill.textContent = `${pos ? '+' : ''}${fmtNum(Math.round(Number(mom.income_pct)))}%`;
          incPill.className = `mt-delta-pill ${pos ? 'mt-delta-pill--pos' : 'mt-delta-pill--neg'}`;
        } else {
          incPill.textContent = tr('kpi.steady', 'Steady');
          incPill.className = 'mt-delta-pill mt-delta-pill--neutral';
        }
      }

      const expPill = document.getElementById('dash-expense-trend-pill');
      if (expPill) {
        if (Number(momPrev.expenses || 0) > 0 && mom.expenses_pct !== undefined && mom.expenses_pct !== 0) {
          const up = Number(mom.expenses_pct) > 0;
          expPill.textContent = `${up ? '+' : ''}${fmtNum(Math.round(Number(mom.expenses_pct)))}%`;
          expPill.className = `mt-delta-pill ${up ? 'mt-delta-pill--neg' : 'mt-delta-pill--pos'}`;
        } else {
          expPill.textContent = tr('kpi.steady', 'Steady');
          expPill.className = 'mt-delta-pill mt-delta-pill--neutral';
        }
      }

      const savRateEl = document.getElementById('dash-savings-rate');
      const savPill = document.getElementById('dash-savings-rate-pill');
      if (savRateEl) savRateEl.textContent = fmtNum(savRate);
      if (savPill) {
        savPill.className = `mt-delta-pill ${savRate >= 20 ? 'mt-delta-pill--pos' : (savRate >= 0 ? 'mt-delta-pill--neutral' : 'mt-delta-pill--neg')}`;
      }

      const last6 = this.getMonthlySeries(data).slice(-6);
      const t = this.getThemeTokens();
      this.renderSparkline('mt-spark-balance', last6.map(d => d.net_worth), t.violet, 'mt-sg-bal');
      this.renderSparkline('mt-spark-income', last6.map(d => d.income), t.brand, 'mt-sg-inc');
      this.renderSparkline('mt-spark-expense', last6.map(d => d.expenses), t.expense, 'mt-sg-exp');
      this.renderSparkline('mt-spark-savings', last6.map(d => d.net), t.sky, 'mt-sg-sav');
    },

    getChartSeriesConfig: function() {
      const t = this.getThemeTokens();
      if (this.chartMode === 'networth') {
        return {
          title: tr('dashboard.chart_networth', 'Net Worth Trajectory'),
          primaryKey: 'net_worth',
          series: [{ key: 'net_worth', label: tr('dashboard.net_worth', 'Net Worth'), color: t.brand, area: true }]
        };
      }
      if (this.chartMode === 'expenses') {
        return {
          title: tr('dashboard.chart_expenses', 'Expense Pace'),
          primaryKey: 'expenses',
          series: [
            { key: 'expenses', label: tr('dashboard.total_spend', 'Total Spend'), color: t.expense, area: true },
            { key: 'necessary', label: tr('tx.necessary', 'Necessary'), color: t.sky, area: false },
            { key: 'optional', label: tr('tx.optional', 'Optional'), color: t.amber, area: false }
          ]
        };
      }
      return {
        title: tr('dashboard.chart_cashflow_overview', 'Cashflow Overview'),
        primaryKey: 'income',
        series: [
          { key: 'income', label: tr('dashboard.income_lbl', 'Income'), color: t.brand, area: true },
          { key: 'expenses', label: tr('dashboard.expenses_lbl', 'Expenses'), color: t.expense, area: false },
          { key: 'net', label: tr('dashboard.net_savings_lbl', 'Net Savings'), color: t.sky, area: false }
        ]
      };
    },

    renderHeroLineGraph: function(app, data, animate = false) {
      const stage = document.getElementById('mt-line-chart-stage');
      const svg = document.getElementById('mt-line-chart-svg');
      const emptyEl = document.getElementById('mt-chart-empty');
      const legendEl = document.getElementById('mt-chart-legend');
      const statsEl = document.getElementById('mt-chart-stats-bar');
      const titleEl = document.getElementById('mt-chart-title');
      const headlineEl = document.getElementById('mt-chart-headline-val');
      const deltaEl = document.getElementById('mt-chart-headline-delta');
      const monthTagEl = document.getElementById('mt-chart-active-month-tag');
      if (!stage || !svg) return;

      this._lastHoverIdx = -1;
      const tooltip = document.getElementById('mt-chart-tooltip');
      if (tooltip) tooltip.classList.add('hidden');

      const currency = (app.state.user && app.state.user.currency) || '₹';
      const fullSeries = this.getMonthlySeries(data);
      const slice = fullSeries.slice(-this.chartRange);
      const config = this.getChartSeriesConfig();

      if (titleEl) titleEl.textContent = config.title;
      if (monthTagEl) monthTagEl.textContent = '';

      // Sync chart control tabs & sliding thumbs
      document.querySelectorAll('#mt-chart-mode-seg .mt-segmented__btn').forEach(btn => {
        const active = btn.dataset.chartMode === this.chartMode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      document.querySelectorAll('#mt-chart-range-seg .mt-segmented__btn').forEach(btn => {
        const active = Number(btn.dataset.range) === this.chartRange;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      positionSegmentThumb(document.getElementById('mt-chart-mode-seg'));
      positionSegmentThumb(document.getElementById('mt-chart-range-seg'));

      const activeSeries = config.series.filter(s => !this.hiddenSeries.has(s.key));
      const displaySeries = activeSeries.length ? activeSeries : [config.series[0]];

      if (legendEl) {
        legendEl.innerHTML = config.series.map(s => {
          const isShown = displaySeries.some(d => d.key === s.key);
          return `
            <button type="button" class="mt-legend-pill ${isShown ? '' : 'is-muted'}" data-series-key="${s.key}">
              <span class="mt-legend-swatch" style="background: ${s.color};"></span>
              <span>${s.label}</span>
            </button>
          `;
        }).join('');
        legendEl.querySelectorAll('.mt-legend-pill').forEach(btn => {
          btn.onclick = () => {
            const key = btn.dataset.seriesKey;
            if (this.hiddenSeries.has(key)) {
              this.hiddenSeries.delete(key);
            } else if (config.series.filter(s => !this.hiddenSeries.has(s.key)).length > 1) {
              this.hiddenSeries.add(key);
            }
            this.renderHeroLineGraph(app, data);
          };
        });
      }

      // Headline & delta badge
      const primaryVals = slice.map(d => Number(d[config.primaryKey] || 0));
      const latest = slice[slice.length - 1] || { income: 0, expenses: 0, net: 0, net_worth: 0 };
      const earliest = slice[0] || { income: 0, expenses: 0, net: 0, net_worth: 0 };
      let headlineFormatted = this.maskMoney(currency, 0);

      if (this.chartMode === 'networth') {
        headlineFormatted = this.maskMoney(currency, latest.net_worth);
        const diff = Number(latest.net_worth || 0) - Number(earliest.net_worth || 0);
        const pct = Number(earliest.net_worth || 0) > 0 ? ((diff / Number(earliest.net_worth)) * 100).toFixed(1) : null;
        if (deltaEl) {
          deltaEl.className = `mt-delta-pill ${diff >= 0 ? 'mt-delta-pill--pos' : 'mt-delta-pill--neg'}`;
          deltaEl.textContent = pct !== null
            ? tr('dashboard.over_range', '{pct}% over {range}M', { pct: `${diff >= 0 ? '+' : ''}${fmtNum(Number(pct), { maximumFractionDigits: 1 })}`, range: fmtNum(this.chartRange) })
            : (this.privacyMasked ? `${fmtNum(this.chartRange)}M` : `${diff >= 0 ? '+' : ''}${formatCompact(currency, diff)}`);
        }
      } else if (this.chartMode === 'expenses') {
        const sum = slice.reduce((a, b) => a + Number(b.expenses || 0), 0);
        headlineFormatted = this.maskMoney(currency, sum);
        const avg = slice.length > 0 ? sum / slice.length : 0;
        const lastDiff = pctDelta(Number(latest.expenses || 0), avg);
        if (deltaEl) {
          deltaEl.className = `mt-delta-pill ${(lastDiff || 0) <= 0 ? 'mt-delta-pill--pos' : 'mt-delta-pill--neg'}`;
          deltaEl.textContent = lastDiff !== null
            ? tr('dashboard.vs_avg_pct', '{pct}% vs avg', { pct: `${lastDiff >= 0 ? '+' : ''}${fmtNum(Math.round(lastDiff))}` })
            : tr('kpi.steady', 'Steady');
        }
      } else {
        const totalNet = slice.reduce((a, b) => a + Number(b.net || 0), 0);
        const totalInc = slice.reduce((a, b) => a + Number(b.income || 0), 0);
        const rate = totalInc > 0 ? Math.round((totalNet / totalInc) * 100) : 0;
        headlineFormatted = this.maskMoney(currency, totalNet);
        if (deltaEl) {
          deltaEl.className = `mt-delta-pill ${totalNet >= 0 ? 'mt-delta-pill--pos' : 'mt-delta-pill--neg'}`;
          deltaEl.textContent = tr('dashboard.net_margin_pct', '{pct}% net margin', { pct: fmtNum(rate) });
        }
      }
      if (headlineEl) headlineEl.textContent = headlineFormatted;

      // Period stats footer
      if (statsEl) {
        const high = primaryVals.length ? Math.max(...primaryVals) : 0;
        const avg = primaryVals.length ? primaryVals.reduce((a, b) => a + b, 0) / primaryVals.length : 0;
        const latestVal = primaryVals.length ? primaryVals[primaryVals.length - 1] : 0;
        statsEl.innerHTML = `
          <div class="mt-chart-stat-item"><span>${app.escapeHtml(tr('dashboard.peak_range', 'Peak ({range}M)', { range: fmtNum(this.chartRange) }))}</span><strong>${this.maskMoney(currency, high)}</strong></div>
          <div class="mt-chart-stat-item"><span>${app.escapeHtml(tr('dashboard.avg_per_mo', 'Average / mo'))}</span><strong>${this.maskMoney(currency, avg)}</strong></div>
          <div class="mt-chart-stat-item"><span>${app.escapeHtml(tr('dashboard.current_month', 'Current Month'))}</span><strong>${this.maskMoney(currency, latestVal)}</strong></div>
        `;
      }

      // Empty state check (mutually exclusive with SVG graph)
      const maxAbs = Math.max(0, ...slice.flatMap(d => displaySeries.map(s => Math.abs(Number(d[s.key] || 0)))));
      if (slice.length === 0 || maxAbs === 0) {
        svg.innerHTML = '';
        svg.classList.add('hidden');
        if (emptyEl) {
          emptyEl.classList.remove('hidden');
          emptyEl.style.display = 'flex';
        }
        this.lastChartGeom = null;
        return;
      }
      svg.classList.remove('hidden');
      if (emptyEl) {
        emptyEl.classList.add('hidden');
        emptyEl.style.display = 'none';
      }

      const rect = stage.getBoundingClientRect();
      const W = Math.max(300, Math.round(rect.width || 640));
      const H = Math.max(200, Math.round(rect.height || 260));
      this._lastStageW = Math.round(rect.width || 0);
      this._lastStageH = Math.round(rect.height || 0);

      const pad = { top: 16, right: 14, bottom: 26, left: this.privacyMasked ? 44 : 52 };
      const plotW = W - pad.left - pad.right;
      const plotH = H - pad.top - pad.bottom;

      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

      const maxAny = Math.max(0, ...slice.flatMap(d => displaySeries.map(s => Number(d[s.key] || 0))));
      const minAny = Math.min(0, ...slice.flatMap(d => displaySeries.map(s => Number(d[s.key] || 0))));
      const rangeTop = niceTicks(Math.max(100, maxAny * 1.08), 4);
      const yMin = minAny < 0 ? minAny * 1.12 : 0;
      const yMax = rangeTop.max;
      const ySpan = yMax - yMin || 1;

      const xAt = (i) => pad.left + (i / Math.max(1, slice.length - 1)) * plotW;
      const yAt = (v) => pad.top + plotH - ((v - yMin) / ySpan) * plotH;

      const gridHTML = rangeTop.ticks.map(t => {
        const y = yAt(t).toFixed(1);
        const label = this.privacyMasked ? '••••' : formatCompact(currency, t);
        return `<line class="mt-chart-grid-line" x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" /><text class="mt-chart-axis-text" x="${pad.left - 10}" y="${Number(y) + 4}" text-anchor="end">${label}</text>`;
      }).join('');

      const xLabelHTML = slice.map((d, i) => {
        const mLabel = (_i18n() && d.month) ? _i18n().formatDate(d.month + '-01', { month: 'short' }) : d.short;
        return `<text class="mt-chart-axis-text" data-x-idx="${i}" x="${xAt(i).toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : (i === slice.length - 1 ? 'end' : 'middle')}">${app.escapeHtml(mLabel)}</text>`;
      }).join('');

      const gradDefs = displaySeries.filter(s => s.area).map((s, idx) => `<linearGradient id="mtAreaGrad-${idx}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${s.color}" stop-opacity="0.20"/><stop offset="100%" stop-color="${s.color}" stop-opacity="0"/></linearGradient>`).join('');

      const areaPaths = [];
      const linePaths = [];
      const seriesPoints = {};
      const baselineY = yAt(Math.max(0, yMin));

      displaySeries.forEach((s, idx) => {
        const pts = slice.map((d, i) => ({ x: xAt(i), y: yAt(Number(d[s.key] || 0)) }));
        seriesPoints[s.key] = pts;
        const dPath = buildMonotonePath(pts);
        if (s.area) {
          areaPaths.push(`<path d="${dPath} L ${pts[pts.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z" fill="url(#mtAreaGrad-${idx})" />`);
        }
        const endPt = pts[pts.length - 1];
        linePaths.push(`<path class="mt-chart-series-line" d="${dPath}" stroke="${s.color}" /><circle cx="${endPt.x.toFixed(1)}" cy="${endPt.y.toFixed(1)}" r="3.2" fill="${s.color}" />`);
      });

      if (this._chartAnimRaf) {
        cancelAnimationFrame(this._chartAnimRaf);
        this._chartAnimRaf = null;
      }

      const prefersReduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const shouldAnimate = animate && !prefersReduced;

      svg.innerHTML = `<defs>${gradDefs}<clipPath id="mtRevealClip"><rect id="mtRevealClipRect" x="${pad.left - 4}" y="0" width="${shouldAnimate ? 0 : plotW + 16}" height="${H}" /></clipPath></defs>${gridHTML}${xLabelHTML}<g clip-path="url(#mtRevealClip)">${areaPaths.join('')}${linePaths.join('')}</g><line id="mt-chart-crosshair" class="mt-chart-crosshair" x1="0" y1="${pad.top}" x2="0" y2="${pad.top + plotH}" style="opacity:0;" /><g id="mt-chart-hover-nodes"></g>`;

      if (shouldAnimate) {
        const clipRect = document.getElementById('mtRevealClipRect');
        if (clipRect) {
          const targetW = plotW + 16;
          const start = performance.now();
          const dur = 360;
          const step = (now) => {
            const p = Math.min(1, (now - start) / dur);
            const eased = 1 - Math.pow(1 - p, 3);
            clipRect.setAttribute('width', (targetW * eased).toFixed(1));
            if (p < 1) {
              this._chartAnimRaf = requestAnimationFrame(step);
            } else {
              this._chartAnimRaf = null;
            }
          };
          this._chartAnimRaf = requestAnimationFrame(step);
        }
      }

      this.lastChartGeom = {
        slice,
        displaySeries,
        seriesPoints,
        pad,
        plotW,
        plotH,
        W,
        H,
        xAt,
        config,
        currency,
        defaultHeadline: headlineFormatted
      };

      this.bindChartInteractions();
    },

    bindChartInteractions: function() {
      if (this._chartHitboxBound) return;
      const stage = document.getElementById('mt-line-chart-stage');
      if (!stage) return;
      this._chartHitboxBound = true;

      const self = this;
      const updateHover = (clientX) => {
        const g = self.lastChartGeom;
        if (!g || g.slice.length === 0) return;
        const rect = stage.getBoundingClientRect();
        const relX = clientX - rect.left;
        const norm = Math.max(0, Math.min(1, (relX - g.pad.left) / Math.max(1, g.plotW)));
        const idx = Math.round(norm * (g.slice.length - 1));
        if (idx === self._lastHoverIdx) return;
        self._lastHoverIdx = idx;

        const svg = document.getElementById('mt-line-chart-svg');
        const tooltip = document.getElementById('mt-chart-tooltip');
        const crosshair = document.getElementById('mt-chart-crosshair');
        const nodes = document.getElementById('mt-chart-hover-nodes');
        const monthTagEl = document.getElementById('mt-chart-active-month-tag');
        const headlineEl = document.getElementById('mt-chart-headline-val');
        const app = self.getApp();
        if (!svg || !crosshair || !nodes || !tooltip) return;

        const snapX = g.xAt(idx);
        const item = g.slice[idx];
        crosshair.setAttribute('x1', snapX.toFixed(1));
        crosshair.setAttribute('x2', snapX.toFixed(1));
        crosshair.style.opacity = '1';

        svg.querySelectorAll('[data-x-idx]').forEach(el => {
          el.classList.toggle('is-highlighted', Number(el.dataset.xIdx) === idx);
        });

        nodes.innerHTML = g.displaySeries.map(s => {
          const pt = g.seriesPoints[s.key][idx];
          return `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="7" fill="${s.color}" opacity="0.18" /><circle class="mt-chart-node-ring" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4" stroke="${s.color}" />`;
        }).join('');

        const fullMonth = (_i18n() && item.month)
          ? _i18n().formatDate(item.month + '-01', { month: 'long', year: 'numeric' })
          : item.full;
        if (monthTagEl) monthTagEl.textContent = `· ${fullMonth}`;
        if (headlineEl && !self.privacyMasked) {
          headlineEl.textContent = formatMoney(g.currency, item[g.config.primaryKey]);
        }

        const esc = app ? (s) => app.escapeHtml(s) : (s) => String(s);
        const rows = g.displaySeries.map(s => `<div class="mt-tooltip-row"><span class="mt-tooltip-row__label"><span class="mt-tooltip-row__dot" style="background: ${s.color};"></span>${esc(s.label)}</span><span class="mt-tooltip-row__val">${self.maskMoney(g.currency, item[s.key])}</span></div>`).join('');
        let extra = '';
        if (self.chartMode === 'cashflow' && Number(item.income || 0) > 0) {
          const sr = Math.round((Number(item.net || 0) / Number(item.income)) * 100);
          extra = `<div class="mt-tooltip-row" style="margin-top:4px;padding-top:4px;border-top:1px solid var(--mt-border);"><span class="mt-tooltip-row__label">${app.escapeHtml(tr('dashboard.savings_rate', 'Savings Rate'))}</span><span class="mt-tooltip-row__val" style="color:var(--mt-brand);">${fmtNum(sr)}%</span></div>`;
        }

        tooltip.innerHTML = `<div class="mt-tooltip-month">${esc(fullMonth)}</div>${rows}${extra}`;
        tooltip.classList.remove('hidden');

        const tipW = tooltip.offsetWidth || 176;
        const tipH = tooltip.offsetHeight || 92;
        const flipLeft = snapX + 14 + tipW > g.W - 8;
        const tx = flipLeft ? Math.max(8, snapX - tipW - 12) : snapX + 12;
        const topPt = Math.min(...g.displaySeries.map(s => g.seriesPoints[s.key][idx].y));
        const ty = Math.max(8, Math.min(g.H - tipH - 28, topPt - tipH / 2 + 12));
        tooltip.style.transform = `translate3d(${tx.toFixed(0)}px, ${ty.toFixed(0)}px, 0)`;
      };

      const clearHover = () => {
        self._lastHoverIdx = -1;
        const g = self.lastChartGeom;
        const svg = document.getElementById('mt-line-chart-svg');
        const tooltip = document.getElementById('mt-chart-tooltip');
        const crosshair = document.getElementById('mt-chart-crosshair');
        const nodes = document.getElementById('mt-chart-hover-nodes');
        const monthTagEl = document.getElementById('mt-chart-active-month-tag');
        const headlineEl = document.getElementById('mt-chart-headline-val');
        if (crosshair) crosshair.style.opacity = '0';
        if (nodes) nodes.innerHTML = '';
        if (tooltip) tooltip.classList.add('hidden');
        if (monthTagEl) monthTagEl.textContent = '';
        if (svg) svg.querySelectorAll('[data-x-idx]').forEach(el => el.classList.remove('is-highlighted'));
        if (g && headlineEl) headlineEl.textContent = g.defaultHeadline;
      };

      stage.addEventListener('pointermove', e => updateHover(e.clientX), { passive: true });
      stage.addEventListener('pointerdown', e => updateHover(e.clientX), { passive: true });
      stage.addEventListener('pointerleave', clearHover, { passive: true });
      stage.addEventListener('pointercancel', clearHover, { passive: true });
    },

    renderHealthScore: function(app, data) {
      const health = data.health || {};
      const score = Math.max(0, Math.min(100, Number(health.score || 0)));
      const scoreNum = document.getElementById('health-score-num');
      if (scoreNum) scoreNum.textContent = fmtNum(score);

      const tone = score >= 80 ? 'brand' : (score >= 55 ? 'amber' : 'danger');
      const scoreBar = document.getElementById('health-score-bar');
      if (scoreBar) {
        scoreBar.style.width = `${score}%`;
        scoreBar.className = `mt-track__fill mt-track__fill--${tone}`;
      }

      const badge = document.getElementById('health-status-badge');
      if (badge) {
        const statusKey = score >= 80 ? 'health.status_healthy' : (score >= 55 ? 'health.status_moderate' : 'health.status_needs_attention');
        badge.textContent = tr(statusKey, health.status || 'Healthy');
        badge.className = `mt-pill mt-pill--${score === 0 ? 'neutral' : tone}`;
      }

      const savRate = document.getElementById('health-sav-rate');
      const savBar = document.getElementById('health-sav-bar');
      const budCtrl = document.getElementById('health-bud-ctrl');
      const budBar = document.getElementById('health-bud-bar');
      const emgRes = document.getElementById('health-emg-res');
      const emgBar = document.getElementById('health-emg-bar');

      const savNum = parseFloat(String(health.savings_rate || '0').replace(/[^\d.-]/g, '')) || 0;
      const budNum = parseFloat(String(health.budget_control || '0').replace(/[^\d.-]/g, '')) || 0;
      const emgNum = parseFloat(String(health.emergency_reserve || '0').replace(/[^\d.-]/g, '')) || 0;
      if (savRate) savRate.textContent = fmtNum(savNum) + '%';
      if (savBar) savBar.style.width = `${health.savings_bar_pct || 0}%`;
      if (budCtrl) budCtrl.textContent = fmtNum(budNum) + '%';
      if (budBar) budBar.style.width = `${health.budget_bar_pct || 0}%`;
      if (emgRes) emgRes.textContent = tr('dashboard.months_unit', '{months} Months', { months: fmtNum(emgNum, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });
      if (emgBar) emgBar.style.width = `${health.emergency_bar_pct || 0}%`;
    },

    renderSpendingBreakdown: function(app, data) {
      const currency = (app.state.user && app.state.user.currency) || '₹';
      const totalEl = document.getElementById('breakdown-total-val');
      const captionEl = document.getElementById('breakdown-caption');
      const deltaEl = document.getElementById('breakdown-delta-badge');
      const allocBar = document.getElementById('breakdown-alloc-bar');
      const listEl = document.getElementById('breakdown-category-list');
      const insightEl = document.getElementById('dashboard-spending-insight-text');

      this.syncBreakdownTabs();

      const bf = this.breakdownFilter;
      const breakdown = data.spending_breakdown || null;
      const rows = breakdown
        ? (breakdown[bf] || [])
        : (bf === 'all' ? (data.category_spending || []) : []);

      const totalSpent = rows.reduce((sum, c) => sum + Number(c.spent || 0), 0);
      const top = rows[0] || null;
      const catLabel = (name) => _i18n() ? _i18n().translateCategory(name) : name;
      const defaultCaption = top
        ? tr('dashboard.top_category', 'Top: {category} ({pct}%)', {
            category: catLabel(top.name),
            pct: fmtNum(Number(top.percentage || 0), { minimumFractionDigits: 1, maximumFractionDigits: 1 })
          })
        : tr('dashboard.no_expenses_yet', 'No expenses recorded yet');

      if (totalEl) totalEl.textContent = this.maskMoney(currency, totalSpent);
      if (captionEl) captionEl.textContent = defaultCaption;

      if (deltaEl) {
        const mom = data.mom_delta || {};
        const momPrev = data.mom_previous || {};
        const hasPrev = Number(momPrev.expenses || 0) > 0;
        const pct = mom.expenses_pct;
        if (hasPrev && pct !== undefined && pct !== null) {
          const isDownOrFlat = Number(pct) <= 0;
          deltaEl.textContent = `${Number(pct) > 0 ? '+' : ''}${Number(pct).toFixed(1).replace(/\.0$/, '')}% MoM`;
          deltaEl.className = `mt-breakdown-delta mt-tabular ${isDownOrFlat ? 'mt-breakdown-delta--ok' : 'mt-breakdown-delta--up'}`;
          deltaEl.classList.remove('hidden');
        } else {
          deltaEl.classList.add('hidden');
        }
      }

      if (allocBar) {
        allocBar.innerHTML = (rows.length === 0 || totalSpent <= 0)
          ? ''
          : rows.map(r => {
              const pct = (Number(r.spent || 0) / totalSpent) * 100;
              const safeName = app.escapeHtml(r.name);
              const safeColor = app.escapeHtml(r.color || '#10b981');
              const isH = this.highlightedCategory === r.name;
              const isD = this.highlightedCategory && !isH;
              const titleText = this.privacyMasked ? `${r.name} (${pct.toFixed(1)}%)` : `${r.name}: ${formatMoney(currency, r.spent)} (${pct.toFixed(1)}%)`;
              return `<div class="mt-alloc-seg ${isH ? 'is-highlighted' : ''} ${isD ? 'is-dimmed' : ''}" data-cat="${safeName}" style="width: ${pct.toFixed(2)}%; background: ${safeColor};" title="${app.escapeHtml(titleText)}"></div>`;
            }).join('');
      }

      if (listEl) {
        if (rows.length === 0) {
          const emptyFilter = bf === 'necessary' ? 'needs' : (bf === 'optional' ? 'wants' : 'spending');
          listEl.innerHTML = `<div class="mt-empty-inline">No ${emptyFilter} expenses recorded for this account yet.</div>`;
        } else {
          const maxAmt = Math.max(1, Number(rows[0].spent || 0));
          listEl.innerHTML = rows.map(r => {
            const spent = Number(r.spent || 0);
            const pct = Math.max(0, Math.round(Number(r.percentage || 0)));
            const barW = Math.min(100, (spent / maxAmt) * 100);
            const safeName = app.escapeHtml(r.name);
            const dispName = app.escapeHtml(catLabel(r.name));
            const safeColor = app.escapeHtml(r.color || '#10b981');
            const txCount = r.tx_count !== undefined ? Number(r.tx_count) : null;
            const isH = this.highlightedCategory === r.name;
            const isD = this.highlightedCategory && !isH;
            return `<div class="mt-cat-row ${isH ? 'is-highlighted' : ''} ${isD ? 'is-dimmed' : ''}" data-cat="${safeName}"><div class="mt-cat-info"><span class="mt-cat-dot" style="background: ${safeColor};"></span><span class="mt-cat-name">${dispName}</span>${txCount !== null ? `<span class="mt-cat-count mt-tabular">${fmtNum(txCount)}</span>` : ''}</div><div class="mt-cat-micro-track"><div class="mt-cat-micro-fill" style="width: ${barW.toFixed(1)}%; background: ${safeColor};"></div></div><div class="mt-cat-values mt-tabular"><span class="mt-cat-amount">${this.maskMoney(currency, spent)}</span><span class="mt-cat-pct">${fmtNum(pct)}%</span></div></div>`;
          }).join('');
        }
      }

      const self = this;
      const applyHighlight = (cat) => {
        document.querySelectorAll('#breakdown-alloc-bar .mt-alloc-seg, #breakdown-category-list .mt-cat-row').forEach(el => {
          const match = el.dataset.cat === cat;
          el.classList.toggle('is-highlighted', Boolean(cat && match));
          el.classList.toggle('is-dimmed', Boolean(cat && !match));
        });
        if (!captionEl) return;
        if (!cat) {
          captionEl.textContent = defaultCaption;
        } else {
          const found = rows.find(r => r.name === cat);
          if (found) {
            const pctStr = Number(found.percentage || 0).toFixed(1);
            captionEl.textContent = self.privacyMasked ? `${found.name} (${pctStr}%)` : `${found.name}: ${formatMoney(currency, found.spent)} (${pctStr}%)`;
          }
        }
      };

      document.querySelectorAll('#breakdown-alloc-bar .mt-alloc-seg, #breakdown-category-list .mt-cat-row').forEach(el => {
        const cat = el.dataset.cat;
        el.onmouseenter = () => { if (!self.highlightedCategory) applyHighlight(cat); };
        el.onmouseleave = () => { if (!self.highlightedCategory) applyHighlight(null); };
        el.onclick = () => {
          self.highlightedCategory = self.highlightedCategory === cat ? null : cat;
          applyHighlight(self.highlightedCategory);
        };
      });

      if (insightEl) {
        if (top) {
          const topPct = fmtNum(Math.round(Number(top.percentage || 0)));
          insightEl.textContent = tr('dashboard.category_drives_spend', '{category} drives {pct}% of total spend.', {
            category: catLabel(top.name),
            pct: topPct
          });
        } else {
          insightEl.textContent = tr('dashboard.no_expenses_yet', 'No expenses recorded yet');
        }
      }
    },

    renderBudgets: function(app, data) {
      const currency = (app.state.user && app.state.user.currency) || '₹';
      const el = document.getElementById('budget-items-list');
      if (!el) return;
      const budgets = data.budgets || [];
      if (budgets.length === 0) {
        el.innerHTML = `<div class="mt-empty-inline"><span>${app.escapeHtml(tr('dashboard.no_budgets_set', 'No category budgets set'))}</span><button type="button" class="mt-chip-btn" onclick="MoneyTrackApp.openBudgetManagerModal()">+ ${app.escapeHtml(tr('dashboard.manage', 'Manage'))}</button></div>`;
        return;
      }
      el.innerHTML = budgets.map(b => {
        const pct = Math.max(0, Number(b.pct || 0));
        const rem = Number(b.remaining !== undefined ? b.remaining : (Number(b.limit || 0) - Number(b.spent || 0)));
        const tone = pct > 100 ? 'danger' : (pct >= 85 ? 'amber' : 'brand');
        const bName = _i18n() ? _i18n().translateCategory(b.name) : b.name;
        const statusLabel = rem < 0 ? `${this.maskMoney(currency, Math.abs(rem))}` : tr('goals.remaining_amount', '{amount} remaining', { amount: this.maskMoney(currency, rem) });
        return `<div class="mt-list-item"><div class="mt-list-item__top"><span class="mt-list-item__title">${app.escapeHtml(bName)}</span><span class="mt-list-item__nums"><strong>${this.maskMoney(currency, b.spent)}</strong> / ${this.maskMoney(currency, b.limit)}</span></div><div class="mt-track"><div class="mt-track__fill mt-track__fill--${tone}" style="width: ${Math.min(100, pct)}%;"></div></div><div class="mt-list-item__meta"><span>${fmtNum(pct)}%</span><span>${statusLabel}</span></div></div>`;
      }).join('');
    },

    renderGoalsSnapshot: function(app, data) {
      const currency = (app.state.user && app.state.user.currency) || '₹';
      const el = document.getElementById('dash-goals-snapshot');
      if (!el) return;
      const goals = (data.goals || app.state.goals || []).filter(g => g.status !== 'archived').slice(0, 3);
      if (goals.length === 0) {
        el.innerHTML = `<div class="mt-empty-inline"><span>${app.escapeHtml(tr('dashboard.no_goals_set', 'No savings goals yet'))}</span><button type="button" class="mt-chip-btn" onclick="MoneyTrackApp.navigateTo('goals')">+ ${app.escapeHtml(tr('goals.create_btn', 'Create Goal'))}</button></div>`;
        return;
      }
      el.innerHTML = goals.map(g => {
        const current = Number(g.currentAmount || 0);
        const target = Math.max(1, Number(g.targetAmount || 1));
        const pct = Math.min(100, Math.round((current / target) * 100));
        const rem = Math.max(0, target - current);
        const gId = app.escapeHtml(String(g.id));
        return `<div class="mt-list-item"><div class="mt-list-item__top"><span class="mt-list-item__title">${app.escapeHtml(g.name)}</span><div class="mt-list-item__right"><span class="mt-list-item__nums"><strong>${fmtNum(pct)}%</strong></span><button type="button" class="mt-chip-btn" onclick="MoneyTrackApp.openAddGoalMoneyModal('${gId}')">+ ${app.escapeHtml(tr('cal.add_btn', 'Add'))}</button></div></div><div class="mt-track"><div class="mt-track__fill mt-track__fill--brand" style="width: ${pct}%;"></div></div><div class="mt-list-item__meta"><span>${this.maskMoney(currency, current)} / ${this.maskMoney(currency, target)}</span><span>${tr('goals.remaining_amount', '{amount} remaining', { amount: this.maskMoney(currency, rem) })}</span></div></div>`;
      }).join('');
    },

    renderRecentTransactions: function(app, data, selectedAid, activeAcc) {
      const currency = (app.state.user && app.state.user.currency) || '₹';
      const el = document.getElementById('dash-recent-transactions-list');
      const subEl = document.getElementById('dash-recent-tx-subtitle');
      if (!el) return;
      if (subEl) {
        subEl.textContent = selectedAid === 'ALL'
          ? 'Latest ledger entries across all accounts'
          : (activeAcc ? `Latest entries for ${activeAcc.name}` : 'Latest ledger entries');
      }
      const q = this.searchQuery.trim().toLowerCase();
      const source = q && Array.isArray(app.state.transactions)
        ? app.state.transactions.filter(tx => {
            if (selectedAid !== 'ALL' && String(tx.account_id) !== selectedAid && String(tx.destination_account_id) !== selectedAid) {
              return false;
            }
            return `${tx.description || ''} ${tx.category || ''} ${tx.account_name || ''}`.toLowerCase().includes(q);
          }).slice(0, 8)
        : (data.recent_transactions || []);

      if (source.length === 0) {
        el.innerHTML = `<div class="mt-empty-inline">${q ? 'No matching transactions found.' : 'No transactions recorded for this view yet.'}</div>`;
        return;
      }

      el.innerHTML = source.map(tx => {
        const type = tx.type || 'expense';
        const sign = type === 'income' ? '+' : (type === 'expense' ? '-' : '');
        const amtClass = type === 'income' ? 'mt-tx-amount--income' : (type === 'transfer' ? 'mt-tx-amount--transfer' : 'mt-tx-amount--expense');
        const iconClass = type === 'income' ? 'mt-tx-icon--income' : (type === 'transfer' ? 'mt-tx-icon--transfer' : '');
        const category = type === 'transfer'
          ? tr('category.transfer', 'Transfer')
          : (_i18n() ? _i18n().translateCategory(tx.category || 'Other') : (tx.category || 'Other'));
        const amtDisplay = this.privacyMasked ? MASK_TEXT : `${sign}${formatMoney(currency, tx.amount)}`;
        const txId = app.escapeHtml(String(tx.id));
        return `<div class="mt-tx-row"><div class="mt-tx-row__left"><div class="mt-tx-icon ${iconClass}" aria-hidden="true">${txIconSVG(type)}</div><div style="min-width:0;"><div class="mt-tx-title">${app.escapeHtml(tx.description)}</div><div class="mt-tx-meta"><span>${app.escapeHtml(category)}</span><span>·</span><span>${app.escapeHtml(formatDateShort(tx.date))}</span>${tx.account_name ? `<span>·</span><span>${app.escapeHtml(_i18n() ? _i18n().translateAccountName(tx.account_name) : tx.account_name)}</span>` : ''}</div></div></div><div class="mt-tx-row__right"><span class="mt-tx-amount ${this.privacyMasked ? '' : amtClass}">${amtDisplay}</span><div class="mt-tx-actions"><button class="mt-mini-icon-btn" type="button" title="Edit" onclick="MoneyTrackApp.openEditTransactionModal('${txId}')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg></button><button class="mt-mini-icon-btn mt-mini-icon-btn--del" type="button" title="Delete" onclick="MoneyTrackApp.deleteTransaction('${txId}')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg></button></div></div></div>`;
      }).join('');
    },

    resolveAlertText: function(alert) {
      const i18n = _i18n();
      if (!i18n || !alert || !alert.i18n) {
        return { title: alert && alert.title, message: alert && alert.message };
      }
      const vars = Object.assign({}, alert.i18n.vars || {});
      if (vars.category_raw) vars.category = i18n.translateCategory(vars.category_raw);
      if (vars.account_raw) vars.account = i18n.translateAccountName(vars.account_raw);
      if (vars.due_iso) vars.due = i18n.formatDate(vars.due_iso);
      if (vars.date_iso) vars.date = i18n.formatDate(vars.date_iso);
      return {
        title: i18n.t(alert.i18n.title_key, alert.title, vars),
        message: i18n.t(alert.i18n.message_key, alert.message, vars)
      };
    },

    renderAlertsAndNotifications: function(app, data) {
      const alerts = data.alerts || [];
      const visibleAlerts = alerts.filter(a => !app.state.dismissedAlertIds.has(a.id));
      const hasDismissed = alerts.length > 0 && app.state.dismissedAlertIds.size > 0;

      const alertsEl = document.getElementById('dashboard-alerts-list');
      const indicator = document.getElementById('mt-alerts-indicator');
      const restoreBtn = document.getElementById('mt-btn-restore-alerts');
      const hasDanger = visibleAlerts.some(a => a.type === 'danger');
      const hasWarn = visibleAlerts.some(a => a.type === 'warning');

      if (indicator) indicator.className = `mt-status-dot ${hasDanger ? 'mt-status-dot--danger' : (hasWarn ? 'mt-status-dot--warn' : '')}`;
      if (restoreBtn) restoreBtn.classList.toggle('hidden', !hasDismissed);

      if (alertsEl) {
        if (visibleAlerts.length === 0) {
          alertsEl.innerHTML = hasDismissed
            ? `<div class="mt-empty-inline">${app.escapeHtml(tr('dashboard.all_watchlist_dismissed', 'All watchlist items dismissed.'))}</div>`
            : `<div class="mt-alert-item mt-alert-item--ok"><div><div class="mt-alert-item__title">${app.escapeHtml(tr('dashboard.all_clear_title', 'All clear'))}</div><div class="mt-alert-item__desc">${app.escapeHtml(tr('dashboard.all_clear_desc', 'Accounts, budgets, and cashflow pace are in steady shape.'))}</div></div></div>`;
        } else {
          alertsEl.innerHTML = visibleAlerts.map(a => {
            const cls = a.type === 'danger' ? 'danger' : (a.type === 'warning' ? 'warn' : 'ok');
            const loc = this.resolveAlertText(a);
            const msg = this.privacyMasked ? maskCurrencyInText(loc.message) : loc.message;
            return `<div class="mt-alert-item mt-alert-item--${cls}"><div style="min-width:0;"><div class="mt-alert-item__title">${app.escapeHtml(loc.title)}</div><div class="mt-alert-item__desc">${app.escapeHtml(msg)}</div></div><button type="button" class="mt-dismiss-btn" onclick="MoneyTrackApp.dismissAlert('${app.escapeHtml(String(a.id))}')" aria-label="${app.escapeHtml(tr('alert.dismiss', 'Dismiss alert'))}">×</button></div>`;
          }).join('');
        }
      }

      const notifContainer = document.getElementById('notifications-modal-list');
      const notifCountBadge = document.getElementById('notif-tab-alerts-count');
      if (notifContainer) {
        if (notifCountBadge) notifCountBadge.textContent = fmtNum(visibleAlerts.filter(a => a.type !== 'success').length);
        notifContainer.innerHTML = visibleAlerts.length === 0
          ? `<div class="p-5 rounded-xl border border-gray-100 dark:border-slate-800 text-center space-y-1.5"><p class="font-bold text-xs text-slate-800 dark:text-white">${app.escapeHtml(tr('dashboard.zero_risk_alerts', 'Zero Active Risk Alerts'))}</p><p class="text-[11px] text-slate-400">${app.escapeHtml(tr('dashboard.zero_risk_desc', 'Your accounts, budgets, and bills are all on schedule.'))}</p></div>`
          : visibleAlerts.map(a => {
              const isDanger = a.type === 'danger';
              const isWarning = a.type === 'warning';
              const cardBorder = isDanger ? 'border-accent-rose/30 bg-accent-rose/5' : (isWarning ? 'border-accent-amber/30 bg-accent-amber/5' : 'border-brand-500/20 bg-brand-50/5');
              const badgeClass = isDanger ? 'bg-accent-rose text-white' : (isWarning ? 'bg-accent-amber text-white' : 'bg-brand-600 text-white');
              const loc = this.resolveAlertText(a);
              return `<div class="p-3.5 rounded-xl border ${cardBorder} space-y-1.5 flex items-start justify-between"><div class="space-y-1 flex-1 pr-2"><div class="flex items-center justify-between"><span class="font-bold text-xs text-slate-900 dark:text-white">${app.escapeHtml(loc.title)}</span><span class="text-[9px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full ${badgeClass}">${app.escapeHtml(tr(`alert.type_${a.type}`, a.type))}</span></div><p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${app.escapeHtml(loc.message)}</p></div><button type="button" onclick="MoneyTrackApp.dismissAlert('${app.escapeHtml(String(a.id))}')" class="text-slate-400 hover:text-slate-600 text-sm font-bold p-1" title="${app.escapeHtml(tr('alert.dismiss', 'Dismiss Alert'))}">&times;</button></div>`;
            }).join('');
      }

      const bellBadge = document.getElementById('alert-badge-count');
      if (bellBadge) {
        const warningCount = visibleAlerts.filter(a => a.type !== 'success').length;
        bellBadge.textContent = warningCount;
        bellBadge.classList.toggle('hidden', warningCount === 0);
        bellBadge.style.display = warningCount > 0 ? 'flex' : 'none';
      }
    },

    onThemeChanged: function(app) {
      this._app = app || this._app;
      this.getThemeTokens(true);
      const a = this.getApp();
      const d = this.getData();
      if (a && d) {
        const t = this.getThemeTokens();
        const last6 = this.getMonthlySeries(d).slice(-6);
        this.renderSparkline('mt-spark-balance', last6.map(x => x.net_worth), t.violet, 'mt-sg-bal');
        this.renderSparkline('mt-spark-income', last6.map(x => x.income), t.brand, 'mt-sg-inc');
        this.renderSparkline('mt-spark-expense', last6.map(x => x.expenses), t.expense, 'mt-sg-exp');
        this.renderSparkline('mt-spark-savings', last6.map(x => x.net), t.sky, 'mt-sg-sav');
        this.renderHeroLineGraph(a, d);
      }
    }
  };

  global.MoneyTrackDashboard = MoneyTrackDashboard;
})(window);
