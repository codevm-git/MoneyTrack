/* ==========================================================================
   MoneyTrack — Life Scenario Planner Controller
   - 100% API-backed via /api/planner/* (ZERO localStorage for financial data)
   - All monetary values travel as integer paise; formatted as en-IN INR at UI boundary
   - Debounced server-side draft auto-save (500ms)
   - Consistent useReturnRate across Analysis & What-If Compare
   - Locally bundled Chart.js 4.x (light/dark theme-aware, privacy-mask-aware)
   - Strict HTML escaping for DOM XSS prevention
   ========================================================================== */

(function (global) {
  'use strict';

  const TAB_ORDER = ['scenarios', 'customize', 'analysis', 'compare', 'saved'];
  const CHART_PALETTE = [
    '#16a34a', '#3b82f6', '#8b5cf6', '#f59e0b',
    '#f43f5e', '#06b6d4', '#ec4899', '#84cc16', '#64748b'
  ];

  const SCENARIO_ICONS = {
    marriage: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
    house: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
    car: '<path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H5.24a2 2 0 0 0-1.8 1.1l-.8 1.63A6 6 0 0 0 2 12.42V16h2"/><circle cx="6.5" cy="16.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
    education: '<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
    trip: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
    business: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    renovation: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    medical: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    electronics: '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
    custom: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>'
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function rupeesToPaise(rupees) {
    const n = Number(rupees);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 100);
  }

  function paiseToRupees(paise) {
    return Math.round((Number(paise) || 0) / 100);
  }

  function isDark() {
    return document.documentElement.classList.contains('dark');
  }

  function tr(key, fallback, vars) {
    return (global.MoneyTrackI18n && typeof global.MoneyTrackI18n.t === 'function')
      ? global.MoneyTrackI18n.t(key, fallback, vars)
      : (fallback !== undefined ? fallback : key);
  }

  function fmtNum(val, opts) {
    return (global.MoneyTrackI18n && typeof global.MoneyTrackI18n.formatNumber === 'function')
      ? global.MoneyTrackI18n.formatNumber(val, opts)
      : Number(val || 0).toLocaleString('en-IN', opts);
  }

  function formatINRRaw(paise, showSign) {
    const val = Math.round((Number(paise) || 0) / 100);
    const sign = val < 0 ? '-' : (showSign && val > 0 ? '+' : '');
    const formatted = fmtNum(Math.abs(val), { maximumFractionDigits: 0 });
    return sign + '₹' + formatted;
  }

  function addMonthsYM(months) {
    const d = new Date();
    const total = d.getFullYear() * 12 + d.getMonth() + Math.max(0, months);
    const y = Math.floor(total / 12);
    const m = (total % 12) + 1;
    return `${y}-${String(m).padStart(2, '0')}`;
  }

  function monthsBetweenNow(ym) {
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return 0;
    const [y, m] = ym.split('-').map(Number);
    const now = new Date();
    return Math.max(0, (y - now.getFullYear()) * 12 + (m - (now.getMonth() + 1)));
  }

  function toast(msg, type) {
    if (global.MoneyTrackApp && typeof global.MoneyTrackApp.showToast === 'function') {
      global.MoneyTrackApp.showToast(msg, type || 'info');
    }
  }

  const LifeScenarioPlanner = {
    state: {
      initialized: false,
      loading: false,
      activeTab: 'scenarios',
      templates: [],
      profile: null,
      activeSlug: 'marriage',
      draft: null,
      evaluation: null,
      whatIf: [],
      savedPlans: [],
      commitments: [],
      privacyMask: false,
      charts: {},
      saveTimer: null,
      evalTimer: null,
      keyBound: false
    },

    fmt(paise, showSign) {
      if (this.state.privacyMask) return '₹ ••••';
      return formatINRRaw(paise, showSign);
    },

    fmtAxis(rupees) {
      if (this.state.privacyMask) return '•••';
      const abs = Math.abs(rupees);
      if (abs >= 10000000) return '₹' + (rupees / 10000000).toFixed(1) + 'Cr';
      if (abs >= 100000) return '₹' + (rupees / 100000).toFixed(1) + 'L';
      if (abs >= 1000) return '₹' + (rupees / 1000).toFixed(0) + 'k';
      return '₹' + Math.round(rupees);
    },

    getHeaders(json) {
      const headers = {};
      if (json) headers['Content-Type'] = 'application/json';
      if (global.MoneyTrackApp && global.MoneyTrackApp.state && global.MoneyTrackApp.state.profileId) {
        headers['X-Profile-ID'] = String(global.MoneyTrackApp.state.profileId);
      }
      return headers;
    },

    async api(path, options) {
      const opts = options || {};
      const res = await fetch('/api/planner' + path, {
        ...opts,
        headers: { ...this.getHeaders(Boolean(opts.body && !(opts.body instanceof FormData))), ...(opts.headers || {}) }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data;
    },

    setError(msg) {
      const el = document.getElementById('lsp-error-banner');
      if (!el) return;
      if (!msg) {
        el.classList.add('hidden');
        el.textContent = '';
      } else {
        el.textContent = msg;
        el.classList.remove('hidden');
      }
    },

    setDraftStatus(state, label) {
      const txt = document.getElementById('lsp-draft-status-text');
      const pill = document.getElementById('lsp-draft-status');
      if (!txt || !pill) return;
      txt.textContent = label || state;
      const dot = pill.querySelector('span');
      if (dot) {
        dot.style.background = state === 'saving' ? '#f59e0b' : (state === 'error' ? '#f43f5e' : '#16a34a');
      }
    },

    bindGlobalKeys() {
      if (this.state.keyBound) return;
      this.state.keyBound = true;
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          const openModals = document.querySelectorAll('.lsp-modal-backdrop:not(.hidden)');
          const topModal = openModals[openModals.length - 1];
          if (topModal && topModal.id) this.closeModal(topModal.id);
        }
      });
    },

    mountModals() {
      document.querySelectorAll('.lsp-modal-backdrop').forEach((modal) => {
        if (modal.parentElement !== document.body) {
          document.body.appendChild(modal);
        }
      });
    },

    async init(forceReload) {
      this.bindGlobalKeys();
      this.mountModals();
      if (this.state.initialized && !forceReload) {
        await this.refreshProfile();
        this.renderActiveTab();
        return;
      }
      this.state.loading = true;
      this.setError('');
      try {
        const [tplRes, savedRes, profRes] = await Promise.all([
          this.api('/templates'),
          this.api('/saved-plans'),
          this.api('/profile')
        ]);
        this.state.templates = tplRes.templates || [];
        this.state.savedPlans = savedRes.plans || [];
        this.state.profile = profRes;
        this.state.privacyMask = Boolean(profRes.settings && profRes.settings.privacy_mask);
        this.updatePrivacyUI();
        this.updateOverrideBanner();

        if (!this.state.templates.find((t) => t.slug === this.state.activeSlug) && this.state.templates.length) {
          this.state.activeSlug = this.state.templates[0].slug;
        }

        await this.loadDraft(this.state.activeSlug, true);
        this.state.initialized = true;
        this.renderScenarios();
        this.renderSavedCount();
        this.updateDock();
        this.renderActiveTab();
      } catch (err) {
        this.setError('Unable to load Life Scenario Planner: ' + err.message);
      } finally {
        this.state.loading = false;
      }
    },

    async refreshProfile() {
      const editingId = this.state.draft ? this.state.draft.editing_saved_plan_id : null;
      const q = editingId ? `?editing_plan_id=${encodeURIComponent(editingId)}` : '';
      const prof = await this.api('/profile' + q);
      this.state.profile = prof;
      this.state.privacyMask = Boolean(prof.settings && prof.settings.privacy_mask);
      this.updatePrivacyUI();
      this.updateOverrideBanner();
      const rateLbl = document.getElementById('lsp-return-rate-label');
      if (rateLbl && prof.settings) {
        rateLbl.textContent = (prof.settings.annual_return_bps / 100).toFixed(1) + '%';
      }
      return prof;
    },

    async loadDraft(slug, skipEval) {
      const draft = await this.api('/drafts/' + encodeURIComponent(slug));
      this.state.activeSlug = slug;
      this.state.draft = {
        scenario_slug: slug,
        editing_saved_plan_id: draft.editing_saved_plan_id || null,
        expenses: Array.isArray(draft.expenses) ? draft.expenses : [],
        sync_budget: Boolean(draft.sync_budget),
        target_budget_paise: Number(draft.target_budget_paise) || 0,
        target_date: draft.target_date || addMonthsYM(18),
        goal_savings_paise: Number(draft.goal_savings_paise) || 0,
        planned_monthly_paise: Number(draft.planned_monthly_paise) || 0,
        use_return_rate: Boolean(draft.use_return_rate)
      };
      this.setDraftStatus('saved', draft.is_persisted ? 'Draft synced' : 'Template default');
      await this.refreshProfile();
      this.syncCustomizeInputs();
      this.updateDock();
      if (!skipEval) {
        await this.evaluateNow();
      } else {
        await this.evaluateNow();
      }
    },

    scheduleDraftSave() {
      this.setDraftStatus('saving', 'Saving...');
      clearTimeout(this.state.saveTimer);
      const slug = this.state.activeSlug;
      const snapshot = JSON.parse(JSON.stringify(this.state.draft));
      this.state.saveTimer = setTimeout(async () => {
        try {
          await this.api('/drafts/' + encodeURIComponent(slug), {
            method: 'PUT',
            body: JSON.stringify(snapshot)
          });
          this.setDraftStatus('saved', 'Auto-saved');
        } catch (err) {
          this.setDraftStatus('error', 'Save failed');
          this.setError('Auto-save failed: ' + err.message);
        }
      }, 450);
    },

    scheduleEvaluate() {
      clearTimeout(this.state.evalTimer);
      this.state.evalTimer = setTimeout(() => this.evaluateNow(), 160);
    },

    async evaluateNow() {
      if (!this.state.draft) return;
      try {
        const ev = await this.api('/evaluate', {
          method: 'POST',
          body: JSON.stringify(this.state.draft)
        });
        this.state.evaluation = ev;
        this.state.profile = ev.profile;
        this.updateQuickIndicators();
        this.updateDock();
        if (this.state.activeTab === 'analysis') this.renderAnalysis();
        if (this.state.activeTab === 'customize') this.renderProfileStrip();
      } catch (err) {
        this.setError('Evaluation error: ' + err.message);
      }
    },

    getActiveTemplate() {
      return this.state.templates.find((t) => t.slug === this.state.activeSlug) || null;
    },

    switchTab(tab) {
      if (!TAB_ORDER.includes(tab)) return;
      this.state.activeTab = tab;
      document.querySelectorAll('.lsp-tab-btn').forEach((btn) => {
        const active = btn.dataset.lspTab === tab;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      TAB_ORDER.forEach((t) => {
        const panel = document.getElementById('lsp-panel-' + t);
        if (panel) panel.classList.toggle('hidden', t !== tab);
      });
      this.updateDock();
      this.renderActiveTab();
    },

    stepTab(delta) {
      const idx = TAB_ORDER.indexOf(this.state.activeTab);
      const next = Math.max(0, Math.min(TAB_ORDER.length - 1, idx + delta));
      this.switchTab(TAB_ORDER[next]);
    },

    async renderActiveTab() {
      if (!this.state.initialized) return;
      const t = this.state.activeTab;
      if (t === 'scenarios') this.renderScenarios();
      if (t === 'customize') {
        this.renderProfileStrip();
        this.renderExpenses();
        this.syncCustomizeInputs();
        this.updateQuickIndicators();
      }
      if (t === 'analysis') {
        await this.evaluateNow();
        this.renderAnalysis();
      }
      if (t === 'compare') {
        await this.loadWhatIf();
      }
      if (t === 'saved') {
        await this.loadSavedPlans();
      }
    },

    onLanguageChanged() {
      this.renderScenarios();
      this.renderProfileStrip();
      this.renderExpenses();
      this.updateQuickIndicators();
      this.updateDock();
      this.renderAnalysis();
      this.renderWhatIf();
      this.renderSavedPlans();

      const whatIfModal = document.getElementById('lsp-modal-whatif');
      if (whatIfModal && !whatIfModal.classList.contains('hidden')) {
        const id = document.getElementById('lsp-wi-id');
        const title = document.getElementById('lsp-whatif-modal-title');
        if (title) {
          title.textContent = id && id.value
            ? tr('planner.edit_version_title', 'Edit What-If Version')
            : tr('planner.add_version_title', 'Add What-If Version');
        }
      }
    },

    updateDock() {
      const tpl = this.getActiveTemplate();
      const nameEl = document.getElementById('lsp-dock-name');
      const budEl = document.getElementById('lsp-dock-budget');
      const dateEl = document.getElementById('lsp-dock-date');
      const backBtn = document.getElementById('lsp-dock-back');
      const nextBtn = document.getElementById('lsp-dock-next');
      if (nameEl) nameEl.textContent = tpl ? tpl.name : this.state.activeSlug;
      if (budEl && this.state.draft) {
        const eff = this.state.draft.sync_budget
          ? this.state.draft.expenses.reduce((s, e) => s + (Number(e.amount_paise) || 0), 0)
          : this.state.draft.target_budget_paise;
        budEl.textContent = this.fmt(eff);
      }
      if (dateEl && this.state.draft) dateEl.textContent = this.state.draft.target_date;
      const idx = TAB_ORDER.indexOf(this.state.activeTab);
      if (backBtn) backBtn.disabled = idx <= 0;
      if (nextBtn) {
        nextBtn.textContent = idx >= TAB_ORDER.length - 1
          ? tr('planner.done', 'Done')
          : tr('planner.next', 'Next');
        nextBtn.disabled = idx >= TAB_ORDER.length - 1;
      }
    },

    // ------------------------------------------------------------------
    // Privacy Mask & Overrides
    // ------------------------------------------------------------------
    updatePrivacyUI() {
      const showIcon = document.getElementById('lsp-privacy-icon-show');
      const hideIcon = document.getElementById('lsp-privacy-icon-hide');
      const lbl = document.getElementById('lsp-privacy-label');
      if (showIcon) showIcon.classList.toggle('hidden', this.state.privacyMask);
      if (hideIcon) hideIcon.classList.toggle('hidden', !this.state.privacyMask);
      if (lbl) lbl.textContent = this.state.privacyMask
        ? tr('planner.show_currency', 'Show ₹')
        : tr('planner.hide_currency', 'Hide ₹');
    },

    async togglePrivacyMask() {
      const prev = this.state.privacyMask;
      this.state.privacyMask = !prev;
      this.updatePrivacyUI();
      this.rerenderVisibleAmounts();
      try {
        await this.api('/settings', {
          method: 'PUT',
          body: JSON.stringify({ privacy_mask: this.state.privacyMask })
        });
      } catch (err) {
        this.state.privacyMask = prev;
        this.updatePrivacyUI();
        this.rerenderVisibleAmounts();
        toast('Could not persist privacy mask preference.', 'error');
      }
    },

    rerenderVisibleAmounts() {
      this.renderScenarios();
      this.renderProfileStrip();
      this.renderExpenses();
      this.updateQuickIndicators();
      this.updateDock();
      if (this.state.activeTab === 'analysis') this.renderAnalysis();
      if (this.state.activeTab === 'compare') this.renderWhatIf();
      if (this.state.activeTab === 'saved') this.renderSavedPlans();
    },

    updateOverrideBanner() {
      const banner = document.getElementById('lsp-override-banner');
      if (!banner || !this.state.profile) return;
      const hasOv = this.state.profile.overrides && this.state.profile.overrides.has_overrides;
      banner.classList.toggle('hidden', !hasOv);
    },

    // ------------------------------------------------------------------
    // TAB 1: Scenarios
    // ------------------------------------------------------------------
    renderScenarios() {
      const grid = document.getElementById('lsp-scenarios-grid');
      if (!grid) return;
      if (!this.state.templates.length) {
        grid.innerHTML = '<div class="lsp-card text-xs" style="color: var(--lsp-muted);">No scenario templates found.</div>';
        return;
      }
      grid.innerHTML = this.state.templates.map((t) => {
        const selected = t.slug === this.state.activeSlug;
        const iconSvg = SCENARIO_ICONS[t.icon] || SCENARIO_ICONS.custom;
        const count = (t.default_expenses || []).length;
        const tplName = t.is_system ? tr('scenario.' + t.slug + '.name', t.name) : t.name;
        const tplDesc = t.is_system ? tr('scenario.' + t.slug + '.desc', t.description) : t.description;
        return `
          <button type="button" onclick="LifeScenarioPlanner.selectScenario('${esc(t.slug)}')" class="lsp-scenario-card ${selected ? 'selected' : ''}">
            <div class="flex items-start justify-between gap-3 w-full">
              <div class="lsp-icon-tile">
                <svg class="w-5 h-5 stroke-current fill-none stroke-2" viewBox="0 0 24 24">${iconSvg}</svg>
              </div>
              <span class="lsp-badge ${selected ? 'badge-ok' : 'badge-neutral'}">${selected ? 'Active' : (t.is_system ? 'Preset' : 'Custom')}</span>
            </div>
            <div>
              <div class="text-sm font-bold" style="color: var(--lsp-text);">${esc(tplName)}</div>
              <p class="text-xs mt-1 leading-relaxed" style="color: var(--lsp-muted);">${esc(tplDesc)}</p>
            </div>
            <div class="flex items-center justify-between w-full pt-2 mt-auto border-t text-xs" style="border-color: var(--lsp-border);">
              <span style="color: var(--lsp-muted);">${esc(tr('planner.line_items', '{count} line items', { count: fmtNum(count) }))}</span>
              <strong class="num" style="color: var(--lsp-brand-700);">${this.fmt(t.default_total_paise)}</strong>
            </div>
          </button>
        `;
      }).join('');
    },

    async selectScenario(slug) {
      try {
        await this.loadDraft(slug, false);
        this.renderScenarios();
        this.switchTab('customize');
      } catch (err) {
        this.setError('Failed to open scenario: ' + err.message);
      }
    },

    // ------------------------------------------------------------------
    // TAB 2: Customize & Goal
    // ------------------------------------------------------------------
    renderProfileStrip() {
      const strip = document.getElementById('lsp-profile-strip');
      const note = document.getElementById('lsp-profile-source-note');
      if (!strip || !this.state.profile) return;
      const p = this.state.profile;
      const cells = [
        { label: tr('planner.kpi_monthly_income', 'Monthly Income'), val: this.fmt(p.monthly_income_paise), sub: p.overrides.income_override_paise != null ? tr('planner.assumptions', 'Override active') : `${fmtNum(p.months_averaged)}-mo avg` },
        { label: tr('planner.kpi_monthly_expenses', 'Monthly Expenses'), val: this.fmt(p.monthly_expenses_paise), sub: p.overrides.expense_override_paise != null ? tr('planner.assumptions', 'Override active') : 'Non-commitment avg' },
        { label: tr('planner.kpi_commitments', 'Commitments'), val: this.fmt(p.existing_commitments_paise), sub: 'EMI / Insurance / Fixed' },
        { label: tr('planner.kpi_available_monthly', 'Available Monthly'), val: this.fmt(p.available_monthly_paise), sub: 'Income − Exp − Comm', color: p.available_monthly_paise <= 0 ? 'var(--lsp-bad-text)' : 'var(--lsp-brand-700)' },
        { label: tr('planner.kpi_emergency_reserve', 'Emergency Reserve'), val: this.fmt(p.emergency_reserve_paise), sub: `${fmtNum(Number(p.emergency_months || 0), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mo` },
        { label: tr('planner.kpi_unallocated_liquid', 'Unallocated Liquid'), val: this.fmt(p.unallocated_liquid_paise), sub: `${this.fmt(p.liquid_savings_paise)}` }
      ];
      strip.innerHTML = cells.map((c) => `
        <div class="lsp-hl-cell">
          <div class="lsp-hl-label">${esc(c.label)}</div>
          <div class="lsp-hl-value" style="${c.color ? 'color:' + c.color : ''}">${c.val}</div>
          <div class="lsp-hl-sub">${esc(c.sub)}</div>
        </div>
      `).join('');
      if (note) {
        const extra = p.goal_wallets_total_paise > 0
          ? ` Dedicated goal wallets (${this.fmt(p.goal_wallets_total_paise)}) are excluded to prevent double-counting.`
          : '';
        note.textContent = `Aggregated live from SQLite (${p.transaction_count_in_window} tx in trailing ${p.months_averaged} mo).${extra}`;
      }
    },

    renderExpenses() {
      const list = document.getElementById('lsp-expenses-list');
      const title = document.getElementById('lsp-active-scenario-title');
      const desc = document.getElementById('lsp-active-scenario-desc');
      if (!list || !this.state.draft) return;
      const tpl = this.getActiveTemplate();
      if (title) title.textContent = tpl ? tpl.name + ' Breakdown' : 'Scenario Breakdown';
      if (desc) desc.textContent = tpl ? tpl.description : '';

      const exps = this.state.draft.expenses || [];
      const total = exps.reduce((s, e) => s + Math.max(0, Number(e.amount_paise) || 0), 0);
      const ess = exps.filter((e) => e.tag !== 'Optional').reduce((s, e) => s + (Number(e.amount_paise) || 0), 0);
      const opt = total - ess;

      if (!exps.length) {
        list.innerHTML = '<div class="p-4 text-center text-xs rounded-xl border" style="border-color: var(--lsp-border); color: var(--lsp-muted);">No line items yet. Click "+ Add Item" to build your budget.</div>';
      } else {
        list.innerHTML = exps.map((e, i) => {
          const pct = total > 0 ? Math.min(100, ((Number(e.amount_paise) || 0) / total) * 100) : 0;
          const isOpt = e.tag === 'Optional';
          const amtDisplay = this.state.privacyMask ? '' : paiseToRupees(e.amount_paise);
          return `
            <div class="lsp-expense-row">
              <input type="text" value="${esc(e.name)}" placeholder="Item name"
                oninput="LifeScenarioPlanner.updateExpense(${i}, 'name', this.value)" class="lsp-input">
              <input type="number" min="0" step="500" value="${amtDisplay}" placeholder="${this.state.privacyMask ? 'Hidden' : '₹'}"
                oninput="LifeScenarioPlanner.updateExpense(${i}, 'amount', this.value)" class="lsp-input num">
              <select onchange="LifeScenarioPlanner.updateExpense(${i}, 'tag', this.value)" class="lsp-select">
                <option value="Essential" ${!isOpt ? 'selected' : ''}>Essential</option>
                <option value="Optional" ${isOpt ? 'selected' : ''}>Optional</option>
              </select>
              <button type="button" onclick="LifeScenarioPlanner.removeExpense(${i})" class="lsp-btn-secondary px-0 py-1.5" title="Remove item" aria-label="Remove item">&times;</button>
              <div class="lsp-pct-bar" title="${pct.toFixed(1)}% of total">
                <div class="lsp-pct-fill ${isOpt ? 'optional' : ''}" style="width: ${pct.toFixed(1)}%"></div>
              </div>
            </div>
          `;
        }).join('');
      }

      const essEl = document.getElementById('lsp-essential-sum');
      const optEl = document.getElementById('lsp-optional-sum');
      const totEl = document.getElementById('lsp-expenses-total');
      if (essEl) essEl.textContent = this.fmt(ess);
      if (optEl) optEl.textContent = this.fmt(opt);
      if (totEl) totEl.textContent = this.fmt(total);
    },

    updateExpense(index, field, value) {
      if (!this.state.draft || !this.state.draft.expenses[index]) return;
      if (field === 'name') {
        this.state.draft.expenses[index].name = value;
      } else if (field === 'amount') {
        if (this.state.privacyMask && value === '') return;
        this.state.draft.expenses[index].amount_paise = Math.max(0, rupeesToPaise(value));
      } else if (field === 'tag') {
        this.state.draft.expenses[index].tag = value === 'Optional' ? 'Optional' : 'Essential';
      }
      if (this.state.draft.sync_budget) {
        this.state.draft.target_budget_paise = this.state.draft.expenses.reduce((s, e) => s + (Number(e.amount_paise) || 0), 0);
        const budInput = document.getElementById('lsp-target-budget');
        if (budInput) budInput.value = paiseToRupees(this.state.draft.target_budget_paise);
      }
      // Update bars & sums without losing focus on active input
      const exps = this.state.draft.expenses;
      const total = exps.reduce((s, e) => s + (Number(e.amount_paise) || 0), 0);
      const ess = exps.filter((e) => e.tag !== 'Optional').reduce((s, e) => s + (Number(e.amount_paise) || 0), 0);
      const essEl = document.getElementById('lsp-essential-sum');
      const optEl = document.getElementById('lsp-optional-sum');
      const totEl = document.getElementById('lsp-expenses-total');
      if (essEl) essEl.textContent = this.fmt(ess);
      if (optEl) optEl.textContent = this.fmt(total - ess);
      if (totEl) totEl.textContent = this.fmt(total);
      document.querySelectorAll('#lsp-expenses-list .lsp-pct-fill').forEach((bar, idx) => {
        const pct = total > 0 && exps[idx] ? Math.min(100, ((Number(exps[idx].amount_paise) || 0) / total) * 100) : 0;
        bar.style.width = pct.toFixed(1) + '%';
        bar.classList.toggle('optional', exps[idx] && exps[idx].tag === 'Optional');
      });

      this.scheduleDraftSave();
      this.scheduleEvaluate();
    },

    addExpenseRow() {
      if (!this.state.draft) return;
      this.state.draft.expenses.push({
        id: 'exp-' + Date.now(),
        name: 'New Expense Item',
        amount_paise: 1000000,
        tag: 'Optional'
      });
      if (this.state.draft.sync_budget) {
        this.state.draft.target_budget_paise = this.state.draft.expenses.reduce((s, e) => s + (Number(e.amount_paise) || 0), 0);
      }
      this.renderExpenses();
      this.syncCustomizeInputs();
      this.scheduleDraftSave();
      this.scheduleEvaluate();
    },

    removeExpense(index) {
      if (!this.state.draft) return;
      this.state.draft.expenses.splice(index, 1);
      if (this.state.draft.sync_budget) {
        this.state.draft.target_budget_paise = this.state.draft.expenses.reduce((s, e) => s + (Number(e.amount_paise) || 0), 0);
      }
      this.renderExpenses();
      this.syncCustomizeInputs();
      this.scheduleDraftSave();
      this.scheduleEvaluate();
    },

    syncCustomizeInputs() {
      if (!this.state.draft) return;
      const d = this.state.draft;
      const syncEl = document.getElementById('lsp-sync-budget');
      const budEl = document.getElementById('lsp-target-budget');
      const dateEl = document.getElementById('lsp-target-date');
      const gsEl = document.getElementById('lsp-goal-savings');
      const gsRange = document.getElementById('lsp-goal-savings-range');
      const pmEl = document.getElementById('lsp-planned-monthly');
      const pmRange = document.getElementById('lsp-planned-monthly-range');
      const retEl = document.getElementById('lsp-use-return');
      const effBudget = d.sync_budget
        ? d.expenses.reduce((s, e) => s + (Number(e.amount_paise) || 0), 0)
        : d.target_budget_paise;

      if (syncEl) syncEl.checked = d.sync_budget;
      if (budEl) {
        budEl.value = paiseToRupees(effBudget);
        budEl.disabled = d.sync_budget;
      }
      if (dateEl) dateEl.value = d.target_date;
      if (gsEl) gsEl.value = paiseToRupees(d.goal_savings_paise);
      if (pmEl) pmEl.value = paiseToRupees(d.planned_monthly_paise);
      if (retEl) retEl.checked = d.use_return_rate;

      if (this.state.profile) {
        if (gsRange) {
          gsRange.max = String(Math.max(100000, paiseToRupees(Math.max(this.state.profile.total_current_savings_paise, effBudget, d.goal_savings_paise))));
          gsRange.value = String(paiseToRupees(d.goal_savings_paise));
        }
        if (pmRange) {
          pmRange.max = String(Math.max(50000, paiseToRupees(Math.max(this.state.profile.available_monthly_paise * 1.5, d.planned_monthly_paise * 1.5))));
          pmRange.value = String(paiseToRupees(d.planned_monthly_paise));
        }
        const rateLbl = document.getElementById('lsp-return-rate-label');
        if (rateLbl && this.state.profile.settings) {
          rateLbl.textContent = (this.state.profile.settings.annual_return_bps / 100).toFixed(1) + '%';
        }
      }
    },

    onSliderChange(kind, val) {
      if (kind === 'goal') {
        const el = document.getElementById('lsp-goal-savings');
        if (el) el.value = val;
      } else if (kind === 'monthly') {
        const el = document.getElementById('lsp-planned-monthly');
        if (el) el.value = val;
      }
      this.onGoalInputChange(false);
    },

    onGoalInputChange(syncSliders) {
      if (!this.state.draft) return;
      const syncEl = document.getElementById('lsp-sync-budget');
      const budEl = document.getElementById('lsp-target-budget');
      const dateEl = document.getElementById('lsp-target-date');
      const gsEl = document.getElementById('lsp-goal-savings');
      const pmEl = document.getElementById('lsp-planned-monthly');
      const retEl = document.getElementById('lsp-use-return');

      this.state.draft.sync_budget = Boolean(syncEl && syncEl.checked);
      if (this.state.draft.sync_budget) {
        this.state.draft.target_budget_paise = this.state.draft.expenses.reduce((s, e) => s + (Number(e.amount_paise) || 0), 0);
        if (budEl) {
          budEl.value = paiseToRupees(this.state.draft.target_budget_paise);
          budEl.disabled = true;
        }
      } else if (budEl) {
        budEl.disabled = false;
        this.state.draft.target_budget_paise = Math.max(0, rupeesToPaise(budEl.value));
      }
      if (dateEl && dateEl.value) this.state.draft.target_date = dateEl.value;
      if (gsEl) this.state.draft.goal_savings_paise = Math.max(0, rupeesToPaise(gsEl.value));
      if (pmEl) this.state.draft.planned_monthly_paise = Math.max(0, rupeesToPaise(pmEl.value));
      if (retEl) this.state.draft.use_return_rate = Boolean(retEl.checked);

      if (syncSliders) {
        const gsRange = document.getElementById('lsp-goal-savings-range');
        const pmRange = document.getElementById('lsp-planned-monthly-range');
        if (gsRange && gsEl) gsRange.value = gsEl.value;
        if (pmRange && pmEl) pmRange.value = pmEl.value;
      }

      this.scheduleDraftSave();
      this.scheduleEvaluate();
    },

    updateQuickIndicators() {
      const ev = this.state.evaluation;
      if (!ev) return;
      const reqEl = document.getElementById('lsp-required-preview');
      const monthsEl = document.getElementById('lsp-months-hint');
      const unallocEl = document.getElementById('lsp-unalloc-hint');
      const availEl = document.getElementById('lsp-avail-hint');
      const dipEl = document.getElementById('lsp-dip-warning');
      const badge = document.getElementById('lsp-quick-feas-badge');

      if (reqEl) reqEl.textContent = this.fmt(ev.required_monthly_paise) + '/mo';
      if (monthsEl) monthsEl.textContent = `${ev.months_remaining} month${ev.months_remaining === 1 ? '' : 's'} remaining`;
      if (unallocEl) unallocEl.textContent = `Unallocated: ${this.fmt(ev.profile.unallocated_liquid_paise)}`;
      if (availEl) availEl.textContent = `Available: ${this.fmt(ev.profile.available_monthly_paise)}/mo`;
      if (dipEl) dipEl.classList.toggle('hidden', !ev.dips_into_emergency);
      if (badge) {
        badge.textContent = ev.feasibility.label;
        badge.className = 'lsp-badge ' + ev.feasibility.badge_class;
      }
    },

    // ------------------------------------------------------------------
    // TAB 3: Analysis & 4 Chart.js Visualizations
    // ------------------------------------------------------------------
    toggleRulesDrawer() {
      const drawer = document.getElementById('lsp-rules-drawer');
      const btn = document.getElementById('lsp-rules-toggle');
      if (!drawer) return;
      const hidden = drawer.classList.toggle('hidden');
      if (btn) btn.textContent = hidden ? 'Show Calculation Rules' : 'Hide Calculation Rules';
    },

    destroyChart(key) {
      if (this.state.charts[key]) {
        this.state.charts[key].destroy();
        delete this.state.charts[key];
      }
    },

    renderAnalysis() {
      const ev = this.state.evaluation;
      if (!ev) return;

      // 4 KPI Cards
      const kpiGrid = document.getElementById('lsp-kpi-grid');
      if (kpiGrid) {
        const rateTxt = ev.use_return_rate ? `${(ev.annual_return_bps / 100).toFixed(1)}% p.a. compounding` : '0% return (cash savings)';
        kpiGrid.innerHTML = `
          <div class="lsp-kpi-card">
            <div class="text-xs font-semibold" style="color: var(--lsp-muted);">Target Goal Budget</div>
            <div class="lsp-kpi-val">${this.fmt(ev.budget_paise)}</div>
            <div class="text-[11px] mt-1" style="color: var(--lsp-muted);">Due ${esc(ev.target_date_label)} (${ev.months_remaining} mo)</div>
          </div>
          <div class="lsp-kpi-card">
            <div class="text-xs font-semibold" style="color: var(--lsp-muted);">Required Monthly Savings</div>
            <div class="lsp-kpi-val" style="color: var(--lsp-brand-700);">${this.fmt(ev.required_monthly_paise)}</div>
            <div class="text-[11px] mt-1" style="color: var(--lsp-muted);">${rateTxt}</div>
          </div>
          <div class="lsp-kpi-card">
            <div class="text-xs font-semibold" style="color: var(--lsp-muted);">Projected at Target Date</div>
            <div class="lsp-kpi-val">${this.fmt(ev.projected_at_target_paise)}</div>
            <div class="text-[11px] mt-1" style="color: ${ev.projection_gap_paise >= 0 ? 'var(--lsp-ok-text)' : 'var(--lsp-bad-text)'};">
              ${ev.projection_gap_paise >= 0 ? 'Surplus: ' : 'Gap: '}${this.fmt(Math.abs(ev.projection_gap_paise))}
            </div>
          </div>
          <div class="lsp-kpi-card">
            <div class="text-xs font-semibold" style="color: var(--lsp-muted);">Estimated Completion (ETA)</div>
            <div class="lsp-kpi-val">${ev.eta_months != null ? ev.eta_months + ' mo' : '—'}</div>
            <div class="text-[11px] mt-1" style="color: var(--lsp-muted);">${esc(ev.eta_label)}</div>
          </div>
        `;
      }

      // Feasibility Card
      const fBadge = document.getElementById('lsp-feas-badge');
      const fSummary = document.getElementById('lsp-feas-summary');
      const fStats = document.getElementById('lsp-feas-stats');
      if (fBadge) {
        const feasKey = ev.feasibility.key === 'ok' ? 'planner.feas_comfortable' : (ev.feasibility.key === 'warn' ? 'planner.feas_achievable' : 'planner.feas_challenging');
        fBadge.textContent = tr(feasKey, ev.feasibility.label);
        fBadge.className = 'lsp-badge ' + ev.feasibility.badge_class;
      }
      if (fSummary) {
        if (ev.dips_into_emergency) {
          fSummary.textContent = `Your starting allocation (${this.fmt(ev.goal_savings_paise)}) exceeds liquid savings (${this.fmt(ev.profile.liquid_savings_paise)}) and dips into your protected emergency reserve.`;
        } else if (ev.profile.monthly_income_paise <= 0 || ev.profile.available_monthly_paise <= 0) {
          fSummary.textContent = `Available monthly cash flow is ${this.fmt(ev.profile.available_monthly_paise)}/mo. Stabilize monthly surplus before committing to this target.`;
        } else if (ev.feasibility.key === 'ok') {
          fSummary.textContent = `Requires ${this.fmt(ev.required_monthly_paise)}/mo — comfortably under 65% of your ${this.fmt(ev.profile.available_monthly_paise)}/mo available savings while keeping your emergency reserve intact.`;
        } else if (ev.feasibility.key === 'warn') {
          fSummary.textContent = `Tight load (${ev.savings_load_ratio_pct.toFixed(0)}% of available monthly savings). Consider trimming optional items or extending the target date.`;
        } else {
          fSummary.textContent = `Required savings (${this.fmt(ev.required_monthly_paise)}/mo) exceeds sustainable monthly capacity (${this.fmt(ev.profile.available_monthly_paise)}/mo).`;
        }
      }
      if (fStats) {
        fStats.innerHTML = `
          <div class="lsp-hl-cell"><div class="lsp-hl-label">Savings Load Ratio</div><div class="lsp-hl-value">${ev.savings_load_ratio_pct >= 999 ? 'N/A' : ev.savings_load_ratio_pct.toFixed(0) + '%'}</div></div>
          <div class="lsp-hl-cell"><div class="lsp-hl-label">Emergency Coverage</div><div class="lsp-hl-value">${Number(ev.profile.emergency_months || 0).toFixed(1)} mo</div></div>
          <div class="lsp-hl-cell"><div class="lsp-hl-label">Start Growth (Compounding)</div><div class="lsp-hl-value">${this.fmt(ev.compounding_gain_on_start_paise)}</div></div>
          <div class="lsp-hl-cell"><div class="lsp-hl-label">Progress Today</div><div class="lsp-hl-value">${ev.progress_pct.toFixed(0)}%</div></div>
        `;
      }

      this.renderAnalysisCharts(ev);
      this.renderRecommendations(ev.recommendations || []);
    },

    renderAnalysisCharts(ev) {
      if (typeof Chart === 'undefined') return;
      const chartTheme = (window.MoneyTrackApp && typeof window.MoneyTrackApp.getChartTheme === 'function')
        ? window.MoneyTrackApp.getChartTheme()
        : {
            isDark: isDark(),
            gridColor: isDark() ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)',
            textColor: isDark() ? '#94a3b8' : '#64748b',
            surfaceBg: isDark() ? '#020617' : '#ffffff',
            tooltip: {}
          };
      const gridColor = chartTheme.gridColor;
      const axisColor = chartTheme.textColor;
      const self = this;

      // 1. Category Expense Distribution (Doughnut)
      this.destroyChart('categories');
      const catCtx = document.getElementById('lsp-chart-categories');
      if (catCtx) {
        const dist = ev.category_distribution || [];
        this.state.charts.categories = new Chart(catCtx, {
          type: 'doughnut',
          data: {
            labels: dist.map((d) => d.name),
            datasets: [{
              data: dist.map((d) => paiseToRupees(d.amount_paise)),
              backgroundColor: dist.map((_, i) => CHART_PALETTE[i % CHART_PALETTE.length]),
              borderWidth: 2,
              borderColor: chartTheme.surfaceBg
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '62%',
            plugins: {
              legend: { position: 'right', labels: { color: axisColor, boxWidth: 10, font: { size: 11 } } },
              tooltip: {
                ...chartTheme.tooltip,
                callbacks: {
                  label: (ctx) => `${ctx.label}: ${self.fmt(ctx.parsed * 100)}`
                }
              }
            }
          }
        });
      }

      // 2. Savings Progress & Milestones (Bar)
      this.destroyChart('milestones');
      const msCtx = document.getElementById('lsp-chart-milestones');
      if (msCtx) {
        const ms = ev.milestones || [];
        this.state.charts.milestones = new Chart(msCtx, {
          type: 'bar',
          data: {
            labels: ms.map((m) => m.label),
            datasets: [
              {
                label: 'Milestone Target',
                data: ms.map((m) => paiseToRupees(m.target_paise)),
                backgroundColor: '#3b82f6',
                borderRadius: 6
              },
              {
                label: 'Funded Today',
                data: ms.map((m) => paiseToRupees(Math.min(ev.goal_savings_paise, m.target_paise))),
                backgroundColor: '#16a34a',
                borderRadius: 6
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              x: { ticks: { color: axisColor }, grid: { display: false } },
              y: { ticks: { color: axisColor, callback: (v) => self.fmtAxis(v) }, grid: { color: gridColor } }
            },
            plugins: {
              legend: { labels: { color: axisColor, boxWidth: 10, font: { size: 11 } } },
              tooltip: { ...chartTheme.tooltip, callbacks: { label: (ctx) => `${ctx.dataset.label}: ${self.fmt(ctx.parsed.y * 100)}` } }
            }
          }
        });
      }

      // 3. Monthly Savings Projection (Area Line)
      this.destroyChart('projection');
      const projCtx = document.getElementById('lsp-chart-projection');
      if (projCtx) {
        const labels = ev.projection_labels || [];
        const series = (ev.projection_series_paise || []).map(paiseToRupees);
        const targetLine = labels.map(() => paiseToRupees(ev.budget_paise));
        this.state.charts.projection = new Chart(projCtx, {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: ev.use_return_rate ? `Projected (${(ev.annual_return_bps / 100).toFixed(1)}% p.a.)` : 'Projected (0% return)',
                data: series,
                borderColor: '#16a34a',
                backgroundColor: 'rgba(22, 163, 74, 0.14)',
                fill: true,
                tension: 0.25,
                pointRadius: labels.length > 24 ? 0 : 2
              },
              {
                label: 'Target Budget',
                data: targetLine,
                borderColor: isDark() ? '#f8fafc' : '#0f172a',
                borderDash: [5, 4],
                pointRadius: 0,
                fill: false
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              x: { ticks: { color: axisColor, maxTicksLimit: 8 }, grid: { display: false } },
              y: { ticks: { color: axisColor, callback: (v) => self.fmtAxis(v) }, grid: { color: gridColor } }
            },
            plugins: {
              legend: { labels: { color: axisColor, boxWidth: 10, font: { size: 11 } } },
              tooltip: { ...chartTheme.tooltip, callbacks: { label: (ctx) => `${ctx.dataset.label}: ${self.fmt(ctx.parsed.y * 100)}` } }
            }
          }
        });
      }

      // 4. Available vs Planned vs Required (Bar)
      this.destroyChart('capacity');
      const capCtx = document.getElementById('lsp-chart-capacity');
      if (capCtx) {
        this.state.charts.capacity = new Chart(capCtx, {
          type: 'bar',
          data: {
            labels: ['Available Monthly', 'Planned Monthly', 'Required Monthly'],
            datasets: [{
              label: '₹ / month',
              data: [
                paiseToRupees(Math.max(0, ev.profile.available_monthly_paise)),
                paiseToRupees(ev.planned_monthly_paise),
                paiseToRupees(ev.required_monthly_paise)
              ],
              backgroundColor: ['#3b82f6', '#16a34a', '#f59e0b'],
              borderRadius: 8
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              x: { ticks: { color: axisColor }, grid: { display: false } },
              y: { ticks: { color: axisColor, callback: (v) => self.fmtAxis(v) }, grid: { color: gridColor } }
            },
            plugins: {
              legend: { display: false },
              tooltip: { ...chartTheme.tooltip, callbacks: { label: (ctx) => `${self.fmt(ctx.parsed.y * 100)} / mo` } }
            }
          }
        });
      }
    },

    renderRecommendations(recs) {
      const grid = document.getElementById('lsp-recs-grid');
      if (!grid) return;
      if (!recs.length) {
        grid.innerHTML = '<div class="lsp-card text-xs" style="color: var(--lsp-muted);">No adjustments needed right now.</div>';
        return;
      }
      grid.innerHTML = recs.map((r) => `
        <div class="lsp-rec-card">
          <div class="flex items-start justify-between gap-2">
            <h5 class="text-sm font-bold" style="color: var(--lsp-text);">${esc(r.title)}</h5>
            <span class="lsp-badge ${esc(r.badge_class)}">${esc(r.priority)}</span>
          </div>
          <div class="text-[11px] font-mono" style="color: var(--lsp-muted);">${esc(r.rule)}</div>
          <p class="text-xs leading-relaxed" style="color: var(--lsp-text-sec);">${esc(r.body)}</p>
          ${r.action_label ? `
            <div class="pt-1 mt-auto">
              <button type="button" onclick="LifeScenarioPlanner.applyRecommendation('${esc(r.action_type)}', '${esc(r.action_value == null ? '' : r.action_value)}')" class="lsp-btn-primary text-xs">
                ${esc(r.action_label)}
              </button>
            </div>
          ` : ''}
        </div>
      `).join('');
    },

    async applyRecommendation(actionType, actionValue) {
      if (!this.state.draft) return;
      if (actionType === 'trimOptional') {
        this.state.draft.expenses = this.state.draft.expenses.map((e) => {
          if (e.tag !== 'Optional') return e;
          const reduced = Math.round((e.amount_paise * 0.75) / 50000) * 50000;
          return { ...e, amount_paise: Math.max(0, reduced) };
        });
        if (this.state.draft.sync_budget) {
          this.state.draft.target_budget_paise = this.state.draft.expenses.reduce((s, e) => s + e.amount_paise, 0);
        }
        toast('Trimmed optional items by 25% (rounded to nearest ₹500).', 'success');
      } else if (actionType === 'matchRequired') {
        this.state.draft.planned_monthly_paise = Math.max(0, Number(actionValue) || 0);
        toast('Matched planned monthly savings to required amount.', 'success');
      } else if (actionType === 'extendDate' && actionValue) {
        this.state.draft.target_date = String(actionValue);
        toast('Extended target date to comfortable savings load.', 'success');
      } else if (actionType === 'capLiquid') {
        this.state.draft.goal_savings_paise = Math.max(0, Number(actionValue) || 0);
        toast('Capped goal allocation to protect Emergency Reserve.', 'success');
      }
      this.syncCustomizeInputs();
      this.renderExpenses();
      this.scheduleDraftSave();
      await this.evaluateNow();
    },

    // ------------------------------------------------------------------
    // TAB 4: What-If Compare (honors use_return_rate!)
    // ------------------------------------------------------------------
    async loadWhatIf() {
      if (!this.state.draft) return;
      try {
        const useRet = this.state.draft.use_return_rate ? 'true' : 'false';
        const res = await this.api(`/what-if?scenario_slug=${encodeURIComponent(this.state.activeSlug)}&use_return_rate=${useRet}`);
        this.state.whatIf = res.versions || [];
        this.renderWhatIf();
      } catch (err) {
        this.setError('Failed to load What-If comparisons: ' + err.message);
      }
    },

    renderWhatIf() {
      const tbody = document.getElementById('lsp-whatif-tbody');
      const retNote = document.getElementById('lsp-compare-return-note');
      const availBadge = document.getElementById('lsp-whatif-avail-badge');
      const useRet = Boolean(this.state.draft && this.state.draft.use_return_rate);
      const bps = (this.state.profile && this.state.profile.settings) ? this.state.profile.settings.annual_return_bps : 600;
      const avail = this.state.profile ? this.state.profile.available_monthly_paise : 0;

      if (retNote) retNote.textContent = useRet ? `${(bps / 100).toFixed(1)}% p.a. compounding` : '0% p.a. (cash savings)';
      if (availBadge) availBadge.textContent = `Available: ${this.fmt(avail)}/mo`;
      if (!tbody) return;

      if (!this.state.whatIf.length) {
        tbody.innerHTML = '<tr><td colspan="9" class="text-center py-6 text-xs" style="color: var(--lsp-muted);">No What-If versions yet. Snapshot your active plan or add a version.</td></tr>';
      } else {
        tbody.innerHTML = this.state.whatIf.map((v) => `
          <tr>
            <td class="font-semibold">${esc(v.name)}</td>
            <td class="num">${this.fmt(v.budget_paise)}</td>
            <td class="num">${this.fmt(v.goal_savings_paise)}</td>
            <td class="num">${esc(v.target_date_label)}</td>
            <td class="num font-semibold" style="color: var(--lsp-brand-700);">${this.fmt(v.required_monthly_paise)}</td>
            <td class="num">${this.fmt(v.planned_monthly_paise)}</td>
            <td class="num">${v.eta_months != null ? v.eta_months + ' mo' : '—'}</td>
            <td><span class="lsp-badge ${esc(v.feasibility.badge_class)}">${esc(v.feasibility.label)}</span></td>
            <td class="whitespace-nowrap">
              <button type="button" onclick="LifeScenarioPlanner.openWhatIfModal(${v.id})" class="lsp-btn-secondary px-2 py-1 text-[11px]">Edit</button>
              <button type="button" onclick="LifeScenarioPlanner.deleteWhatIf(${v.id})" class="lsp-btn-danger px-2 py-1 text-[11px]">Delete</button>
            </td>
          </tr>
        `).join('');
      }

      // What-If Bar Chart with Available Monthly dashed reference line
      this.destroyChart('whatif');
      const ctx = document.getElementById('lsp-chart-whatif');
      if (ctx && typeof Chart !== 'undefined' && this.state.whatIf.length) {
        const chartTheme = (window.MoneyTrackApp && typeof window.MoneyTrackApp.getChartTheme === 'function')
          ? window.MoneyTrackApp.getChartTheme()
          : {
              gridColor: isDark() ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)',
              textColor: isDark() ? '#94a3b8' : '#64748b',
              tooltip: {}
            };
        const gridColor = chartTheme.gridColor;
        const axisColor = chartTheme.textColor;
        const self = this;
        const labels = this.state.whatIf.map((v) => v.name);
        const availLine = labels.map(() => paiseToRupees(Math.max(0, avail)));

        this.state.charts.whatif = new Chart(ctx, {
          type: 'bar',
          data: {
            labels,
            datasets: [
              {
                label: tr('planner.chart_req_mo', 'Required / mo'),
                data: this.state.whatIf.map((v) => paiseToRupees(v.required_monthly_paise)),
                backgroundColor: '#f59e0b',
                borderRadius: 6
              },
              {
                label: tr('planner.chart_plan_mo', 'Planned / mo'),
                data: this.state.whatIf.map((v) => paiseToRupees(v.planned_monthly_paise)),
                backgroundColor: '#16a34a',
                borderRadius: 6
              },
              {
                type: 'line',
                label: tr('planner.chart_avail_mo', 'Available Monthly'),
                data: availLine,
                borderColor: '#3b82f6',
                borderDash: [6, 4],
                borderWidth: 2,
                pointRadius: 0,
                fill: false
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              x: { ticks: { color: axisColor }, grid: { display: false } },
              y: { ticks: { color: axisColor, callback: (v) => self.fmtAxis(v) }, grid: { color: gridColor } }
            },
            plugins: {
              legend: { labels: { color: axisColor, boxWidth: 10, font: { size: 11 } } },
              tooltip: { ...chartTheme.tooltip, callbacks: { label: (c) => `${c.dataset.label}: ${self.fmt(c.parsed.y * 100)}/mo` } }
            }
          }
        });
      }
    },

    async snapshotActiveToWhatIf() {
      if (!this.state.draft) return;
      const tpl = this.getActiveTemplate();
      const effBudget = this.state.draft.sync_budget
        ? this.state.draft.expenses.reduce((s, e) => s + e.amount_paise, 0)
        : this.state.draft.target_budget_paise;
      try {
        await this.api('/what-if', {
          method: 'POST',
          body: JSON.stringify({
            scenario_slug: this.state.activeSlug,
            name: `Snapshot: ${tpl ? tpl.name : this.state.activeSlug}`,
            budget_paise: effBudget,
            goal_savings_paise: this.state.draft.goal_savings_paise,
            target_date: this.state.draft.target_date,
            planned_monthly_paise: this.state.draft.planned_monthly_paise
          })
        });
        toast('Active plan snapshotted into What-If Compare.', 'success');
        await this.loadWhatIf();
      } catch (err) {
        this.setError(err.message);
      }
    },

    openWhatIfModal(versionId) {
      const modal = document.getElementById('lsp-modal-whatif');
      if (!modal) return;
      const existing = versionId ? this.state.whatIf.find((v) => v.id === versionId) : null;
      document.getElementById('lsp-whatif-modal-title').textContent = existing
        ? tr('planner.edit_version_title', 'Edit What-If Version')
        : tr('planner.add_version_title', 'Add What-If Version');
      document.getElementById('lsp-wi-id').value = existing ? existing.id : '';
      document.getElementById('lsp-wi-name').value = existing ? existing.name : '';
      document.getElementById('lsp-wi-budget').value = existing ? paiseToRupees(existing.budget_paise) : 500000;
      document.getElementById('lsp-wi-savings').value = existing ? paiseToRupees(existing.goal_savings_paise) : 0;
      document.getElementById('lsp-wi-date').value = existing ? existing.target_date : addMonthsYM(18);
      document.getElementById('lsp-wi-monthly').value = existing ? paiseToRupees(existing.planned_monthly_paise) : 20000;
      this.openModal(modal.id);
    },

    async submitWhatIf(e) {
      e.preventDefault();
      const id = document.getElementById('lsp-wi-id').value;
      const payload = {
        scenario_slug: this.state.activeSlug,
        name: document.getElementById('lsp-wi-name').value.trim(),
        budget_paise: rupeesToPaise(document.getElementById('lsp-wi-budget').value),
        goal_savings_paise: rupeesToPaise(document.getElementById('lsp-wi-savings').value),
        target_date: document.getElementById('lsp-wi-date').value,
        planned_monthly_paise: rupeesToPaise(document.getElementById('lsp-wi-monthly').value)
      };
      try {
        if (id) {
          await this.api('/what-if/' + id, { method: 'PUT', body: JSON.stringify(payload) });
        } else {
          await this.api('/what-if', { method: 'POST', body: JSON.stringify(payload) });
        }
        this.closeModal('lsp-modal-whatif');
        await this.loadWhatIf();
      } catch (err) {
        toast(err.message, 'error');
      }
    },

    async deleteWhatIf(versionId) {
      const prev = [...this.state.whatIf];
      this.state.whatIf = this.state.whatIf.filter((v) => v.id !== versionId);
      this.renderWhatIf();
      try {
        await this.api('/what-if/' + versionId, { method: 'DELETE' });
      } catch (err) {
        this.state.whatIf = prev;
        this.renderWhatIf();
        toast('Delete failed: ' + err.message, 'error');
      }
    },

    // ------------------------------------------------------------------
    // TAB 5: Saved Plans (STRICT READ-ONLY w.r.t. accounts & transactions)
    // ------------------------------------------------------------------
    renderSavedCount() {
      const el = document.getElementById('lsp-saved-count');
      if (el) el.textContent = String(this.state.savedPlans.filter((p) => p.status === 'active').length);
    },

    async loadSavedPlans() {
      try {
        const res = await this.api('/saved-plans');
        this.state.savedPlans = res.plans || [];
        await this.refreshProfile();
        this.renderSavedCount();
        this.renderSavedPlans();
      } catch (err) {
        this.setError('Failed to load saved plans: ' + err.message);
      }
    },

    renderSavedPlans() {
      const summary = document.getElementById('lsp-saved-summary-strip');
      const grid = document.getElementById('lsp-saved-grid');
      const p = this.state.profile || { total_current_savings_paise: 0, emergency_reserve_paise: 0, liquid_savings_paise: 0 };
      const allocatedActive = this.state.savedPlans
        .filter((x) => x.status === 'active')
        .reduce((s, x) => s + (Number(x.goal_savings_paise) || 0), 0);
      const remaining = Math.max(0, p.liquid_savings_paise - allocatedActive);

      if (summary) {
        summary.innerHTML = `
          <div class="lsp-hl-cell"><div class="lsp-hl-label">${esc(tr('planner.saved_total_liquid', 'Total Liquid Savings'))}</div><div class="lsp-hl-value">${this.fmt(p.liquid_savings_paise)}</div><div class="lsp-hl-sub">${esc(tr('planner.saved_emergency_res', 'Emergency Reserve'))}</div></div>
          <div class="lsp-hl-cell"><div class="lsp-hl-label">${esc(tr('planner.saved_emergency_res', 'Emergency Reserve'))}</div><div class="lsp-hl-value">${this.fmt(p.emergency_reserve_paise)}</div><div class="lsp-hl-sub">${esc(tr('planner.protected_emergency_title', 'Protected'))}</div></div>
          <div class="lsp-hl-cell"><div class="lsp-hl-label">${esc(tr('planner.saved_allocated', 'Allocated to Active Plans'))}</div><div class="lsp-hl-value" style="color: var(--lsp-info-text);">${this.fmt(allocatedActive)}</div><div class="lsp-hl-sub">${fmtNum(this.state.savedPlans.filter((x) => x.status === 'active').length)}</div></div>
          <div class="lsp-hl-cell"><div class="lsp-hl-label">${esc(tr('planner.saved_remaining', 'Remaining Unallocated'))}</div><div class="lsp-hl-value" style="color: var(--lsp-brand-700);">${this.fmt(remaining)}</div><div class="lsp-hl-sub">${esc(tr('planner.saved_avail_new', 'Available for new goals'))}</div></div>
        `;
      }

      if (!grid) return;
      if (!this.state.savedPlans.length) {
        grid.innerHTML = `<div class="lsp-card text-center text-xs col-span-full py-8" style="color: var(--lsp-muted);">${esc(tr('planner.no_saved_plans_desc', 'No saved plans yet. Customize any scenario and click "Save Scenario" to save it here without touching your bank balances.'))}</div>`;
        return;
      }

      grid.innerHTML = this.state.savedPlans.map((plan) => {
        const statusCls = plan.status === 'active' ? 'badge-ok' : (plan.status === 'achieved' ? 'badge-info' : 'badge-neutral');
        return `
          <div class="lsp-card space-y-3">
            <div class="flex items-start justify-between gap-2">
              <div>
                <h4 class="text-sm font-bold" style="color: var(--lsp-text);">${esc(plan.name)}</h4>
                <p class="text-[11px]" style="color: var(--lsp-muted);">${esc(plan.description || 'Independent saved plan')}</p>
              </div>
              <span class="lsp-badge ${statusCls}">${esc(plan.status)}</span>
            </div>
            <div class="grid grid-cols-2 gap-2 text-xs">
              <div class="lsp-card-subtle py-2 px-3"><div style="color: var(--lsp-muted);">Budget</div><strong class="num">${this.fmt(plan.target_budget_paise)}</strong></div>
              <div class="lsp-card-subtle py-2 px-3"><div style="color: var(--lsp-muted);">Allocated</div><strong class="num">${this.fmt(plan.goal_savings_paise)}</strong></div>
              <div class="lsp-card-subtle py-2 px-3"><div style="color: var(--lsp-muted);">Planned / mo</div><strong class="num">${this.fmt(plan.planned_monthly_paise)}</strong></div>
              <div class="lsp-card-subtle py-2 px-3"><div style="color: var(--lsp-muted);">Target Date</div><strong class="num">${esc(plan.target_date)}</strong></div>
            </div>
            <div class="flex flex-wrap gap-2 pt-1">
              <button type="button" onclick="LifeScenarioPlanner.openSavedPlan(${plan.id})" class="lsp-btn-primary text-xs">Open</button>
              <button type="button" onclick="LifeScenarioPlanner.duplicateSavedPlan(${plan.id})" class="lsp-btn-secondary text-xs">Duplicate</button>
              ${plan.status !== 'archived'
                ? `<button type="button" onclick="LifeScenarioPlanner.setSavedPlanStatus(${plan.id}, 'archived')" class="lsp-btn-secondary text-xs">Archive</button>`
                : `<button type="button" onclick="LifeScenarioPlanner.setSavedPlanStatus(${plan.id}, 'active')" class="lsp-btn-secondary text-xs">Restore</button>`
              }
              <button type="button" onclick="LifeScenarioPlanner.deleteSavedPlan(${plan.id})" class="lsp-btn-danger text-xs ml-auto">Delete</button>
            </div>
          </div>
        `;
      }).join('');
    },

    openSavePlanModal() {
      if (!this.state.draft) return;
      const tpl = this.getActiveTemplate();
      const existingId = this.state.draft.editing_saved_plan_id;
      const existing = existingId ? this.state.savedPlans.find((x) => x.id === existingId) : null;
      document.getElementById('lsp-save-name').value = existing ? existing.name : (tpl ? tpl.name : 'My Life Plan');
      document.getElementById('lsp-save-desc').value = existing ? existing.description : '';
      document.getElementById('lsp-save-update-row').classList.toggle('hidden', !existing);
      document.getElementById('lsp-save-overwrite').checked = Boolean(existing);
      this.openModal('lsp-modal-save');
    },

    async submitSavePlan(e) {
      e.preventDefault();
      if (!this.state.draft) return;
      const d = this.state.draft;
      const effBudget = d.sync_budget
        ? d.expenses.reduce((s, x) => s + (Number(x.amount_paise) || 0), 0)
        : d.target_budget_paise;
      const planName = document.getElementById('lsp-save-name').value.trim();
      if (!planName) {
        toast('Please enter a plan name.', 'error');
        return;
      }
      const overwrite = d.editing_saved_plan_id && document.getElementById('lsp-save-overwrite').checked;
      const payload = {
        id: overwrite ? d.editing_saved_plan_id : undefined,
        scenario_slug: d.scenario_slug,
        name: planName,
        description: document.getElementById('lsp-save-desc').value.trim(),
        expenses: d.expenses,
        target_budget_paise: effBudget,
        goal_savings_paise: d.goal_savings_paise,
        target_date: d.target_date,
        planned_monthly_paise: d.planned_monthly_paise,
        use_return_rate: d.use_return_rate,
        status: 'active'
      };
      try {
        const res = await this.api('/saved-plans', { method: 'POST', body: JSON.stringify(payload) });
        this.state.draft.editing_saved_plan_id = res.plan.id;
        this.scheduleDraftSave();
        this.closeModal('lsp-modal-save');
        await this.loadSavedPlans();
        if (window.MoneyTrackApp && typeof window.MoneyTrackApp.invalidateDashboard === 'function') {
          window.MoneyTrackApp.invalidateDashboard();
        }
        toast('Plan saved! Your real accounts & transactions are unchanged.', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    },

    async openSavedPlan(planId) {
      const plan = this.state.savedPlans.find((x) => x.id === planId);
      if (!plan) return;
      this.state.activeSlug = plan.scenario_slug;
      this.state.draft = {
        scenario_slug: plan.scenario_slug,
        editing_saved_plan_id: plan.id,
        expenses: plan.expenses || [],
        sync_budget: true,
        target_budget_paise: plan.target_budget_paise,
        target_date: plan.target_date,
        goal_savings_paise: plan.goal_savings_paise,
        planned_monthly_paise: plan.planned_monthly_paise,
        use_return_rate: Boolean(plan.use_return_rate)
      };
      await this.refreshProfile();
      this.scheduleDraftSave();
      await this.evaluateNow();
      this.switchTab('customize');
      toast(`Opened "${plan.name}" (double-counting excluded automatically).`, 'info');
    },

    async duplicateSavedPlan(planId) {
      try {
        await this.api(`/saved-plans/${planId}/duplicate`, { method: 'POST' });
        await this.loadSavedPlans();
        toast('Plan duplicated.', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    },

    async setSavedPlanStatus(planId, status) {
      try {
        await this.api(`/saved-plans/${planId}`, { method: 'PUT', body: JSON.stringify({ status }) });
        await this.loadSavedPlans();
      } catch (err) {
        toast(err.message, 'error');
      }
    },

    async deleteSavedPlan(planId) {
      const prev = [...this.state.savedPlans];
      this.state.savedPlans = this.state.savedPlans.filter((x) => x.id !== planId);
      this.renderSavedPlans();
      try {
        await this.api(`/saved-plans/${planId}`, { method: 'DELETE' });
        if (this.state.draft && this.state.draft.editing_saved_plan_id === planId) {
          this.state.draft.editing_saved_plan_id = null;
        }
        await this.refreshProfile();
        this.renderSavedCount();
        this.renderSavedPlans();
        toast('Saved plan deleted.', 'info');
      } catch (err) {
        this.state.savedPlans = prev;
        this.renderSavedPlans();
        toast(err.message, 'error');
      }
    },

    async resetActiveScenario() {
      try {
        await this.api('/drafts/' + encodeURIComponent(this.state.activeSlug), { method: 'DELETE' });
        await this.loadDraft(this.state.activeSlug, false);
        this.renderExpenses();
        this.syncCustomizeInputs();
        toast('Scenario reset to template defaults.', 'info');
      } catch (err) {
        toast(err.message, 'error');
      }
    },

    // ------------------------------------------------------------------
    // Modals: Custom Scenario, Assumptions, Commitments, CSV Import
    // ------------------------------------------------------------------
    closeModal(id) {
      const el = document.getElementById(id);
      if (el) el.classList.add('hidden');
      this.syncModalScrollLock();
    },

    openModal(id) {
      this.mountModals();
      const el = document.getElementById(id);
      if (!el) return;
      document.body.appendChild(el);
      el.classList.remove('hidden');
      this.syncModalScrollLock();
    },

    closeAllModals() {
      document.querySelectorAll('.lsp-modal-backdrop:not(.hidden)').forEach((modal) => {
        modal.classList.add('hidden');
      });
      this.syncModalScrollLock();
    },

    syncModalScrollLock() {
      const locked = Boolean(document.querySelector('.lsp-modal-backdrop:not(.hidden)'));
      document.body.classList.toggle('lsp-modal-scroll-lock', locked);
    },

    backdropClose(e, id) {
      if (e.target && e.target.id === id) this.closeModal(id);
    },

    openCustomScenarioModal() {
      document.getElementById('lsp-custom-name').value = '';
      document.getElementById('lsp-custom-desc').value = '';
      document.getElementById('lsp-custom-amount').value = 150000;
      this.openModal('lsp-modal-custom');
    },

    async submitCustomScenario(e) {
      e.preventDefault();
      const name = document.getElementById('lsp-custom-name').value.trim();
      const desc = document.getElementById('lsp-custom-desc').value.trim();
      const amtPaise = Math.max(100000, rupeesToPaise(document.getElementById('lsp-custom-amount').value));
      try {
        const res = await this.api('/templates', {
          method: 'POST',
          body: JSON.stringify({
            name,
            description: desc || 'Custom life planning goal.',
            default_expenses: [
              { id: 'cu1', name: 'Primary Allocation', amount_paise: Math.round(amtPaise * 0.8), tag: 'Essential' },
              { id: 'cu2', name: 'Buffer / Miscellaneous', amount_paise: Math.round(amtPaise * 0.2), tag: 'Optional' }
            ]
          })
        });
        this.state.templates.push(res.template);
        this.closeModal('lsp-modal-custom');
        await this.selectScenario(res.template.slug);
        toast('Custom scenario created!', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    },

    async openAssumptionsModal() {
      this.mountModals();
      await Promise.all([this.refreshProfile(), this.loadCommitments()]);
      const s = this.state.profile.settings || {};
      document.getElementById('lsp-ov-income').value = s.income_override_paise != null ? paiseToRupees(s.income_override_paise) : '';
      document.getElementById('lsp-ov-expense').value = s.expense_override_paise != null ? paiseToRupees(s.expense_override_paise) : '';
      document.getElementById('lsp-ov-emergency').value = s.emergency_reserve_override_paise != null ? paiseToRupees(s.emergency_reserve_override_paise) : '';
      document.getElementById('lsp-ov-return-pct').value = ((s.annual_return_bps || 600) / 100).toFixed(2);
      this.renderEmergencyAccounts();
      this.renderCommitments();
      this.openModal('lsp-modal-assumptions');
    },

    async submitAssumptions(e) {
      e.preventDefault();
      const valOrNull = (id) => {
        const raw = document.getElementById(id).value.trim();
        return raw === '' ? null : rupeesToPaise(raw);
      };
      const pct = Number(document.getElementById('lsp-ov-return-pct').value);
      const bps = Number.isFinite(pct) ? Math.max(0, Math.min(5000, Math.round(pct * 100))) : 600;
      try {
        await this.api('/settings', {
          method: 'PUT',
          body: JSON.stringify({
            income_override_paise: valOrNull('lsp-ov-income'),
            expense_override_paise: valOrNull('lsp-ov-expense'),
            emergency_reserve_override_paise: valOrNull('lsp-ov-emergency'),
            annual_return_bps: bps
          })
        });
        await this.refreshProfile();
        await this.evaluateNow();
        this.renderProfileStrip();
        this.closeModal('lsp-modal-assumptions');
        if (window.MoneyTrackApp && typeof window.MoneyTrackApp.invalidateDashboard === 'function') {
          window.MoneyTrackApp.invalidateDashboard();
        }
        toast('Assumptions updated (read-only stress test).', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    },

    async clearOverrides() {
      try {
        await this.api('/settings', { method: 'PUT', body: JSON.stringify({ clear_overrides: true }) });
        await this.refreshProfile();
        await this.evaluateNow();
        this.renderProfileStrip();
        toast('Reset to live SQLite aggregates.', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    },

    renderEmergencyAccounts() {
      const container = document.getElementById('lsp-emergency-accounts-list');
      if (!container || !this.state.profile) return;
      const eligible = (this.state.profile.accounts || []).filter((a) => a.included_in_planner_pool);
      if (!eligible.length) {
        container.innerHTML = '<div class="text-xs" style="color: var(--lsp-muted);">No eligible liquid accounts found.</div>';
        return;
      }
      container.innerHTML = eligible.map((a) => `
        <label class="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border text-xs cursor-pointer" style="background: var(--lsp-subtle); border-color: var(--lsp-border);">
          <div class="min-w-0 flex-1">
            <span class="font-semibold break-words">${esc(a.name)}</span>
            <span class="ml-2 num whitespace-nowrap" style="color: var(--lsp-muted);">${this.fmt(a.balance_paise)}</span>
          </div>
          <input type="checkbox" ${a.is_protected_emergency ? 'checked' : ''} onchange="LifeScenarioPlanner.toggleEmergencyAccount(${a.id}, this.checked)" class="w-4 h-4 accent-green-600 shrink-0">
        </label>
      `).join('');
    },

    async toggleEmergencyAccount(accountId, checked) {
      try {
        await this.api(`/accounts/${accountId}/emergency`, {
          method: 'PUT',
          body: JSON.stringify({ is_protected_emergency: checked })
        });
        await this.refreshProfile();
        await this.evaluateNow();
        this.renderProfileStrip();
        if (window.MoneyTrackApp && typeof window.MoneyTrackApp.invalidateDashboard === 'function') {
          window.MoneyTrackApp.invalidateDashboard();
        }
      } catch (err) {
        toast(err.message, 'error');
      }
    },

    async loadCommitments() {
      const res = await this.api('/commitments');
      this.state.commitments = res.commitments || [];
    },

    renderCommitments() {
      const el = document.getElementById('lsp-commitments-list');
      if (!el) return;
      if (!this.state.commitments.length) {
        el.innerHTML = '<div class="text-xs" style="color: var(--lsp-muted);">No recurring commitments added yet. Add EMIs, insurance premiums, or import from Calendar.</div>';
        return;
      }
      el.innerHTML = this.state.commitments.map((c) => `
        <div class="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border text-xs" style="background: var(--lsp-subtle); border-color: var(--lsp-border);">
          <label class="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
            <input type="checkbox" ${c.active ? 'checked' : ''} onchange="LifeScenarioPlanner.toggleCommitment(${c.id}, this.checked)" class="w-3.5 h-3.5 accent-green-600 shrink-0">
            <span class="font-semibold break-words ${c.active ? '' : 'line-through opacity-60'}">${esc(c.name)}</span>
            <span class="lsp-badge badge-neutral shrink-0">${esc(c.kind.toUpperCase())}</span>
          </label>
          <span class="num font-semibold whitespace-nowrap">${this.fmt(c.monthly_amount_paise)}/mo</span>
          <button type="button" onclick="LifeScenarioPlanner.deleteCommitment(${c.id})" class="lsp-btn-danger px-2 py-0.5 text-[11px] shrink-0">&times;</button>
        </div>
      `).join('');
    },

    async addCommitment(e) {
      e.preventDefault();
      const name = document.getElementById('lsp-comm-name').value.trim();
      const kind = document.getElementById('lsp-comm-kind').value;
      const amt = rupeesToPaise(document.getElementById('lsp-comm-amount').value);
      try {
        await this.api('/commitments', {
          method: 'POST',
          body: JSON.stringify({ name, kind, monthly_amount_paise: amt, active: true })
        });
        document.getElementById('lsp-comm-name').value = '';
        document.getElementById('lsp-comm-amount').value = '';
        await this.loadCommitments();
        await this.refreshProfile();
        await this.evaluateNow();
        this.renderCommitments();
        this.renderProfileStrip();
      } catch (err) {
        toast(err.message, 'error');
      }
    },

    async toggleCommitment(id, active) {
      await this.api(`/commitments/${id}`, { method: 'PUT', body: JSON.stringify({ active }) });
      await this.loadCommitments();
      await this.refreshProfile();
      await this.evaluateNow();
      this.renderCommitments();
      this.renderProfileStrip();
    },

    async deleteCommitment(id) {
      await this.api(`/commitments/${id}`, { method: 'DELETE' });
      await this.loadCommitments();
      await this.refreshProfile();
      await this.evaluateNow();
      this.renderCommitments();
      this.renderProfileStrip();
    },

    async importCommitmentsFromCalendar() {
      try {
        const res = await this.api('/commitments/import-calendar', { method: 'POST' });
        await this.loadCommitments();
        await this.refreshProfile();
        await this.evaluateNow();
        this.renderCommitments();
        this.renderProfileStrip();
        toast(`Imported ${res.added_count} scheduled monthly bill(s) from Calendar.`, 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    },

    openCsvImportModal() {
      const sel = document.getElementById('lsp-csv-account');
      if (sel && this.state.profile) {
        const accs = (this.state.profile.accounts || []).filter((a) => !a.is_savings_wallet);
        sel.innerHTML = accs.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('');
      }
      document.getElementById('lsp-csv-preview').classList.add('hidden');
      this.openModal('lsp-modal-csv');
    },

    onCsvFileSelected(e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        document.getElementById('lsp-csv-text').value = String(reader.result || '');
      };
      reader.readAsText(file);
    },

    onThemeChanged() {
      if (this.state.evaluation) {
        this.renderAnalysisCharts(this.state.evaluation);
      }
      if (this.state.whatIf && this.state.whatIf.length) {
        this.renderWhatIf();
      }
    },

    async runCsvImport(dryRun) {
      const csvContent = document.getElementById('lsp-csv-text').value;
      const accountId = document.getElementById('lsp-csv-account').value || null;
      const previewEl = document.getElementById('lsp-csv-preview');
      try {
        const res = await this.api('/import/csv', {
          method: 'POST',
          body: JSON.stringify({
            csv_content: csvContent,
            account_id: accountId ? Number(accountId) : null,
            dry_run: dryRun
          })
        });
        previewEl.classList.remove('hidden');
        const errHtml = (res.errors || []).slice(0, 5).map((e) => `<li>Row ${e.row}: ${esc(e.error)}</li>`).join('');
        previewEl.innerHTML = `
          <div class="p-3 rounded-xl border text-xs space-y-1" style="background: var(--lsp-subtle); border-color: var(--lsp-border);">
            <div><strong>${dryRun ? 'Preview' : 'Import complete'}:</strong> ${res.total_rows} rows scanned &middot; ${dryRun ? res.preview_rows.length + ' ready' : res.imported_count + ' imported'} &middot; ${res.skipped_duplicates} duplicate(s) skipped.</div>
            ${errHtml ? `<ul class="list-disc pl-4" style="color: var(--lsp-bad-text);">${errHtml}</ul>` : ''}
          </div>
        `;
        if (!dryRun && res.imported_count > 0) {
          await this.refreshProfile();
          await this.evaluateNow();
          this.renderProfileStrip();
          if (window.MoneyTrackApp && typeof window.MoneyTrackApp.invalidateDashboard === 'function') {
            window.MoneyTrackApp.invalidateDashboard({ full: true });
          }
          toast(`Imported ${res.imported_count} transaction(s) from CSV.`, 'success');
        }
      } catch (err) {
        toast(err.message, 'error');
      }
    }
  };

  global.LifeScenarioPlanner = LifeScenarioPlanner;
})(window);
