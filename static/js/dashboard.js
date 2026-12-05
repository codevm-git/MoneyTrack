/**
 * MoneyTrack Modular Dashboard Controller
 * Renders all Dashboard UI components cleanly with zero external dependencies.
 */
(function(global) {
  'use strict';

  const ACCOUNT_TYPE_ICONS = {
    savings: '<svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><path d="M3 21h18M3 10h18M5 10v11M19 10v11M9 10v11M15 10v11M12 3l9 5H3l9-5z"/></svg>',
    current: '<svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8M15 18h-5M10 6h8v4h-8V6z"/></svg>',
    cash: '<svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/></svg>',
    credit_card: '<svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>',
    wallet: '<svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><path d="M20 7h-7m-4 0H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zM16 13h.01"/></svg>',
    investment: '<svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>'
  };

  function formatMoney(currency, value, decimals = 0) {
    const num = Number(value || 0);
    return `${currency}${num.toLocaleString('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    })}`;
  }

  const MoneyTrackDashboard = {
    charts: {
      cashflow: null,
      spending: null
    },

    render: function(app, data) {
      if (!data) return;
      const selectedAid = String(data.selected_account_id || app.state.selectedDashboardAccountId || 'ALL');
      const summaries = data.account_summaries || [];
      const activeAcc = selectedAid === 'ALL'
        ? null
        : summaries.find(a => String(a.id) === selectedAid) || null;

      this.renderAccountSwitcher(app, data, selectedAid, activeAcc);
      this.renderKpiCards(app, data, activeAcc, selectedAid);
      this.renderCashflowChart(app, data);
      this.renderSpendingDonut(app, data);
      this.renderHealthScore(app, data);
      this.renderBudgets(app, data);
      this.renderRecentTransactions(app, data, selectedAid, activeAcc);
      this.renderGoalsSnapshot(app, data);
      this.renderAlertsAndNotifications(app, data);
    },

    renderAccountSwitcher: function(app, data, selectedAid, activeAcc) {
      const currency = (app.state.user && app.state.user.currency) || '₹';
      const summaries = data.account_summaries || [];

      // Portfolio Net Worth Chip
      const netWorthEl = document.getElementById('dash-portfolio-networth');
      if (netWorthEl && data.portfolio_summary) {
        const nw = Number(data.portfolio_summary.net_worth || 0);
        netWorthEl.textContent = `${nw < 0 ? '-' : ''}${formatMoney(currency, Math.abs(nw))}`;
        netWorthEl.className = `font-bold tabular-nums ${nw < 0 ? 'text-accent-rose' : 'text-slate-900 dark:text-white'}`;
      }

      // Account Selector Pills (All Accounts + Individual Accounts)
      const pillsContainer = document.getElementById('dash-account-selector-pills');
      if (pillsContainer) {
        const isAllSelected = selectedAid === 'ALL';
        const allBtnClass = isAllSelected
          ? 'bg-brand-600 text-white shadow-sm border border-brand-600'
          : 'bg-white dark:bg-slate-950 border border-gray-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-brand-500/60';

        let pillsHtml = `
          <button type="button" onclick="MoneyTrackApp.selectDashboardAccount('ALL')" class="px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition flex items-center space-x-1.5 ${allBtnClass}">
            <span>All Accounts</span>
          </button>
        `;

        summaries.forEach(acc => {
          const isSelected = String(acc.id) === selectedAid;
          const activeClass = isSelected
            ? 'bg-brand-600 text-white shadow-sm border border-brand-600'
            : 'bg-white dark:bg-slate-950 border border-gray-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-brand-500/60';
          const primaryTag = acc.is_primary
            ? `<span class="px-1.5 py-0.5 text-[9px] rounded font-bold ${isSelected ? 'bg-white/20 text-white' : 'bg-brand-50 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400'}">PRIMARY</span>`
            : '';
          pillsHtml += `
            <button type="button" onclick="MoneyTrackApp.selectDashboardAccount('${acc.id}')" class="px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition flex items-center space-x-1.5 ${activeClass}">
              <span>${app.escapeHtml(acc.name)}</span>
              ${primaryTag}
            </button>
          `;
        });
        pillsContainer.innerHTML = pillsHtml;
      }

      // Compact Account Mini-Cards Strip
      const summaryGrid = document.getElementById('dash-accounts-summary-grid');
      if (summaryGrid) {
        if (summaries.length === 0) {
          summaryGrid.innerHTML = `
            <div class="col-span-full p-4 rounded-2xl border border-dashed border-gray-200 dark:border-slate-800 text-center text-xs text-slate-400">
              No accounts yet. Create one in Money &amp; Transactions to get started.
            </div>
          `;
        } else {
          let cardsHtml = '';
          summaries.forEach(acc => {
            const isSelected = String(acc.id) === selectedAid;
            const icon = ACCOUNT_TYPE_ICONS[acc.account_type] || ACCOUNT_TYPE_ICONS.savings;
            const isCredit = acc.account_type === 'credit_card';
            const bal = Number(acc.current_balance || 0);
            const balLabel = isCredit
              ? (bal > 0 ? 'Outstanding due' : 'Paid in full')
              : (bal < 0 ? 'Overdrawn' : 'Available');
            const balColor = isCredit
              ? (bal > 0 ? 'text-accent-rose' : 'text-brand-600 dark:text-brand-400')
              : (bal < 0 ? 'text-accent-rose' : 'text-slate-900 dark:text-white');
            const borderClass = isSelected
              ? 'ring-1 ring-brand-500 border-brand-500 bg-brand-50/30 dark:bg-brand-950/20'
              : 'border-gray-200/90 dark:border-slate-800/90 bg-white dark:bg-slate-950 hover:border-gray-300 dark:hover:border-slate-700';

            const tagBadge = acc.is_primary
              ? '<span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">PRIMARY</span>'
              : (acc.is_savings_wallet
                ? '<span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">GOAL</span>'
                : '');

            cardsHtml += `
              <div onclick="MoneyTrackApp.selectDashboardAccount('${acc.id}')" class="dash-card dash-card-interactive p-3.5 rounded-2xl border ${borderClass} cursor-pointer shadow-sm flex flex-col justify-between gap-2.5">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center space-x-2.5 min-w-0">
                    <span class="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-white" style="background-color: ${app.escapeHtml(acc.color || '#3b82f6')}">${icon}</span>
                    <div class="min-w-0">
                      <div class="text-xs font-semibold text-slate-900 dark:text-white truncate">${app.escapeHtml(acc.name)}</div>
                      <div class="text-[10px] text-slate-400 truncate">${app.escapeHtml(acc.type_label)}</div>
                    </div>
                  </div>
                  <div class="flex items-center space-x-1.5 shrink-0">
                    ${tagBadge}
                    ${isSelected ? '<span class="w-2 h-2 rounded-full bg-brand-500"></span>' : ''}
                  </div>
                </div>
                <div class="flex items-baseline justify-between pt-1 border-t border-gray-100 dark:border-slate-800/70">
                  <span class="text-sm font-bold ${balColor} tabular-nums">${bal < 0 && !isCredit ? '-' : ''}${formatMoney(currency, Math.abs(bal), 2)}</span>
                  <span class="text-[10px] text-slate-400 font-medium">${balLabel}</span>
                </div>
              </div>
            `;
          });
          summaryGrid.innerHTML = cardsHtml;
        }
      }

      // Active Account Context Header
      const activeBadge = document.getElementById('dash-active-account-badge');
      const subtitleEl = document.getElementById('dash-account-subtitle');
      if (activeBadge) {
        if (selectedAid === 'ALL') {
          activeBadge.textContent = 'All Accounts';
        } else if (activeAcc) {
          activeBadge.textContent = `${activeAcc.name}${activeAcc.is_primary ? ' (Primary)' : ''}`;
        }
      }
      if (subtitleEl) {
        if (selectedAid === 'ALL') {
          subtitleEl.textContent = `Consolidated financial cockpit across ${summaries.length} accounts & wallets.`;
        } else if (activeAcc) {
          subtitleEl.textContent = `Scoped to ${activeAcc.name} · Health score ${activeAcc.health_score}/100 · ${activeAcc.transaction_count} transactions`;
        }
      }
    },

    renderKpiCards: function(app, data, activeAcc, selectedAid) {
      const totals = data.totals || {};
      const incomeValEl = document.getElementById('dash-income-val');
      const expenseValEl = document.getElementById('dash-expense-val');
      const savingsValEl = document.getElementById('dash-savings-val');
      const balanceValEl = document.getElementById('dash-balance-val');
      const savRateEl = document.getElementById('dash-savings-rate');

      const netBalance = totals.total_balance !== undefined ? totals.total_balance : (totals.balance || 0);
      if (incomeValEl) incomeValEl.textContent = Number(totals.income || 0).toLocaleString('en-IN');
      if (expenseValEl) expenseValEl.textContent = Number(totals.expenses || 0).toLocaleString('en-IN');
      if (savingsValEl) savingsValEl.textContent = Number(totals.savings || 0).toLocaleString('en-IN');
      if (balanceValEl) balanceValEl.textContent = Number(netBalance || 0).toLocaleString('en-IN');
      if (savRateEl && totals.savings_rate !== undefined) {
        savRateEl.textContent = totals.savings_rate;
      }

      const isCredit = activeAcc && activeAcc.account_type === 'credit_card';
      const balLabel = document.getElementById('dash-balance-label');
      const balSubtext = document.getElementById('dash-balance-subtext');
      const balPill = document.getElementById('dash-balance-pill');
      if (balLabel) {
        balLabel.textContent = isCredit ? 'Outstanding Due' : (selectedAid === 'ALL' ? 'Liquid Cash Total' : 'Current Balance');
      }
      if (balSubtext) {
        balSubtext.textContent = isCredit
          ? (netBalance > 0 ? 'Card balance due' : 'Paid in full')
          : (netBalance < 0 ? 'Account overdrawn' : 'Available balance');
      }
      if (balPill) {
        balPill.textContent = isCredit ? 'Liability' : (selectedAid === 'ALL' ? 'Portfolio' : 'Available');
        balPill.className = isCredit
          ? 'px-2 py-0.5 rounded-md text-[10px] font-semibold bg-accent-rose/10 text-accent-rose'
          : 'px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300';
      }

      const incSub = document.getElementById('dash-income-subtext');
      const expSub = document.getElementById('dash-expense-subtext');
      if (incSub) incSub.textContent = selectedAid === 'ALL' ? 'All account inflows' : 'Account inflows';
      if (expSub) expSub.textContent = selectedAid === 'ALL' ? 'All account outflows' : 'Account outflows';

      // Optional MoM trend badges if current/previous month activity exists
      const mom = data.mom_delta || {};
      const momCurr = data.mom_current || {};
      const incTrendEl = document.getElementById('dash-income-trend-pill');
      const expTrendEl = document.getElementById('dash-expense-trend-pill');

      if (incTrendEl) {
        if (momCurr.transaction_count > 0 && mom.income_pct !== undefined && mom.income_pct !== 0) {
          const pos = mom.income_pct > 0;
          incTrendEl.textContent = `${pos ? '+' : ''}${mom.income_pct}% MoM`;
          incTrendEl.className = `px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 tabular-nums ${pos ? 'bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'}`;
          incTrendEl.classList.remove('hidden');
        } else {
          incTrendEl.classList.add('hidden');
        }
      }

      if (expTrendEl) {
        if (momCurr.transaction_count > 0 && mom.expenses_pct !== undefined && mom.expenses_pct !== 0) {
          const up = mom.expenses_pct > 0;
          expTrendEl.textContent = `${up ? '+' : ''}${mom.expenses_pct}% MoM`;
          expTrendEl.className = `px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 tabular-nums ${up ? 'bg-accent-rose/10 text-accent-rose' : 'bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300'}`;
          expTrendEl.classList.remove('hidden');
        } else {
          expTrendEl.classList.add('hidden');
        }
      }
    },

    renderCashflowChart: function(app, data) {
      const canvas = document.getElementById('dash-cashflow-chart');
      const emptyEl = document.getElementById('dash-cashflow-empty');
      if (!canvas || typeof Chart === 'undefined') return;

      if (this.charts.cashflow) {
        this.charts.cashflow.destroy();
        this.charts.cashflow = null;
      }

      const trend = data.cashflow_trend || [];
      const hasActivity = trend.some(m => (m.income || 0) > 0 || (m.expenses || 0) > 0);
      if (!hasActivity) {
        if (emptyEl) emptyEl.classList.remove('hidden');
        return;
      }
      if (emptyEl) emptyEl.classList.add('hidden');

      const currency = (app.state.user && app.state.user.currency) || '₹';
      const isDark = app.state.theme === 'dark';
      const gridColor = isDark ? 'rgba(51, 65, 85, 0.25)' : 'rgba(226, 232, 240, 0.8)';
      const textColor = isDark ? '#94a3b8' : '#64748b';

      this.charts.cashflow = new Chart(canvas, {
        type: 'bar',
        data: {
          labels: trend.map(m => m.label),
          datasets: [
            {
              type: 'line',
              label: 'Net Savings',
              data: trend.map(m => m.savings || 0),
              borderColor: '#3b82f6',
              backgroundColor: 'rgba(59, 130, 246, 0.1)',
              borderWidth: 2,
              pointRadius: 3,
              pointHoverRadius: 5,
              pointBackgroundColor: '#3b82f6',
              tension: 0.35,
              order: 0
            },
            {
              label: 'Income',
              data: trend.map(m => m.income || 0),
              backgroundColor: isDark ? 'rgba(34, 197, 94, 0.85)' : 'rgba(22, 163, 74, 0.85)',
              borderRadius: 6,
              barPercentage: 0.65,
              categoryPercentage: 0.7,
              order: 1
            },
            {
              label: 'Expenses',
              data: trend.map(m => m.expenses || 0),
              backgroundColor: isDark ? 'rgba(244, 63, 94, 0.75)' : 'rgba(244, 63, 94, 0.8)',
              borderRadius: 6,
              barPercentage: 0.65,
              categoryPercentage: 0.7,
              order: 2
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 320 },
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: isDark ? '#0f172a' : '#ffffff',
              titleColor: isDark ? '#f8fafc' : '#0f172a',
              bodyColor: isDark ? '#cbd5e1' : '#334155',
              borderColor: isDark ? '#1e293b' : '#e2e8f0',
              borderWidth: 1,
              padding: 10,
              callbacks: {
                label: function(ctx) {
                  return ` ${ctx.dataset.label}: ${formatMoney(currency, ctx.raw)}`;
                }
              }
            }
          },
          scales: {
            x: {
              grid: { display: false },
              border: { display: false },
              ticks: { color: textColor, font: { size: 11 } }
            },
            y: {
              beginAtZero: true,
              border: { display: false },
              grid: { color: gridColor, drawTicks: false },
              ticks: {
                color: textColor,
                font: { size: 11 },
                padding: 8,
                callback: function(v) {
                  if (v >= 100000) return `${currency}${(v / 100000).toFixed(1)}L`;
                  if (v >= 1000) return `${currency}${(v / 1000).toFixed(0)}k`;
                  return `${currency}${v}`;
                }
              }
            }
          }
        }
      });
    },

    renderSpendingDonut: function(app, data) {
      const currency = (app.state.user && app.state.user.currency) || '₹';
      const canvas = document.getElementById('dash-spending-chart');
      const legendContainer = document.getElementById('dashboard-spending-legend');
      const topCatLbl = document.getElementById('donut-top-category-lbl');
      const centerTotalEl = document.getElementById('donut-center-total');
      const insightEl = document.getElementById('dashboard-spending-insight-text');

      const catSpendings = data.category_spending || [];
      const totalSpent = catSpendings.reduce((sum, c) => sum + (c.spent || 0), 0);

      if (centerTotalEl) {
        centerTotalEl.textContent = formatMoney(currency, totalSpent);
      }

      if (insightEl) {
        insightEl.textContent = data.spending_insight || 'Analyzing actual monthly spending trends...';
      }

      if (this.charts.spending) {
        this.charts.spending.destroy();
        this.charts.spending = null;
      }

      const isDark = app.state.theme === 'dark';
      if (canvas && typeof Chart !== 'undefined') {
        const hasData = catSpendings.length > 0 && totalSpent > 0;
        const labels = hasData ? catSpendings.map(c => c.name) : ['No Expenses'];
        const values = hasData ? catSpendings.map(c => c.spent) : [1];
        const colors = hasData
          ? catSpendings.map(c => c.color || '#3b82f6')
          : [isDark ? '#1e293b' : '#e2e8f0'];

        this.charts.spending = new Chart(canvas, {
          type: 'doughnut',
          data: {
            labels: labels,
            datasets: [{
              data: values,
              backgroundColor: colors,
              borderWidth: 2,
              borderColor: isDark ? '#020617' : '#ffffff',
              hoverOffset: hasData ? 4 : 0
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '73%',
            animation: { duration: 320 },
            plugins: {
              legend: { display: false },
              tooltip: {
                enabled: hasData,
                backgroundColor: isDark ? '#0f172a' : '#ffffff',
                titleColor: isDark ? '#f8fafc' : '#0f172a',
                bodyColor: isDark ? '#cbd5e1' : '#334155',
                borderColor: isDark ? '#1e293b' : '#e2e8f0',
                borderWidth: 1,
                callbacks: {
                  label: function(item) {
                    const pct = catSpendings[item.dataIndex]?.percentage || 0;
                    return ` ${item.label}: ${formatMoney(currency, item.raw)} (${Math.round(pct)}%)`;
                  }
                }
              }
            }
          }
        });
      }

      if (legendContainer) {
        if (catSpendings.length === 0) {
          legendContainer.innerHTML = '<div class="text-xs text-slate-400 py-4 text-center">No expenses recorded for this selection yet.</div>';
          if (topCatLbl) topCatLbl.textContent = 'None (0%)';
        } else {
          const topCat = catSpendings[0];
          if (topCatLbl) {
            topCatLbl.textContent = `${topCat.name} (${Math.round(topCat.percentage)}%)`;
          }
          let html = '';
          catSpendings.forEach(cat => {
            const pct = Math.max(0, Math.min(100, Math.round(cat.percentage)));
            html += `
              <div class="space-y-1">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center space-x-2 min-w-0">
                    <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${app.escapeHtml(cat.color || '#3b82f6')}"></span>
                    <span class="text-slate-700 dark:text-slate-200 font-medium truncate">${app.escapeHtml(cat.name)}</span>
                  </div>
                  <div class="flex items-center space-x-2 shrink-0 tabular-nums">
                    <span class="text-[11px] text-slate-400">${pct}%</span>
                    <span class="font-semibold text-slate-900 dark:text-white">${formatMoney(currency, cat.spent)}</span>
                  </div>
                </div>
                <div class="w-full h-1 rounded-full bg-gray-100 dark:bg-slate-800 overflow-hidden">
                  <div class="h-full rounded-full" style="width: ${pct}%; background-color: ${app.escapeHtml(cat.color || '#3b82f6')};"></div>
                </div>
              </div>
            `;
          });
          legendContainer.innerHTML = html;
        }
      }
    },

    renderHealthScore: function(app, data) {
      const health = data.health || {};
      const scoreNum = document.getElementById('health-score-num');
      if (scoreNum) scoreNum.textContent = health.score ?? 0;

      const scoreBar = document.getElementById('health-score-bar');
      if (scoreBar) {
        scoreBar.style.width = `${health.score || 0}%`;
        scoreBar.className = `${health.bar_color || 'bg-brand-500'} h-full rounded-full transition-all duration-700`;
      }

      const badge = document.getElementById('health-status-badge');
      if (badge) {
        badge.textContent = health.status || 'Getting Started';
        badge.className = `px-2.5 py-1 rounded-full text-xs font-bold ${health.badge_class || 'bg-gray-100 text-slate-600'}`;
      }

      const savRate = document.getElementById('health-sav-rate');
      const savBar = document.getElementById('health-sav-bar');
      const budCtrl = document.getElementById('health-bud-ctrl');
      const budBar = document.getElementById('health-bud-bar');
      const emgRes = document.getElementById('health-emg-res');
      const emgBar = document.getElementById('health-emg-bar');

      if (savRate) savRate.textContent = health.savings_rate || '0%';
      if (savBar) savBar.style.width = `${health.savings_bar_pct || 0}%`;
      if (budCtrl) budCtrl.textContent = health.budget_control || '0%';
      if (budBar) budBar.style.width = `${health.budget_bar_pct || 0}%`;
      if (emgRes) emgRes.textContent = health.emergency_reserve || '0.0 Months';
      if (emgBar) emgBar.style.width = `${health.emergency_bar_pct || 0}%`;
    },

    renderBudgets: function(app, data) {
      const currency = (app.state.user && app.state.user.currency) || '₹';
      const budgetContainer = document.getElementById('budget-items-list');
      if (!budgetContainer) return;

      const budgets = data.budgets || [];
      if (budgets.length === 0) {
        budgetContainer.innerHTML = `
          <div class="p-6 rounded-xl border border-dashed border-gray-200 dark:border-slate-800 text-center space-y-2">
            <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">No category budgets configured yet</p>
            <p class="text-[11px] text-slate-400">Set monthly spending caps to track progress and receive early warnings.</p>
            <button type="button" onclick="MoneyTrackApp.openBudgetManagerModal()" class="mt-1 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold transition">
              + Create Budget Limit
            </button>
          </div>
        `;
        return;
      }

      let html = '';
      budgets.forEach(b => {
        const rem = b.remaining !== undefined ? b.remaining : Math.max(0, b.limit - b.spent);
        const barWidth = Math.min(100, Math.max(0, b.pct || 0));
        html += `
          <div class="p-3.5 rounded-xl bg-gray-50/70 dark:bg-slate-900/50 border border-gray-200/60 dark:border-slate-800/70 space-y-2 text-xs">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center space-x-2 min-w-0">
                <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${app.escapeHtml(b.color || '#22c55e')}"></span>
                <span class="font-semibold text-slate-800 dark:text-slate-200 truncate">${app.escapeHtml(b.name)}</span>
              </div>
              <div class="flex items-center space-x-2 shrink-0 tabular-nums">
                <span class="text-slate-500 dark:text-slate-400">${formatMoney(currency, b.spent)} <span class="text-slate-400">/ ${formatMoney(currency, b.limit)}</span></span>
                <span class="px-2 py-0.5 rounded-md text-[10px] font-bold ${b.badge_color}">${app.escapeHtml(b.status)}</span>
              </div>
            </div>
            <div class="w-full bg-gray-200/80 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
              <div class="${b.bar_color} h-full rounded-full transition-all duration-500" style="width: ${barWidth}%"></div>
            </div>
            <div class="flex justify-between text-[11px] text-slate-400 tabular-nums">
              <span>Remaining: <strong class="${rem > 0 ? 'text-brand-600 dark:text-brand-400' : 'text-accent-rose'}">${formatMoney(currency, rem)}</strong></span>
              <span>${b.pct}% used</span>
            </div>
          </div>
        `;
      });
      budgetContainer.innerHTML = html;
    },

    renderRecentTransactions: function(app, data, selectedAid, activeAcc) {
      const currency = (app.state.user && app.state.user.currency) || '₹';
      const listEl = document.getElementById('dash-recent-transactions-list');
      const subEl = document.getElementById('dash-recent-tx-subtitle');
      if (!listEl) return;

      if (subEl) {
        subEl.textContent = selectedAid === 'ALL'
          ? 'Latest ledger entries across all accounts'
          : (activeAcc ? `Latest ledger entries for ${activeAcc.name}` : 'Latest ledger entries');
      }

      const txs = data.recent_transactions || [];
      if (txs.length === 0) {
        listEl.innerHTML = `
          <div class="py-8 text-center space-y-2">
            <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">No transactions recorded for this view</p>
            <p class="text-[11px] text-slate-400">Log an income, expense, or transfer to see recent activity here.</p>
            <button type="button" onclick="MoneyTrackApp.openAddTransactionModal('expense')" class="mt-2 px-3.5 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold transition">
              + Add Transaction
            </button>
          </div>
        `;
        return;
      }

      let html = '';
      txs.forEach(tx => {
        const isIncome = tx.type === 'income';
        const isTransfer = tx.type === 'transfer';
        const sign = isIncome ? '+' : (isTransfer ? '' : '-');
        const amtColor = isIncome
          ? 'text-brand-600 dark:text-brand-400'
          : (isTransfer ? 'text-accent-blue' : 'text-slate-900 dark:text-white');
        const dotColor = tx.category_color || (isIncome ? '#22c55e' : (isTransfer ? '#3b82f6' : '#f43f5e'));
        const badgeLabel = isTransfer ? 'Transfer' : (tx.category || 'Other');

        html += `
          <div class="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 group">
            <div class="flex items-center space-x-3 min-w-0">
              <div class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border border-gray-100 dark:border-slate-800 bg-gray-50 dark:bg-slate-900">
                <span class="w-2.5 h-2.5 rounded-full" style="background-color: ${app.escapeHtml(dotColor)}"></span>
              </div>
              <div class="min-w-0">
                <div class="text-xs font-semibold text-slate-900 dark:text-white truncate">${app.escapeHtml(tx.description)}</div>
                <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400 mt-0.5">
                  <span>${app.escapeHtml(badgeLabel)}</span>
                  <span>·</span>
                  <span>${app.escapeHtml(tx.date)}</span>
                  ${tx.account_name ? `<span>·</span><span class="truncate max-w-[140px]">${app.escapeHtml(tx.account_name)}</span>` : ''}
                </div>
              </div>
            </div>

            <div class="flex items-center space-x-2 shrink-0">
              <span class="text-xs sm:text-sm font-bold ${amtColor} tabular-nums">${sign}${formatMoney(currency, tx.amount)}</span>
              <button type="button" onclick="MoneyTrackApp.openEditTransactionModal('${tx.id}')" title="Edit transaction" class="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-gray-100 dark:hover:bg-slate-800 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition">
                <svg class="w-3.5 h-3.5 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
              </button>
            </div>
          </div>
        `;
      });
      listEl.innerHTML = html;
    },

    renderGoalsSnapshot: function(app, data) {
      const currency = (app.state.user && app.state.user.currency) || '₹';
      const container = document.getElementById('dash-goals-snapshot');
      if (!container) return;

      const goals = (data.goals || app.state.goals || []).filter(g => g.status !== 'archived').slice(0, 3);
      if (goals.length === 0) {
        container.innerHTML = `
          <div class="p-4 rounded-xl border border-dashed border-gray-200 dark:border-slate-800 text-center space-y-1.5">
            <p class="text-xs font-medium text-slate-500 dark:text-slate-400">No savings goals yet</p>
            <button type="button" onclick="MoneyTrackApp.navigateTo('goals')" class="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline">
              + Create Your First Goal
            </button>
          </div>
        `;
        return;
      }

      let html = '';
      goals.forEach(g => {
        const current = Number(g.currentAmount || 0);
        const target = Math.max(1, Number(g.targetAmount || 1));
        const pct = Math.min(100, Math.round((current / target) * 100));
        html += `
          <div class="p-3 rounded-xl bg-gray-50/70 dark:bg-slate-900/50 border border-gray-200/60 dark:border-slate-800/70 space-y-2 text-xs">
            <div class="flex items-center justify-between gap-2">
              <span class="font-semibold text-slate-800 dark:text-slate-200 truncate">${app.escapeHtml(g.name)}</span>
              <div class="flex items-center space-x-2 shrink-0">
                <span class="text-[11px] font-bold text-brand-600 dark:text-brand-400 tabular-nums">${pct}%</span>
                <button type="button" onclick="MoneyTrackApp.openAddGoalMoneyModal('${g.id}')" class="px-2 py-0.5 rounded-md bg-brand-50 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 text-[10px] font-semibold hover:bg-brand-100 dark:hover:bg-brand-900/60 transition">
                  + Add
                </button>
              </div>
            </div>
            <div class="w-full h-1.5 rounded-full bg-gray-200/80 dark:bg-slate-800 overflow-hidden">
              <div class="h-full rounded-full bg-brand-500 transition-all duration-500" style="width: ${pct}%"></div>
            </div>
            <div class="flex justify-between text-[10px] text-slate-400 tabular-nums">
              <span>${formatMoney(currency, current)} saved</span>
              <span>Target: ${formatMoney(currency, target)}</span>
            </div>
          </div>
        `;
      });
      container.innerHTML = html;
    },

    renderAlertsAndNotifications: function(app, data) {
      const visibleAlerts = (data.alerts || []).filter(a => !app.state.dismissedAlertIds.has(a.id));

      // Dashboard Alerts List
      const alertsContainer = document.getElementById('dashboard-alerts-list');
      if (alertsContainer) {
        if (visibleAlerts.length === 0) {
          alertsContainer.innerHTML = `
            <div class="p-3.5 rounded-xl border border-brand-200/80 dark:border-brand-900/40 bg-brand-50/60 dark:bg-brand-900/20 text-brand-600 dark:text-brand-400 text-xs flex items-center space-x-3">
              <svg class="w-4 h-4 shrink-0 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
              <span class="font-medium text-slate-700 dark:text-slate-300">All accounts and budgets are in healthy standing.</span>
            </div>
          `;
        } else {
          let alertsHtml = '';
          visibleAlerts.forEach(a => {
            const isDanger = a.type === 'danger';
            const isWarning = a.type === 'warning';
            const bg = isDanger
              ? 'bg-accent-rose/10 border-accent-rose/20 text-accent-rose'
              : (isWarning
                ? 'bg-accent-amber/10 border-accent-amber/20 text-accent-amber'
                : 'bg-brand-50/70 dark:bg-brand-900/25 border-brand-200/80 dark:border-brand-900/40 text-brand-600 dark:text-brand-400');

            alertsHtml += `
              <div class="p-3 rounded-xl border ${bg} text-xs flex items-start justify-between space-x-3">
                <div class="flex items-start space-x-2.5 min-w-0">
                  <svg class="w-4 h-4 shrink-0 stroke-current fill-none stroke-2 mt-0.5" viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                  <div class="min-w-0">
                    <div class="font-bold text-slate-900 dark:text-white">${app.escapeHtml(a.title)}</div>
                    <div class="text-slate-700 dark:text-slate-300 mt-0.5 leading-relaxed">${app.escapeHtml(a.message)}</div>
                  </div>
                </div>
                <button type="button" onclick="MoneyTrackApp.dismissAlert('${app.escapeHtml(a.id)}')" class="text-slate-400 hover:text-slate-600 p-0.5 shrink-0" title="Dismiss">&times;</button>
              </div>
            `;
          });
          alertsContainer.innerHTML = alertsHtml;
        }
      }

      // Notifications Modal List
      const notifContainer = document.getElementById('notifications-modal-list');
      const notifCountBadge = document.getElementById('notif-tab-alerts-count');
      if (notifContainer) {
        if (notifCountBadge) {
          notifCountBadge.textContent = visibleAlerts.filter(a => a.type !== 'success').length;
        }
        if (visibleAlerts.length === 0) {
          notifContainer.innerHTML = `
            <div class="p-5 rounded-xl border border-gray-100 dark:border-slate-800 text-center space-y-1.5">
              <svg class="w-8 h-8 mx-auto stroke-current fill-none stroke-2 text-brand-500" viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
              <p class="font-bold text-xs text-slate-800 dark:text-white">Zero Active Risk Alerts</p>
              <p class="text-[11px] text-slate-400">Your accounts, budgets, and bills are all on schedule.</p>
            </div>
          `;
        } else {
          let notifHtml = '';
          visibleAlerts.forEach(a => {
            const isDanger = a.type === 'danger';
            const isWarning = a.type === 'warning';
            const cardBorder = isDanger
              ? 'border-accent-rose/30 bg-accent-rose/5'
              : (isWarning ? 'border-accent-amber/30 bg-accent-amber/5' : 'border-brand-500/20 bg-brand-50/5');
            const badgeClass = isDanger
              ? 'bg-accent-rose text-white'
              : (isWarning ? 'bg-accent-amber text-white' : 'bg-brand-600 text-white');
            notifHtml += `
              <div class="p-3.5 rounded-xl border ${cardBorder} space-y-1.5 flex items-start justify-between">
                <div class="space-y-1 flex-1 pr-2">
                  <div class="flex items-center justify-between">
                    <span class="font-bold text-xs text-slate-900 dark:text-white">${app.escapeHtml(a.title)}</span>
                    <span class="text-[9px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full ${badgeClass}">${app.escapeHtml(a.type)}</span>
                  </div>
                  <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${app.escapeHtml(a.message)}</p>
                </div>
                <button type="button" onclick="MoneyTrackApp.dismissAlert('${app.escapeHtml(a.id)}')" class="text-slate-400 hover:text-slate-600 text-sm font-bold p-1" title="Dismiss Alert">&times;</button>
              </div>
            `;
          });
          notifContainer.innerHTML = notifHtml;
        }
      }

      // Header Bell Badge
      const bellBadge = document.getElementById('alert-badge-count');
      if (bellBadge) {
        const warningCount = (data.alerts || []).filter(
          a => a.type !== 'success' && !app.state.dismissedAlertIds.has(a.id)
        ).length;
        bellBadge.textContent = warningCount;
        if (warningCount > 0) {
          bellBadge.classList.remove('hidden');
          bellBadge.style.display = 'flex';
        } else {
          bellBadge.classList.add('hidden');
          bellBadge.style.display = 'none';
        }
      }
    },

    onThemeChanged: function(app) {
      if (app && app.state && app.state.activeDashboardData) {
        this.renderCashflowChart(app, app.state.activeDashboardData);
        this.renderSpendingDonut(app, app.state.activeDashboardData);
      }
    }
  };

  global.MoneyTrackDashboard = MoneyTrackDashboard;
})(window);
