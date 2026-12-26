/**
 * MoneyTrack Analytics & Financial Trends Controller
 * Pure presentation layer driven entirely by /api/analytics/summary real SQLite records.
 */
(function(global) {
  'use strict';

  function formatMoney(currency, val) {
    const n = Number(val || 0);
    return `${currency}${Math.abs(n).toLocaleString('en-IN')}`;
  }

  const MoneyTrackAnalytics = {
    charts: {
      necOpt: null,
      expenseDist: null
    },

    init: function(app) {
      const monthSelect = document.getElementById('analytics-month-filter');
      if (monthSelect && monthSelect.options.length === 0) {
        const today = new Date();
        let cur = new Date(today.getFullYear(), today.getMonth(), 1);
        for (let i = 0; i < 12; i++) {
          const y = cur.getFullYear();
          const m = String(cur.getMonth() + 1).padStart(2, '0');
          const mKey = `${y}-${m}`;
          const lbl = cur.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
          const opt = document.createElement('option');
          opt.value = mKey;
          opt.textContent = `${lbl}${i === 0 ? ' (Current)' : ''}`;
          monthSelect.appendChild(opt);
          cur.setMonth(cur.getMonth() - 1);
        }
      }
    },

    onFilterChange: function(app) {
      const accEl = document.getElementById('analytics-account-filter');
      const monthEl = document.getElementById('analytics-month-filter');
      if (accEl) app.state.analyticsState.accountId = accEl.value || 'ALL';
      if (monthEl) app.state.analyticsState.monthYear = monthEl.value || null;
      this.load(app);
    },

    jumpToMonth: function(app, monthKey) {
      if (!monthKey) return;
      app.state.analyticsState.monthYear = monthKey;
      const monthEl = document.getElementById('analytics-month-filter');
      if (monthEl) monthEl.value = monthKey;
      this.load(app);
    },

    _setViewState: function(stateName) {
      const states = {
        loading: document.getElementById('analytics-loading-state'),
        error: document.getElementById('analytics-error-state'),
        empty: document.getElementById('analytics-empty-state'),
        content: document.getElementById('analytics-content')
      };
      Object.keys(states).forEach(k => {
        if (states[k]) {
          states[k].classList.toggle('hidden', k !== stateName);
        }
      });
    },

    load: function(app) {
      const s = app.state.analyticsState;
      const accEl = document.getElementById('analytics-account-filter');
      if (accEl && accEl.value) {
        s.accountId = accEl.value;
      }

      this._setViewState('loading');

      const params = new URLSearchParams();
      params.set('account_id', s.accountId || 'ALL');
      if (s.monthYear) {
        params.set('month_year', s.monthYear);
      }

      fetch(`/api/analytics/summary?${params.toString()}`)
        .then(res => {
          if (!res.ok) throw new Error('Failed to load analytics');
          return res.json();
        })
        .then(data => {
          if (!data || data.error) {
            throw new Error(data?.error || 'Invalid response');
          }

          s.data = data;
          s.monthYear = data.current_month;
          this._syncMonthDropdown(data);

          if (!data.has_period_activity) {
            this._renderEmptyState(app, data);
            this._setViewState('empty');
            return;
          }

          this._setViewState('content');
          this.renderAll(app, data);
        })
        .catch(() => {
          this._setViewState('error');
        });
    },

    _syncMonthDropdown: function(data) {
      const monthEl = document.getElementById('analytics-month-filter');
      if (!monthEl || !Array.isArray(data.month_options)) return;

      monthEl.innerHTML = '';
      data.month_options.forEach(opt => {
        const optionEl = document.createElement('option');
        optionEl.value = opt.value;
        const suffix = opt.is_current ? ' (Current)' : (opt.has_data ? '' : ' (No records)');
        optionEl.textContent = `${opt.label}${suffix}`;
        if (opt.value === data.current_month) {
          optionEl.selected = true;
        }
        monthEl.appendChild(optionEl);
      });
    },

    _renderEmptyState: function(app, data) {
      const subEl = document.getElementById('analytics-empty-subtitle');
      const jumpBtn = document.getElementById('analytics-jump-latest-btn');

      if (subEl) {
        subEl.textContent = `No income or expense transactions were found for ${data.current_month_label} or the prior 6 months. Add an expense to start seeing real trends.`;
      }

      if (jumpBtn) {
        if (data.latest_active_month && data.latest_active_month !== data.current_month) {
          jumpBtn.textContent = `View ${data.latest_active_month_label} Activity`;
          jumpBtn.onclick = () => this.jumpToMonth(app, data.latest_active_month);
          jumpBtn.classList.remove('hidden');
        } else {
          jumpBtn.classList.add('hidden');
        }
      }
    },

    renderAll: function(app, data) {
      this.renderKpis(app, data);
      this.renderNecOptSection(app, data);
      this.renderExpenseDistribution(app, data);
      this.renderWhatChanged(app, data);
    },

    renderKpis: function(app, data) {
      const cur = data.currency || '₹';
      const curr = data.current || {};
      const prev = data.previous || {};
      const delta = data.delta || {};
      const hasPrev = (prev.transaction_count || 0) > 0;

      const incEl = document.getElementById('analytics-kpi-income');
      const incDeltaEl = document.getElementById('analytics-kpi-income-delta');
      const expEl = document.getElementById('analytics-kpi-expenses');
      const expDeltaEl = document.getElementById('analytics-kpi-expense-delta');
      const netEl = document.getElementById('analytics-kpi-net');
      const netDeltaEl = document.getElementById('analytics-kpi-net-delta');
      const savRateEl = document.getElementById('analytics-kpi-savings-rate');
      const savEl = document.getElementById('analytics-kpi-savings');

      if (incEl) incEl.textContent = Number(curr.income || 0).toLocaleString('en-IN');
      if (incDeltaEl) {
        if (!hasPrev) {
          incDeltaEl.textContent = `No data in ${data.previous_month_label}`;
          incDeltaEl.className = 'text-[11px] text-slate-400 block';
        } else {
          const d = delta.income || 0;
          const pct = delta.income_pct || 0;
          incDeltaEl.textContent = `${d >= 0 ? '+' : '-'}${formatMoney(cur, d)} (${pct >= 0 ? '+' : ''}${pct}%) vs last month`;
          incDeltaEl.className = d >= 0 ? 'text-[11px] font-medium text-brand-600 dark:text-brand-400 block' : 'text-[11px] font-medium text-slate-500 block';
        }
      }

      if (expEl) expEl.textContent = Number(curr.expenses || 0).toLocaleString('en-IN');
      if (expDeltaEl) {
        if (!hasPrev) {
          expDeltaEl.textContent = `No data in ${data.previous_month_label}`;
          expDeltaEl.className = 'text-[11px] text-slate-400 block';
        } else {
          const d = delta.expenses || 0;
          const pct = delta.expenses_pct || 0;
          expDeltaEl.textContent = `${d >= 0 ? '+' : '-'}${formatMoney(cur, d)} (${pct >= 0 ? '+' : ''}${pct}%) vs last month`;
          expDeltaEl.className = d <= 0 ? 'text-[11px] font-medium text-brand-600 dark:text-brand-400 block' : 'text-[11px] font-medium text-accent-rose block';
        }
      }

      const net = Number(curr.net_cashflow || 0);
      if (netEl) {
        netEl.textContent = `${net < 0 ? '-' : ''}${Math.abs(net).toLocaleString('en-IN')}`;
      }
      if (netDeltaEl) {
        if ((curr.transaction_count || 0) === 0) {
          netDeltaEl.textContent = `No entries in ${data.current_month_label}`;
          netDeltaEl.className = 'text-[11px] text-slate-400 block';
        } else {
          netDeltaEl.textContent = net >= 0 ? 'Net surplus this month' : 'Net deficit this month';
          netDeltaEl.className = net >= 0 ? 'text-[11px] font-medium text-brand-600 dark:text-brand-400 block' : 'text-[11px] font-medium text-accent-rose block';
        }
      }

      if (savRateEl) savRateEl.textContent = `${curr.savings_rate || 0}%`;
      if (savEl) {
        savEl.textContent = `Saved: ${formatMoney(cur, curr.savings || 0)}`;
      }
    },

    renderNecOptSection: function(app, data) {
      const cur = data.currency || '₹';
      const r = data.ratio_50_30_20 || {};

      const periodEl = document.getElementById('analytics-50-30-20-period');
      const necEl = document.getElementById('analytics-needs-text');
      const optEl = document.getElementById('analytics-wants-text');
      const unclassCard = document.getElementById('analytics-unclassified-card');
      const unclassEl = document.getElementById('analytics-unclassified-text');

      if (periodEl) periodEl.textContent = data.current_month_label || '';
      if (necEl) necEl.textContent = `${r.necessary_pct || 0}% (${formatMoney(cur, r.necessary_rupees || 0)})`;
      if (optEl) optEl.textContent = `${r.optional_pct || 0}% (${formatMoney(cur, r.optional_rupees || 0)})`;

      if (unclassCard && unclassEl) {
        if (r.has_unclassified) {
          unclassCard.classList.remove('hidden');
          unclassEl.textContent = `${r.unclassified_pct || 0}% (${formatMoney(cur, r.unclassified_rupees || 0)})`;
        } else {
          unclassCard.classList.add('hidden');
        }
      }

      this.renderNecOptLineChart(app, data);
    },

    renderNecOptLineChart: function(app, data) {
      const canvas = document.getElementById('analytics-nec-opt-chart');
      const emptyEl = document.getElementById('analytics-nec-opt-empty');
      if (!canvas || typeof Chart === 'undefined') return;

      if (this.charts.necOpt) {
        this.charts.necOpt.destroy();
        this.charts.necOpt = null;
      }

      const trend = data.necessary_optional_trend || [];
      const hasAnyExpenses = trend.some(m => (m.total || 0) > 0);
      if (!hasAnyExpenses) {
        if (emptyEl) emptyEl.classList.remove('hidden');
        return;
      }
      if (emptyEl) emptyEl.classList.add('hidden');

      const cur = data.currency || '₹';
      const chartTheme = typeof app.getChartTheme === 'function' ? app.getChartTheme() : {
        isDark: document.documentElement.classList.contains('dark'),
        gridColor: document.documentElement.classList.contains('dark') ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)',
        textColor: document.documentElement.classList.contains('dark') ? '#94a3b8' : '#64748b',
        tooltip: {}
      };
      const isDark = chartTheme.isDark;
      const gridColor = chartTheme.gridColor;
      const textColor = chartTheme.textColor;
      const hasUnclassified = trend.some(m => (m.unclassified || 0) > 0);

      const datasets = [
        {
          label: 'Necessary',
          data: trend.map(m => m.necessary || 0),
          borderColor: '#16a34a',
          backgroundColor: isDark ? 'rgba(34, 197, 94, 0.12)' : 'rgba(22, 163, 74, 0.08)',
          fill: true,
          tension: 0.3,
          borderWidth: 2.5,
          pointRadius: 3.5,
          pointBackgroundColor: '#16a34a'
        },
        {
          label: 'Optional',
          data: trend.map(m => m.optional || 0),
          borderColor: '#f43f5e',
          backgroundColor: isDark ? 'rgba(244, 63, 94, 0.12)' : 'rgba(244, 63, 94, 0.08)',
          fill: true,
          tension: 0.3,
          borderWidth: 2.5,
          pointRadius: 3.5,
          pointBackgroundColor: '#f43f5e'
        }
      ];

      if (hasUnclassified) {
        datasets.push({
          label: 'Unclassified',
          data: trend.map(m => m.unclassified || 0),
          borderColor: '#94a3b8',
          borderDash: [5, 5],
          backgroundColor: 'transparent',
          fill: false,
          tension: 0.3,
          borderWidth: 2,
          pointRadius: 3
        });
      }

      this.charts.necOpt = new Chart(canvas, {
        type: 'line',
        data: {
          labels: trend.map(m => m.label),
          datasets: datasets
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 280 },
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              display: true,
              position: 'top',
              labels: { color: textColor, boxWidth: 10, padding: 14, font: { size: 11, weight: '600' } }
            },
            tooltip: {
              ...chartTheme.tooltip,
              callbacks: {
                label: function(item) {
                  return ` ${item.dataset.label}: ${formatMoney(cur, item.raw)}`;
                }
              }
            }
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: textColor, font: { size: 11 } }
            },
            y: {
              beginAtZero: true,
              grid: { color: gridColor },
              ticks: {
                color: textColor,
                font: { size: 11 },
                callback: function(v) {
                  if (v >= 1000) return `${cur}${(v / 1000).toFixed(0)}k`;
                  return `${cur}${v}`;
                }
              }
            }
          }
        }
      });
    },

    renderExpenseDistribution: function(app, data) {
      const cur = data.currency || '₹';
      const categories = (data.category_spending || []).filter(c => (c.spent || 0) > 0);
      const breakdownEl = document.getElementById('analytics-category-breakdown');
      const headingEl = document.getElementById('analytics-breakdown-heading');

      if (headingEl) {
        headingEl.textContent = `${data.current_month_label} Breakdown`;
      }

      if (breakdownEl) {
        if (categories.length === 0) {
          breakdownEl.innerHTML = `
            <div class="p-4 rounded-xl border border-dashed border-gray-200 dark:border-slate-800 text-center text-xs text-slate-400">
              No expenses recorded in ${app.escapeHtml(data.current_month_label)}.
            </div>
          `;
        } else {
          let html = '';
          categories.forEach(c => {
            html += `
              <div class="p-2.5 rounded-xl bg-gray-50/70 dark:bg-slate-900/50 border border-gray-200/70 dark:border-slate-800/70 flex items-center justify-between text-xs">
                <div class="flex items-center space-x-2 min-w-0">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${app.escapeHtml(c.color || '#3b82f6')};"></span>
                  <span class="font-semibold text-slate-800 dark:text-slate-200 truncate">${app.escapeHtml(c.name)}</span>
                </div>
                <div class="flex items-center space-x-2.5 shrink-0 tabular-nums">
                  <span class="text-[11px] text-slate-400">${c.percentage}%</span>
                  <span class="font-bold text-slate-900 dark:text-white">${formatMoney(cur, c.spent)}</span>
                </div>
              </div>
            `;
          });
          breakdownEl.innerHTML = html;
        }
      }

      this.renderExpenseDistLineChart(app, data);
    },

    renderExpenseDistLineChart: function(app, data) {
      const canvas = document.getElementById('analytics-expense-dist-chart');
      const emptyEl = document.getElementById('analytics-dist-empty');
      if (!canvas || typeof Chart === 'undefined') return;

      if (this.charts.expenseDist) {
        this.charts.expenseDist.destroy();
        this.charts.expenseDist = null;
      }

      const trends = data.category_trends || { labels: [], datasets: [] };
      const activeCats = (trends.datasets || []).filter(ds => (ds.total || 0) > 0);

      if (activeCats.length === 0) {
        if (emptyEl) emptyEl.classList.remove('hidden');
        return;
      }
      if (emptyEl) emptyEl.classList.add('hidden');

      const cur = data.currency || '₹';
      const chartTheme = typeof app.getChartTheme === 'function' ? app.getChartTheme() : {
        isDark: document.documentElement.classList.contains('dark'),
        gridColor: document.documentElement.classList.contains('dark') ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)',
        textColor: document.documentElement.classList.contains('dark') ? '#94a3b8' : '#64748b',
        tooltip: {}
      };
      const gridColor = chartTheme.gridColor;
      const textColor = chartTheme.textColor;

      const chartDatasets = activeCats.slice(0, 8).map(cat => ({
        label: cat.name,
        data: cat.amounts || [],
        borderColor: cat.color || '#3b82f6',
        backgroundColor: 'transparent',
        tension: 0.3,
        borderWidth: 2.2,
        pointRadius: 3,
        pointHoverRadius: 5,
        pointBackgroundColor: cat.color || '#3b82f6'
      }));

      this.charts.expenseDist = new Chart(canvas, {
        type: 'line',
        data: {
          labels: trends.labels || [],
          datasets: chartDatasets
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 280 },
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              display: true,
              position: 'top',
              labels: { color: textColor, boxWidth: 10, padding: 12, font: { size: 11, weight: '600' } }
            },
            tooltip: {
              ...chartTheme.tooltip,
              callbacks: {
                label: function(item) {
                  return ` ${item.dataset.label}: ${formatMoney(cur, item.raw)}`;
                }
              }
            }
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: textColor, font: { size: 11 } }
            },
            y: {
              beginAtZero: true,
              grid: { color: gridColor },
              ticks: {
                color: textColor,
                font: { size: 11 },
                callback: function(v) {
                  if (v >= 1000) return `${cur}${(v / 1000).toFixed(0)}k`;
                  return `${cur}${v}`;
                }
              }
            }
          }
        }
      });
    },

    renderWhatChanged: function(app, data) {
      const cur = data.currency || '₹';
      const wc = data.what_changed || {};
      const subEl = document.getElementById('analytics-mom-subtitle');
      const listEl = document.getElementById('analytics-what-changed-list');
      const tableWrap = document.getElementById('analytics-mom-table-wrap');
      const tableBody = document.getElementById('analytics-mom-table-body');
      const colPrev = document.getElementById('analytics-col-prev-month');
      const colCurr = document.getElementById('analytics-col-curr-month');

      if (subEl) {
        subEl.textContent = wc.comparison_message || `Comparing ${data.current_month_label} with ${data.previous_month_label}`;
      }
      if (colPrev) colPrev.textContent = data.previous_month_label || 'Last Month';
      if (colCurr) colCurr.textContent = data.current_month_label || 'This Month';

      if (listEl) {
        const insights = wc.insights || [];
        if (!wc.has_comparison_data || insights.length === 0) {
          listEl.innerHTML = `
            <div class="p-4 rounded-xl bg-gray-50/80 dark:bg-slate-900/60 border border-gray-200/70 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
              ${app.escapeHtml(wc.comparison_message || 'Not enough data in both months to compare spending changes yet.')}
            </div>
          `;
        } else {
          let html = '';
          insights.forEach(item => {
            const dotClass = item.severity === 'positive'
              ? 'bg-brand-500'
              : (item.severity === 'negative' || item.severity === 'warning' ? 'bg-accent-rose' : 'bg-accent-blue');
            html += `
              <div class="p-3.5 rounded-xl bg-gray-50/80 dark:bg-slate-900/60 border border-gray-200/70 dark:border-slate-800/80 flex items-center space-x-3 text-xs">
                <span class="w-2 h-2 rounded-full ${dotClass} shrink-0"></span>
                <span class="text-slate-800 dark:text-slate-200 font-medium leading-relaxed">${app.escapeHtml(item.text)}</span>
              </div>
            `;
          });
          listEl.innerHTML = html;
        }
      }

      if (tableWrap && tableBody) {
        const cats = (data.category_deltas || []).filter(c => (c.last_month || 0) > 0 || (c.this_month || 0) > 0);
        if (!wc.has_comparison_data || cats.length === 0) {
          tableWrap.classList.add('hidden');
          tableBody.innerHTML = '';
        } else {
          tableWrap.classList.remove('hidden');
          let rowsHtml = '';
          cats.forEach(c => {
            const dAmt = c.delta || 0;
            const dPct = c.delta_pct || 0;
            const isUp = dAmt > 0;
            const isDown = dAmt < 0;
            const deltaColor = isDown ? 'text-brand-600 dark:text-brand-400' : (isUp ? 'text-accent-rose' : 'text-slate-500');
            const badge = isDown
              ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">Lower</span>'
              : (isUp
                ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-accent-rose/10 text-accent-rose">Higher</span>'
                : '<span class="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-gray-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">Same</span>');
            const diffPrefix = dAmt > 0 ? '+' : (dAmt < 0 ? '-' : '');
            const pctStr = c.last_month > 0 ? ` (${dPct >= 0 ? '+' : ''}${dPct}%)` : '';

            rowsHtml += `
              <tr>
                <td class="py-2.5 flex items-center space-x-2">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${app.escapeHtml(c.color || '#3b82f6')};"></span>
                  <span class="font-semibold text-slate-900 dark:text-white">${app.escapeHtml(c.name)}</span>
                </td>
                <td class="py-2.5 text-slate-500 tabular-nums">${formatMoney(cur, c.last_month)}</td>
                <td class="py-2.5 text-slate-900 dark:text-white font-semibold tabular-nums">${formatMoney(cur, c.this_month)}</td>
                <td class="py-2.5 font-semibold ${deltaColor} tabular-nums">${diffPrefix}${formatMoney(cur, dAmt)}${pctStr}</td>
                <td class="py-2.5 text-right">${badge}</td>
              </tr>
            `;
          });
          tableBody.innerHTML = rowsHtml;
        }
      }
    },

    onThemeChanged: function(app) {
      if (app && app.state && app.state.currentTab === 'analytics' && app.state.analyticsState.data) {
        const d = app.state.analyticsState.data;
        if (d.has_period_activity) {
          this.renderNecOptLineChart(app, d);
          this.renderExpenseDistLineChart(app, d);
        }
      }
    }
  };

  global.MoneyTrackAnalytics = MoneyTrackAnalytics;
})(window);
