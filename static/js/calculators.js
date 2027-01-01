/**
 * MoneyTrack Financial Calculators & Wealth Planning Module
 * Clean, guided, 100% offline workspace controller.
 */
(function(global) {
  'use strict';

  const STORAGE_PREFIX = 'moneytrack_saved_plans_';

  function getApp() {
    return global.MoneyTrackApp || null;
  }

  function getCurrency() {
    const app = getApp();
    return (app && app.state && app.state.user && app.state.user.currency) || '₹';
  }

  function getProfileId() {
    const app = getApp();
    return (app && app.currentUserProfileId) || (app && app.state && app.state.user && app.state.user.id) || 1;
  }

  function escapeText(str) {
    const app = getApp();
    if (app && typeof app.escapeHtml === 'function') {
      return app.escapeHtml(str);
    }
    return String(str || '').replace(/[&<>"']/g, function(ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[ch];
    });
  }

  const MoneyTrackCalculators = {
    state: {
      activeSection: 'overview',
      activeCalcTool: 'emi',
      activeWealthTool: 'sip',
      lastInfData: null
    },

    init: function() {
      this.calculateEMI();
      this.calculateCI();
      this.calculateSavingsGrowth();
      this.calculateInflation();
      this.renderSavedPlans();
    },

    onLanguageChanged: function(app) {
      if (!app || !window.MoneyTrackI18n) return;
      const i18n = window.MoneyTrackI18n;
      const number = (value) => i18n.formatNumber(Number(value) || 0);
      const currency = getCurrency();
      const emi = app.state.lastEmiData;
      const ci = app.state.lastCiData;
      const sip = app.state.lastSipData;
      const inflation = this.state.lastInfData;

      if (emi) {
        const principal = Number(emi.principal) || 0;
        const payment = Number(emi.monthly_emi) || 0;
        const interest = Number(emi.total_interest) || 0;
        const months = Number(document.getElementById('calc-emi-months')?.value) || 1;
        const set = (id, value) => {
          const el = document.getElementById(id);
          if (el) el.textContent = value;
        };
        set('res-emi-monthly', number(payment));
        set('res-emi-interest', number(interest));
        set('res-emi-total', number(emi.total_payable));
        set('res-emi-principal-display', number(principal));
        set('res-emi-desc', i18n.t('calc.emi_summary', 'Monthly EMI is {emi} for {months} months (total interest: {interest}).', {
          emi: currency + number(payment),
          months: number(months),
          interest: currency + number(interest)
        }));
        set('overview-emi-preview', `${currency}${number(payment)}/mo on ${currency}${number(principal)}`);
        this.renderEmiChart(emi);
      }

      if (ci) {
        const years = Number(document.getElementById('calc-ci-years')?.value) || 0;
        const set = (id, value) => {
          const el = document.getElementById(id);
          if (el) el.textContent = value;
        };
        set('res-ci-total', number(ci.future_value));
        set('res-ci-interest', number(ci.interest_earned));
        set('res-ci-principal-display', number(ci.initial_principal));
        set('res-ci-desc', i18n.t('calc.ci_summary', '{principal} grows to {total} in {years} years (interest: {interest}).', {
          principal: currency + number(ci.initial_principal),
          total: currency + number(ci.future_value),
          years: number(years),
          interest: currency + number(ci.interest_earned)
        }));
        this.renderCiChart(ci);
      }

      if (sip) {
        const years = Number(document.getElementById('calc-sip-years')?.value) || 0;
        const rate = Number(document.getElementById('calc-sip-rate')?.value) || 0;
        const set = (id, value) => {
          const el = document.getElementById(id);
          if (el) el.textContent = value;
        };
        set('res-sip-total', number(sip.future_value));
        set('res-sip-deposited', number(sip.total_deposited));
        set('res-sip-gain', number(sip.interest_earned));
        set('res-sip-desc', i18n.t('calc.sip_summary', 'Depositing {deposit}/mo for {years} years builds {total} at {rate}% p.a.', {
          deposit: currency + number(sip.monthly_deposit),
          years: number(years),
          total: currency + number(sip.future_value),
          rate: number(rate)
        }));
        this.renderSavingsGrowthChart(sip);
      }

      if (inflation) {
        const years = Number(document.getElementById('calc-inf-years')?.value) || 0;
        const rate = Number(document.getElementById('calc-inf-rate')?.value) || 0;
        const current = Number(inflation.current_cost) || 0;
        const future = Number(inflation.future_cost) || 0;
        const desc = document.getElementById('res-inf-desc');
        if (desc) {
          desc.textContent = i18n.t('calc.inf_summary', '{today} today requires {future} in {years} years at {rate}% inflation.', {
            today: currency + number(current),
            future: currency + number(future),
            years: number(years),
            rate: number(rate)
          });
        }
      }
      this.renderSavedPlans();
    },

    switchSection: function(section) {
      this.state.activeSection = section;
      const sections = ['overview', 'calculators', 'wealth', 'plans'];

      sections.forEach(sec => {
        const panel = document.getElementById(`tools-panel-${sec}`);
        const btn = document.getElementById(`tools-nav-${sec}`);
        if (panel) {
          if (sec === section) {
            panel.classList.remove('hidden');
          } else {
            panel.classList.add('hidden');
          }
        }
        if (btn) {
          if (sec === section) {
            btn.className = 'px-3.5 py-1.5 rounded-lg font-semibold bg-white dark:bg-slate-800 text-brand-600 dark:text-brand-400 shadow-sm transition';
          } else {
            btn.className = 'px-3.5 py-1.5 rounded-lg font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition';
          }
        }
      });

      if (section === 'calculators') {
        this.selectCalculatorTool(this.state.activeCalcTool || 'emi');
      } else if (section === 'wealth') {
        this.selectWealthTool(this.state.activeWealthTool || 'sip');
      } else if (section === 'plans') {
        this.renderSavedPlans();
      }
    },

    selectCalculatorTool: function(tool) {
      const validTool = (tool === 'inflation') ? 'inflation' : 'emi';
      this.state.activeCalcTool = validTool;

      const emiCard = document.getElementById('calc-card-emi');
      const infCard = document.getElementById('calc-card-inflation');
      const emiBtn = document.getElementById('tools-subtab-emi');
      const infBtn = document.getElementById('tools-subtab-inflation');

      if (emiCard) emiCard.classList.toggle('hidden', validTool !== 'emi');
      if (infCard) infCard.classList.toggle('hidden', validTool !== 'inflation');

      if (emiBtn) {
        emiBtn.className = validTool === 'emi'
          ? 'px-3.5 py-1.5 rounded-lg font-semibold bg-white dark:bg-slate-800 text-brand-600 dark:text-brand-400 shadow-sm transition'
          : 'px-3.5 py-1.5 rounded-lg font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition';
      }
      if (infBtn) {
        infBtn.className = validTool === 'inflation'
          ? 'px-3.5 py-1.5 rounded-lg font-semibold bg-white dark:bg-slate-800 text-brand-600 dark:text-brand-400 shadow-sm transition'
          : 'px-3.5 py-1.5 rounded-lg font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition';
      }

      const app = getApp();
      if (validTool === 'emi' && app && app.state.lastEmiData) {
        this.renderEmiChart(app.state.lastEmiData);
      }
    },

    selectWealthTool: function(tool) {
      const validTool = (tool === 'ci') ? 'ci' : 'sip';
      this.state.activeWealthTool = validTool;

      const sipCard = document.getElementById('calc-card-sip');
      const ciCard = document.getElementById('calc-card-ci');
      const sipBtn = document.getElementById('tools-subtab-sip');
      const ciBtn = document.getElementById('tools-subtab-ci');

      if (sipCard) sipCard.classList.toggle('hidden', validTool !== 'sip');
      if (ciCard) ciCard.classList.toggle('hidden', validTool !== 'ci');

      if (sipBtn) {
        sipBtn.className = validTool === 'sip'
          ? 'px-3.5 py-1.5 rounded-lg font-semibold bg-white dark:bg-slate-800 text-brand-600 dark:text-brand-400 shadow-sm transition'
          : 'px-3.5 py-1.5 rounded-lg font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition';
      }
      if (ciBtn) {
        ciBtn.className = validTool === 'ci'
          ? 'px-3.5 py-1.5 rounded-lg font-semibold bg-white dark:bg-slate-800 text-brand-600 dark:text-brand-400 shadow-sm transition'
          : 'px-3.5 py-1.5 rounded-lg font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition';
      }

      const app = getApp();
      if (validTool === 'sip' && app && app.state.lastSipData) {
        this.renderSavingsGrowthChart(app.state.lastSipData);
      } else if (validTool === 'ci' && app && app.state.lastCiData) {
        this.renderCiChart(app.state.lastCiData);
      }
    },

    openTool: function(tool) {
      if (tool === 'emi' || tool === 'inflation') {
        this.state.activeCalcTool = tool;
        this.switchSection('calculators');
      } else if (tool === 'sip' || tool === 'ci') {
        this.state.activeWealthTool = tool;
        this.switchSection('wealth');
      } else {
        this.switchSection('overview');
      }
    },

    filterCalculators: function(category) {
      if (category === 'all') {
        this.switchSection('overview');
      } else {
        this.openTool(category);
      }
    },

    applyPresetSelect: function(type, rawVal) {
      if (!rawVal) return;
      const parts = rawVal.split(',').map(Number);
      if (parts.some(n => Number.isNaN(n))) return;
      this.setCalcPreset(type, parts[0], parts[1], parts[2], parts[3]);
    },

    setCalcPreset: function(type, val1, val2, val3, val4) {
      if (type === 'emi') {
        const pEl = document.getElementById('calc-emi-principal');
        const rEl = document.getElementById('calc-emi-rate');
        const mEl = document.getElementById('calc-emi-months');
        if (pEl) pEl.value = val1;
        if (rEl) rEl.value = val2;
        if (mEl) mEl.value = val3;
        this.calculateEMI();
      } else if (type === 'ci') {
        const pEl = document.getElementById('calc-ci-principal');
        const rEl = document.getElementById('calc-ci-rate');
        const yEl = document.getElementById('calc-ci-years');
        const fEl = document.getElementById('calc-ci-freq');
        if (pEl) pEl.value = val1;
        if (rEl) rEl.value = val2;
        if (yEl) yEl.value = val3;
        if (fEl && val4) fEl.value = val4;
        this.calculateCI();
      } else if (type === 'sip') {
        const dEl = document.getElementById('calc-sip-deposit');
        const rEl = document.getElementById('calc-sip-rate');
        const yEl = document.getElementById('calc-sip-years');
        if (dEl) dEl.value = val1;
        if (rEl) rEl.value = val2;
        if (yEl) yEl.value = val3;
        this.calculateSavingsGrowth();
      } else if (type === 'inflation') {
        const cEl = document.getElementById('calc-inf-cost');
        const rEl = document.getElementById('calc-inf-rate');
        const yEl = document.getElementById('calc-inf-years');
        if (cEl) cEl.value = val1;
        if (rEl) rEl.value = val2;
        if (yEl) yEl.value = val3;
        this.calculateInflation();
      }
    },

    // 1. Loan EMI Calculator
    calculateEMI: function() {
      const pEl = document.getElementById('calc-emi-principal');
      const rEl = document.getElementById('calc-emi-rate');
      const mEl = document.getElementById('calc-emi-months');
      if (!pEl || !rEl || !mEl) return;

      const principal = Math.max(0, parseFloat(pEl.value) || 0);
      const rate = Math.max(0, parseFloat(rEl.value) || 0);
      const months = Math.max(1, parseInt(mEl.value, 10) || 1);
      const curr = getCurrency();

      fetch('/api/calculators/emi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ principal, rate, months })
      }).then(r => r.json()).then(res => {
        const app = getApp();
        if (app) app.state.lastEmiData = res;

        const mRes = document.getElementById('res-emi-monthly');
        const iRes = document.getElementById('res-emi-interest');
        const tRes = document.getElementById('res-emi-total');
        const pDisp = document.getElementById('res-emi-principal-display');
        const pPct = document.getElementById('res-emi-principal-pct');
        const iPct = document.getElementById('res-emi-interest-pct');
        const desc = document.getElementById('res-emi-desc');
        const ovPreview = document.getElementById('overview-emi-preview');

        if (mRes) mRes.textContent = (res.monthly_emi || 0).toLocaleString();
        if (iRes) iRes.textContent = (res.total_interest || 0).toLocaleString();
        if (tRes) tRes.textContent = (res.total_payable || 0).toLocaleString();
        if (pDisp) pDisp.textContent = (res.principal || 0).toLocaleString();
        if (pPct) pPct.textContent = `(${res.principal_pct || 0}%)`;
        if (iPct) iPct.textContent = `(${res.interest_pct || 0}%)`;
        if (desc) {
          desc.textContent = `For a ${curr}${(res.principal || 0).toLocaleString()} loan at ${rate}% over ${months} months, your fixed monthly payment is ${curr}${(res.monthly_emi || 0).toLocaleString()} (total interest ${curr}${(res.total_interest || 0).toLocaleString()}).`;
        }
        if (ovPreview) {
          ovPreview.textContent = `${curr}${(res.monthly_emi || 0).toLocaleString()}/mo on ${curr}${(res.principal || 0).toLocaleString()}`;
        }

        this.renderEmiChart(res);
      }).catch(e => console.warn('EMI calculation error:', e));
    },

    resetEMI: function() {
      const pEl = document.getElementById('calc-emi-principal');
      const rEl = document.getElementById('calc-emi-rate');
      const mEl = document.getElementById('calc-emi-months');
      if (pEl) pEl.value = 500000;
      if (rEl) rEl.value = 10.5;
      if (mEl) mEl.value = 36;
      this.calculateEMI();
    },

    renderEmiChart: function(res) {
      const ctx = document.getElementById('calc-emi-chart');
      const app = getApp();
      if (!ctx || typeof Chart === 'undefined' || !app) return;

      if (app.state.calcCharts && app.state.calcCharts.emi) {
        app.state.calcCharts.emi.destroy();
        app.state.calcCharts.emi = null;
      }

      const chartTheme = typeof app.getChartTheme === 'function' ? app.getChartTheme() : {
        isDark: document.documentElement.classList.contains('dark'),
        textColor: document.documentElement.classList.contains('dark') ? '#94a3b8' : '#64748b',
        surfaceBg: document.documentElement.classList.contains('dark') ? '#020617' : '#ffffff',
        tooltip: {}
      };
      const textColor = chartTheme.textColor;
      const curr = getCurrency();
      const p = res.principal || 0;
      const i = res.total_interest || 0;

      app.state.calcCharts.emi = new Chart(ctx, {
        type: 'doughnut',
        data: {
          labels: ['Principal Loan', 'Total Interest'],
          datasets: [{
            data: [p, i],
            backgroundColor: ['#16a34a', '#f59e0b'],
            borderColor: chartTheme.surfaceBg,
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '68%',
          animation: { duration: 280 },
          plugins: {
            legend: {
              position: 'bottom',
              labels: {
                boxWidth: 10,
                padding: 12,
                color: textColor,
                font: { size: 11, weight: '500' }
              }
            },
            tooltip: {
              ...chartTheme.tooltip,
              callbacks: {
                label: function(item) {
                  const total = p + i;
                  const pct = total > 0 ? ((item.parsed / total) * 100).toFixed(1) : 0;
                  return ` ${item.label}: ${curr}${item.parsed.toLocaleString()} (${pct}%)`;
                }
              }
            }
          }
        }
      });
    },

    // 2. Compound Interest Calculator
    calculateCI: function() {
      const pEl = document.getElementById('calc-ci-principal');
      const rEl = document.getElementById('calc-ci-rate');
      const yEl = document.getElementById('calc-ci-years');
      const fEl = document.getElementById('calc-ci-freq');
      if (!pEl || !rEl || !yEl) return;

      const principal = Math.max(0, parseFloat(pEl.value) || 0);
      const rate = Math.max(0, parseFloat(rEl.value) || 0);
      const years = Math.max(0, parseFloat(yEl.value) || 0);
      const freq = fEl ? (parseInt(fEl.value, 10) || 1) : 1;
      const curr = getCurrency();

      fetch('/api/calculators/ci', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ principal, rate, years, compound_freq: freq })
      }).then(r => r.json()).then(res => {
        const app = getApp();
        if (app) app.state.lastCiData = res;

        const tRes = document.getElementById('res-ci-total');
        const iRes = document.getElementById('res-ci-interest');
        const pDisp = document.getElementById('res-ci-principal-display');
        const mult = document.getElementById('res-ci-multiplier');
        const desc = document.getElementById('res-ci-desc');
        const ovPreview = document.getElementById('overview-ci-preview');

        if (tRes) tRes.textContent = window.MoneyTrackI18n ? window.MoneyTrackI18n.formatNumber(res.future_value || 0) : (res.future_value || 0).toLocaleString();
        if (iRes) iRes.textContent = window.MoneyTrackI18n ? window.MoneyTrackI18n.formatNumber(res.interest_earned || 0) : (res.interest_earned || 0).toLocaleString();
        if (pDisp) pDisp.textContent = window.MoneyTrackI18n ? window.MoneyTrackI18n.formatNumber(res.initial_principal || 0) : (res.initial_principal || 0).toLocaleString();
        if (mult) mult.textContent = `${res.growth_multiplier || 1}x`;
        if (desc) {
          const fmtN = (v) => window.MoneyTrackI18n ? window.MoneyTrackI18n.formatNumber(v) : Number(v || 0).toLocaleString();
          desc.textContent = window.MoneyTrackI18n
            ? window.MoneyTrackI18n.t('calc.ci_summary', 'Your {principal} grows to {total} in {years} years (interest: {interest}).', {
                principal: curr + fmtN(res.initial_principal || 0),
                total: curr + fmtN(res.future_value || 0),
                years: fmtN(years),
                interest: curr + fmtN(res.interest_earned || 0)
              })
            : `Your ${curr}${(res.initial_principal || 0).toLocaleString()} lump sum grows to ${curr}${(res.future_value || 0).toLocaleString()} in ${years} years, gaining ${curr}${(res.interest_earned || 0).toLocaleString()} in interest.`;
        }
        if (ovPreview) {
          ovPreview.textContent = `${curr}${(res.future_value || 0).toLocaleString()} (${res.growth_multiplier || 1}x in ${years}y)`;
        }

        this.renderCiChart(res);
      }).catch(e => console.warn('CI calculation error:', e));
    },

    resetCI: function() {
      const pEl = document.getElementById('calc-ci-principal');
      const rEl = document.getElementById('calc-ci-rate');
      const yEl = document.getElementById('calc-ci-years');
      const fEl = document.getElementById('calc-ci-freq');
      if (pEl) pEl.value = 100000;
      if (rEl) rEl.value = 12;
      if (yEl) yEl.value = 10;
      if (fEl) fEl.value = 1;
      this.calculateCI();
    },

    renderCiChart: function(res) {
      const ctx = document.getElementById('calc-ci-chart');
      const app = getApp();
      if (!ctx || typeof Chart === 'undefined' || !app) return;

      if (app.state.calcCharts && app.state.calcCharts.ci) {
        app.state.calcCharts.ci.destroy();
        app.state.calcCharts.ci = null;
      }

      const chartTheme = typeof app.getChartTheme === 'function' ? app.getChartTheme() : {
        isDark: document.documentElement.classList.contains('dark'),
        textColor: document.documentElement.classList.contains('dark') ? '#94a3b8' : '#64748b',
        gridColor: document.documentElement.classList.contains('dark') ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)',
        tooltip: {}
      };
      const isDark = chartTheme.isDark;
      const textColor = chartTheme.textColor;
      const gridColor = chartTheme.gridColor;
      const curr = getCurrency();

      const schedule = res.yearly_schedule || [];
      const labels = schedule.map(s => `Yr ${s.year}`);
      const principals = schedule.map(s => s.principal);
      const values = schedule.map(s => s.value);

      app.state.calcCharts.ci = new Chart(ctx, {
        type: 'line',
        data: {
          labels: labels.length ? labels : ['Yr 0'],
          datasets: [
            {
              label: window.MoneyTrackI18n ? window.MoneyTrackI18n.t('tools.principal_repaid', 'Initial Principal') : 'Initial Principal',
              data: principals.length ? principals : [res.initial_principal || 0],
              borderColor: '#94a3b8',
              borderDash: [4, 4],
              pointRadius: 2,
              borderWidth: 2,
              fill: false
            },
            {
              label: window.MoneyTrackI18n ? window.MoneyTrackI18n.t('tools.future_equiv_cost', 'Future Value') : 'Future Value',
              data: values.length ? values : [res.future_value || 0],
              borderColor: '#3b82f6',
              backgroundColor: isDark ? 'rgba(59, 130, 246, 0.14)' : 'rgba(59, 130, 246, 0.08)',
              pointRadius: 3,
              pointHoverRadius: 5,
              borderWidth: 2.5,
              fill: true,
              tension: 0.25
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 280 },
          plugins: {
            legend: {
              position: 'bottom',
              labels: { boxWidth: 10, padding: 10, color: textColor, font: { size: 11 } }
            },
            tooltip: {
              ...chartTheme.tooltip,
              callbacks: {
                label: item => ` ${item.dataset.label}: ${curr}${item.parsed.y.toLocaleString()}`
              }
            }
          },
          scales: {
            x: { ticks: { color: textColor, font: { size: 10 } }, grid: { display: false } },
            y: {
              ticks: {
                color: textColor,
                font: { size: 10 },
                callback: v => curr + (v >= 100000 ? (v / 100000).toFixed(1) + 'L' : v.toLocaleString())
              },
              grid: { color: gridColor }
            }
          }
        }
      });
    },

    // 3. Monthly Savings Growth (SIP)
    calculateSavingsGrowth: function() {
      const dEl = document.getElementById('calc-sip-deposit');
      const rEl = document.getElementById('calc-sip-rate');
      const yEl = document.getElementById('calc-sip-years');
      if (!dEl || !rEl || !yEl) return;

      const deposit = Math.max(0, parseFloat(dEl.value) || 0);
      const rate = Math.max(0, parseFloat(rEl.value) || 0);
      const years = Math.max(0, parseFloat(yEl.value) || 0);
      const curr = getCurrency();

      fetch('/api/calculators/savings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deposit, rate, years })
      }).then(r => r.json()).then(res => {
        const app = getApp();
        if (app) app.state.lastSipData = res;

        const tRes = document.getElementById('res-sip-total');
        const dRes = document.getElementById('res-sip-deposited');
        const gRes = document.getElementById('res-sip-gain');
        const pRes = document.getElementById('res-sip-pct');
        const desc = document.getElementById('res-sip-desc');
        const ovPreview = document.getElementById('overview-sip-preview');

        if (tRes) tRes.textContent = window.MoneyTrackI18n ? window.MoneyTrackI18n.formatNumber(res.future_value || 0) : (res.future_value || 0).toLocaleString();
        if (dRes) dRes.textContent = window.MoneyTrackI18n ? window.MoneyTrackI18n.formatNumber(res.total_deposited || 0) : (res.total_deposited || 0).toLocaleString();
        if (gRes) gRes.textContent = window.MoneyTrackI18n ? window.MoneyTrackI18n.formatNumber(res.interest_earned || 0) : (res.interest_earned || 0).toLocaleString();
        if (pRes) pRes.textContent = `+${res.growth_pct || 0}%`;
        if (desc) {
          const fmtN = (v) => window.MoneyTrackI18n ? window.MoneyTrackI18n.formatNumber(v) : Number(v || 0).toLocaleString();
          desc.textContent = window.MoneyTrackI18n
            ? window.MoneyTrackI18n.t('calc.sip_summary', 'Depositing {deposit}/mo for {years} years builds {total} at {rate}% p.a.', {
                deposit: curr + fmtN(res.monthly_deposit || 0),
                years: fmtN(years),
                total: curr + fmtN(res.future_value || 0),
                rate: fmtN(rate)
              })
            : `Depositing ${curr}${(res.monthly_deposit || 0).toLocaleString()} monthly for ${years} years (total ${curr}${(res.total_deposited || 0).toLocaleString()}) builds ${curr}${(res.future_value || 0).toLocaleString()} at ${rate}% p.a.`;
        }
        if (ovPreview) {
          ovPreview.textContent = `${curr}${(res.future_value || 0).toLocaleString()} from ${curr}${deposit.toLocaleString()}/mo`;
        }

        this.renderSavingsGrowthChart(res);
      }).catch(e => console.warn('Savings growth calculation error:', e));
    },

    resetSavingsGrowth: function() {
      const dEl = document.getElementById('calc-sip-deposit');
      const rEl = document.getElementById('calc-sip-rate');
      const yEl = document.getElementById('calc-sip-years');
      if (dEl) dEl.value = 5000;
      if (rEl) rEl.value = 12;
      if (yEl) yEl.value = 10;
      this.calculateSavingsGrowth();
    },

    renderSavingsGrowthChart: function(res) {
      const ctx = document.getElementById('calc-sip-chart');
      const app = getApp();
      if (!ctx || typeof Chart === 'undefined' || !app) return;

      if (app.state.calcCharts && app.state.calcCharts.sip) {
        app.state.calcCharts.sip.destroy();
        app.state.calcCharts.sip = null;
      }

      const chartTheme = typeof app.getChartTheme === 'function' ? app.getChartTheme() : {
        isDark: document.documentElement.classList.contains('dark'),
        textColor: document.documentElement.classList.contains('dark') ? '#94a3b8' : '#64748b',
        gridColor: document.documentElement.classList.contains('dark') ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)',
        tooltip: {}
      };
      const isDark = chartTheme.isDark;
      const textColor = chartTheme.textColor;
      const gridColor = chartTheme.gridColor;
      const curr = getCurrency();

      const schedule = res.yearly_schedule || [];
      const labels = schedule.map(s => `Yr ${s.year}`);
      const deposits = schedule.map(s => s.total_deposited ?? s.deposited);
      const values = schedule.map(s => s.future_value);

      app.state.calcCharts.sip = new Chart(ctx, {
        type: 'line',
        data: {
          labels: labels.length ? labels : ['Yr 1'],
          datasets: [
            {
              label: window.MoneyTrackI18n ? window.MoneyTrackI18n.t('tools.total_deposited', 'Total Deposited') : 'Total Deposited',
              data: deposits.length ? deposits : [res.total_deposited || 0],
              borderColor: '#64748b',
              borderDash: [4, 4],
              pointRadius: 2,
              borderWidth: 2,
              fill: false
            },
            {
              label: window.MoneyTrackI18n ? window.MoneyTrackI18n.t('tools.projected_wealth', 'Projected Wealth') : 'Projected Wealth',
              data: values.length ? values : [res.future_value || 0],
              borderColor: '#16a34a',
              backgroundColor: isDark ? 'rgba(34, 197, 94, 0.14)' : 'rgba(22, 163, 74, 0.08)',
              pointRadius: 3,
              pointHoverRadius: 5,
              borderWidth: 2.5,
              fill: true,
              tension: 0.25
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 280 },
          plugins: {
            legend: {
              position: 'bottom',
              labels: { boxWidth: 10, padding: 10, color: textColor, font: { size: 11 } }
            },
            tooltip: {
              ...chartTheme.tooltip,
              callbacks: {
                label: item => ` ${item.dataset.label}: ${curr}${item.parsed.y.toLocaleString()}`
              }
            }
          },
          scales: {
            x: { ticks: { color: textColor, font: { size: 10 } }, grid: { display: false } },
            y: {
              ticks: {
                color: textColor,
                font: { size: 10 },
                callback: v => curr + (v >= 100000 ? (v / 100000).toFixed(1) + 'L' : v.toLocaleString())
              },
              grid: { color: gridColor }
            }
          }
        }
      });
    },

    // 4. Inflation & Future Cost Calculator
    calculateInflation: function() {
      const cEl = document.getElementById('calc-inf-cost');
      const rEl = document.getElementById('calc-inf-rate');
      const yEl = document.getElementById('calc-inf-years');
      if (!cEl || !rEl || !yEl) return;

      const cost = Math.max(0, parseFloat(cEl.value) || 0);
      const rate = Math.max(0, parseFloat(rEl.value) || 0);
      const years = Math.max(0, parseFloat(yEl.value) || 0);
      const curr = getCurrency();

      fetch('/api/calculators/inflation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cost, rate, years })
      }).then(r => r.json()).then(res => {
        this.state.lastInfData = res;

        const fRes = document.getElementById('res-inf-future');
        const cDisp = document.getElementById('res-inf-current-display');
        const iRes = document.getElementById('res-inf-increase');
        const iPct = document.getElementById('res-inf-increase-pct');
        const lBadge = document.getElementById('res-inf-loss-badge');
        const retText = document.getElementById('res-inf-retention-text');
        const retBar = document.getElementById('res-inf-retained-bar');
        const lostBar = document.getElementById('res-inf-lost-bar');
        const retVal = document.getElementById('res-inf-retained-val');
        const lostVal = document.getElementById('res-inf-lost-val');
        const desc = document.getElementById('res-inf-desc');
        const ovPreview = document.getElementById('overview-inf-preview');

        const futureCost = res.future_cost || 0;
        const currentCost = res.current_cost || cost;
        const priceInc = res.price_increase || Math.max(0, futureCost - currentCost);
        const lossPct = res.purchasing_power_loss_pct || 0;
        const retainedPct = Math.max(0, (100 - lossPct)).toFixed(1);
        const incPct = currentCost > 0 ? ((priceInc / currentCost) * 100).toFixed(1) : '0.0';

        if (fRes) fRes.textContent = window.MoneyTrackI18n ? window.MoneyTrackI18n.formatNumber(futureCost) : futureCost.toLocaleString();
        if (cDisp) cDisp.textContent = window.MoneyTrackI18n ? window.MoneyTrackI18n.formatNumber(currentCost) : currentCost.toLocaleString();
        if (iRes) iRes.textContent = window.MoneyTrackI18n ? window.MoneyTrackI18n.formatNumber(priceInc) : priceInc.toLocaleString();
        if (iPct) iPct.textContent = `(+${incPct}%)`;
        if (lBadge) lBadge.textContent = `-${lossPct}%`;
        if (retText) retText.textContent = `${retainedPct}% retained`;
        if (retBar) retBar.style.width = `${retainedPct}%`;
        if (lostBar) lostBar.style.width = `${lossPct}%`;
        if (retVal) retVal.textContent = `${retainedPct}%`;
        if (lostVal) lostVal.textContent = `${lossPct}%`;
        if (desc) {
          desc.textContent = `An item costing ${curr}${currentCost.toLocaleString()} today will require ${curr}${futureCost.toLocaleString()} in ${years} years at ${rate}% annual inflation.`;
        }
        if (ovPreview) {
          ovPreview.textContent = `${curr}${currentCost.toLocaleString()} → ${curr}${futureCost.toLocaleString()} in ${years}y`;
        }
      }).catch(e => console.warn('Inflation calculation error:', e));
    },

    resetInflation: function() {
      const cEl = document.getElementById('calc-inf-cost');
      const rEl = document.getElementById('calc-inf-rate');
      const yEl = document.getElementById('calc-inf-years');
      if (cEl) cEl.value = 50000;
      if (rEl) rEl.value = 6.0;
      if (yEl) yEl.value = 10;
      this.calculateInflation();
    },

    // 5. My Plans (Local Saved Scenarios)
    _getPlansKey: function() {
      return `${STORAGE_PREFIX}${getProfileId()}`;
    },

    _loadPlansFromStorage: function() {
      try {
        const raw = localStorage.getItem(this._getPlansKey());
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch (e) {
        return [];
      }
    },

    _savePlansToStorage: function(plans) {
      try {
        localStorage.setItem(this._getPlansKey(), JSON.stringify(plans));
      } catch (e) {
        console.warn('Could not save plan locally:', e);
      }
    },

    saveCurrentPlan: function(type) {
      const curr = getCurrency();
      const app = getApp();
      let plan = null;

      if (type === 'emi') {
        const p = parseFloat(document.getElementById('calc-emi-principal')?.value) || 0;
        const r = parseFloat(document.getElementById('calc-emi-rate')?.value) || 0;
        const m = parseInt(document.getElementById('calc-emi-months')?.value, 10) || 1;
        const res = (app && app.state.lastEmiData) || {};
        plan = {
          id: `plan_${Date.now()}`,
          type: 'emi',
          category: 'Loan EMI',
          title: `Loan of ${curr}${p.toLocaleString()}`,
          inputsSummary: `${r}% p.a. · ${m} months`,
          resultLabel: 'Monthly EMI',
          resultValue: `${curr}${Number(res.monthly_emi || 0).toLocaleString()}/mo`,
          params: [p, r, m],
          createdAt: new Date().toLocaleDateString()
        };
      } else if (type === 'sip') {
        const d = parseFloat(document.getElementById('calc-sip-deposit')?.value) || 0;
        const r = parseFloat(document.getElementById('calc-sip-rate')?.value) || 0;
        const y = parseFloat(document.getElementById('calc-sip-years')?.value) || 0;
        const res = (app && app.state.lastSipData) || {};
        plan = {
          id: `plan_${Date.now()}`,
          type: 'sip',
          category: 'Monthly Savings (SIP)',
          title: `${curr}${d.toLocaleString()}/mo Plan`,
          inputsSummary: `${r}% p.a. · ${y} years`,
          resultLabel: 'Projected Wealth',
          resultValue: `${curr}${Number(res.future_value || 0).toLocaleString()}`,
          params: [d, r, y],
          createdAt: new Date().toLocaleDateString()
        };
      } else if (type === 'ci') {
        const p = parseFloat(document.getElementById('calc-ci-principal')?.value) || 0;
        const r = parseFloat(document.getElementById('calc-ci-rate')?.value) || 0;
        const y = parseFloat(document.getElementById('calc-ci-years')?.value) || 0;
        const f = parseInt(document.getElementById('calc-ci-freq')?.value, 10) || 1;
        const res = (app && app.state.lastCiData) || {};
        plan = {
          id: `plan_${Date.now()}`,
          type: 'ci',
          category: 'Compound Interest',
          title: `Deposit of ${curr}${p.toLocaleString()}`,
          inputsSummary: `${r}% p.a. · ${y} years`,
          resultLabel: 'Maturity Value',
          resultValue: `${curr}${Number(res.future_value || 0).toLocaleString()}`,
          params: [p, r, y, f],
          createdAt: new Date().toLocaleDateString()
        };
      } else if (type === 'inflation') {
        const c = parseFloat(document.getElementById('calc-inf-cost')?.value) || 0;
        const r = parseFloat(document.getElementById('calc-inf-rate')?.value) || 0;
        const y = parseFloat(document.getElementById('calc-inf-years')?.value) || 0;
        const res = this.state.lastInfData || {};
        plan = {
          id: `plan_${Date.now()}`,
          type: 'inflation',
          category: 'Inflation Impact',
          title: `Future Cost of ${curr}${c.toLocaleString()}`,
          inputsSummary: `${r}% inflation · ${y} years`,
          resultLabel: 'Future Cost',
          resultValue: `${curr}${Number(res.future_cost || 0).toLocaleString()}`,
          params: [c, r, y],
          createdAt: new Date().toLocaleDateString()
        };
      }

      if (!plan) return;
      const plans = this._loadPlansFromStorage();
      plans.unshift(plan);
      this._savePlansToStorage(plans.slice(0, 20));
      this.renderSavedPlans();

      if (app && typeof app.showToast === 'function') {
        app.showToast('Plan Saved', `${plan.category} added to My Plans.`, 'success', 2500);
      }
    },

    loadPlan: function(planId) {
      const plans = this._loadPlansFromStorage();
      const plan = plans.find(p => p.id === planId);
      if (!plan || !Array.isArray(plan.params)) return;

      this.setCalcPreset(plan.type, plan.params[0], plan.params[1], plan.params[2], plan.params[3]);
      this.openTool(plan.type);
    },

    deletePlan: function(planId) {
      const plans = this._loadPlansFromStorage().filter(p => p.id !== planId);
      this._savePlansToStorage(plans);
      this.renderSavedPlans();
    },

    clearSavedPlans: function() {
      this._savePlansToStorage([]);
      this.renderSavedPlans();
    },

    renderSavedPlans: function() {
      const plans = this._loadPlansFromStorage();
      const listEl = document.getElementById('tools-saved-plans-list');
      const clearBtn = document.getElementById('tools-clear-plans-btn');
      const navBadge = document.getElementById('tools-nav-plans-badge');
      const ovCount = document.getElementById('tools-overview-plans-count');

      if (navBadge) {
        navBadge.textContent = plans.length;
        navBadge.classList.toggle('hidden', plans.length === 0);
      }
      if (ovCount) ovCount.textContent = plans.length;
      if (clearBtn) clearBtn.classList.toggle('hidden', plans.length === 0);

      if (!listEl) return;

      if (plans.length === 0) {
        listEl.innerHTML = `
          <div class="col-span-full p-8 rounded-2xl border border-dashed border-gray-200 dark:border-slate-800 text-center space-y-3">
            <p class="text-sm font-semibold text-slate-700 dark:text-slate-300">No saved plans yet</p>
            <p class="text-xs text-slate-400 max-w-md mx-auto">Run any calculation and click <strong>Save Plan</strong> to keep it here for quick side-by-side comparison.</p>
            <div class="flex flex-wrap justify-center gap-2 pt-1">
              <button type="button" onclick="MoneyTrackCalculators.openTool('emi')" class="px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold transition">Try Loan Calculator</button>
              <button type="button" onclick="MoneyTrackCalculators.openTool('sip')" class="px-3.5 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs font-semibold transition">Try Monthly Savings</button>
            </div>
          </div>
        `;
        return;
      }

      let html = '';
      plans.forEach(p => {
        html += `
          <div class="p-4 rounded-xl bg-gray-50/70 dark:bg-slate-900/50 border border-gray-200/80 dark:border-slate-800/80 flex flex-col justify-between gap-3">
            <div class="flex items-start justify-between gap-2">
              <div>
                <span class="text-[10px] font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">${escapeText(p.category)}</span>
                <h4 class="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">${escapeText(p.title)}</h4>
                <p class="text-xs text-slate-500 dark:text-slate-400">${escapeText(p.inputsSummary)}</p>
              </div>
              <span class="text-[10px] text-slate-400 shrink-0">${escapeText(p.createdAt)}</span>
            </div>

            <div class="pt-2.5 border-t border-gray-200/60 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <span class="text-[10px] text-slate-400 block">${escapeText(p.resultLabel)}</span>
                <span class="text-sm font-bold text-slate-900 dark:text-white tabular-nums">${escapeText(p.resultValue)}</span>
              </div>
              <div class="flex items-center gap-1.5">
                <button type="button" onclick="MoneyTrackCalculators.loadPlan('${escapeText(p.id)}')" class="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-gray-200 dark:border-slate-800 hover:border-brand-500 text-xs font-semibold text-slate-700 dark:text-slate-200 transition">
                  Open
                </button>
                <button type="button" onclick="MoneyTrackCalculators.deletePlan('${escapeText(p.id)}')" class="p-1.5 rounded-lg text-slate-400 hover:text-accent-rose hover:bg-gray-100 dark:hover:bg-slate-800 transition" title="Delete plan">
                  <svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                </button>
              </div>
            </div>
          </div>
        `;
      });
      listEl.innerHTML = html;
    },

    onThemeChanged: function(app) {
      if (app && app.state) {
        if (app.state.lastEmiData) this.renderEmiChart(app.state.lastEmiData);
        if (app.state.lastCiData) this.renderCiChart(app.state.lastCiData);
        if (app.state.lastSipData) this.renderSavingsGrowthChart(app.state.lastSipData);
      }
    }
  };

  global.MoneyTrackCalculators = MoneyTrackCalculators;
})(window);
