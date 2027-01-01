/* =====================================================================
   MoneyTrack — Money Calendar Module (Redesigned UI + Real SQLite API)
   100% offline vanilla JS · Indian Rupee formatting · Undo toast support
   ===================================================================== */

const MoneyTrackCalendar = {
  _app: null,
  _keyboardBound: false,
  _abortController: null,
  _requestSeq: 0,

  ICONS: {
    income: '<svg viewBox="0 0 24 24"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="6 11 12 5 18 11"/></svg>',
    expense: '<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="6 13 12 19 18 13"/></svg>',
    transfer: '<svg viewBox="0 0 24 24"><path d="M7 16V4M7 4L3 8M7 4l4 4M17 8v12m0 0l4-4m-4 4l-4-4"/></svg>',
    planned: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>',
    calendarEmpty: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    check: '<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>'
  },

  _getApp: function(app) {
    if (app) this._app = app;
    return this._app || window.MoneyTrackApp;
  },

  _t: function(key, fallback, vars) {
    return window.MoneyTrackI18n ? window.MoneyTrackI18n.t(key, fallback, vars) : fallback;
  },

  _escape: function(str) {
    const app = this._getApp();
    if (app && typeof app.escapeHtml === 'function') return app.escapeHtml(str);
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  },

  _currency: function() {
    const app = this._getApp();
    return (app && app.state && app.state.calendarState && app.state.calendarState.data && app.state.calendarState.data.currency)
      || (app && app.state && app.state.user && app.state.user.currency)
      || '₹';
  },

  _formatAmount: function(num, curr) {
    const c = curr || this._currency();
    const val = Math.round(Math.abs(Number(num) || 0));
    if (window.MoneyTrackI18n && typeof window.MoneyTrackI18n.formatNumber === 'function') {
      return c + window.MoneyTrackI18n.formatNumber(val, { maximumFractionDigits: 0 });
    }
    return c + val.toLocaleString('en-IN', { maximumFractionDigits: 0 });
  },

  _formatSignedAmount: function(num, curr) {
    const val = Number(num) || 0;
    const abs = this._formatAmount(val, curr);
    if (val > 0) return '+' + abs;
    if (val < 0) return '−' + abs;
    return abs;
  },

  _formatCompact: function(num, curr) {
    const c = curr || this._currency();
    const abs = Math.abs(Number(num) || 0);
    if (abs >= 10000000) return c + +(abs / 10000000).toFixed(1) + 'Cr';
    if (abs >= 100000) return c + +(abs / 100000).toFixed(1) + 'L';
    if (abs >= 1000) return c + +(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1) + 'k';
    return c + Math.round(abs);
  },

  _toISO: function(year, month1Based, day) {
    return `${year}-${String(month1Based).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  },

  _parseISO: function(iso) {
    const parts = String(iso || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return new Date();
    return new Date(parts[0], parts[1] - 1, parts[2]);
  },

  init: function(app) {
    const self = this._getApp(app);
    const today = new Date();
    self.state.calendarState.year = today.getFullYear();
    self.state.calendarState.month = today.getMonth() + 1;
    self.state.calendarState.selectedDate = this._toISO(today.getFullYear(), today.getMonth() + 1, today.getDate());
    self.state.calendarState.accountId = self.state.calendarState.accountId || 'ALL';
    self.state.calendarState.txType = self.state.calendarState.txType || 'all';

    this._syncFilterControls(self);
    this._bindKeyboardShortcuts();
  },

  renderCurrent: function(app) {
    const self = this._getApp(app);
    const data = self && self.state.calendarState.data;
    if (!data) return;
    this.renderMonthHeader(data);
    this.renderGrid(self, data);
    if (self.state.calendarState.selectedDate) {
      this.renderSelectedDate(self, self.state.calendarState.selectedDate);
    }
  },

  _bindKeyboardShortcuts: function() {
    if (this._keyboardBound) return;
    this._keyboardBound = true;

    document.addEventListener('keydown', (e) => {
      const app = this._getApp();
      if (!app) return;

      const view = document.getElementById('view-calendar');
      const modal = document.getElementById('add-calendar-event-modal');
      const modalOpen = modal && !modal.classList.contains('hidden');

      if (e.key === 'Escape' && modalOpen) {
        app.closeModal('add-calendar-event-modal');
        return;
      }

      if (!view || view.classList.contains('hidden') || modalOpen) return;

      const activeTag = document.activeElement ? document.activeElement.tagName : '';
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag)) return;

      // Also skip if any other modal is currently open
      if (document.querySelector('.fixed.inset-0:not(.hidden)')) return;

      const key = e.key;
      if (key.toLowerCase() === 't' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        this.goToToday(app);
      } else if (key === 'ArrowLeft' && e.shiftKey) {
        e.preventDefault();
        this.navigateMonth(app, -1);
      } else if (key === 'ArrowRight' && e.shiftKey) {
        e.preventDefault();
        this.navigateMonth(app, 1);
      } else if (key === 'ArrowLeft') {
        e.preventDefault();
        const d = this._parseISO(app.state.calendarState.selectedDate);
        d.setDate(d.getDate() - 1);
        this.selectDate(app, this._toISO(d.getFullYear(), d.getMonth() + 1, d.getDate()), true);
      } else if (key === 'ArrowRight') {
        e.preventDefault();
        const d = this._parseISO(app.state.calendarState.selectedDate);
        d.setDate(d.getDate() + 1);
        this.selectDate(app, this._toISO(d.getFullYear(), d.getMonth() + 1, d.getDate()), true);
      }
    });
  },

  _syncFilterControls: function(app) {
    const s = app.state.calendarState;
    const accSelect = document.getElementById('calendar-account-filter');
    if (accSelect && s.accountId && accSelect.value !== String(s.accountId)) {
      if (Array.from(accSelect.options).some(o => o.value === String(s.accountId))) {
        accSelect.value = String(s.accountId);
      }
    }

    const typeSelect = document.getElementById('calendar-type-filter');
    const activeType = s.txType || 'all';
    if (typeSelect) typeSelect.value = activeType;

    document.querySelectorAll('#view-calendar .cal-seg-btn').forEach(btn => {
      const isActive = btn.getAttribute('data-cal-type') === activeType;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });
  },

  load: function(app) {
    const self = this._getApp(app);
    const s = self.state.calendarState;
    const seq = ++this._requestSeq;

    if (this._abortController) {
      this._abortController.abort();
    }
    this._abortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const fetchOpts = this._abortController ? { signal: this._abortController.signal } : {};

    this._syncFilterControls(self);

    const url = `/api/calendar/month?year=${encodeURIComponent(s.year)}&month=${encodeURIComponent(s.month)}&account_id=${encodeURIComponent(s.accountId || 'ALL')}&type=${encodeURIComponent(s.txType || 'all')}`;

    fetch(url, fetchOpts)
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(data => {
        if (seq !== this._requestSeq) return;
        s.data = data;
        this.renderMonthHeader(data);
        this.renderGrid(self, data);

        // Ensure selected date sits inside the viewed month (fallback to today or 1st)
        const now = new Date();
        const todayIso = this._toISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
        let targetDate = s.selectedDate;
        if (!targetDate || !targetDate.startsWith(data.month_year)) {
          targetDate = todayIso.startsWith(data.month_year) ? todayIso : `${data.month_year}-01`;
        }
        this.selectDate(self, targetDate, false);
      })
      .catch(err => {
        if (err && err.name === 'AbortError') return;
        console.error('Error loading calendar data:', err);
      });
  },

  renderMonthHeader: function(data) {
    const curr = data.currency || this._currency();
    const curMonthEl = document.getElementById('cal-current-month-display');
    const incEl = document.getElementById('cal-month-income');
    const expEl = document.getElementById('cal-month-expenses');
    const netEl = document.getElementById('cal-month-net');
    const cntEl = document.getElementById('cal-month-tx-count');
    const wordEl = document.getElementById('cal-month-tx-word');

    if (curMonthEl) {
      const mDate = new Date(Number(data.year), Number(data.month) - 1, 1);
      curMonthEl.textContent = window.MoneyTrackI18n
        ? window.MoneyTrackI18n.formatDate(mDate, { month: 'long', year: 'numeric' })
        : `${data.month_name} ${data.year}`;
    }

    const summary = data.month_summary || {};
    const inc = Number(summary.income || 0);
    const exp = Number(summary.expenses || 0);
    const net = Number(summary.net_cashflow || 0);
    const count = Number(summary.transaction_count || 0);

    if (incEl) incEl.textContent = inc > 0 ? `+${this._formatAmount(inc, curr)}` : this._formatAmount(0, curr);
    if (expEl) expEl.textContent = exp > 0 ? `−${this._formatAmount(exp, curr)}` : this._formatAmount(0, curr);
    if (netEl) {
      netEl.textContent = this._formatSignedAmount(net, curr);
      netEl.classList.toggle('is-income', net > 0);
      netEl.classList.toggle('is-expense', net < 0);
    }
    if (cntEl) cntEl.textContent = window.MoneyTrackI18n ? window.MoneyTrackI18n.formatNumber(count) : String(count);
    if (wordEl) {
      wordEl.textContent = window.MoneyTrackI18n
        ? window.MoneyTrackI18n.t(count === 1 ? 'cal.item_singular' : 'cal.item_plural', count === 1 ? 'item' : 'items')
        : (count === 1 ? 'item' : 'items');
    }
  },

  renderGrid: function(app, data) {
    const container = document.getElementById('calendar-grid-cells');
    if (!container) return;

    const curr = data.currency || this._currency();
    const now = new Date();
    const todayIso = this._toISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
    const selectedIso = app.state.calendarState.selectedDate;

    const startWeekday = Number(data.first_weekday || 0); // 0=Sun..6=Sat
    const daysInMonth = Number(data.total_days || 30);
    const prevMonthYear = data.month === 1 ? data.year - 1 : data.year;
    const prevMonth = data.month === 1 ? 12 : data.month - 1;
    const daysInPrev = new Date(prevMonthYear, prevMonth, 0).getDate();
    const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;

    const htmlParts = [];

    for (let i = 0; i < totalCells; i++) {
      let cellYear = data.year;
      let cellMonth = data.month;
      let dayNum;
      let isOutside = false;

      if (i < startWeekday) {
        isOutside = true;
        dayNum = daysInPrev - startWeekday + i + 1;
        cellMonth = prevMonth;
        cellYear = prevMonthYear;
      } else if (i >= startWeekday + daysInMonth) {
        isOutside = true;
        dayNum = i - (startWeekday + daysInMonth) + 1;
        cellMonth = data.month === 12 ? 1 : data.month + 1;
        cellYear = data.month === 12 ? data.year + 1 : data.year;
      } else {
        dayNum = i - startWeekday + 1;
      }

      const iso = this._toISO(cellYear, cellMonth, dayNum);
      const dayData = (!isOutside && data.days && data.days[iso]) ? data.days[iso] : null;
      const isToday = iso === todayIso;
      const isSelected = iso === selectedIso;

      const inc = dayData ? Number(dayData.income || 0) : 0;
      const exp = dayData ? Number(dayData.expenses || 0) : 0;
      const xfer = dayData ? Math.max(Number(dayData.incoming_transfers || 0), Number(dayData.outgoing_transfers || 0)) : 0;
      const plannedTotal = (dayData && Array.isArray(dayData.events))
        ? dayData.events.reduce((sum, ev) => sum + Number(ev.amount || 0), 0)
        : 0;
      const hasActivity = Boolean(inc > 0 || exp > 0 || xfer > 0 || plannedTotal > 0);

      const classes = ['cal-cell'];
      if (isOutside) classes.push('is-outside');
      if (isToday) classes.push('is-today');
      if (isSelected) classes.push('is-selected');
      if (hasActivity) classes.push('has-activity');

      const chips = [];
      const dots = [];
      if (inc > 0) {
        chips.push(`<span class="cal-chip cal-chip-income">+${this._escape(this._formatCompact(inc, curr))}</span>`);
        dots.push('<i class="cal-dot cal-dot-income"></i>');
      }
      if (exp > 0) {
        chips.push(`<span class="cal-chip cal-chip-expense">−${this._escape(this._formatCompact(exp, curr))}</span>`);
        dots.push('<i class="cal-dot cal-dot-expense"></i>');
      }
      if (xfer > 0) {
        chips.push(`<span class="cal-chip cal-chip-transfer">&rlarr; ${this._escape(this._formatCompact(xfer, curr))}</span>`);
        dots.push('<i class="cal-dot cal-dot-transfer"></i>');
      }
      if (plannedTotal > 0) {
        chips.push(`<span class="cal-chip cal-chip-planned">${this._escape(this._formatCompact(plannedTotal, curr))}</span>`);
        dots.push('<i class="cal-dot cal-dot-planned"></i>');
      }

      const visibleChips = chips.slice(0, 2);
      const extraCount = chips.length - visibleChips.length;
      if (extraCount > 0) {
        const moreTxt = window.MoneyTrackI18n
          ? window.MoneyTrackI18n.t('cal.more_count', '+{count} more', { count: window.MoneyTrackI18n.formatNumber(extraCount) })
          : `+${extraCount} more`;
        visibleChips.push(`<span class="cal-chip cal-chip-more">${this._escape(moreTxt)}</span>`);
      }

      const readableDate = window.MoneyTrackI18n
        ? window.MoneyTrackI18n.formatDate(this._parseISO(iso), { month: 'long', day: 'numeric', year: 'numeric' })
        : this._parseISO(iso).toLocaleDateString('en-IN', { month: 'long', day: 'numeric', year: 'numeric' });

      htmlParts.push(`
        <div class="${classes.join(' ')}" role="gridcell" tabindex="0"
             data-date="${iso}" data-outside="${isOutside}"
             aria-selected="${isSelected}" aria-label="${this._escape(readableDate)}"
             onclick="MoneyTrackCalendar.onCellClick('${iso}', ${isOutside})"
             onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();MoneyTrackCalendar.onCellClick('${iso}', ${isOutside});}">
          <div class="cal-cell-top">
            <span class="cal-day-num">${dayNum}</span>
            <button type="button" class="cal-cell-quick-add"
                    onclick="event.stopPropagation(); MoneyTrackCalendar.onQuickAddClick('${iso}', ${isOutside})"
                    title="Add planned item for ${this._escape(readableDate)}"
                    aria-label="Add planned item for ${this._escape(readableDate)}">
              ${this.ICONS.plus}
            </button>
          </div>
          <div class="cal-cell-chips">${visibleChips.join('')}</div>
          <div class="cal-cell-dots">${dots.slice(0, 4).join('')}</div>
        </div>
      `);
    }

    // Subtle reveal animation on refresh
    container.style.animation = 'none';
    void container.offsetHeight;
    container.style.animation = '';
    container.innerHTML = htmlParts.join('');
  },

  onCellClick: function(iso, isOutside) {
    const app = this._getApp();
    if (!app) return;
    this.selectDate(app, iso, Boolean(isOutside));
  },

  onQuickAddClick: function(iso, isOutside) {
    const app = this._getApp();
    if (!app) return;
    this.selectDate(app, iso, Boolean(isOutside));
    this.openModal(app, iso);
  },

  selectDate: function(app, dateStr, jumpMonthIfOutside) {
    const self = this._getApp(app);
    self.state.calendarState.selectedDate = dateStr;

    if (jumpMonthIfOutside) {
      const dt = this._parseISO(dateStr);
      const nextYear = dt.getFullYear();
      const nextMonth = dt.getMonth() + 1;
      if (nextYear !== self.state.calendarState.year || nextMonth !== self.state.calendarState.month) {
        self.state.calendarState.year = nextYear;
        self.state.calendarState.month = nextMonth;
        this.load(self);
        return;
      }
    }

    document.querySelectorAll('#calendar-grid-cells .cal-cell').forEach(cell => {
      const active = cell.getAttribute('data-date') === dateStr;
      cell.classList.toggle('is-selected', active);
      cell.setAttribute('aria-selected', String(active));
    });

    this.renderSelectedDate(self, dateStr);
  },

  renderSelectedDate: function(app, dateStr) {
    const data = app.state.calendarState.data;
    if (!data) return;

    const curr = data.currency || this._currency();
    const dayObj = (data.days && data.days[dateStr]) || {
      date: dateStr,
      income: 0,
      expenses: 0,
      incoming_transfers: 0,
      outgoing_transfers: 0,
      transaction_count: 0,
      transactions: [],
      events: []
    };

    const dt = this._parseISO(dateStr);
    const weekdayEl = document.getElementById('cal-selected-weekday');
    const titleEl = document.getElementById('cal-selected-date-title');
    const badgeEl = document.getElementById('cal-selected-count-badge');
    const incEl = document.getElementById('cal-selected-income');
    const expEl = document.getElementById('cal-selected-expenses');
    const netEl = document.getElementById('cal-selected-net');
    const transferRow = document.getElementById('cal-transfer-row');
    const inXferEl = document.getElementById('cal-selected-in-transfers');
    const outXferEl = document.getElementById('cal-selected-out-transfers');

    if (weekdayEl) weekdayEl.textContent = window.MoneyTrackI18n ? window.MoneyTrackI18n.formatDate(dt, { weekday: 'long' }) : dt.toLocaleDateString('en-IN', { weekday: 'long' });
    if (titleEl) titleEl.textContent = window.MoneyTrackI18n ? window.MoneyTrackI18n.formatDate(dt, { month: 'short', day: 'numeric', year: 'numeric' }) : dt.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' });

    const txs = Array.isArray(dayObj.transactions) ? dayObj.transactions : [];
    const events = Array.isArray(dayObj.events) ? dayObj.events : [];
    const totalItems = txs.length + events.length;
    if (badgeEl) {
      const cntFmt = window.MoneyTrackI18n ? window.MoneyTrackI18n.formatNumber(totalItems) : String(totalItems);
      const itemWord = window.MoneyTrackI18n
        ? window.MoneyTrackI18n.t(totalItems === 1 ? 'cal.item_singular' : 'cal.item_plural', totalItems === 1 ? 'item' : 'items')
        : (totalItems === 1 ? 'item' : 'items');
      badgeEl.textContent = `${cntFmt} ${itemWord}`;
    }

    const inc = Number(dayObj.income || 0);
    const exp = Number(dayObj.expenses || 0);
    const net = inc - exp;
    const inTrans = Number(dayObj.incoming_transfers || 0);
    const outTrans = Number(dayObj.outgoing_transfers || 0);

    if (incEl) incEl.textContent = inc > 0 ? `+${this._formatAmount(inc, curr)}` : this._formatAmount(0, curr);
    if (expEl) expEl.textContent = exp > 0 ? `−${this._formatAmount(exp, curr)}` : this._formatAmount(0, curr);
    if (netEl) {
      netEl.textContent = this._formatSignedAmount(net, curr);
      netEl.classList.toggle('is-income', net > 0);
      netEl.classList.toggle('is-expense', net < 0);
    }

    if (transferRow) {
      if (inTrans > 0 || outTrans > 0) {
        transferRow.classList.remove('hidden');
        if (inXferEl) inXferEl.textContent = this._formatAmount(inTrans, curr);
        if (outXferEl) outXferEl.textContent = this._formatAmount(outTrans, curr);
      } else {
        transferRow.classList.add('hidden');
      }
    }

    // Activity feed
    const txContainer = document.getElementById('cal-selected-tx-list');
    if (txContainer) {
      if (txs.length === 0) {
        txContainer.innerHTML = `
          <div class="cal-empty-state">
            <div class="cal-empty-icon">${this.ICONS.calendarEmpty}</div>
            <p class="cal-empty-title">Nothing logged on this day</p>
            <p class="cal-empty-desc">Use the button below to plan an upcoming bill or income.</p>
          </div>
        `;
      } else {
        txContainer.innerHTML = txs.map(t => {
          const iconType = t.type === 'income' ? 'income' : (t.type === 'transfer' ? 'transfer' : 'expense');
          const meta = t.type === 'transfer'
            ? `${this._escape(t.account_name)}${t.destination_account_name ? ' &rarr; ' + this._escape(t.destination_account_name) : ''}`
            : `${this._escape(t.category_name || (t.type === 'income' ? 'Income' : 'Expense'))} &middot; ${this._escape(t.account_name)}`;
          const amountStr = t.type === 'income'
            ? `+${this._formatAmount(t.amount, curr)}`
            : (t.type === 'expense' ? `−${this._formatAmount(t.amount, curr)}` : this._formatAmount(t.amount, curr));

          return `
            <div class="cal-feed-item">
              <div class="cal-feed-icon is-${iconType}">${this.ICONS[iconType]}</div>
              <div class="cal-feed-body">
                <div class="cal-feed-title">${this._escape(t.description)}</div>
                <div class="cal-feed-meta">${meta}</div>
              </div>
              <div class="cal-feed-right">
                <span class="cal-feed-amount is-${iconType}">${this._escape(amountStr)}</span>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    // Planned items feed (always visible so users can quick-add for the selected day)
    const evSection = document.getElementById('cal-selected-events-section');
    const evList = document.getElementById('cal-selected-events-list');
    if (evSection) evSection.classList.remove('hidden');
    if (evList) {
      if (events.length === 0) {
        evList.innerHTML = '<p class="cal-empty-compact">No planned items for this day.</p>';
      } else {
        evList.innerHTML = events.map(ev => {
          const isInc = ev.type === 'income';
          const sign = isInc ? '+' : '−';
          const kindLabel = isInc ? 'Money in' : 'Money out';
          const accLabel = ev.account_name ? ` &middot; ${this._escape(ev.account_name)}` : '';
          const safeId = this._escape(ev.id);
          const safeTitle = this._escape(ev.title);

          return `
            <div class="cal-feed-item is-planned">
              <div class="cal-feed-icon is-planned">${this.ICONS.planned}</div>
              <div class="cal-feed-body">
                <div class="cal-feed-title">${safeTitle}</div>
                <div class="cal-feed-meta">${kindLabel}${accLabel}</div>
              </div>
              <div class="cal-feed-right">
                <span class="cal-feed-amount is-planned">${sign}${this._escape(this._formatAmount(ev.amount, curr))}</span>
                <div class="cal-planned-actions">
                  <button type="button" class="cal-mini-action is-done"
                          onclick="MoneyTrackCalendar.completeEvent('${safeId}')"
                          title="Mark as done" aria-label="Mark ${safeTitle} as done">
                    ${this.ICONS.check}
                  </button>
                  <button type="button" class="cal-mini-action is-delete"
                          onclick="MoneyTrackCalendar.deleteEvent('${safeId}')"
                          title="Remove" aria-label="Remove ${safeTitle}">
                    ${this.ICONS.trash}
                  </button>
                </div>
              </div>
            </div>
          `;
        }).join('');
      }
    }
  },

  navigateMonth: function(app, delta) {
    const self = this._getApp(app);
    let y = self.state.calendarState.year;
    let m = self.state.calendarState.month + delta;
    if (m < 1) { m = 12; y -= 1; }
    else if (m > 12) { m = 1; y += 1; }
    self.state.calendarState.year = y;
    self.state.calendarState.month = m;
    this.load(self);
  },

  goToToday: function(app) {
    const self = this._getApp(app);
    const today = new Date();
    self.state.calendarState.year = today.getFullYear();
    self.state.calendarState.month = today.getMonth() + 1;
    self.state.calendarState.selectedDate = this._toISO(today.getFullYear(), today.getMonth() + 1, today.getDate());
    this.load(self);
  },

  onAccountChange: function(app, val) {
    const self = this._getApp(app);
    self.state.calendarState.accountId = val || 'ALL';
    this.load(self);
  },

  onTypeChange: function(app, val) {
    const self = this._getApp(app);
    const nextType = ['all', 'income', 'expense', 'transfer'].includes(val) ? val : 'all';
    self.state.calendarState.txType = nextType;
    this._syncFilterControls(self);
    this.load(self);
  },

  setModalType: function(type) {
    const normalized = type === 'income' ? 'income' : 'expense';
    const sel = document.getElementById('cal-form-type');
    if (sel) sel.value = normalized;
    document.querySelectorAll('#add-calendar-event-modal .cal-type-toggle-btn').forEach(btn => {
      btn.classList.toggle('is-active', btn.getAttribute('data-cal-modal-type') === normalized);
    });
  },

  openModal: function(app, dateIso) {
    const self = this._getApp(app);
    const form = document.getElementById('cal-event-form');
    if (form) form.reset();

    const errEl = document.getElementById('cal-form-error');
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }

    this.setModalType('expense');

    const dateInput = document.getElementById('cal-form-date');
    if (dateInput) {
      const now = new Date();
      dateInput.value = dateIso || self.state.calendarState.selectedDate || this._toISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
    }

    const accSelect = document.getElementById('cal-form-account');
    if (accSelect && self.state && Array.isArray(self.state.accounts)) {
      const curFilter = self.state.calendarState.accountId;
      if (curFilter && curFilter !== 'ALL' && self.state.accounts.some(a => String(a.id) === String(curFilter))) {
        accSelect.value = String(curFilter);
      } else {
        accSelect.value = '';
      }
    }

    self.openModal('add-calendar-event-modal');
    requestAnimationFrame(() => {
      const titleInput = document.getElementById('cal-form-title');
      if (titleInput) titleInput.focus();
    });
  },

  _findEventInCurrentMonth: function(eventId) {
    const app = this._getApp();
    const days = app && app.state && app.state.calendarState && app.state.calendarState.data && app.state.calendarState.data.days;
    if (!days) return null;
    for (const dateKey of Object.keys(days)) {
      const found = (days[dateKey].events || []).find(ev => String(ev.id) === String(eventId));
      if (found) return Object.assign({ date: dateKey }, found);
    }
    return null;
  },

  showToast: function(message, undoCallback) {
    const region = document.getElementById('cal-toast-region');
    if (!region) return;

    const toast = document.createElement('div');
    toast.className = 'mt-cal-toast';

    const textSpan = document.createElement('span');
    textSpan.textContent = message;
    toast.appendChild(textSpan);

    let removed = false;
    const removeToast = () => {
      if (removed) return;
      removed = true;
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 180ms ease';
      setTimeout(() => toast.remove(), 200);
    };

    if (typeof undoCallback === 'function') {
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'mt-cal-toast-undo';
      undoBtn.textContent = this._t('cal.undo', 'Undo');
      undoBtn.addEventListener('click', () => {
        removeToast();
        undoCallback();
      });
      toast.appendChild(undoBtn);
    }

    region.appendChild(toast);
    setTimeout(removeToast, undoCallback ? 5000 : 2800);
  },

  submitForm: function(app, e) {
    e.preventDefault();
    const self = this._getApp(app);
    const titleEl = document.getElementById('cal-form-title');
    const amountEl = document.getElementById('cal-form-amount');
    const typeEl = document.getElementById('cal-form-type');
    const dateEl = document.getElementById('cal-form-date');
    const accEl = document.getElementById('cal-form-account');
    const errEl = document.getElementById('cal-form-error');
    const submitBtn = document.getElementById('cal-form-submit-btn');

    const title = titleEl ? titleEl.value.trim() : '';
    const amount = amountEl ? parseFloat(amountEl.value) : NaN;
    const type = typeEl ? typeEl.value : 'expense';
    const date = dateEl ? dateEl.value : '';
    const account_id = (accEl && accEl.value) ? parseInt(accEl.value, 10) : null;

    if (!title || isNaN(amount) || amount <= 0 || !date) {
      if (errEl) {
        errEl.textContent = window.MoneyTrackI18n
          ? window.MoneyTrackI18n.t('cal.validation_err', 'Please enter a valid title, amount, and date.')
          : 'Please enter a valid title, amount, and date.';
        errEl.classList.remove('hidden');
      }
      return;
    }

    if (errEl) errEl.classList.add('hidden');
    if (submitBtn) submitBtn.disabled = true;

    fetch('/api/calendar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, amount, type, date, account_id })
    })
      .then(r => r.json().then(body => ({ ok: r.ok, body })))
      .then(({ ok, body }) => {
        if (submitBtn) submitBtn.disabled = false;
        if (ok && body && body.success) {
          const dt = this._parseISO(date);
          self.state.calendarState.year = dt.getFullYear();
          self.state.calendarState.month = dt.getMonth() + 1;
          self.state.calendarState.selectedDate = date;
          self.closeModal('add-calendar-event-modal');
          self.refreshAllData();
          const shortDate = window.MoneyTrackI18n
            ? window.MoneyTrackI18n.formatDate(dt, { month: 'short', day: 'numeric' })
            : dt.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
          const msg = window.MoneyTrackI18n
            ? window.MoneyTrackI18n.t('cal.saved_toast', 'Added "{title}" to {date}', { title, date: shortDate })
            : `Added "${title}" to ${shortDate}`;
          this.showToast(msg);
        } else {
          if (errEl) {
            errEl.textContent = (body && body.error) || this._t('cal.save_failed', 'Could not save planned item.');
            errEl.classList.remove('hidden');
          }
        }
      })
      .catch(() => {
        if (submitBtn) submitBtn.disabled = false;
        if (errEl) {
          errEl.textContent = this._t('cal.save_network_failed', 'Unable to save planned item right now.');
          errEl.classList.remove('hidden');
        }
      });
  },

  completeEvent: function(eventId) {
    const app = this._getApp();
    if (!app) return;
    const ev = this._findEventInCurrentMonth(eventId);
    const activeAcc = app.state.calendarState.accountId;
    const payload = {};
    if (activeAcc && activeAcc !== 'ALL' && !(ev && ev.account_id)) {
      payload.account_id = parseInt(activeAcc, 10);
    }

    fetch(`/api/calendar/${encodeURIComponent(eventId)}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(r => r.json().then(body => ({ ok: r.ok, body })))
      .then(({ ok, body }) => {
        if (ok && body && body.success) {
          const label = body.title || (ev ? ev.title : 'item');
          const txId = body.transaction_id;
          app.refreshAllData();
          this.showToast(this._t('cal.mark_done_toast', 'Marked "{title}" as done', { title: label }), () => {
            fetch(`/api/calendar/${encodeURIComponent(eventId)}/restore`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ transaction_id: txId })
            })
              .then(r => r.json())
              .then(res => {
                if (res && res.success) {
                  app.refreshAllData();
                } else {
                  this.showToast(this._t('cal.undo_failed', 'Could not undo right now.'));
                }
              })
              .catch(() => this.showToast(this._t('cal.undo_failed', 'Could not undo right now.')));
          });
        } else {
          this.showToast((body && body.error) || this._t('cal.mark_failed', 'Could not mark item as done.'));
        }
      })
      .catch(() => this.showToast(this._t('cal.mark_failed', 'Could not mark item as done.')));
  },

  deleteEvent: function(eventId) {
    const app = this._getApp();
    if (!app) return;
    const snapshot = this._findEventInCurrentMonth(eventId);

    fetch(`/api/calendar/${encodeURIComponent(eventId)}`, { method: 'DELETE' })
      .then(r => r.json())
      .then(res => {
        if (res && res.success !== false) {
          app.refreshAllData();
          const title = snapshot ? snapshot.title : 'item';
          this.showToast(this._t('cal.removed_toast', 'Removed "{title}"', { title }), snapshot ? () => {
            fetch('/api/calendar', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                title: snapshot.title,
                amount: snapshot.amount,
                type: snapshot.type,
                date: snapshot.date,
                frequency: snapshot.frequency || 'monthly',
                account_id: snapshot.account_id ? parseInt(snapshot.account_id, 10) : null
              })
            })
              .then(r => r.json())
              .then(restoreRes => {
                if (restoreRes && restoreRes.success) {
                  app.refreshAllData();
                }
              })
              .catch(() => this.showToast(this._t('cal.undo_failed', 'Could not undo right now.')));
          } : null);
        }
      })
      .catch(() => this.showToast(this._t('cal.remove_failed', 'Could not remove item right now.')));
  }
};

window.MoneyTrackCalendar = MoneyTrackCalendar;
