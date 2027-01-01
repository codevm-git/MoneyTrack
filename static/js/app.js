/**
 * MoneyTrack Application Configuration
 * Centralized version, stage, and application metadata
 */
const APP_CONFIG = {
  name: "MoneyTrack",
  version: "1.5.0",
  stage: "Stable"
};

/**
 * MoneyTrack Application Singleton
 * 100% Offline Single Page Application Engine connected to local Flask & SQLite backend.
 */
const MoneyTrackApp = {
  config: APP_CONFIG,
  currentUserProfileId: parseInt(localStorage.getItem('moneytrack_active_user_id') || '0', 10),
  usersList: [],
  selectedAuthUser: null,
  deleteCountdownTimer: null,
  deleteTargetUserId: null,
  pendingConfirmAction: null,
  ACCOUNT_COLOR_OPTIONS: ['#3B82F6', '#10B981', '#6366F1', '#F59E0B', '#8B5CF6', '#EF4444', '#64748B'],

  escapeHtml: function(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  },

  getGreeting: function() {
    const hour = new Date().getHours();
    const tr = (k, fb) => (window.MoneyTrackI18n ? window.MoneyTrackI18n.t(k, fb) : fb);
    if (hour < 12) {
      return tr('greeting.morning', 'Good morning');
    } else if (hour < 17) {
      return tr('greeting.afternoon', 'Good afternoon');
    } else if (hour < 19) {
      return tr('greeting.evening', 'Good evening');
    } else {
      return tr('greeting.night', 'Good night');
    }
  },

  getFormattedGreetingDate: function() {
    try {
      const loc = window.MoneyTrackI18n ? window.MoneyTrackI18n.getLocale() : 'en-IN';
      return new Intl.DateTimeFormat(loc, {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      }).format(new Date());
    } catch (_) {
      return new Date().toDateString();
    }
  },

  updateGreetingAndDate: function() {
    const userName = (this.state && this.state.user && this.state.user.name) ? this.state.user.name : 'User';
    const greetingText = `${this.getGreeting()}, ${userName}`;
    const dateText = this.getFormattedGreetingDate();

    ['user-greeting-heading', 'user-greeting-heading-mobile'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = greetingText;
    });
    ['user-greeting-date', 'user-greeting-date-mobile'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = dateText;
    });
  },

  startGreetingClock: function() {
    if (this._greetingClockTimer) return;
    this._greetingClockTimer = setInterval(() => {
      this.updateGreetingAndDate();
    }, 30000);
  },

  hideStartupLoader: function() {
    const loader = document.getElementById('startup-loader');
    if (loader && !loader.classList.contains('hidden')) {
      loader.classList.add('opacity-0', 'pointer-events-none');
      setTimeout(() => {
        loader.classList.add('hidden');
      }, 300);
    }
  },

  showInAppLoader: function() {
    const bar = document.getElementById('in-app-loader');
    if (bar) bar.classList.remove('hidden');
  },

  hideInAppLoader: function() {
    const bar = document.getElementById('in-app-loader');
    if (bar) {
      setTimeout(() => {
        bar.classList.add('hidden');
      }, 150);
    }
  },

  state: {
    theme: 'dark',
    user: { name: 'prajwal s', currency: '₹' },
    currentTab: 'dashboard',
    transactionsFilter: 'all',
    selectedMoneyAccountId: 'ALL',
    accounts: [],
    accountTypes: {},
    transactions: [],
    goals: [],
    calendarEvents: [],
    selectedDashboardAccountId: null,
    accountSummaries: [],
    activeDashboardData: null,
    dashboardDirty: false,
    diagnosticsData: null,
    alertsData: [],
    dismissedAlertIds: new Set(),
    activeNotifTab: 'alerts',
    calendarState: {
      year: new Date().getFullYear(),
      month: new Date().getMonth() + 1,
      selectedDate: null,
      accountId: 'ALL',
      txType: 'all',
      data: null
    },
    analyticsState: {
      accountId: 'ALL',
      monthYear: null,
      trendMode: 'income',
      data: null,
      lineChart: null,
      categoryChart: null
    },
    calcCharts: {
      emi: null,
      ci: null,
      sip: null
    },
    lastEmiData: null,
    lastCiData: null,
    lastSipData: null
  },

  renderAppVersionInfo: function() {
    const formattedVersion = APP_CONFIG.version.startsWith('v')
      ? APP_CONFIG.version
      : `v${APP_CONFIG.version}`;

    document.querySelectorAll('.app-name-display').forEach(el => {
      el.textContent = APP_CONFIG.name;
    });

    document.querySelectorAll('.app-version-display').forEach(el => {
      el.textContent = formattedVersion;
    });

    document.querySelectorAll('.app-stage-display').forEach(el => {
      el.textContent = APP_CONFIG.stage;
    });
  },

  init: function() {
    try {
      // Safety fallback: ensure startup loader is dismissed even under slow resource load
      setTimeout(() => {
        this.hideStartupLoader();
      }, 3000);

      // Intercept fetch to automatically append active profile ID
      const originalFetch = window.fetch;
      const appSelf = this;
      window.fetch = function(url, options = {}) {
        if (typeof url === 'string' && url.startsWith('/api/')) {
          options = options || {};
          options.headers = options.headers || {};
          if (options.headers instanceof Headers) {
            if (appSelf.currentUserProfileId) {
              options.headers.set('X-Profile-ID', String(appSelf.currentUserProfileId));
            }
          } else {
            if (appSelf.currentUserProfileId) {
              options.headers['X-Profile-ID'] = String(appSelf.currentUserProfileId);
            }
          }
        }
        return originalFetch(url, options);
      };

      this.renderAppVersionInfo();
      this.updateGreetingAndDate();
      this.startGreetingClock();
      this.updatePrivacyToggleVisibility(this.state.currentTab || 'dashboard');
      if (window.MoneyTrackDashboard) {
        MoneyTrackDashboard.syncPrivacyButtons();
      }
      if (window.MoneyTrackCalculators) {
        MoneyTrackCalculators.renderSavedPlans();
      }
      this.initTheme();
      this.initCalculators();
      this.initCalendar();
      this.initAnalytics();
      this.syncColorSwatches('#3B82F6');

      // Global Escape key handler to close active modals
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const modalIds = [
          'confirm-modal',
          'add-tx-modal',
          'edit-tx-modal',
          'transfer-modal',
          'add-account-modal',
          'account-required-modal'
        ];
        for (const id of modalIds) {
          const el = document.getElementById(id);
          if (el && !el.classList.contains('hidden')) {
            this.closeModal(id);
            break;
          }
        }
      });

      // Tab visibility handling for real-time background notifications
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          document.title = 'MoneyTrack - Smart Financial Literacy and Budget Planner for Public';
        }
      });

      this.checkAuthState();
    } catch (err) {
      console.error("Critical error during MoneyTrackApp.init:", err);
      this.hideStartupLoader();
    }
  },

  // --- Authentication & User Session Management ---
  checkAuthState: function() {
    fetch('/api/auth/users')
      .then(r => r.json())
      .then(data => {
        this.usersList = data.users || [];
        const savedUserId = parseInt(localStorage.getItem('moneytrack_active_user_id') || '0', 10);
        const activeUser = this.usersList.find(u => u.id === savedUserId);

        const authScreen = document.getElementById('auth-screen');
        const mainShell = document.getElementById('main-app-shell');

        if (activeUser) {
          this.currentUserProfileId = activeUser.id;
          if (authScreen) authScreen.classList.add('hidden');
          if (mainShell) mainShell.classList.remove('hidden');
          this.refreshAllData();
        } else {
          this.currentUserProfileId = 0;
          localStorage.removeItem('moneytrack_active_user_id');
          if (mainShell) mainShell.classList.add('hidden');
          if (authScreen) authScreen.classList.remove('hidden');

          if (this.usersList.length === 0) {
            this.showAuthRegisterView();
          } else {
            this.showAuthUsersView();
          }
        }
        this.hideStartupLoader();
      })
      .catch(err => {
        console.error("Auth initialization failed:", err);
        this.hideStartupLoader();
      });
  },

  showAuthUsersView: function() {
    const usersView = document.getElementById('auth-view-users');
    const passView = document.getElementById('auth-view-password');
    const regView = document.getElementById('auth-view-register');
    if (!usersView) return;

    if (this.usersList.length === 0) {
      this.showAuthRegisterView();
      return;
    }

    usersView.classList.remove('hidden');
    if (passView) passView.classList.add('hidden');
    if (regView) regView.classList.add('hidden');

    const listEl = document.getElementById('auth-users-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    this.usersList.forEach(u => {
      const initial = (u.name && u.name.length > 0) ? u.name[0].toUpperCase() : 'U';
      const card = document.createElement('div');
      card.className = 'p-3.5 rounded-2xl bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-800 hover:border-brand-500 dark:hover:border-brand-500 hover:bg-gray-100/80 dark:hover:bg-slate-800/60 transition cursor-pointer flex items-center justify-between group';
      card.onclick = () => this.selectUserForLogin(u.id);

      const safeName = this.escapeHtml(u.name);
      const safeJsName = safeName.replace(/'/g, "\\'");
      card.innerHTML = `
        <div class="flex items-center space-x-3 min-w-0">
          <div class="w-10 h-10 rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 font-bold flex items-center justify-center shrink-0">
            ${initial}
          </div>
          <div class="truncate">
            <span class="block text-sm font-bold text-slate-900 dark:text-white truncate">${safeName}</span>
            <span class="block text-[11px] text-slate-400 font-medium">${this.escapeHtml(u.status || 'Pro Planner')} · ${u.currency || '₹'}</span>
          </div>
        </div>
        <div class="flex items-center space-x-1 shrink-0">
          <button type="button" title="Delete Account & Data" onclick="MoneyTrackApp.promptDeleteUserFromList(${u.id}, '${safeJsName}', event)" class="p-2 text-slate-400 hover:text-accent-rose opacity-60 group-hover:opacity-100 transition rounded-lg">
            <svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
          </button>
          <div class="p-2 text-slate-400 group-hover:text-brand-600 dark:group-hover:text-brand-400 transition">
            <svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
          </div>
        </div>
      `;
      listEl.appendChild(card);
    });
  },

  selectUserForLogin: function(userId) {
    const user = this.usersList.find(u => u.id === userId);
    if (!user) return;
    this.selectedAuthUser = user;

    const avatarEl = document.getElementById('auth-selected-avatar');
    const nameEl = document.getElementById('auth-selected-name');
    const statusEl = document.getElementById('auth-selected-status');

    if (avatarEl) avatarEl.textContent = (user.name && user.name.length > 0) ? user.name[0].toUpperCase() : 'U';
    if (nameEl) nameEl.textContent = user.name;
    if (statusEl) statusEl.textContent = user.status || 'Pro Planner';

    const passInput = document.getElementById('auth-password-input');
    if (passInput) passInput.value = '';
    const errEl = document.getElementById('auth-login-error');
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }

    const hintEl = document.getElementById('auth-password-hint');
    if (hintEl) {
      if (user.id === 1 || user.name.toLowerCase() === 'alex taylor') {
        hintEl.classList.remove('hidden');
      } else {
        hintEl.classList.add('hidden');
      }
    }

    const usersView = document.getElementById('auth-view-users');
    const regView = document.getElementById('auth-view-register');
    const passView = document.getElementById('auth-view-password');

    if (usersView) usersView.classList.add('hidden');
    if (regView) regView.classList.add('hidden');
    if (passView) passView.classList.remove('hidden');

    if (passInput) passInput.focus();
  },

  submitLogin: function(e) {
    if (e) e.preventDefault();
    if (!this.selectedAuthUser) return;

    const passwordInput = document.getElementById('auth-password-input');
    const password = passwordInput ? passwordInput.value : '';
    const errEl = document.getElementById('auth-login-error');

    if (!password) {
      if (errEl) {
        errEl.textContent = 'Please enter your password.';
        errEl.classList.remove('hidden');
      }
      return;
    }

    fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profile_id: this.selectedAuthUser.id,
        password: password
      })
    })
      .then(r => r.json())
      .then(res => {
        if (res.success) {
          this.currentUserProfileId = res.profile_id;
          localStorage.setItem('moneytrack_active_user_id', String(res.profile_id));
          const authScreen = document.getElementById('auth-screen');
          const mainShell = document.getElementById('main-app-shell');
          if (authScreen) authScreen.classList.add('hidden');
          if (mainShell) mainShell.classList.remove('hidden');
          this.refreshAllData();
        } else {
          if (errEl) {
            errEl.textContent = res.error || 'Incorrect password. Please try again.';
            errEl.classList.remove('hidden');
          }
          if (passwordInput) {
            passwordInput.focus();
            passwordInput.select();
          }
        }
      })
      .catch(err => {
        if (errEl) {
          errEl.textContent = 'Network or server error during sign in.';
          errEl.classList.remove('hidden');
        }
      });
  },

  showAuthRegisterView: function() {
    const usersView = document.getElementById('auth-view-users');
    const passView = document.getElementById('auth-view-password');
    const regView = document.getElementById('auth-view-register');
    const backBtn = document.getElementById('auth-reg-back-btn');

    if (usersView) usersView.classList.add('hidden');
    if (passView) passView.classList.add('hidden');
    if (regView) regView.classList.remove('hidden');

    if (backBtn) {
      if (this.usersList.length === 0) {
        backBtn.classList.add('hidden');
      } else {
        backBtn.classList.remove('hidden');
      }
    }

    const uInput = document.getElementById('reg-username-input');
    const pInput = document.getElementById('reg-password-input');
    const cpInput = document.getElementById('reg-confirm-password-input');
    const errEl = document.getElementById('auth-reg-error');
    if (uInput) uInput.value = '';
    if (pInput) pInput.value = '';
    if (cpInput) cpInput.value = '';
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
    if (uInput) uInput.focus();
  },

  submitRegister: function(e) {
    if (e) e.preventDefault();
    const uInput = document.getElementById('reg-username-input');
    const pInput = document.getElementById('reg-password-input');
    const cpInput = document.getElementById('reg-confirm-password-input');
    const cInput = document.getElementById('reg-currency-input');
    const lInput = document.getElementById('reg-language-input');
    const errEl = document.getElementById('auth-reg-error');

    const username = uInput ? uInput.value.trim() : '';
    const password = pInput ? pInput.value : '';
    const confirmPass = cpInput ? cpInput.value : '';
    const currency = cInput ? cInput.value : '₹';
    const language = lInput ? lInput.value : 'en';

    if (!username) {
      if (errEl) {
        errEl.textContent = 'Username is required.';
        errEl.classList.remove('hidden');
      }
      return;
    }
    if (username.length < 3) {
      if (errEl) {
        errEl.textContent = 'Username must be at least 3 characters.';
        errEl.classList.remove('hidden');
      }
      return;
    }
    if (!password || password.length < 4) {
      if (errEl) {
        errEl.textContent = 'Password must be at least 4 characters.';
        errEl.classList.remove('hidden');
      }
      return;
    }
    if (password !== confirmPass) {
      if (errEl) {
        errEl.textContent = 'Passwords do not match.';
        errEl.classList.remove('hidden');
      }
      return;
    }

    fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: username,
        password: password,
        currency: currency,
        language: language
      })
    })
      .then(r => r.json())
      .then(res => {
        if (res.success) {
          this.currentUserProfileId = res.profile_id;
          localStorage.setItem('moneytrack_active_user_id', String(res.profile_id));
          const authScreen = document.getElementById('auth-screen');
          const mainShell = document.getElementById('main-app-shell');
          if (authScreen) authScreen.classList.add('hidden');
          if (mainShell) mainShell.classList.remove('hidden');
          this.refreshAllData();
        } else {
          if (errEl) {
            errEl.textContent = res.error || 'Failed to create account.';
            errEl.classList.remove('hidden');
          }
        }
      })
      .catch(err => {
        if (errEl) {
          errEl.textContent = 'Server error during registration.';
          errEl.classList.remove('hidden');
        }
      });
  },

  logout: function() {
    fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    this.currentUserProfileId = 0;
    localStorage.removeItem('moneytrack_active_user_id');
    const mainShell = document.getElementById('main-app-shell');
    const authScreen = document.getElementById('auth-screen');
    if (mainShell) mainShell.classList.add('hidden');
    if (authScreen) authScreen.classList.remove('hidden');

    fetch('/api/auth/users')
      .then(r => r.json())
      .then(data => {
        this.usersList = data.users || [];
        if (this.usersList.length === 0) {
          this.showAuthRegisterView();
        } else {
          this.showAuthUsersView();
        }
      });
  },

  // --- 10-Second Countdown Deletion System ---
  openDeleteUserModal: function(userId, username) {
    this.deleteTargetUserId = userId;
    const nameEl = document.getElementById('delete-modal-username');
    if (nameEl) nameEl.textContent = username;

    const modal = document.getElementById('delete-user-modal');
    if (!modal) return;
    modal.classList.remove('hidden');

    if (this.deleteCountdownTimer) {
      clearInterval(this.deleteCountdownTimer);
      this.deleteCountdownTimer = null;
    }

    let seconds = 10;
    const btn = document.getElementById('delete-user-confirm-btn');
    const label = document.getElementById('delete-btn-label');
    const timerText = document.getElementById('delete-countdown-timer-text');
    const bar = document.getElementById('delete-countdown-bar');
    const status = document.getElementById('delete-countdown-status');

    if (btn) {
      btn.disabled = true;
      btn.className = 'py-2.5 px-4 rounded-xl bg-gray-300 dark:bg-slate-700 text-slate-400 dark:text-slate-500 cursor-not-allowed text-xs font-semibold transition flex items-center space-x-1.5';
    }
    if (label) label.textContent = 'Delete in 10s';
    if (timerText) timerText.textContent = '10s remaining';
    if (bar) bar.style.width = '100%';
    if (status) status.textContent = 'Please read the warning. Confirmation unlocks in 10 seconds.';

    this.deleteCountdownTimer = setInterval(() => {
      seconds--;
      if (seconds > 0) {
        if (timerText) timerText.textContent = seconds + 's remaining';
        if (label) label.textContent = 'Delete in ' + seconds + 's';
        if (bar) bar.style.width = (seconds * 10) + '%';
      } else {
        clearInterval(this.deleteCountdownTimer);
        this.deleteCountdownTimer = null;
        if (timerText) timerText.textContent = 'Safety hold complete';
        if (bar) bar.style.width = '0%';
        if (status) status.textContent = 'You may now permanently delete this username and all records.';
        if (label) label.textContent = 'Permanently Delete User & All Data';
        if (btn) {
          btn.disabled = false;
          btn.className = 'py-2.5 px-4 rounded-xl bg-accent-rose hover:bg-rose-700 text-white cursor-pointer shadow-sm active:scale-95 text-xs font-semibold transition flex items-center space-x-1.5';
        }
      }
    }, 1000);
  },

  closeDeleteUserModal: function() {
    if (this.deleteCountdownTimer) {
      clearInterval(this.deleteCountdownTimer);
      this.deleteCountdownTimer = null;
    }
    const modal = document.getElementById('delete-user-modal');
    if (modal) modal.classList.add('hidden');
    this.deleteTargetUserId = null;
  },

  confirmDeleteUserWithData: function() {
    if (!this.deleteTargetUserId) return;
    const targetId = this.deleteTargetUserId;

    fetch(`/api/auth/users/${targetId}`, { method: 'DELETE' })
      .then(r => r.json())
      .then(res => {
        if (res.success) {
          this.closeDeleteUserModal();
          const wasActive = (targetId === this.currentUserProfileId);
          if (wasActive) {
            this.logout();
          } else {
            fetch('/api/auth/users')
              .then(r => r.json())
              .then(data => {
                this.usersList = data.users || [];
                if (this.usersList.length === 0) {
                  this.showAuthRegisterView();
                } else {
                  this.showAuthUsersView();
                }
              });
          }
        } else {
          alert(res.error || 'Failed to delete user.');
        }
      })
      .catch(err => {
        alert('Error connecting to backend: ' + err.message);
      });
  },

  promptDeleteCurrentAccount: function() {
    if (this.state.user && this.currentUserProfileId) {
      this.openDeleteUserModal(this.currentUserProfileId, this.state.user.name);
    }
  },

  promptDeleteCurrentSelectedUser: function() {
    if (this.selectedAuthUser) {
      this.openDeleteUserModal(this.selectedAuthUser.id, this.selectedAuthUser.name);
    }
  },

  promptDeleteUserFromList: function(userId, username, event) {
    if (event) event.stopPropagation();
    this.openDeleteUserModal(userId, username);
  },

  initTheme: function() {
    const savedTheme = localStorage.getItem('moneytrack_theme') || 'dark';
    this.state.theme = savedTheme;
    this.applyTheme();
  },

  toggleTheme: function() {
    this.state.theme = (this.state.theme === 'dark') ? 'light' : 'dark';
    localStorage.setItem('moneytrack_theme', this.state.theme);
    this.applyTheme();
  },

  getChartTheme: function() {
    const isDark = document.documentElement.classList.contains('dark');
    return {
      isDark,
      textColor: isDark ? '#94a3b8' : '#64748b',
      titleColor: isDark ? '#f1f5f9' : '#0f172a',
      gridColor: isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)',
      surfaceBg: isDark ? '#020617' : '#ffffff',
      tooltip: {
        backgroundColor: isDark ? '#0f172a' : '#ffffff',
        titleColor: isDark ? '#f8fafc' : '#0f172a',
        bodyColor: isDark ? '#cbd5e1' : '#334155',
        borderColor: isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(15, 23, 42, 0.12)',
        borderWidth: 1,
        padding: 10,
        cornerRadius: 10
      }
    };
  },

  applyTheme: function() {
    const isDark = this.state.theme === 'dark';
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    document.querySelectorAll('.theme-icon-sun').forEach(el => el.classList.toggle('hidden', !isDark));
    document.querySelectorAll('.theme-icon-moon').forEach(el => el.classList.toggle('hidden', isDark));
    if (this.state.lastScenarioData) {
      this.renderScenarioChart(this.state.lastScenarioData);
    }
    if (this.state.lastAffordData) {
      this.renderAffordChart(this.state.lastAffordData);
    }
    if (window.LifeScenarioPlanner && typeof window.LifeScenarioPlanner.onThemeChanged === 'function') {
      window.LifeScenarioPlanner.onThemeChanged();
    }
    if (this.state.currentTab === 'analytics' && window.MoneyTrackAnalytics) {
      MoneyTrackAnalytics.onThemeChanged(this);
    }
    if (this.state.currentTab === 'calendar' && this.state.calendarState.data) {
      this.renderCalendarGrid(this.state.calendarState.data);
      if (this.state.calendarState.selectedDate) {
        this.renderCalendarSelectedDate(this.state.calendarState.selectedDate);
      }
    }
    if (this.state.currentTab === 'tools' && window.MoneyTrackCalculators) {
      MoneyTrackCalculators.onThemeChanged(this);
    }
    if (window.MoneyTrackDashboard) {
      MoneyTrackDashboard.onThemeChanged(this);
    }
  },

  updatePrivacyToggleVisibility: function(viewId) {
    const show = (viewId === 'dashboard');
    ['dash-privacy-toggle-desktop', 'dash-privacy-toggle-mobile'].forEach(id => {
      const btn = document.getElementById(id);
      if (btn) btn.classList.toggle('hidden', !show);
    });
  },

  // Navigation
  navigateTo: function(viewId) {
    if (viewId !== 'simulator' && window.LifeScenarioPlanner) {
      LifeScenarioPlanner.closeAllModals();
    }
    this.showInAppLoader();
    this.state.currentTab = viewId;
    this.updatePrivacyToggleVisibility(viewId);
    document.querySelectorAll('.view-panel').forEach(panel => {
      panel.classList.add('hidden');
      panel.classList.remove('animate-fade-in');
    });

    const target = document.getElementById('view-' + viewId);
    if (target) {
      target.classList.remove('hidden');
      target.classList.add('animate-fade-in');
    }

    // Update Nav UI Buttons (Desktop)
    document.querySelectorAll('.nav-btn').forEach(btn => {
      if (btn.getAttribute('data-nav') === viewId) {
        btn.classList.add('bg-gray-100', 'dark:bg-slate-800', 'text-brand-600', 'dark:text-brand-400');
      } else {
        btn.classList.remove('bg-gray-100', 'dark:bg-slate-800', 'text-brand-600', 'dark:text-brand-400');
      }
    });

    // Close mobile drawer if open
    const drawer = document.getElementById('mobile-drawer');
    if (drawer) drawer.classList.add('hidden');

    if (this.state.currentTab === 'dashboard' && window.MoneyTrackDashboard) {
      MoneyTrackDashboard.onShown();
      if (this.state.dashboardDirty) {
        this.refreshDashboardOnly();
      }
    }
    if (viewId === 'calendar') {
      this.loadCalendarView();
    }
    if (viewId === 'analytics') {
      this.loadAnalyticsView();
    }
    if (viewId === 'simulator') {
      this.initSimulatorView();
    }
    if (viewId === 'tools') {
      this.initCalculators();
    }

    this.renderAppVersionInfo();
    setTimeout(() => {
      this.hideInAppLoader();
    }, 120);
  },

  toggleMobileMenu: function() {
    const drawer = document.getElementById('mobile-drawer');
    const container = document.getElementById('mobile-nav-container');
    if (drawer.classList.contains('hidden')) {
      container.innerHTML = document.querySelector('#sidebar nav').innerHTML;
      drawer.classList.remove('hidden');
    } else {
      drawer.classList.add('hidden');
    }
  },

  invalidateDashboard: function(options = {}) {
    this.state.dashboardDirty = true;
    if (options.full) {
      return this.refreshAllData();
    }
    if (options.immediate || this.state.currentTab === 'dashboard') {
      return this.refreshDashboardOnly();
    }
    return Promise.resolve();
  },

  refreshDashboardOnly: function() {
    if (this._dashboardAbortController) {
      this._dashboardAbortController.abort();
    }
    this._dashboardAbortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const fetchOpts = this._dashboardAbortController ? { signal: this._dashboardAbortController.signal } : {};
    const dashUrl = this.state.selectedDashboardAccountId
      ? `/api/dashboard?account_id=${encodeURIComponent(this.state.selectedDashboardAccountId)}`
      : '/api/dashboard';

    this.showInAppLoader();
    return fetch(dashUrl, fetchOpts)
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(dashData => {
        this.state.user = dashData.user || this.state.user;
        this.state.accountSummaries = dashData.account_summaries || [];
        this.state.activeDashboardData = dashData;
        this.state.diagnosticsData = dashData.diagnostics || null;
        this.state.alertsData = dashData.alerts || [];
        this.state.dashboardDirty = false;
        this.renderHeaderAndUser();
        this.renderDashboard(dashData);
        this.hideInAppLoader();
      })
      .catch(err => {
        if (err && err.name === 'AbortError') return;
        console.error('Error refreshing dashboard:', err);
        this.hideInAppLoader();
        this.showToast('Sync Warning', 'Could not refresh dashboard metrics. Please try again.', 'warning', 3500);
      });
  },

  // Refresh data from SQLite API (coalesced & resilient: prevents duplicate overlapping calls)
  refreshAllData: function() {
    if (this._refreshInFlight) {
      this._refreshPending = true;
      return this._refreshInFlight;
    }

    this.showInAppLoader();
    const dashUrl = this.state.selectedDashboardAccountId
      ? `/api/dashboard?account_id=${encodeURIComponent(this.state.selectedDashboardAccountId)}`
      : '/api/dashboard';

    const fetchJsonSafe = (url) =>
      fetch(url).then(r => {
        if (!r.ok) {
          throw new Error(`HTTP ${r.status} on ${url}`);
        }
        return r.json();
      });

    this._refreshInFlight = Promise.allSettled([
      fetchJsonSafe(dashUrl),
      fetchJsonSafe('/api/transactions'),
      fetchJsonSafe('/api/accounts'),
      fetchJsonSafe('/api/goals'),
      fetchJsonSafe('/api/calendar')
    ]).then(results => {
      const dashRes = results[0];
      const txRes = results[1];
      const accRes = results[2];
      const goalRes = results[3];
      const calRes = results[4];

      if (txRes.status === 'fulfilled' && txRes.value) {
        this.state.transactions = txRes.value.transactions || [];
      } else if (txRes.status === 'rejected') {
        console.error('Error refreshing transactions:', txRes.reason);
      }

      if (accRes.status === 'fulfilled' && accRes.value) {
        this.state.accounts = accRes.value.accounts || [];
        this.state.accountTypes = accRes.value.account_types || {};
      } else if (accRes.status === 'rejected') {
        console.error('Error refreshing accounts:', accRes.reason);
      }

      if (goalRes.status === 'fulfilled' && goalRes.value) {
        this.state.goals = goalRes.value.goals || [];
      } else if (goalRes.status === 'rejected') {
        console.error('Error refreshing goals:', goalRes.reason);
      }

      if (calRes.status === 'fulfilled' && calRes.value) {
        this.state.calendarEvents = calRes.value.events || [];
      } else if (calRes.status === 'rejected') {
        console.error('Error refreshing calendar:', calRes.reason);
      }

      if (dashRes.status === 'fulfilled' && dashRes.value) {
        const dashData = dashRes.value;
        this.state.user = dashData.user || this.state.user;
        this.state.accountSummaries = dashData.account_summaries || [];
        this.state.activeDashboardData = dashData;
        this.state.diagnosticsData = dashData.diagnostics || null;
        this.state.alertsData = dashData.alerts || [];
        this.state.dashboardDirty = false;

        if (!this.state.selectedDashboardAccountId && dashData.selected_account_id) {
          this.state.selectedDashboardAccountId = String(dashData.selected_account_id);
        }

        this.renderHeaderAndUser();
        this.renderDashboard(dashData);
        this.checkAndTriggerAlertNotifications(dashData.alerts);
      } else if (dashRes.status === 'rejected') {
        this.state.dashboardDirty = true;
        console.error('Error refreshing dashboard:', dashRes.reason);
        this.showToast('Sync Warning', 'Dashboard refresh failed. Data will retry automatically.', 'warning', 3500);
      }

      this.renderMoneySummaryStrip();
      this.renderAccounts();
      this.populateAccountSelects();
      this.renderTransactionsTable();
      this.renderGoals();
      this.renderCalendar();
      this.renderAppVersionInfo();
      if (window.MoneyTrackCalculators) {
        MoneyTrackCalculators.renderSavedPlans();
      }
      if (this.state.currentTab === 'simulator') {
        this.initSimulatorView();
      }
      if (this.state.currentTab === 'calendar') {
        this.loadCalendarView();
      }
      if (this.state.currentTab === 'analytics') {
        this.loadAnalyticsView();
      }
      this.hideInAppLoader();
    }).catch(err => {
      console.error("Error refreshing data:", err);
      this.state.dashboardDirty = true;
      this.hideInAppLoader();
    }).finally(() => {
      this._refreshInFlight = null;
      if (this._refreshPending) {
        this._refreshPending = false;
        this.refreshAllData();
      }
    });

    return this._refreshInFlight;
  },

  selectDashboardAccount: function(accountId) {
    const nextId = String(accountId);
    if (this.state.selectedDashboardAccountId === nextId && this.state.activeDashboardData) {
      return;
    }
    this.state.selectedDashboardAccountId = nextId;
    if (this._dashboardAbortController) {
      this._dashboardAbortController.abort();
    }
    this._dashboardAbortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const fetchOpts = this._dashboardAbortController ? { signal: this._dashboardAbortController.signal } : {};

    this.showInAppLoader();
    fetch(`/api/dashboard?account_id=${encodeURIComponent(nextId)}`, fetchOpts)
      .then(r => r.json())
      .then(dashData => {
        if (this.state.selectedDashboardAccountId !== nextId) return;
        this.state.activeDashboardData = dashData;
        this.state.alertsData = dashData.alerts || [];
        this.renderDashboard(dashData);
        this.hideInAppLoader();
      })
      .catch(err => {
        if (err && err.name === 'AbortError') return;
        console.error("Error switching account:", err);
        this.hideInAppLoader();
      });
  },

  renderHeaderAndUser: function() {
    document.querySelectorAll('.currency-symbol').forEach(el => el.textContent = this.state.user.currency);
    const fullNameEl = document.getElementById('header-user-fullname');
    if (fullNameEl) fullNameEl.textContent = this.state.user.name;

    const initialsEl = document.getElementById('user-avatar-initials');
    if (initialsEl) initialsEl.textContent = (this.state.user.name || 'U').charAt(0).toUpperCase();

    this.updateGreetingAndDate();
    this.startGreetingClock();

    const settingName = document.getElementById('setting-user-name');
    if (settingName) settingName.value = this.state.user.name;

    const settingCurr = document.getElementById('setting-currency-select');
    if (settingCurr) settingCurr.value = this.state.user.currency;

    const settingLang = document.getElementById('setting-language-select');
    if (settingLang) settingLang.value = (this.state.user.language || 'en');

    if (window.MoneyTrackI18n) {
      window.MoneyTrackI18n.syncWithUser(this.state.user);
    }
  },

  renderDashboard: function(data) {
    if (window.MoneyTrackDashboard) {
      MoneyTrackDashboard.render(this, data);
    }
  },

  dismissAlert: function(alertId) {
    this.state.dismissedAlertIds.add(alertId);
    if (this.state.activeDashboardData) {
      this.renderDashboard(this.state.activeDashboardData);
    }
    this.showToast(
      window.MoneyTrackI18n ? window.MoneyTrackI18n.t('toast.alert_dismissed', 'Alert Dismissed') : 'Alert Dismissed',
      window.MoneyTrackI18n ? window.MoneyTrackI18n.t('toast.alert_dismissed_desc', 'Notification removed from your active dashboard view.') : 'Notification removed from your active dashboard view.',
      'info',
      2000
    );
  },

  checkAndTriggerAlertNotifications: function(alerts) {
    if (!alerts || !Array.isArray(alerts)) return;
    const critical = alerts.filter(a => a.type === 'danger' && !this.state.dismissedAlertIds.has(a.id));
    critical.forEach(a => {
      const localized = window.MoneyTrackDashboard && typeof window.MoneyTrackDashboard.resolveAlertText === 'function'
        ? window.MoneyTrackDashboard.resolveAlertText(a)
        : a;
      this.showToast(localized.title, localized.message, 'danger', 6000);
    });
  },

  // ==========================================
  // Category Budget Limits Management
  // ==========================================
  openBudgetManagerModal: function() {
    this.openModal('budget-manager-modal');

    // Populate Category Dropdown
    const catSelect = document.getElementById('budget-form-category');
    if (catSelect) {
      catSelect.innerHTML = '';
      const existingCategories = new Set([
        'Food & Dining', 'Transport', 'Shopping', 'Bills & Utilities',
        'Entertainment', 'Healthcare', 'Education', 'Personal Care', 'Other'
      ]);
      (this.state.transactions || []).forEach(t => {
        if (t.category) existingCategories.add(t.category);
      });
      existingCategories.forEach(c => {
        catSelect.innerHTML += `<option value="${this.escapeHtml(c)}">${this.escapeHtml(c)}</option>`;
      });
    }

    // Default target month to current month
    const monthInput = document.getElementById('budget-form-month');
    if (monthInput && !monthInput.value) {
      const today = new Date();
      const yyyy = today.getFullYear();
      const mm = String(today.getMonth() + 1).padStart(2, '0');
      monthInput.value = `${yyyy}-${mm}`;
    }

    // Scope label
    const scopeLabel = document.getElementById('budget-modal-account-scope');
    if (scopeLabel) {
      const activeAcc = (this.state.accountSummaries || []).find(a => String(a.id) === String(this.state.selectedDashboardAccountId));
      scopeLabel.textContent = activeAcc ? `Expenses tracked from: ${activeAcc.name}` : 'Tracking all account expenses';
    }

    this.renderBudgetManagerTable();
  },

  renderBudgetManagerTable: function() {
    const tbody = document.getElementById('budget-manager-table-body');
    if (!tbody) return;

    const monthInput = document.getElementById('budget-form-month');
    const month = monthInput ? monthInput.value : '';
    const aid = this.state.selectedDashboardAccountId;

    const url = `/api/budgets?${month ? 'month=' + month : ''}${aid ? '&account_id=' + aid : ''}`;
    fetch(url)
      .then(r => r.json())
      .then(data => {
        tbody.innerHTML = '';
        const budgets = data.budgets || [];
        if (budgets.length === 0) {
          tbody.innerHTML = `
            <tr>
              <td colspan="6" class="py-6 text-center text-slate-400">
                No category budgets configured for this month. Use the form above to set one.
              </td>
            </tr>
          `;
          return;
        }

        budgets.forEach(b => {
          const rem = b.remaining !== undefined ? b.remaining : Math.max(0, b.limit - b.spent);
          tbody.innerHTML += `
            <tr class="hover:bg-gray-50 dark:hover:bg-slate-900/40 transition">
              <td class="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                <span class="inline-block w-2.5 h-2.5 rounded-full mr-1.5" style="background-color: ${b.color || '#3b82f6'}"></span>
                ${this.escapeHtml(b.name)}
              </td>
              <td class="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                ${this.state.user.currency}${b.limit.toLocaleString()}
              </td>
              <td class="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                ${this.state.user.currency}${b.spent.toLocaleString()}
              </td>
              <td class="py-2.5 px-3 font-bold ${rem > 0 ? 'text-brand-600 dark:text-brand-400' : 'text-accent-rose'}">
                ${this.state.user.currency}${rem.toLocaleString()}
              </td>
              <td class="py-2.5 px-3">
                <div class="flex items-center space-x-2">
                  <div class="w-16 bg-gray-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                    <div class="${b.bar_color} h-full" style="width: ${Math.min(100, b.pct)}%"></div>
                  </div>
                  <span class="text-[10px] font-bold ${b.pct > 100 ? 'text-accent-rose' : 'text-slate-500'}">${b.pct}%</span>
                </div>
              </td>
              <td class="py-2.5 px-3 text-center">
                <button onclick="MoneyTrackApp.deleteBudget(${b.category_id}, '${b.month_year}')" class="p-1 rounded text-slate-400 hover:text-accent-rose hover:bg-rose-50 dark:hover:bg-rose-950/30 transition" title="Delete Budget Limit">
                  <svg class="w-3.5 h-3.5 stroke-current fill-none stroke-2 inline" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                </button>
              </td>
            </tr>
          `;
        });
      });
  },

  handleSaveBudget: function(event) {
    if (event) event.preventDefault();
    const category = document.getElementById('budget-form-category').value;
    const limit = parseFloat(document.getElementById('budget-form-limit').value);
    const month = document.getElementById('budget-form-month').value;

    if (!category || isNaN(limit) || limit <= 0) {
      this.showToast(
        window.MoneyTrackI18n ? window.MoneyTrackI18n.t('toast.validation_error', 'Validation Error') : 'Validation Error',
        'Please enter a valid category and positive limit.',
        'danger'
      );
      return;
    }

    fetch('/api/budgets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category, limit, month })
    })
      .then(r => r.json())
      .then(res => {
        if (res.success) {
          this.showToast(
            window.MoneyTrackI18n ? window.MoneyTrackI18n.t('toast.budget_saved', 'Budget Saved') : 'Budget Saved',
            `Monthly limit of ${this.state.user.currency}${limit.toLocaleString()} set for ${category}.`,
            'success'
          );
          document.getElementById('budget-form-limit').value = '';
          this.renderBudgetManagerTable();
          this.refreshAllData();
        } else {
          this.showToast('Error', res.error || 'Failed to save budget', 'danger');
        }
      });
  },

  deleteBudget: function(categoryId, monthYear) {
    if (!confirm('Remove this category budget limit?')) return;
    fetch(`/api/budgets/${categoryId}?month=${monthYear}`, { method: 'DELETE' })
      .then(r => r.json())
      .then(res => {
        if (res.success) {
          this.showToast(
            window.MoneyTrackI18n ? window.MoneyTrackI18n.t('toast.budget_removed', 'Budget Removed') : 'Budget Removed',
            'Category spending limit removed.',
            'info'
          );
          this.renderBudgetManagerTable();
          this.refreshAllData();
        }
      });
  },

  // ==========================================
  // Live Notifications & Diagnostics Controls
  // ==========================================
  openDiagnosticsModal: function() {
    this.openModal('notifications-modal');
    this.switchNotifTab('diagnostics');
  },

  switchNotifTab: function(tab) {
    this.state.activeNotifTab = tab;
    const btnAlerts = document.getElementById('notif-tab-btn-alerts');
    const btnDiag = document.getElementById('notif-tab-btn-diagnostics');
    const panelAlerts = document.getElementById('notif-panel-alerts');
    const panelDiag = document.getElementById('notif-panel-diagnostics');

    if (tab === 'alerts') {
      if (btnAlerts) btnAlerts.className = 'pb-2 text-brand-600 dark:text-brand-400 border-b-2 border-brand-600';
      if (btnDiag) btnDiag.className = 'pb-2 text-slate-400 border-b-2 border-transparent hover:text-slate-600';
      if (panelAlerts) panelAlerts.classList.remove('hidden');
      if (panelDiag) panelDiag.classList.add('hidden');
    } else {
      if (btnDiag) btnDiag.className = 'pb-2 text-brand-600 dark:text-brand-400 border-b-2 border-brand-600';
      if (btnAlerts) btnAlerts.className = 'pb-2 text-slate-400 border-b-2 border-transparent hover:text-slate-600';
      if (panelDiag) panelDiag.classList.remove('hidden');
      if (panelAlerts) panelAlerts.classList.add('hidden');
      this.renderDiagnostics();
    }
  },

  renderDiagnostics: function() {
    const list = document.getElementById('diagnostics-checks-list');
    const statusBadge = document.getElementById('diagnostic-overall-status');
    const progressBar = document.getElementById('diagnostic-progress-bar');
    const summaryText = document.getElementById('diagnostic-summary-text');
    if (!list) return;

    fetch('/api/diagnostics')
      .then(r => r.json())
      .then(data => {
        const diag = data.diagnostics || {};
        if (statusBadge) {
          statusBadge.textContent = diag.status ? diag.status.toUpperCase() : 'HEALTHY';
          statusBadge.className = diag.status === 'healthy'
            ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-100 text-brand-700'
            : (diag.status === 'warning' ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-accent-amber/20 text-accent-amber' : 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-accent-rose/20 text-accent-rose');
        }
        if (progressBar) {
          progressBar.style.width = `${diag.score || 100}%`;
          progressBar.className = diag.score >= 80 ? 'bg-brand-500 h-full rounded-full' : (diag.score >= 50 ? 'bg-accent-amber h-full rounded-full' : 'bg-accent-rose h-full rounded-full');
        }
        if (summaryText) {
          summaryText.textContent = `${diag.passed_checks || 0} of ${diag.total_checks || 0} checks passed (${diag.score || 100}% integrity score). Last verified at ${diag.timestamp || 'now'}.`;
        }

        list.innerHTML = '';
        (diag.checks || []).forEach(chk => {
          const isPass = chk.status === 'pass';
          const isWarn = chk.status === 'warning';
          const badgeClass = isPass ? 'bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300' : (isWarn ? 'bg-accent-amber/20 text-accent-amber' : 'bg-accent-rose/20 text-accent-rose');
          const icon = isPass
            ? '<svg class="w-4 h-4 text-brand-600 shrink-0 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>'
            : '<svg class="w-4 h-4 text-accent-amber shrink-0 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';

          list.innerHTML += `
            <div class="p-3 rounded-xl border border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-start justify-between space-x-2">
              <div class="flex items-start space-x-2.5">
                ${icon}
                <div>
                  <div class="font-bold text-slate-900 dark:text-white">${this.escapeHtml(chk.name)}</div>
                  <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">${this.escapeHtml(chk.detail)}</p>
                </div>
              </div>
              <span class="px-2 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${badgeClass}">${chk.status}</span>
            </div>
          `;
        });
      });
  },

  openHealthAnalysisModal: function() {
    this.openModal('health-analysis-modal');
    const health = this.state.activeDashboardData ? this.state.activeDashboardData.health : null;
    const ratingEl = document.getElementById('health-modal-rating');
    const summaryEl = document.getElementById('health-modal-summary');
    const recsEl = document.getElementById('health-modal-recommendations');

    if (health) {
      if (ratingEl) {
        ratingEl.textContent = `Overall Diagnostic Rating: ${health.score} / 100 (${health.status})`;
      }
      if (summaryEl) {
        summaryEl.textContent = `Your savings rate is currently ${health.savings_rate}, with budget discipline scored at ${health.budget_control} and emergency reserve covering ${health.emergency_reserve} of living costs.`;
      }
      if (recsEl) {
        recsEl.innerHTML = '';
        if (health.score >= 75) {
          recsEl.innerHTML += '<li>Your finances are in an exceptional state! Continue your disciplined monthly savings allocations.</li>';
          recsEl.innerHTML += '<li>Ensure your emergency liquid buffer reaches 6 full months of living costs.</li>';
          recsEl.innerHTML += '<li>Consider deploying excess liquid balances into structured compounding instruments.</li>';
        } else if (health.score >= 50) {
          recsEl.innerHTML += '<li>Maintain closer oversight of discretionary spending categories to prevent budget warnings.</li>';
          recsEl.innerHTML += '<li>Boost your savings rate toward the standard 20% benchmark.</li>';
          recsEl.innerHTML += '<li>Review upcoming recurring calendar bills and ensure accounts maintain a positive liquidity buffer.</li>';
        } else {
          recsEl.innerHTML += '<li>Urgent: Reduce non-essential discretionary expenses to balance cashflow.</li>';
          recsEl.innerHTML += '<li>Address any overdrawn or low-balance accounts to avoid debt accumulation.</li>';
          recsEl.innerHTML += '<li>Prioritize building a minimum 1-month liquid emergency safety net immediately.</li>';
        }
      }
    }
  },

  requestNotificationPermission: function() {
    const t = (key, fallback) => window.MoneyTrackI18n
      ? window.MoneyTrackI18n.t(key, fallback)
      : fallback;
    if (!('Notification' in window)) {
      this.showToast(t('toast.browser_unsupported', 'Browser Unsupported'), t('toast.browser_unsupported_desc', 'Web Notification API is not supported in this browser.'), 'warning');
      return;
    }
    Notification.requestPermission().then(perm => {
      const label = document.getElementById('tab-notifs-btn-label');
      if (perm === 'granted') {
        if (label) label.textContent = t('toast.tab_alerts_enabled', 'Tab Alerts Enabled (\u2713)');
        this.showToast(t('toast.notifications_active', 'Notifications Active'), t('toast.notifications_active_desc', 'Live desktop notifications will now alert you even when switching browser tabs.'), 'success');
      } else {
        if (label) label.textContent = t('toast.tab_alerts_blocked', 'Tab Alerts Blocked');
        this.showToast(t('toast.notifications_blocked', 'Notifications Blocked'), t('toast.notifications_blocked_desc', 'Permission denied by browser settings.'), 'warning');
      }
    });
  },

  showToast: function(title, message, type = 'info', duration = 5000) {
    const container = document.getElementById('notification-toast-container');
    if (!container) return;

    const id = 'toast_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
    const toast = document.createElement('div');
    toast.id = id;
    toast.className = 'pointer-events-auto p-4 rounded-2xl shadow-xl border backdrop-blur-md transition-all duration-300 transform translate-y-2 opacity-0 flex items-start justify-between space-x-3 ';

    let colorStyles = '';
    let iconSvg = '';
    if (type === 'success') {
      colorStyles = 'bg-white dark:bg-slate-900 border-brand-500/40 text-brand-600 dark:text-brand-400';
      iconSvg = '<svg class="w-5 h-5 text-brand-600 shrink-0 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
    } else if (type === 'danger' || type === 'error') {
      colorStyles = 'bg-white dark:bg-slate-900 border-accent-rose/50 text-accent-rose';
      iconSvg = '<svg class="w-5 h-5 text-accent-rose shrink-0 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
    } else if (type === 'warning') {
      colorStyles = 'bg-white dark:bg-slate-900 border-accent-amber/50 text-accent-amber';
      iconSvg = '<svg class="w-5 h-5 text-accent-amber shrink-0 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
    } else {
      colorStyles = 'bg-white dark:bg-slate-900 border-accent-blue/40 text-accent-blue';
      iconSvg = '<svg class="w-5 h-5 text-accent-blue shrink-0 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>';
    }

    toast.className += colorStyles;
    toast.innerHTML = `
      <div class="flex items-start space-x-3">
        ${iconSvg}
        <div class="text-xs">
          <div class="font-bold text-slate-900 dark:text-white">${this.escapeHtml(title)}</div>
          <div class="text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">${this.escapeHtml(message)}</div>
        </div>
      </div>
      <button onclick="document.getElementById('${id}')?.remove()" class="text-slate-400 hover:text-slate-600 p-1">&times;</button>
    `;

    container.appendChild(toast);
    requestAnimationFrame(() => {
      toast.classList.remove('translate-y-2', 'opacity-0');
    });

    if (duration > 0) {
      setTimeout(() => {
        if (toast.parentNode) {
          toast.classList.add('opacity-0', 'scale-95');
          setTimeout(() => toast.remove(), 300);
        }
      }, duration);
    }

    // Tab Background handling
    if (document.hidden) {
      if ('Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(title, { body: message });
        } catch (e) {
          // Fallback handled
        }
      }
      document.title = `(\uD83D\uDD14) ${title} - MoneyTrack`;
    }
  },

  // ==========================================
  // Accounts & Multi-Account Management
  // ==========================================
  formatMoneyAmount: function(value) {
    const num = Number(value) || 0;
    if (window.MoneyTrackI18n && typeof window.MoneyTrackI18n.formatNumber === 'function') {
      return window.MoneyTrackI18n.formatNumber(Math.abs(num), {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    }
    return Math.abs(num).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  },

  renderMoneySummaryStrip: function() {
    const scopeLabelEl = document.getElementById('summary-scope-label');
    const entryCountEl = document.getElementById('summary-entry-count');
    const balanceEl = document.getElementById('summary-balance');
    const inflowEl = document.getElementById('summary-inflow');
    const outflowEl = document.getElementById('summary-outflow');
    const netEl = document.getElementById('summary-net');
    if (!balanceEl && !inflowEl && !outflowEl && !netEl) return;

    const curr = (this.state.user && this.state.user.currency) ? this.state.user.currency : '₹';
    let selectedId = this.state.selectedMoneyAccountId || 'ALL';
    const accounts = this.state.accounts || [];
    const txs = this.state.transactions || [];

    let scopedAcc = null;
    if (selectedId !== 'ALL') {
      scopedAcc = accounts.find(a => String(a.id) === String(selectedId)) || null;
      if (!scopedAcc) {
        selectedId = 'ALL';
        this.state.selectedMoneyAccountId = 'ALL';
      }
    }

    let balance = 0;
    let inflow = 0;
    let outflow = 0;
    let entryCount = 0;
    let scopeLabel = 'All Accounts';
    let isCreditScoped = false;

    if (scopedAcc) {
      scopeLabel = scopedAcc.name || 'Account';
      isCreditScoped = scopedAcc.account_type === 'credit_card';
      balance = Number(scopedAcc.current_balance) || 0;
      inflow = Number(scopedAcc.total_inflow) || 0;
      outflow = Number(scopedAcc.total_outflow) || 0;
      if (scopedAcc.transaction_count !== undefined && scopedAcc.transaction_count !== null) {
        entryCount = Number(scopedAcc.transaction_count) || 0;
      } else {
        entryCount = txs.filter(t => String(t.account_id) === String(scopedAcc.id) || String(t.destination_account_id) === String(scopedAcc.id)).length;
      }
    } else {
      // Multi-account rule: Net Worth = Asset Balances - Credit Card Liabilities
      let assets = 0;
      let liabilities = 0;
      accounts.forEach(acc => {
        const bal = Number(acc.current_balance) || 0;
        if (acc.account_type === 'credit_card') {
          liabilities += bal;
        } else {
          assets += bal;
        }
      });
      balance = assets - liabilities;
      txs.forEach(tx => {
        const amt = Number(tx.amount) || 0;
        if (tx.type === 'income') inflow += amt;
        else if (tx.type === 'expense') outflow += amt;
      });
      entryCount = txs.length;
    }

    const net = inflow - outflow;

    if (scopeLabelEl) scopeLabelEl.textContent = scopeLabel;
    if (entryCountEl) entryCountEl.textContent = `${entryCount} ${entryCount === 1 ? 'transaction' : 'transactions'}`;

    if (balanceEl) {
      const balClasses = 'text-lg sm:text-xl font-bold tracking-tight tabular-nums ';
      if (isCreditScoped) {
        if (balance > 0) {
          balanceEl.className = balClasses + 'text-accent-rose';
          balanceEl.innerHTML = `<span class="text-xs font-semibold mr-1 opacity-80">Due</span><span class="currency-symbol">${this.escapeHtml(curr)}</span>${this.formatMoneyAmount(balance)}`;
        } else {
          balanceEl.className = balClasses + 'text-brand-600 dark:text-brand-400';
          balanceEl.innerHTML = `<span class="currency-symbol">${this.escapeHtml(curr)}</span>${this.formatMoneyAmount(balance)}`;
        }
      } else if (balance < 0) {
        balanceEl.className = balClasses + 'text-accent-rose';
        balanceEl.innerHTML = `-<span class="currency-symbol">${this.escapeHtml(curr)}</span>${this.formatMoneyAmount(balance)}`;
      } else {
        balanceEl.className = balClasses + 'text-slate-900 dark:text-white';
        balanceEl.innerHTML = `<span class="currency-symbol">${this.escapeHtml(curr)}</span>${this.formatMoneyAmount(balance)}`;
      }
    }

    if (inflowEl) {
      inflowEl.innerHTML = `+<span class="currency-symbol">${this.escapeHtml(curr)}</span>${this.formatMoneyAmount(inflow)}`;
    }
    if (outflowEl) {
      outflowEl.innerHTML = `-<span class="currency-symbol">${this.escapeHtml(curr)}</span>${this.formatMoneyAmount(outflow)}`;
    }
    if (netEl) {
      const sign = net > 0 ? '+' : (net < 0 ? '-' : '');
      const color = net > 0
        ? 'text-brand-600 dark:text-brand-400'
        : (net < 0 ? 'text-accent-rose' : 'text-slate-900 dark:text-white');
      netEl.className = `text-lg sm:text-xl font-bold tracking-tight tabular-nums ${color}`;
      netEl.innerHTML = `${sign}<span class="currency-symbol">${this.escapeHtml(curr)}</span>${this.formatMoneyAmount(net)}`;
    }
  },

  syncColorSwatches: function(selectedHex) {
    const container = document.getElementById('acc-color-swatches');
    const select = document.getElementById('acc-form-color');
    const activeHex = (selectedHex || (select && select.value) || '#3B82F6').toUpperCase();
    if (select) select.value = activeHex;
    if (!container) return;

    const html = (this.ACCOUNT_COLOR_OPTIONS || []).map(hex => {
      const isActive = hex.toUpperCase() === activeHex;
      const ringClass = isActive ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-950 scale-105' : 'opacity-80 hover:opacity-100';
      return `<button type="button" onclick="MoneyTrackApp.syncColorSwatches('${hex}')" aria-label="Select color ${hex}" aria-pressed="${isActive ? 'true' : 'false'}" class="w-7 h-7 rounded-full transition transform ${ringClass}" style="background-color: ${hex};"></button>`;
    }).join('');
    container.innerHTML = html;
  },

  renderAccounts: function() {
    const grid = document.getElementById('accounts-grid');
    const badgeCount = document.getElementById('accounts-count-badge');
    const filterPill = document.getElementById('active-account-filter-pill');
    const filterText = document.getElementById('active-account-filter-text');
    const accounts = this.state.accounts || [];
    const curr = (this.state.user && this.state.user.currency) ? this.state.user.currency : '₹';

    if (badgeCount) badgeCount.textContent = accounts.length;

    const selectedId = this.state.selectedMoneyAccountId || 'ALL';
    const activeAcc = selectedId !== 'ALL' ? accounts.find(a => String(a.id) === String(selectedId)) : null;
    if (filterPill && filterText) {
      if (activeAcc) {
        filterText.textContent = `Filtering: ${activeAcc.name}`;
        filterPill.classList.remove('hidden');
        filterPill.classList.add('inline-flex');
      } else {
        filterPill.classList.add('hidden');
        filterPill.classList.remove('inline-flex');
      }
    }

    if (!grid) return;

    if (accounts.length === 0) {
      grid.innerHTML = `
        <div class="col-span-full p-8 rounded-2xl border border-dashed border-gray-200 dark:border-slate-800 bg-white/50 dark:bg-slate-950/50 text-center space-y-3">
          <div class="w-11 h-11 rounded-2xl bg-gray-100 dark:bg-slate-900 text-slate-400 mx-auto flex items-center justify-center border border-gray-200/70 dark:border-slate-800">
            <svg class="w-5 h-5 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/></svg>
          </div>
          <div class="space-y-1">
            <p class="text-sm font-semibold text-slate-800 dark:text-slate-200">No accounts configured yet</p>
            <p class="max-w-xs mx-auto text-xs text-slate-500 dark:text-slate-400">Create at least one bank account, cash wallet, or card before recording transactions.</p>
          </div>
          <button type="button" onclick="MoneyTrackApp.openAddAccountModal()" class="py-2 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center space-x-1.5 transition shadow-sm">
            <svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            <span>Create First Account</span>
          </button>
        </div>
      `;
      return;
    }

    const typeIcons = {
      'savings': '<svg class="w-4 h-4 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><path d="M3 21h18M3 10h18M5 10v11M19 10v11M9 10v11M15 10v11M12 3l9 5H3l9-5z"/></svg>',
      'current': '<svg class="w-4 h-4 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8M15 18h-5M10 6h8v4h-8V6z"/></svg>',
      'cash': '<svg class="w-4 h-4 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/></svg>',
      'credit_card': '<svg class="w-4 h-4 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>',
      'wallet': '<svg class="w-4 h-4 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><path d="M20 7h-7m-4 0H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zM16 13h.01"/></svg>',
      'investment': '<svg class="w-4 h-4 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>'
    };

    const formatWholeMoney = (val) => Math.round(Math.abs(Number(val) || 0)).toLocaleString('en-IN', { maximumFractionDigits: 0 });

    const cardsHtml = accounts.map(acc => {
      const isCredit = acc.account_type === 'credit_card';
      const isNegative = (Number(acc.current_balance) || 0) < 0;
      const isSavingsWallet = Boolean(acc.is_savings_wallet || acc.savings_goal_id);
      const isSelected = String(acc.id) === String(selectedId);
      const safeColor = acc.color || (isSavingsWallet ? '#10B981' : '#3B82F6');
      const safeName = this.escapeHtml(acc.name);

      const icon = isSavingsWallet
        ? '<svg class="w-4 h-4 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>'
        : (typeIcons[acc.account_type] || '<svg class="w-4 h-4 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>');

      const balDisplay = `${this.escapeHtml(curr)}${this.formatMoneyAmount(acc.current_balance)}`;
      let balColor = 'text-slate-900 dark:text-white';
      let balSubtext = isSavingsWallet ? 'Dedicated Goal Savings' : 'Available Balance';

      if (isCredit) {
        balSubtext = acc.current_balance > 0 ? 'Outstanding Due' : 'Paid in Full';
        balColor = acc.current_balance > 0 ? 'text-accent-rose' : 'text-emerald-600 dark:text-emerald-400';
      } else if (isNegative) {
        balColor = 'text-accent-rose';
        balSubtext = 'Overdrawn';
      }

      const badges = [];
      if (acc.is_default) {
        badges.push('<span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-emerald-300 border border-brand-200/70 dark:border-emerald-800/60">PRIMARY</span>');
      }
      if (isSavingsWallet) {
        badges.push('<span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60">GOAL</span>');
      }
      if (isSelected) {
        badges.push('<span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-brand-600 text-white">FILTERED</span>');
      }

      const subtitleText = isSavingsWallet
        ? this.escapeHtml(acc.savings_goal_name || String(acc.name || '').replace('Savings Wallet – ', ''))
        : this.escapeHtml(window.MoneyTrackI18n ? window.MoneyTrackI18n.translateAccountType(acc.account_type, acc.type_label) : (acc.type_label || acc.account_type || 'Account'));

      const actionButtons = isSavingsWallet ? `
        <button type="button" onclick="event.stopPropagation(); MoneyTrackApp.openAddGoalMoneyModal(${acc.savings_goal_id})" title="Deposit to savings goal" aria-label="Deposit to ${safeName}" class="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-gray-100 dark:hover:bg-slate-800 transition">
          <svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </button>
        <button type="button" onclick="event.stopPropagation(); MoneyTrackApp.openWithdrawGoalMoneyModal(${acc.savings_goal_id})" title="Withdraw from savings goal" aria-label="Withdraw from ${safeName}" class="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-gray-100 dark:hover:bg-slate-800 transition">
          <svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </button>
        <button type="button" onclick="event.stopPropagation(); MoneyTrackApp.openDeleteGoalModal(${acc.savings_goal_id})" title="Delete savings goal & return money" aria-label="Delete ${safeName}" class="p-1.5 rounded-lg text-slate-400 hover:text-accent-rose hover:bg-rose-50 dark:hover:bg-rose-950/40 transition">
          <svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      ` : `
        <button type="button" onclick="event.stopPropagation(); MoneyTrackApp.openTransferModal('${acc.id}')" title="Transfer from ${safeName}" aria-label="Transfer from ${safeName}" class="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 dark:hover:text-emerald-400 hover:bg-gray-100 dark:hover:bg-slate-800 transition">
          <svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><path d="M7 16V4M7 4L3 8M7 4L11 8M17 8V20M17 20L21 16M17 20L13 16"/></svg>
        </button>
        <button type="button" onclick="event.stopPropagation(); MoneyTrackApp.deleteAccount('${acc.id}')" title="Delete ${safeName}" aria-label="Delete ${safeName}" class="p-1.5 rounded-lg text-slate-400 hover:text-accent-rose hover:bg-rose-50 dark:hover:bg-rose-950/40 transition">
          <svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      `;

      const cardClasses = isSelected
        ? 'ring-2 ring-brand-500/80 border-brand-500 bg-brand-50/40 dark:bg-emerald-950/20'
        : 'border-gray-200/80 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-gray-300 dark:hover:border-slate-700';

      return `
        <div role="button" tabindex="0" onclick="MoneyTrackApp.filterByAccount('${acc.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();MoneyTrackApp.filterByAccount('${acc.id}');}" title="Click to ${isSelected ? 'clear filter' : 'filter ledger by ' + safeName}"
          class="p-4 sm:p-5 rounded-2xl border ${cardClasses} shadow-sm transition-all cursor-pointer flex flex-col justify-between gap-4">
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center space-x-3 min-w-0">
              <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style="background-color: ${safeColor}1A; color: ${safeColor};">
                ${icon}
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-semibold text-sm text-slate-900 dark:text-white truncate">${safeName}</span>
                  ${badges.join('')}
                </div>
                <span class="inline-flex items-center gap-1.5 mt-1 px-2 py-0.5 rounded-md bg-gray-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 text-[10px] font-medium border border-gray-200/60 dark:border-slate-800">
                  <span class="w-1.5 h-1.5 rounded-full shrink-0" style="background-color: ${safeColor}"></span>
                  <span>${subtitleText}</span>
                </span>
              </div>
            </div>
            <div class="flex items-center space-x-0.5 shrink-0">
              ${actionButtons}
            </div>
          </div>

          <div>
            <div class="text-[11px] text-slate-400 font-medium">${balSubtext}</div>
            <div class="text-xl font-bold ${balColor} tracking-tight tabular-nums mt-0.5">${isNegative ? '-' : ''}${balDisplay}</div>
          </div>

          <div class="pt-3 border-t border-gray-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span>In: <strong class="text-emerald-600 dark:text-emerald-400 font-semibold">+${this.escapeHtml(curr)}${formatWholeMoney(acc.total_inflow)}</strong></span>
            <span>Out: <strong class="text-slate-700 dark:text-slate-300 font-semibold">-${this.escapeHtml(curr)}${formatWholeMoney(acc.total_outflow)}</strong></span>
          </div>
        </div>
      `;
    });

    grid.innerHTML = cardsHtml.join('');
  },

  populateAccountSelects: function() {
    const filterSelect = document.getElementById('tx-account-filter');
    const formSelect = document.getElementById('tx-form-account');
    const editAccSelect = document.getElementById('edit-tx-account');
    const editDestSelect = document.getElementById('edit-tx-dest-account');
    const xferFrom = document.getElementById('transfer-form-from');
    const xferTo = document.getElementById('transfer-form-to');
    const goalAccount = document.getElementById('goal-form-account');
    const goalActionAcc = document.getElementById('goal-action-account');
    const addMoneySource = document.getElementById('add-goal-money-source');
    const withdrawDest = document.getElementById('withdraw-goal-money-dest');
    const deleteDest = document.getElementById('delete-goal-dest-account');

    if (filterSelect) {
      let curFilterVal = this.state.selectedMoneyAccountId || filterSelect.value || 'ALL';
      if (curFilterVal !== 'ALL' && !this.state.accounts.some(a => String(a.id) === String(curFilterVal))) {
        curFilterVal = 'ALL';
        this.state.selectedMoneyAccountId = 'ALL';
      }
      const allAccLabel = window.MoneyTrackI18n ? window.MoneyTrackI18n.t('dashboard.all_accounts', 'All Accounts') : 'All Accounts';
      const accTypeOf = (a) => window.MoneyTrackI18n ? window.MoneyTrackI18n.translateAccountType(a.account_type, a.type_label) : (a.type_label || a.account_type);
      filterSelect.innerHTML = `<option value="ALL">${this.escapeHtml(allAccLabel)}</option>` +
        this.state.accounts.map(acc => `<option value="${acc.id}">${this.escapeHtml(acc.name)} (${this.escapeHtml(accTypeOf(acc))})</option>`).join('');
      filterSelect.value = curFilterVal;
    }

    const calAccFilter = document.getElementById('calendar-account-filter');
    if (calAccFilter) {
      let curCalVal = (this.state.calendarState && this.state.calendarState.accountId) || calAccFilter.value || 'ALL';
      if (curCalVal !== 'ALL' && !this.state.accounts.some(a => String(a.id) === String(curCalVal))) {
        curCalVal = 'ALL';
        if (this.state.calendarState) this.state.calendarState.accountId = 'ALL';
      }
      calAccFilter.innerHTML = '<option value="ALL">All accounts</option>' +
        this.state.accounts.map(acc => `<option value="${acc.id}">${this.escapeHtml(acc.name)}</option>`).join('');
      calAccFilter.value = curCalVal;
    }

    const calFormAcc = document.getElementById('cal-form-account');
    if (calFormAcc) {
      const curFormAcc = calFormAcc.value || '';
      calFormAcc.innerHTML = '<option value="">No specific account</option>' +
        this.state.accounts.map(acc => `<option value="${acc.id}">${this.escapeHtml(acc.name)}</option>`).join('');
      if (curFormAcc && this.state.accounts.some(a => String(a.id) === String(curFormAcc))) {
        calFormAcc.value = curFormAcc;
      }
    }

    const anaAccFilter = document.getElementById('analytics-account-filter');
    if (anaAccFilter) {
      const curAnaVal = anaAccFilter.value || 'ALL';
      anaAccFilter.innerHTML = '<option value="ALL">All Accounts & Wallets</option>';
      this.state.accounts.forEach(acc => {
        anaAccFilter.innerHTML += `<option value="${acc.id}">${this.escapeHtml(acc.name)} (${acc.type_label})</option>`;
      });
      anaAccFilter.value = curAnaVal;
    }

    if (formSelect) {
      const curFormVal = formSelect.value;
      formSelect.innerHTML = '';
      if (this.state.accounts.length === 0) {
        formSelect.innerHTML = '<option value="">No account available - Create one first</option>';
      } else {
        this.state.accounts.forEach(acc => {
          formSelect.innerHTML += `<option value="${acc.id}">${this.escapeHtml(acc.name)} (${acc.type_label})</option>`;
        });
        const defAcc = this.state.accounts.find(a => a.is_default) || this.state.accounts[0];
        if (curFormVal && this.state.accounts.some(a => String(a.id) === String(curFormVal))) {
          formSelect.value = curFormVal;
        } else if (defAcc) {
          formSelect.value = defAcc.id;
        }
      }
    }

    if (editAccSelect) {
      const curEditAcc = editAccSelect.value;
      editAccSelect.innerHTML = '';
      this.state.accounts.forEach(acc => {
        editAccSelect.innerHTML += `<option value="${acc.id}">${this.escapeHtml(acc.name)} (${acc.type_label})</option>`;
      });
      if (curEditAcc && this.state.accounts.some(a => String(a.id) === String(curEditAcc))) {
        editAccSelect.value = curEditAcc;
      }
    }

    if (editDestSelect) {
      const curEditDest = editDestSelect.value;
      editDestSelect.innerHTML = '';
      this.state.accounts.forEach(acc => {
        editDestSelect.innerHTML += `<option value="${acc.id}">${this.escapeHtml(acc.name)} (${acc.type_label})</option>`;
      });
      if (curEditDest && this.state.accounts.some(a => String(a.id) === String(curEditDest))) {
        editDestSelect.value = curEditDest;
      }
    }

    if (xferFrom && xferTo) {
      const curFrom = xferFrom.value;
      const curTo = xferTo.value;
      xferFrom.innerHTML = '';
      xferTo.innerHTML = '';
      this.state.accounts.forEach(acc => {
        xferFrom.innerHTML += `<option value="${acc.id}">${this.escapeHtml(acc.name)} (${acc.type_label})</option>`;
        xferTo.innerHTML += `<option value="${acc.id}">${this.escapeHtml(acc.name)} (${acc.type_label})</option>`;
      });
      if (curFrom && this.state.accounts.some(a => String(a.id) === String(curFrom))) {
        xferFrom.value = curFrom;
      }
      if (curTo && this.state.accounts.some(a => String(a.id) === String(curTo))) {
        xferTo.value = curTo;
      } else if (this.state.accounts.length > 1) {
        xferTo.selectedIndex = 1;
      }
    }

    // Funding source for goal creation (exclude other savings wallets and credit cards)
    if (goalAccount) {
      const curVal = goalAccount.value;
      goalAccount.innerHTML = '<option value="">Do not deduct from an account</option>';
      const fundAccounts = this.state.accounts.filter(a => !a.is_savings_wallet && a.account_type !== 'credit_card');
      fundAccounts.forEach(acc => {
        goalAccount.innerHTML += `<option value="${acc.id}">${this.escapeHtml(acc.name)} (${this.state.user.currency}${acc.current_balance.toLocaleString('en-IN', {minimumFractionDigits: 2})})</option>`;
      });
      if (curVal && fundAccounts.some(a => String(a.id) === String(curVal))) {
        goalAccount.value = curVal;
      }
    }

    // Add Money source account
    if (addMoneySource) {
      const curVal = addMoneySource.value;
      addMoneySource.innerHTML = '';
      const fundAccounts = this.state.accounts.filter(a => !a.is_savings_wallet && a.account_type !== 'credit_card');
      if (fundAccounts.length === 0) {
        addMoneySource.innerHTML = '<option value="">No funding account available</option>';
      } else {
        fundAccounts.forEach(acc => {
          addMoneySource.innerHTML += `<option value="${acc.id}">${this.escapeHtml(acc.name)} (Available: ${this.state.user.currency}${acc.current_balance.toLocaleString('en-IN', {minimumFractionDigits: 2})})</option>`;
        });
        if (curVal && fundAccounts.some(a => String(a.id) === String(curVal))) {
          addMoneySource.value = curVal;
        }
      }
    }

    // Withdraw destination account
    if (withdrawDest) {
      const curVal = withdrawDest.value;
      withdrawDest.innerHTML = '';
      const destAccounts = this.state.accounts.filter(a => !a.is_savings_wallet && a.account_type !== 'credit_card');
      if (destAccounts.length === 0) {
        withdrawDest.innerHTML = '<option value="">No destination account available</option>';
      } else {
        destAccounts.forEach(acc => {
          withdrawDest.innerHTML += `<option value="${acc.id}">${this.escapeHtml(acc.name)} (${this.state.user.currency}${acc.current_balance.toLocaleString('en-IN', {minimumFractionDigits: 2})})</option>`;
        });
        if (curVal && destAccounts.some(a => String(a.id) === String(curVal))) {
          withdrawDest.value = curVal;
        }
      }
    }

    // Delete goal return destination account
    if (deleteDest) {
      const curVal = deleteDest.value;
      deleteDest.innerHTML = '';
      const returnAccounts = this.state.accounts.filter(a => !a.is_savings_wallet && a.account_type !== 'credit_card');
      if (returnAccounts.length === 0) {
        deleteDest.innerHTML = '<option value="">No return account available</option>';
      } else {
        returnAccounts.forEach(acc => {
          deleteDest.innerHTML += `<option value="${acc.id}">${this.escapeHtml(acc.name)} (${acc.type_label} - ${this.state.user.currency}${acc.current_balance.toLocaleString('en-IN', {minimumFractionDigits: 2})})</option>`;
        });
        if (curVal && returnAccounts.some(a => String(a.id) === String(curVal))) {
          deleteDest.value = curVal;
        }
      }
    }

    if (goalActionAcc) {
      const curVal = goalActionAcc.value;
      goalActionAcc.innerHTML = '<option value="">Select Account / Wallet (Optional)</option>';
      this.state.accounts.forEach(acc => {
        goalActionAcc.innerHTML += `<option value="${acc.id}">${this.escapeHtml(acc.name)} (${acc.type_label})</option>`;
      });
      if (curVal) goalActionAcc.value = curVal;
    }

    this.populateSimulatorAccounts();
  },

  openAddAccountModal: function() {
    document.getElementById('acc-form-name').value = '';
    document.getElementById('acc-form-type').value = 'savings';
    document.getElementById('acc-form-balance').value = '0.00';
    document.getElementById('acc-form-default').checked = false;
    this.syncColorSwatches('#3B82F6');
    this.openModal('add-account-modal');
  },

  submitAccountForm: function(e) {
    e.preventDefault();
    const name = document.getElementById('acc-form-name').value.trim();
    const account_type = document.getElementById('acc-form-type').value;
    const initial_balance = parseFloat(document.getElementById('acc-form-balance').value) || 0;
    const color = document.getElementById('acc-form-color').value;
    const is_default = document.getElementById('acc-form-default').checked;

    if (!name) {
      this.showToast('Validation Error', 'Please enter an account name.', 'warning');
      return;
    }

    fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        account_type,
        initial_balance,
        color,
        is_default
      })
    }).then(r => r.json()).then(res => {
      if (res.success) {
        this.closeModal('add-account-modal');
        this.showToast(
          window.MoneyTrackI18n ? window.MoneyTrackI18n.t('toast.account_created', 'Account Created') : 'Account Created',
          `Account "${name}" created successfully with initial balance ₹${initial_balance.toLocaleString()}.`,
          'success'
        );
        this.refreshAllData();
      } else {
        this.showToast('Error', res.error || 'Failed to create account.', 'danger');
      }
    }).catch(err => {
      this.showToast('Error', 'Failed to save account.', 'danger');
    });
  },

  deleteAccount: function(accId, accName) {
    const acc = (this.state.accounts || []).find(a => String(a.id) === String(accId));
    const displayName = accName || (acc ? acc.name : 'this account');
    this.openConfirmModal(
      'Delete Account',
      `Delete "${displayName}"? Existing transactions assigned to this account will remain in your ledger.`,
      'Delete Account',
      () => {
        fetch('/api/accounts/' + accId, { method: 'DELETE' })
          .then(r => r.json())
          .then(res => {
            if (res.success) {
              if (String(this.state.selectedMoneyAccountId) === String(accId)) {
                this.state.selectedMoneyAccountId = 'ALL';
              }
              this.showToast('Account Deleted', `"${displayName}" was removed.`, 'info');
              this.refreshAllData();
            } else {
              this.showToast('Delete Failed', res.error || 'Failed to delete account.', 'danger');
            }
          })
          .catch(() => {
            this.showToast('Delete Failed', 'An unexpected error occurred while deleting the account.', 'danger');
          });
      }
    );
  },

  filterByAccount: function(accId) {
    const nextRaw = (accId === 'ALL' || accId === null || accId === undefined) ? 'ALL' : String(accId);
    if (nextRaw === 'ALL') {
      this.state.selectedMoneyAccountId = 'ALL';
    } else if (String(this.state.selectedMoneyAccountId) === nextRaw) {
      this.state.selectedMoneyAccountId = 'ALL';
    } else {
      this.state.selectedMoneyAccountId = nextRaw;
    }

    const filterSelect = document.getElementById('tx-account-filter');
    if (filterSelect) {
      filterSelect.value = this.state.selectedMoneyAccountId;
    }
    this.renderMoneySummaryStrip();
    this.renderAccounts();
    this.renderTransactionsTable();
  },

  onAccountFilterSelect: function(val) {
    this.state.selectedMoneyAccountId = val || 'ALL';
    this.renderMoneySummaryStrip();
    this.renderAccounts();
    this.renderTransactionsTable();
  },

  clearSearch: function() {
    const input = document.getElementById('tx-search-input');
    if (input) {
      input.value = '';
      input.focus();
    }
    this.renderTransactionsTable();
  },

  resetAllFilters: function() {
    this.state.selectedMoneyAccountId = 'ALL';
    const searchInput = document.getElementById('tx-search-input');
    const accFilter = document.getElementById('tx-account-filter');
    const catFilter = document.getElementById('tx-category-filter');
    const sortFilter = document.getElementById('tx-sort-filter');
    if (searchInput) searchInput.value = '';
    if (accFilter) accFilter.value = 'ALL';
    if (catFilter) catFilter.value = 'ALL';
    if (sortFilter) sortFilter.value = 'date_desc';
    this.renderMoneySummaryStrip();
    this.renderAccounts();
    this.filterTransactionsTab('all');
  },

  openTransferModal: function(preselectedFromId = null) {
    if (this.state.accounts.length < 2) {
      this.showToast('Transfer Requires 2 Accounts', 'Please create at least 2 accounts or wallets before making a transfer.', 'warning');
      return;
    }
    this.populateAccountSelects();
    if (preselectedFromId) {
      const fromEl = document.getElementById('transfer-form-from');
      if (fromEl) fromEl.value = String(preselectedFromId);
    }
    document.getElementById('transfer-form-amount').value = '';
    document.getElementById('transfer-form-desc').value = '';
    document.getElementById('transfer-form-date').value = new Date().toISOString().split('T')[0];
    const errEl = document.getElementById('transfer-form-error');
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
    this.openModal('transfer-modal');
  },

  submitTransferForm: function(e) {
    e.preventDefault();
    const fromId = parseInt(document.getElementById('transfer-form-from').value);
    const toId = parseInt(document.getElementById('transfer-form-to').value);
    const amount = parseFloat(document.getElementById('transfer-form-amount').value);
    const date = document.getElementById('transfer-form-date').value;
    const note = document.getElementById('transfer-form-desc').value.trim();
    const errEl = document.getElementById('transfer-form-error');

    if (!fromId || !toId || fromId === toId) {
      if (errEl) {
        errEl.textContent = 'Source and destination accounts must be different.';
        errEl.classList.remove('hidden');
      }
      this.showToast('Validation Error', 'Source and destination accounts must be different.', 'warning');
      return;
    }
    if (isNaN(amount) || amount <= 0) {
      if (errEl) {
        errEl.textContent = 'Please enter a valid transfer amount greater than 0.';
        errEl.classList.remove('hidden');
      }
      this.showToast('Validation Error', 'Please enter a valid transfer amount greater than 0.', 'warning');
      return;
    }

    fetch('/api/accounts/transfer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from_account_id: fromId,
        to_account_id: toId,
        amount: amount,
        date: date,
        note: note
      })
    })
      .then(r => r.json())
      .then(res => {
        if (res.success) {
          this.closeModal('transfer-modal');
          this.showToast(
            window.MoneyTrackI18n ? window.MoneyTrackI18n.t('toast.transfer_completed', 'Transfer Completed') : 'Transfer Completed',
            `Transferred ${this.state.user.currency}${amount.toLocaleString()} between accounts successfully.`,
            'success'
          );
          this.refreshAllData();
        } else {
          const errMsg = res.error || 'Failed to complete transfer.';
          if (errEl) {
            errEl.textContent = errMsg;
            errEl.classList.remove('hidden');
          }
          this.showToast('Transfer Error', errMsg, 'danger');
        }
      })
      .catch(err => {
        console.error('Transfer error:', err);
        const errMsg = 'An unexpected error occurred while executing the transfer.';
        if (errEl) {
          errEl.textContent = errMsg;
          errEl.classList.remove('hidden');
        }
        this.showToast('Transfer Failed', errMsg, 'danger');
      });
  },

  // ==========================================
  // Transactions Management
  // ==========================================
  filterTransactionsTab: function(tab) {
    this.state.transactionsFilter = tab;
    document.querySelectorAll('.money-tab-btn').forEach(btn => {
      btn.classList.remove('bg-white', 'dark:bg-slate-800', 'text-slate-900', 'dark:text-white', 'shadow-sm', 'font-semibold', 'bg-brand-600');
      btn.classList.add('text-slate-600', 'dark:text-slate-400', 'hover:text-slate-900', 'dark:hover:text-white', 'font-medium');
    });
    const activeBtn = document.getElementById('tab-btn-' + tab);
    if (activeBtn) {
      activeBtn.classList.remove('text-slate-600', 'dark:text-slate-400', 'hover:text-slate-900', 'dark:hover:text-white', 'font-medium');
      activeBtn.classList.add('bg-white', 'dark:bg-slate-800', 'text-slate-900', 'dark:text-white', 'shadow-sm', 'font-semibold');
    }
    this.renderTransactionsTable();
  },

  renderTransactionsTable: function() {
    const tbody = document.getElementById('transactions-table-body');
    const mobileList = document.getElementById('transactions-mobile-list');
    const emptyState = document.getElementById('tx-empty-state');
    const emptyTitle = document.getElementById('tx-empty-title');
    const emptyDesc = document.getElementById('tx-empty-desc');
    const emptyActionBtn = document.getElementById('tx-empty-action-btn');
    const visibleCountEl = document.getElementById('tx-visible-count');
    const resetBtn = document.getElementById('tx-reset-filters-btn');
    const searchInput = document.getElementById('tx-search-input');
    const searchClearBtn = document.getElementById('tx-search-clear-btn');
    const catSelect = document.getElementById('tx-category-filter');
    const accSelect = document.getElementById('tx-account-filter');
    const sortSelect = document.getElementById('tx-sort-filter');

    if (!tbody) return;

    const allTxs = this.state.transactions || [];
    const curr = (this.state.user && this.state.user.currency) ? this.state.user.currency : '₹';

    // Dynamically sync category dropdown with existing transaction categories
    let catFilter = catSelect ? catSelect.value : 'ALL';
    if (catSelect) {
      const catSet = new Set();
      allTxs.forEach(t => { if (t.category) catSet.add(t.category); });
      const sortedCats = Array.from(catSet).sort((a, b) => a.localeCompare(b));
      if (catFilter !== 'ALL' && !catSet.has(catFilter)) {
        catFilter = 'ALL';
      }
      catSelect.innerHTML = '<option value="ALL">All Categories</option>' +
        sortedCats.map(c => `<option value="${this.escapeHtml(c)}">${this.escapeHtml(c)}</option>`).join('');
      catSelect.value = catFilter;
    }

    const searchRaw = searchInput ? (searchInput.value || '') : '';
    const search = searchRaw.trim().toLowerCase();
    const accFilter = this.state.selectedMoneyAccountId || (accSelect ? accSelect.value : 'ALL') || 'ALL';
    if (accSelect && accSelect.value !== accFilter) {
      accSelect.value = accFilter;
    }
    const sortMode = sortSelect ? (sortSelect.value || 'date_desc') : 'date_desc';

    if (searchClearBtn) {
      searchClearBtn.classList.toggle('hidden', searchRaw.length === 0);
    }

    const hasActiveFilters = (
      this.state.transactionsFilter !== 'all' ||
      accFilter !== 'ALL' ||
      catFilter !== 'ALL' ||
      search.length > 0 ||
      sortMode !== 'date_desc'
    );
    if (resetBtn) {
      resetBtn.classList.toggle('hidden', !hasActiveFilters);
    }

    const typeIcons = {
      'savings': '<svg class="w-3 h-3 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><path d="M3 21h18M3 10h18M5 10v11M19 10v11M9 10v11M15 10v11M12 3l9 5H3l9-5z"/></svg>',
      'current': '<svg class="w-3 h-3 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8M15 18h-5M10 6h8v4h-8V6z"/></svg>',
      'cash': '<svg class="w-3 h-3 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/></svg>',
      'credit_card': '<svg class="w-3 h-3 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>',
      'wallet': '<svg class="w-3 h-3 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><path d="M20 7h-7m-4 0H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zM16 13h.01"/></svg>',
      'investment': '<svg class="w-3 h-3 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>'
    };

    const filtered = allTxs.filter(tx => {
      const descLower = (tx.description || '').toLowerCase();
      const catLower = (tx.category || '').toLowerCase();
      const accLower = (tx.source_account_name || tx.account_name || '').toLowerCase();
      const destLower = (tx.dest_account_name || tx.dest_name || '').toLowerCase();
      const dateLower = (tx.date || '').toLowerCase();

      if (this.state.transactionsFilter === 'income' && tx.type !== 'income') return false;
      if (this.state.transactionsFilter === 'expense' && tx.type !== 'expense') return false;
      if (this.state.transactionsFilter === 'transfer' && tx.type !== 'transfer') return false;
      if (this.state.transactionsFilter === 'subscriptions' && !(tx.category === 'Bills & Utilities' || descLower.includes('pass') || descLower.includes('sub'))) return false;
      if (catFilter !== 'ALL' && tx.category !== catFilter) return false;
      if (accFilter !== 'ALL' && String(tx.account_id) !== String(accFilter) && String(tx.destination_account_id) !== String(accFilter)) return false;
      if (search && !descLower.includes(search) && !catLower.includes(search) && !accLower.includes(search) && !destLower.includes(search) && !dateLower.includes(search)) return false;
      return true;
    });

    filtered.sort((a, b) => {
      const dateA = a.date || '';
      const dateB = b.date || '';
      const amtA = Number(a.amount) || 0;
      const amtB = Number(b.amount) || 0;
      const idA = Number(a.id) || 0;
      const idB = Number(b.id) || 0;

      switch (sortMode) {
        case 'date_asc':
          return dateA !== dateB ? dateA.localeCompare(dateB) : (idA - idB);
        case 'amount_desc':
          return amtB !== amtA ? (amtB - amtA) : (dateB !== dateA ? dateB.localeCompare(dateA) : idB - idA);
        case 'amount_asc':
          return amtA !== amtB ? (amtA - amtB) : (dateB !== dateA ? dateB.localeCompare(dateA) : idB - idA);
        case 'date_desc':
        default:
          return dateB !== dateA ? dateB.localeCompare(dateA) : (idB - idA);
      }
    });

    if (visibleCountEl) {
      visibleCountEl.textContent = `${filtered.length} ${filtered.length === 1 ? 'entry' : 'entries'}`;
    }

    if (filtered.length === 0) {
      tbody.innerHTML = '';
      if (mobileList) mobileList.innerHTML = '';
      if (emptyState) {
        emptyState.classList.remove('hidden');
        if (allTxs.length === 0) {
          if (emptyTitle) emptyTitle.textContent = 'No transactions recorded yet';
          if (emptyDesc) emptyDesc.textContent = 'Add your first income or expense entry to start building your ledger.';
          if (emptyActionBtn) {
            emptyActionBtn.textContent = 'Add First Transaction';
            emptyActionBtn.onclick = () => MoneyTrackApp.openAddTransactionModal('expense');
          }
        } else {
          if (emptyTitle) emptyTitle.textContent = 'No matching transactions';
          if (emptyDesc) emptyDesc.textContent = 'Try adjusting your search query or clearing active filters.';
          if (emptyActionBtn) {
            emptyActionBtn.textContent = 'Clear Filters';
            emptyActionBtn.onclick = () => MoneyTrackApp.resetAllFilters();
          }
        }
      }
      return;
    }

    if (emptyState) emptyState.classList.add('hidden');

    const desktopRows = [];
    const mobileCards = [];

    filtered.forEach(tx => {
      const isIncome = tx.type === 'income';
      const isTransfer = tx.type === 'transfer';
      const sourceName = tx.source_account_name || tx.account_name || 'Account';
      const destName = tx.dest_account_name || tx.dest_name || 'Destination';
      const sourceIcon = typeIcons[tx.account_type] || '<svg class="w-3 h-3 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>';
      const destIcon = typeIcons[tx.dest_type] || '<svg class="w-3 h-3 stroke-current fill-none stroke-2 inline-block" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>';
      const formattedAmt = `${this.escapeHtml(curr)}${this.formatMoneyAmount(tx.amount)}`;
      const safeId = this.escapeHtml(tx.id);

      let amtDisplay = '';
      let amtColor = '';
      let dirBadge = '';
      let subtitleHtml = '';
      let accountHtml = '';
      let mobileAccText = '';

      if (isTransfer) {
        if (accFilter !== 'ALL') {
          if (String(tx.account_id) === String(accFilter)) {
            amtDisplay = `-${formattedAmt}`;
            amtColor = 'text-slate-900 dark:text-white font-semibold';
            dirBadge = '<span class="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0"><svg class="w-3.5 h-3.5 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg></span>';
            subtitleHtml = '<span class="text-[10px] font-medium text-amber-600 dark:text-amber-400">Transfer Out</span>';
            accountHtml = `
              <span class="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-gray-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-gray-200/70 dark:border-slate-700/70">
                <span class="text-slate-400">To</span>
                <span>${destIcon}</span>
                <span class="truncate max-w-[120px]">${this.escapeHtml(destName)}</span>
              </span>
            `;
            mobileAccText = `To ${this.escapeHtml(destName)}`;
          } else {
            amtDisplay = `+${formattedAmt}`;
            amtColor = 'text-brand-600 dark:text-brand-400 font-semibold';
            dirBadge = '<span class="w-7 h-7 rounded-lg bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0"><svg class="w-3.5 h-3.5 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><line x1="17" y1="7" x2="7" y2="17"/><polyline points="17 17 7 17 7 7"/></svg></span>';
            subtitleHtml = '<span class="text-[10px] font-medium text-brand-600 dark:text-brand-400">Transfer In</span>';
            accountHtml = `
              <span class="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300 border border-brand-200/70 dark:border-brand-800/70">
                <span class="text-brand-600/70 dark:text-brand-400/70">From</span>
                <span>${sourceIcon}</span>
                <span class="truncate max-w-[120px]">${this.escapeHtml(sourceName)}</span>
              </span>
            `;
            mobileAccText = `From ${this.escapeHtml(sourceName)}`;
          }
        } else {
          amtDisplay = `&harr; ${formattedAmt}`;
          amtColor = 'text-blue-600 dark:text-blue-400 font-semibold';
          dirBadge = '<span class="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0"><svg class="w-3.5 h-3.5 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><path d="M7 16V4M7 4L3 8M7 4L11 8M17 8V20M17 20L21 16M17 20L13 16"/></svg></span>';
          subtitleHtml = '<span class="text-[10px] font-medium text-blue-600 dark:text-blue-400">Internal Transfer</span>';
          accountHtml = `
            <div class="inline-flex items-center space-x-1 text-[10px]">
              <span class="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded-md font-medium bg-gray-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-gray-200/70 dark:border-slate-700/70">
                <span>${sourceIcon}</span>
                <span class="truncate max-w-[85px]">${this.escapeHtml(sourceName)}</span>
              </span>
              <span class="text-slate-400 font-bold">&rarr;</span>
              <span class="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded-md font-medium bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/70">
                <span>${destIcon}</span>
                <span class="truncate max-w-[85px]">${this.escapeHtml(destName)}</span>
              </span>
            </div>
          `;
          mobileAccText = `${this.escapeHtml(sourceName)} &rarr; ${this.escapeHtml(destName)}`;
        }
      } else if (isIncome) {
        amtDisplay = `+${formattedAmt}`;
        amtColor = 'text-brand-600 dark:text-brand-400 font-semibold';
        dirBadge = '<span class="w-7 h-7 rounded-lg bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0"><svg class="w-3.5 h-3.5 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg></span>';
        subtitleHtml = '<span class="text-[10px] font-medium text-brand-600 dark:text-brand-400">Income</span>';
        accountHtml = `
          <span class="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-gray-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-gray-200/70 dark:border-slate-700/70">
            <span>${sourceIcon}</span>
            <span class="truncate max-w-[130px]">${this.escapeHtml(sourceName)}</span>
          </span>
        `;
        mobileAccText = this.escapeHtml(sourceName);
      } else {
        const isOptional = String(tx.typeTag || '').toLowerCase() === 'optional';
        const dotColor = isOptional ? 'bg-amber-400' : 'bg-slate-400 dark:bg-slate-500';
        const tagText = isOptional ? 'Want' : 'Need';
        amtDisplay = `-${formattedAmt}`;
        amtColor = 'text-slate-900 dark:text-white font-semibold';
        dirBadge = '<span class="w-7 h-7 rounded-lg bg-gray-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0"><svg class="w-3.5 h-3.5 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/></svg></span>';
        subtitleHtml = `<span class="inline-flex items-center space-x-1 text-[10px] font-medium text-slate-500 dark:text-slate-400"><span class="w-1.5 h-1.5 rounded-full ${dotColor}"></span><span>${tagText}</span></span>`;
        accountHtml = `
          <span class="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-gray-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-gray-200/70 dark:border-slate-700/70">
            <span>${sourceIcon}</span>
            <span class="truncate max-w-[130px]">${this.escapeHtml(sourceName)}</span>
          </span>
        `;
        mobileAccText = this.escapeHtml(sourceName);
      }

      desktopRows.push(`
        <tr class="hover:bg-gray-50/70 dark:hover:bg-slate-900/40 transition">
          <td class="py-3 px-4 font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">${this.escapeHtml(tx.date)}</td>
          <td class="py-3 px-4">
            <div class="flex items-center space-x-2.5 min-w-[160px]">
              ${dirBadge}
              <div class="min-w-0">
                <div class="font-semibold text-slate-900 dark:text-white truncate max-w-[260px]">${this.escapeHtml(tx.description)}</div>
                ${subtitleHtml}
              </div>
            </div>
          </td>
          <td class="py-3 px-4 whitespace-nowrap">
            <span class="px-2 py-0.5 rounded-md text-[10px] font-medium bg-gray-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-gray-200/60 dark:border-slate-700/60">${this.escapeHtml(tx.category)}</span>
          </td>
          <td class="py-3 px-4 whitespace-nowrap">${accountHtml}</td>
          <td class="py-3 px-4 text-right whitespace-nowrap tabular-nums ${amtColor}">${amtDisplay}</td>
          <td class="py-3 px-4 text-right whitespace-nowrap">
            <button type="button" onclick="MoneyTrackApp.openEditTransactionModal('${safeId}')" class="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-gray-100 dark:hover:bg-slate-800 transition mr-0.5" title="Edit Transaction" aria-label="Edit transaction">
              <svg class="w-3.5 h-3.5 stroke-current fill-none stroke-2 inline" viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
            </button>
            <button type="button" onclick="MoneyTrackApp.deleteTransaction('${safeId}')" class="p-1.5 rounded-lg text-slate-400 hover:text-accent-rose hover:bg-rose-50 dark:hover:bg-rose-950/30 transition" title="Delete Transaction" aria-label="Delete transaction">
              <svg class="w-3.5 h-3.5 stroke-current fill-none stroke-2 inline" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </td>
        </tr>
      `);

      mobileCards.push(`
        <div class="p-4 flex flex-col gap-2.5 hover:bg-gray-50/50 dark:hover:bg-slate-900/30 transition">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center space-x-2.5 min-w-0">
              ${dirBadge}
              <div class="min-w-0">
                <div class="text-xs font-semibold text-slate-900 dark:text-white truncate">${this.escapeHtml(tx.description)}</div>
                <div class="flex items-center space-x-1.5 mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                  <span class="tabular-nums">${this.escapeHtml(tx.date)}</span>
                  <span>&middot;</span>
                  <span class="truncate">${this.escapeHtml(tx.category)}</span>
                </div>
              </div>
            </div>
            <div class="text-right shrink-0">
              <div class="text-xs tabular-nums ${amtColor}">${amtDisplay}</div>
              <div class="mt-0.5">${subtitleHtml}</div>
            </div>
          </div>
          <div class="flex items-center justify-between pl-9">
            <span class="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[65%]">${mobileAccText}</span>
            <div class="flex items-center space-x-1 shrink-0">
              <button type="button" onclick="MoneyTrackApp.openEditTransactionModal('${safeId}')" class="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-gray-100 dark:hover:bg-slate-800 transition" aria-label="Edit transaction">
                <svg class="w-3.5 h-3.5 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
              </button>
              <button type="button" onclick="MoneyTrackApp.deleteTransaction('${safeId}')" class="p-1.5 rounded-lg text-slate-400 hover:text-accent-rose hover:bg-rose-50 dark:hover:bg-rose-950/30 transition" aria-label="Delete transaction">
                <svg class="w-3.5 h-3.5 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              </button>
            </div>
          </div>
        </div>
      `);
    });

    tbody.innerHTML = desktopRows.join('');
    if (mobileList) mobileList.innerHTML = mobileCards.join('');
  },

  setAddTxType: function(type) {
    const normalized = type === 'income' ? 'income' : 'expense';
    const typeInput = document.getElementById('tx-form-type');
    const titleEl = document.getElementById('tx-modal-title');
    const submitBtn = document.getElementById('tx-form-submit-btn');
    const descInput = document.getElementById('tx-form-desc');
    const amountInput = document.getElementById('tx-form-amount');
    const necContainer = document.getElementById('tx-form-necessity-container');
    const swExpense = document.getElementById('add-tx-switch-expense');
    const swIncome = document.getElementById('add-tx-switch-income');
    const catSelect = document.getElementById('tx-form-category');

    if (typeInput) typeInput.value = normalized;
    if (titleEl) titleEl.textContent = normalized === 'income' ? 'Add Income' : 'Add Expense';
    if (submitBtn) submitBtn.textContent = normalized === 'income' ? 'Save Income' : 'Save Expense';

    const activeCls = ['bg-white', 'dark:bg-slate-800', 'text-slate-900', 'dark:text-white', 'shadow-sm', 'font-semibold'];
    const inactiveCls = ['text-slate-500', 'dark:text-slate-400', 'hover:text-slate-800', 'dark:hover:text-slate-200', 'font-medium'];

    if (swExpense && swIncome) {
      if (normalized === 'income') {
        swIncome.classList.remove(...inactiveCls);
        swIncome.classList.add(...activeCls);
        swExpense.classList.remove(...activeCls);
        swExpense.classList.add(...inactiveCls);
      } else {
        swExpense.classList.remove(...inactiveCls);
        swExpense.classList.add(...activeCls);
        swIncome.classList.remove(...activeCls);
        swIncome.classList.add(...inactiveCls);
      }
    }

    if (normalized === 'income') {
      if (descInput) descInput.placeholder = 'e.g. Monthly Salary, Freelance Payment, Investment Dividend';
      if (amountInput) amountInput.placeholder = '50000.00';
      if (necContainer) necContainer.classList.add('hidden');
    } else {
      if (descInput) descInput.placeholder = 'e.g. Grocery Shopping, Electric Bill, Restaurant Dinner';
      if (amountInput) amountInput.placeholder = '1500.00';
      if (necContainer) necContainer.classList.remove('hidden');
    }

    if (catSelect) {
      const cats = normalized === 'income'
        ? ['Salary', 'Freelance', 'Investments', 'Rental', 'Bonus', 'Gifts', 'Other Income']
        : ['Housing', 'Food & Dining', 'Transportation', 'Bills & Utilities', 'Healthcare', 'Entertainment', 'Shopping', 'Personal', 'Education', 'Debt & Loans', 'Savings & Investments', 'Other'];
      catSelect.innerHTML = cats.map(c => `<option value="${this.escapeHtml(c)}">${this.escapeHtml(c)}</option>`).join('');
    }
  },

  openAddTransactionModal: function(type) {
    // Check if user has accounts created
    if (this.state.accounts.length === 0) {
      this.openModal('account-required-modal');
      return;
    }

    document.getElementById('tx-form-date').value = new Date().toISOString().split('T')[0];
    document.getElementById('tx-form-amount').value = '';
    document.getElementById('tx-form-desc').value = '';

    const warningEl = document.getElementById('tx-no-account-warning');
    const submitBtn = document.getElementById('tx-form-submit-btn');

    if (warningEl) warningEl.classList.add('hidden');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.classList.remove('opacity-50', 'cursor-not-allowed');
    }

    this.setAddTxType(type === 'income' ? 'income' : 'expense');
    this.populateAccountSelects();

    // If user is scoped to a single account in Money & Transactions, preselect it in the add form
    const formAcc = document.getElementById('tx-form-account');
    if (formAcc && this.state.selectedMoneyAccountId && this.state.selectedMoneyAccountId !== 'ALL') {
      if (this.state.accounts.some(a => String(a.id) === String(this.state.selectedMoneyAccountId))) {
        formAcc.value = String(this.state.selectedMoneyAccountId);
      }
    }

    this.openModal('add-tx-modal');
  },

  submitTransactionForm: function(e) {
    e.preventDefault();
    if (this.state.accounts.length === 0) {
      this.closeModal('add-tx-modal');
      this.openModal('account-required-modal');
      return;
    }

    const type = document.getElementById('tx-form-type').value;
    const amount = parseFloat(document.getElementById('tx-form-amount').value);
    const desc = document.getElementById('tx-form-desc').value.trim();
    const category = document.getElementById('tx-form-category').value;
    const date = document.getElementById('tx-form-date').value;
    const typeTagInput = document.querySelector('input[name="tx_type_tag"]:checked');
    const typeTag = type === 'income' ? 'necessary' : (typeTagInput ? typeTagInput.value : 'necessary');
    const accountEl = document.getElementById('tx-form-account');
    const account_id = accountEl && accountEl.value ? parseInt(accountEl.value) : null;

    if (!account_id) {
      this.showToast('Account Required', 'Please select or create an account or wallet first.', 'warning');
      return;
    }
    if (isNaN(amount) || amount <= 0) {
      this.showToast('Validation Error', 'Please enter a valid amount greater than 0.', 'warning');
      return;
    }
    if (!desc) {
      this.showToast('Validation Error', 'Please enter a transaction description.', 'warning');
      return;
    }

    fetch('/api/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, amount, description: desc, category, date, typeTag, account_id })
    }).then(r => r.json()).then(res => {
      if (res.success) {
        this.closeModal('add-tx-modal');
        this.showToast(
          window.MoneyTrackI18n ? window.MoneyTrackI18n.t('toast.tx_saved', 'Transaction Saved') : 'Transaction Saved',
          `${type === 'income' ? 'Income' : 'Expense'} of ${this.state.user.currency}${amount.toLocaleString()} saved.`,
          'success'
        );
        this.refreshAllData();
      } else {
        this.showToast('Error', res.error || 'Failed to save transaction.', 'danger');
      }
    }).catch(err => {
      this.showToast('Error', 'Failed to save transaction.', 'danger');
    });
  },

  // ==========================================
  // Complete Transaction Editing Custom GUI
  // ==========================================
  openEditTransactionModal: function(id) {
    const tx = this.state.transactions.find(t => String(t.id) === String(id));
    if (!tx) {
      this.showToast('Error', 'Transaction not found.', 'danger');
      return;
    }

    this.populateAccountSelects();

    document.getElementById('edit-tx-id').value = tx.id;
    document.getElementById('edit-tx-type').value = tx.type;
    document.getElementById('edit-tx-amount').value = tx.amount;
    document.getElementById('edit-tx-desc').value = tx.description;
    document.getElementById('edit-tx-date').value = tx.date;

    const titleEl = document.getElementById('edit-tx-modal-title');
    const catGroup = document.getElementById('edit-tx-category-group');
    const catSelect = document.getElementById('edit-tx-category');
    const accLabel = document.getElementById('edit-tx-account-label');
    const accSelect = document.getElementById('edit-tx-account');
    const destContainer = document.getElementById('edit-tx-dest-account-container');
    const destSelect = document.getElementById('edit-tx-dest-account');
    const necContainer = document.getElementById('edit-tx-necessity-container');
    const errEl = document.getElementById('edit-tx-error');

    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }

    // Set accounts
    if (accSelect && tx.account_id) {
      accSelect.value = String(tx.account_id);
    }

    if (tx.type === 'transfer') {
      if (titleEl) titleEl.textContent = 'Edit Transfer';
      if (accLabel) accLabel.textContent = 'Source Account / Wallet (From)';
      if (destContainer) destContainer.classList.remove('hidden');
      if (destSelect && tx.destination_account_id) {
        destSelect.value = String(tx.destination_account_id);
      }
      if (necContainer) necContainer.classList.add('hidden');
      if (catGroup) catGroup.classList.add('hidden');
    } else {
      if (destContainer) destContainer.classList.add('hidden');
      if (catGroup) catGroup.classList.remove('hidden');

      if (tx.type === 'income') {
        if (titleEl) titleEl.textContent = 'Edit Income';
        if (accLabel) accLabel.textContent = 'Account / Wallet';
        if (necContainer) necContainer.classList.add('hidden');
        if (catSelect) {
          catSelect.innerHTML = '';
          const incomeCats = ['Salary', 'Freelance', 'Investments', 'Rental', 'Bonus', 'Gifts', 'Other Income'];
          incomeCats.forEach(c => {
            catSelect.innerHTML += `<option value="${this.escapeHtml(c)}">${this.escapeHtml(c)}</option>`;
          });
          catSelect.value = tx.category || 'Salary';
        }
      } else {
        if (titleEl) titleEl.textContent = 'Edit Expense';
        if (accLabel) accLabel.textContent = 'Account / Wallet';
        if (necContainer) {
          necContainer.classList.remove('hidden');
          const radios = document.querySelectorAll('input[name="edit_tx_type_tag"]');
          radios.forEach(r => {
            r.checked = (r.value === (tx.typeTag || 'necessary'));
          });
        }
        if (catSelect) {
          catSelect.innerHTML = '';
          const expenseCats = ['Housing', 'Food & Dining', 'Transportation', 'Bills & Utilities', 'Healthcare', 'Entertainment', 'Shopping', 'Personal', 'Education', 'Debt & Loans', 'Savings & Investments', 'Other'];
          expenseCats.forEach(c => {
            catSelect.innerHTML += `<option value="${this.escapeHtml(c)}">${this.escapeHtml(c)}</option>`;
          });
          catSelect.value = tx.category || 'Food & Dining';
        }
      }
    }

    this.openModal('edit-tx-modal');
  },

  submitEditTransactionForm: function(e) {
    e.preventDefault();
    const id = document.getElementById('edit-tx-id').value;
    const type = document.getElementById('edit-tx-type').value;
    const amount = parseFloat(document.getElementById('edit-tx-amount').value);
    const description = document.getElementById('edit-tx-desc').value.trim();
    const date = document.getElementById('edit-tx-date').value;
    const account_id = parseInt(document.getElementById('edit-tx-account').value);
    const destSelect = document.getElementById('edit-tx-dest-account');
    const destination_account_id = (type === 'transfer' && destSelect) ? parseInt(destSelect.value) : null;
    const catSelect = document.getElementById('edit-tx-category');
    const category = type === 'transfer' ? 'Transfer' : (catSelect ? catSelect.value : 'Other');
    const tagRadio = document.querySelector('input[name="edit_tx_type_tag"]:checked');
    const typeTag = type === 'income' ? 'necessary' : (tagRadio ? tagRadio.value : 'necessary');
    const errEl = document.getElementById('edit-tx-error');

    if (isNaN(amount) || amount <= 0) {
      if (errEl) {
        errEl.textContent = 'Please enter a valid amount greater than 0.';
        errEl.classList.remove('hidden');
      }
      return;
    }
    if (!description) {
      if (errEl) {
        errEl.textContent = 'Please enter a description.';
        errEl.classList.remove('hidden');
      }
      return;
    }
    if (!account_id) {
      if (errEl) {
        errEl.textContent = 'Please select an account or wallet.';
        errEl.classList.remove('hidden');
      }
      return;
    }
    if (type === 'transfer' && (!destination_account_id || account_id === destination_account_id)) {
      if (errEl) {
        errEl.textContent = 'Source and destination accounts must be different.';
        errEl.classList.remove('hidden');
      }
      return;
    }

    fetch('/api/transactions/' + id, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description,
        amount,
        date,
        category,
        type,
        typeTag,
        account_id,
        destination_account_id
      })
    })
      .then(r => r.json())
      .then(res => {
        if (res.success) {
          this.closeModal('edit-tx-modal');
          this.showToast(
            window.MoneyTrackI18n ? window.MoneyTrackI18n.t('toast.tx_updated', 'Transaction Updated') : 'Transaction Updated',
            'Transaction record and balances updated successfully.',
            'success'
          );
          this.refreshAllData();
        } else {
          const errMsg = res.error || 'Failed to update transaction.';
          if (errEl) {
            errEl.textContent = errMsg;
            errEl.classList.remove('hidden');
          }
          this.showToast('Error', errMsg, 'danger');
        }
      })
      .catch(err => {
        console.error('Update error:', err);
        const errMsg = 'An unexpected error occurred while updating the transaction.';
        if (errEl) {
          errEl.textContent = errMsg;
          errEl.classList.remove('hidden');
        }
        this.showToast('Error', errMsg, 'danger');
      });
  },

  promptEditTransaction: function(id) {
    this.openEditTransactionModal(id);
  },

  deleteTransaction: function(id) {
    const tx = (this.state.transactions || []).find(t => String(t.id) === String(id));
    const desc = tx ? `"${tx.description}"` : 'this transaction';
    this.openConfirmModal(
      'Delete Transaction',
      `Remove ${desc} from your ledger? Related account balances will be recalculated automatically.`,
      'Delete',
      () => {
        fetch('/api/transactions/' + id, { method: 'DELETE' })
          .then(r => r.json())
          .then(res => {
            if (res && res.success === false) {
              this.showToast('Delete Failed', res.error || 'Could not delete transaction.', 'danger');
            } else {
              this.showToast('Transaction Deleted', 'Transaction removed from ledger.', 'info');
              this.refreshAllData();
            }
          })
          .catch(() => {
            this.showToast('Delete Failed', 'An unexpected error occurred while deleting the transaction.', 'danger');
          });
      }
    );
  },

  promptSetBudget: function(category, currentLimit) {
    this.openBudgetManagerModal();
    const catSelect = document.getElementById('budget-form-category');
    if (catSelect) catSelect.value = category;
    const limitInput = document.getElementById('budget-form-limit');
    if (limitInput) limitInput.value = currentLimit;
  },

  // Goals
  renderGoals: function() {
    const container = document.getElementById('goals-grid-container');
    if (!container) return;
    container.innerHTML = '';

    if (this.state.goals.length === 0) {
      container.innerHTML = `
        <div class="col-span-full p-8 rounded-2xl border border-dashed border-gray-200 dark:border-slate-800 text-center text-xs text-slate-400 space-y-3">
          <div class="w-10 h-10 rounded-xl bg-gray-100 dark:bg-slate-800 text-slate-400 mx-auto flex items-center justify-center">
            <svg class="w-5 h-5 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>
          </div>
          <p class="font-semibold text-slate-700 dark:text-slate-300">No savings goals set yet.</p>
          <p class="max-w-xs mx-auto text-[11px]">Set a target, create a dedicated savings wallet, and fund your financial goals systematically.</p>
          <button onclick="MoneyTrackApp.openModal('add-goal-modal')" class="py-2 px-3.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center space-x-1.5 transition shadow-sm">
            <svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            <span>Create First Goal</span>
          </button>
        </div>
      `;
      return;
    }

    this.state.goals.forEach(goal => {
      const isCompleted = goal.status === 'completed' || goal.pct >= 100;
      const statusBadge = isCompleted ? `
        <span class="px-2 py-0.5 rounded border text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800">
          COMPLETED
        </span>
      ` : `
        <span class="text-xs font-bold text-brand-600 dark:text-brand-400">${goal.pct}%</span>
      `;

      container.innerHTML += `
        <div class="p-6 rounded-2xl bg-white dark:bg-slate-950 border border-gray-200 dark:border-slate-800 space-y-4 flex flex-col justify-between shadow-sm hover:border-brand-500/40 transition">
          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <div>
                <h3 class="font-bold text-slate-900 dark:text-white text-base">${this.escapeHtml(goal.name)}</h3>
                ${goal.description ? `<p class="text-[11px] text-slate-400 truncate max-w-[220px] mt-0.5">${this.escapeHtml(goal.description)}</p>` : ''}
              </div>
              ${statusBadge}
            </div>

            <div class="text-xl font-bold text-slate-900 dark:text-white">
              ${this.state.user.currency}${this.formatMoneyAmount(goal.currentAmount)}
              <span class="text-xs text-slate-400 font-normal">/ ${this.state.user.currency}${this.formatMoneyAmount(goal.targetAmount)}</span>
            </div>

            <div class="w-full bg-gray-100 dark:bg-slate-800 h-2.5 rounded-full overflow-hidden">
              <div class="${isCompleted ? 'bg-emerald-500' : 'bg-brand-500'} h-full transition-all duration-500" style="width: ${goal.pct}%"></div>
            </div>

            <div class="flex justify-between text-xs text-slate-400 pt-1">
              <span>${window.MoneyTrackI18n ? window.MoneyTrackI18n.t('goals.remaining_amount', '{amount} remaining', { amount: this.state.user.currency + this.formatMoneyAmount(goal.remaining) }) : (this.state.user.currency + this.formatMoneyAmount(goal.remaining) + ' remaining')}</span>
              <span>${window.MoneyTrackI18n ? window.MoneyTrackI18n.t('goals.target', 'Target') : 'Target'}: ${window.MoneyTrackI18n ? window.MoneyTrackI18n.formatDate(goal.date) : goal.date}</span>
            </div>
          </div>

          <div class="flex items-center space-x-2 pt-2 border-t border-gray-100 dark:border-slate-800">
            <button onclick="MoneyTrackApp.openAddGoalMoneyModal('${goal.id}')" class="flex-1 py-2 px-2.5 rounded-xl bg-brand-50 dark:bg-brand-950/40 text-brand-700 dark:text-brand-300 text-xs font-semibold hover:bg-brand-100 dark:hover:bg-brand-900/50 transition flex items-center justify-center space-x-1">
              <svg class="w-3.5 h-3.5 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              <span>${window.MoneyTrackI18n ? window.MoneyTrackI18n.t('goals.add_money', 'Add Money') : 'Add Money'}</span>
            </button>
            <button onclick="MoneyTrackApp.openWithdrawGoalMoneyModal('${goal.id}')" class="flex-1 py-2 px-2.5 rounded-xl bg-gray-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-gray-200 dark:hover:bg-slate-700 transition flex items-center justify-center space-x-1" title="Withdraw Funds">
              <svg class="w-3.5 h-3.5 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><line x1="5" y1="12" x2="19" y2="12"/></svg>
              <span>${window.MoneyTrackI18n ? window.MoneyTrackI18n.t('goals.withdraw', 'Withdraw') : 'Withdraw'}</span>
            </button>
            <button onclick="MoneyTrackApp.openEditGoalModal('${goal.id}')" class="p-2 rounded-xl text-slate-400 hover:text-brand-600 hover:bg-gray-100 dark:hover:bg-slate-800 transition" title="Edit Goal">
              <svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
            </button>
            <button onclick="MoneyTrackApp.openDeleteGoalModal('${goal.id}')" class="p-2 rounded-xl text-slate-400 hover:text-accent-rose hover:bg-gray-100 dark:hover:bg-slate-800 transition" title="Delete Goal & Return Funds">
              <svg class="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        </div>
      `;
    });
  },

  submitGoalForm: function(e) {
    e.preventDefault();
    const name = document.getElementById('goal-form-name').value.trim();
    const targetAmount = parseFloat(document.getElementById('goal-form-target').value);
    const currentAmount = parseFloat(document.getElementById('goal-form-current').value || 0);
    const date = document.getElementById('goal-form-date').value;
    const descEl = document.getElementById('goal-form-desc');
    const description = descEl ? descEl.value.trim() : '';
    const accEl = document.getElementById('goal-form-account');
    const account_id = accEl && accEl.value ? parseInt(accEl.value) : null;

    if (!name) {
      this.showToast('Please enter a goal name.', 'warning');
      return;
    }
    if (isNaN(targetAmount) || targetAmount <= 0) {
      this.showToast('Please enter a valid target amount greater than zero.', 'warning');
      return;
    }
    if (currentAmount > 0 && !account_id) {
      if (this.state.accounts.length === 0) {
        this.showToast('You must create an Account or Wallet first to fund a savings goal.', 'warning');
        return;
      }
    }

    fetch('/api/goals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, targetAmount, currentAmount, date, account_id, description })
    }).then(r => r.json()).then(res => {
      if (res.success) {
        this.closeModal('add-goal-modal');
        this.showToast(`Savings Goal "${name}" created with dedicated savings wallet!`, 'success');
        this.refreshAllData();
      } else {
        this.showToast(res.error || 'Failed to create goal', 'danger');
      }
    }).catch(err => {
      console.error('Goal creation error:', err);
      this.showToast('An unexpected network error occurred.', 'danger');
    });
  },

  openAddGoalMoneyModal: function(goalId) {
    const goal = this.state.goals.find(g => String(g.id) === String(goalId));
    if (!goal) return;

    this.populateAccountSelects();
    document.getElementById('add-goal-money-id').value = goalId;
    document.getElementById('add-goal-money-subtitle').textContent = `Deposit savings into ${goal.name}`;
    document.getElementById('add-goal-money-current').textContent = `${this.state.user.currency}${goal.currentAmount.toLocaleString('en-IN', {minimumFractionDigits: 2})}`;
    document.getElementById('add-goal-money-target').textContent = `${this.state.user.currency}${goal.targetAmount.toLocaleString('en-IN', {minimumFractionDigits: 2})}`;
    document.getElementById('add-goal-money-amount').value = '';
    const descEl = document.getElementById('add-goal-money-desc');
    if (descEl) descEl.value = '';

    // If goal had a funding account, preselect it if available
    if (goal.funding_account_id) {
      const srcEl = document.getElementById('add-goal-money-source');
      if (srcEl && Array.from(srcEl.options).some(o => String(o.value) === String(goal.funding_account_id))) {
        srcEl.value = String(goal.funding_account_id);
      }
    }

    this.openModal('add-goal-money-modal');
  },

  submitAddGoalMoney: function(e) {
    e.preventDefault();
    const goalId = document.getElementById('add-goal-money-id').value;
    const amount = parseFloat(document.getElementById('add-goal-money-amount').value);
    const sourceEl = document.getElementById('add-goal-money-source');
    const account_id = sourceEl && sourceEl.value ? parseInt(sourceEl.value) : null;
    const descEl = document.getElementById('add-goal-money-desc');
    const note = descEl ? descEl.value.trim() : '';

    if (isNaN(amount) || amount <= 0) {
      this.showToast('Please enter a valid deposit amount greater than zero.', 'warning');
      return;
    }
    if (!account_id) {
      this.showToast('Please select a source account or wallet to fund the deposit.', 'warning');
      return;
    }

    const sourceAcc = this.state.accounts.find(a => String(a.id) === String(account_id));
    if (sourceAcc && amount > sourceAcc.current_balance) {
      this.showToast(`Insufficient balance in ${sourceAcc.name}. Available: ${this.state.user.currency}${sourceAcc.current_balance.toLocaleString('en-IN', {minimumFractionDigits: 2})}`, 'danger');
      return;
    }

    fetch(`/api/goals/${goalId}/deposit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, account_id, note })
    }).then(r => r.json()).then(res => {
      if (res.success) {
        this.closeModal('add-goal-money-modal');
        this.showToast(`Successfully deposited ${this.state.user.currency}${amount.toLocaleString()} into savings!`, 'success');
        this.refreshAllData();
      } else {
        this.showToast(res.error || 'Failed to deposit funds.', 'danger');
      }
    }).catch(err => {
      console.error('Goal deposit error:', err);
      this.showToast('An unexpected network error occurred.', 'danger');
    });
  },

  openWithdrawGoalMoneyModal: function(goalId) {
    const goal = this.state.goals.find(g => String(g.id) === String(goalId));
    if (!goal) return;

    this.populateAccountSelects();
    document.getElementById('withdraw-goal-money-id').value = goalId;
    document.getElementById('withdraw-goal-money-subtitle').textContent = `Withdraw funds from ${goal.name}`;
    document.getElementById('withdraw-goal-money-available').textContent = `${this.state.user.currency}${goal.currentAmount.toLocaleString('en-IN', {minimumFractionDigits: 2})}`;
    document.getElementById('withdraw-goal-money-amount').value = '';
    const descEl = document.getElementById('withdraw-goal-money-desc');
    if (descEl) descEl.value = '';

    // If goal had a funding account, preselect as destination
    if (goal.funding_account_id) {
      const destEl = document.getElementById('withdraw-goal-money-dest');
      if (destEl && Array.from(destEl.options).some(o => String(o.value) === String(goal.funding_account_id))) {
        destEl.value = String(goal.funding_account_id);
      }
    }

    this.openModal('withdraw-goal-money-modal');
  },

  submitWithdrawGoalMoney: function(e) {
    e.preventDefault();
    const goalId = document.getElementById('withdraw-goal-money-id').value;
    const amount = parseFloat(document.getElementById('withdraw-goal-money-amount').value);
    const destEl = document.getElementById('withdraw-goal-money-dest');
    const account_id = destEl && destEl.value ? parseInt(destEl.value) : null;
    const descEl = document.getElementById('withdraw-goal-money-desc');
    const note = descEl ? descEl.value.trim() : '';

    const goal = this.state.goals.find(g => String(g.id) === String(goalId));
    if (!goal) return;

    if (isNaN(amount) || amount <= 0) {
      this.showToast('Please enter a valid withdrawal amount greater than zero.', 'warning');
      return;
    }
    if (amount > goal.currentAmount) {
      this.showToast(`Cannot withdraw ${this.state.user.currency}${amount.toLocaleString()}: exceeds available savings of ${this.state.user.currency}${goal.currentAmount.toLocaleString()}.`, 'danger');
      return;
    }
    if (!account_id) {
      this.showToast('Please select a destination account or wallet.', 'warning');
      return;
    }

    fetch(`/api/goals/${goalId}/withdraw`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, account_id, note })
    }).then(r => r.json()).then(res => {
      if (res.success) {
        this.closeModal('withdraw-goal-money-modal');
        this.showToast(`Successfully withdrew ${this.state.user.currency}${amount.toLocaleString()} from savings!`, 'success');
        this.refreshAllData();
      } else {
        this.showToast(res.error || 'Failed to withdraw funds.', 'danger');
      }
    }).catch(err => {
      console.error('Goal withdraw error:', err);
      this.showToast('An unexpected network error occurred.', 'danger');
    });
  },

  openEditGoalModal: function(goalId) {
    const goal = this.state.goals.find(g => String(g.id) === String(goalId));
    if (!goal) return;

    document.getElementById('edit-goal-id').value = goalId;
    document.getElementById('edit-goal-name').value = goal.name || '';
    document.getElementById('edit-goal-target').value = goal.targetAmount || '';
    document.getElementById('edit-goal-date').value = goal.date || '';
    const descEl = document.getElementById('edit-goal-desc');
    if (descEl) descEl.value = goal.description || '';

    this.openModal('edit-goal-modal');
  },

  submitEditGoal: function(e) {
    e.preventDefault();
    const goalId = document.getElementById('edit-goal-id').value;
    const name = document.getElementById('edit-goal-name').value.trim();
    const targetAmount = parseFloat(document.getElementById('edit-goal-target').value);
    const date = document.getElementById('edit-goal-date').value;
    const descEl = document.getElementById('edit-goal-desc');
    const description = descEl ? descEl.value.trim() : '';

    if (!name) {
      this.showToast('Please enter a goal title.', 'warning');
      return;
    }
    if (isNaN(targetAmount) || targetAmount <= 0) {
      this.showToast('Please enter a valid positive target amount.', 'warning');
      return;
    }

    fetch(`/api/goals/${goalId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, targetAmount, date, description })
    }).then(r => r.json()).then(res => {
      if (res.success) {
        this.closeModal('edit-goal-modal');
        this.showToast('Savings goal updated successfully!', 'success');
        this.refreshAllData();
      } else {
        this.showToast(res.error || 'Failed to update goal.', 'danger');
      }
    }).catch(err => {
      console.error('Goal update error:', err);
      this.showToast('An unexpected network error occurred.', 'danger');
    });
  },

  openDeleteGoalModal: function(goalId) {
    const goal = this.state.goals.find(g => String(g.id) === String(goalId));
    if (!goal) return;

    this.populateAccountSelects();
    document.getElementById('delete-goal-id').value = goalId;
    document.getElementById('delete-goal-subtitle').textContent = `Delete goal "${goal.name}"`;

    const banner = document.getElementById('delete-goal-balance-banner');
    const destContainer = document.getElementById('delete-goal-dest-container');
    const confirmBtn = document.getElementById('delete-goal-confirm-btn');
    const balDisplay = document.getElementById('delete-goal-balance-display');

    if (goal.currentAmount > 0) {
      if (banner) banner.classList.remove('hidden');
      if (destContainer) destContainer.classList.remove('hidden');
      if (balDisplay) balDisplay.textContent = `${this.state.user.currency}${goal.currentAmount.toLocaleString('en-IN', {minimumFractionDigits: 2})}`;
      if (confirmBtn) confirmBtn.textContent = 'Return Funds & Delete Goal';

      // Pre-select funding account if available
      if (goal.funding_account_id) {
        const sel = document.getElementById('delete-goal-dest-account');
        if (sel && Array.from(sel.options).some(o => String(o.value) === String(goal.funding_account_id))) {
          sel.value = String(goal.funding_account_id);
        }
      }
    } else {
      if (banner) banner.classList.add('hidden');
      if (destContainer) destContainer.classList.add('hidden');
      if (confirmBtn) confirmBtn.textContent = 'Delete Goal';
    }

    this.openModal('delete-goal-modal');
  },

  submitDeleteGoal: function(e) {
    e.preventDefault();
    const goalId = document.getElementById('delete-goal-id').value;
    const destEl = document.getElementById('delete-goal-dest-account');
    const destination_account_id = destEl && destEl.value ? parseInt(destEl.value) : null;

    fetch(`/api/goals/${goalId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destination_account_id })
    }).then(r => r.json()).then(res => {
      if (res.success) {
        this.closeModal('delete-goal-modal');
        this.showToast('Savings goal deleted and remaining funds safely returned.', 'success');
        this.refreshAllData();
      } else {
        this.showToast(res.error || 'Failed to delete goal.', 'danger');
      }
    }).catch(err => {
      console.error('Goal delete error:', err);
      this.showToast('An unexpected network error occurred.', 'danger');
    });
  },

  // Legacy & Backward Compatibility Wrappers
  openGoalActionModal: function(goalId, actionType) {
    if (actionType === 'deposit') {
      this.openAddGoalMoneyModal(goalId);
    } else {
      this.openWithdrawGoalMoneyModal(goalId);
    }
  },

  submitGoalAction: function(e) {
    e.preventDefault();
    const actionType = document.getElementById('goal-action-type')?.value;
    if (actionType === 'deposit') {
      this.submitAddGoalMoney(e);
    } else {
      this.submitWithdrawGoalMoney(e);
    }
  },

  promptEditGoal: function(id) {
    this.openEditGoalModal(id);
  },

  deleteGoal: function(id) {
    this.openDeleteGoalModal(id);
  },

  // ==========================================
  // MONEY CALENDAR (Redesigned Module Delegation)
  // ==========================================
  initCalendar: function() {
    if (window.MoneyTrackCalendar) MoneyTrackCalendar.init(this);
  },

  formatDateIso: function(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  },

  loadCalendarView: function() {
    if (window.MoneyTrackCalendar) MoneyTrackCalendar.load(this);
  },

  navigateCalendarMonth: function(delta) {
    if (window.MoneyTrackCalendar) MoneyTrackCalendar.navigateMonth(this, delta);
  },

  setCalendarToday: function() {
    if (window.MoneyTrackCalendar) MoneyTrackCalendar.goToToday(this);
  },

  onCalendarAccountChange: function(val) {
    if (window.MoneyTrackCalendar) MoneyTrackCalendar.onAccountChange(this, val);
  },

  onCalendarTypeChange: function(val) {
    if (window.MoneyTrackCalendar) MoneyTrackCalendar.onTypeChange(this, val);
  },

  selectCalendarDate: function(dateStr) {
    if (window.MoneyTrackCalendar) MoneyTrackCalendar.selectDate(this, dateStr, false);
  },

  renderCalendarGrid: function(data) {
    if (window.MoneyTrackCalendar && data) MoneyTrackCalendar.renderGrid(this, data);
  },

  renderCalendarSelectedDate: function(dateStr) {
    if (window.MoneyTrackCalendar) MoneyTrackCalendar.renderSelectedDate(this, dateStr);
  },

  renderCalendar: function() {
    this.loadCalendarView();
  },

  openCalendarEventModal: function(dateStr) {
    if (window.MoneyTrackCalendar) MoneyTrackCalendar.openModal(this, dateStr);
  },

  submitCalendarForm: function(e) {
    if (window.MoneyTrackCalendar) MoneyTrackCalendar.submitForm(this, e);
  },

  deleteCalendarEvent: function(id) {
    if (window.MoneyTrackCalendar) MoneyTrackCalendar.deleteEvent(id);
  },

  // Financial Planner (Life Scenario Planner, Quick What-If & Check Before You Buy)
  initSimulatorView: function() {
    if (window.LifeScenarioPlanner) {
      window.LifeScenarioPlanner.init();
    }
    this.populateSimulatorAccounts();
    fetch('/api/simulate/baseline')
      .then(r => r.json())
      .then(base => {
        this.state.simulatorBaseline = base;
        const incEl = document.getElementById('sim-curr-inc-lbl');
        const expEl = document.getElementById('sim-curr-exp-lbl');
        const liqEl = document.getElementById('sim-curr-liquid-lbl');
        if (incEl) incEl.textContent = Number(base.base_income || 0).toLocaleString();
        if (expEl) expEl.textContent = Number(base.base_expenses || 0).toLocaleString();
        if (liqEl) liqEl.textContent = Number(base.total_liquid_available || 0).toLocaleString();

        // Populate category dropdowns
        const affordCat = document.getElementById('afford-category-id');
        const simCat = document.getElementById('sim-category-id');
        if (affordCat) {
          const curVal = affordCat.value;
          affordCat.innerHTML = '<option value="">No Category Budget Constraint</option>';
          (base.budgets || []).forEach(b => {
            affordCat.innerHTML += `<option value="${b.category_id}">${this.escapeHtml(b.name)} (Limit: ₹${b.limit.toLocaleString()}, Left: ₹${b.remaining.toLocaleString()})</option>`;
          });
          if (curVal) affordCat.value = curVal;
        }
        if (simCat) {
          const curVal = simCat.value;
          simCat.innerHTML = '';
          if (base.budgets && base.budgets.length > 0) {
            base.budgets.forEach(b => {
              simCat.innerHTML += `<option value="${b.category_id}">${this.escapeHtml(b.name)} (Spent: ₹${b.spent.toLocaleString()})</option>`;
            });
          } else {
            const defaultCats = [
              { id: '1', name: 'Food & Dining' },
              { id: '2', name: 'Transport' },
              { id: '3', name: 'Shopping' },
              { id: '4', name: 'Bills & Utilities' },
              { id: '6', name: 'Other' }
            ];
            defaultCats.forEach(c => {
              simCat.innerHTML += `<option value="${c.id}">${c.name}</option>`;
            });
          }
          if (curVal) simCat.value = curVal;
        }

        // Run both
        this.runSimulation();
        this.evaluateAffordability();
      }).catch(err => {
        console.error("Error loading simulator baseline:", err);
        this.runSimulation();
        this.evaluateAffordability();
      });
  },

  populateSimulatorAccounts: function() {
    const affordAccount = document.getElementById('afford-account-id');
    if (!affordAccount) return;
    const curAffordVal = affordAccount.value;
    affordAccount.innerHTML = '';
    const accounts = this.state.accounts || [];
    if (accounts.length === 0) {
      affordAccount.innerHTML = '<option value="">No account available</option>';
      return;
    }
    accounts.forEach(acc => {
      let typeSuffix = '';
      if (acc.is_savings_wallet) {
        typeSuffix = ' [Goal Wallet - Locked]';
      } else if (acc.account_type === 'credit_card') {
        typeSuffix = ' [Credit Card - Liability]';
      } else {
        typeSuffix = ` [${acc.type_label}]`;
      }
      const sym = this.state.user?.currency || '₹';
      affordAccount.innerHTML += `<option value="${acc.id}">${this.escapeHtml(acc.name)}${typeSuffix} — ${sym}${Number(acc.current_balance || 0).toLocaleString()}</option>`;
    });

    const defAcc = accounts.find(a => a.is_default && a.account_type !== 'credit_card' && !a.is_savings_wallet)
      || accounts.find(a => a.account_type !== 'credit_card' && !a.is_savings_wallet)
      || accounts[0];

    if (curAffordVal && accounts.some(a => String(a.id) === String(curAffordVal))) {
      affordAccount.value = curAffordVal;
    } else if (defAcc) {
      affordAccount.value = defAcc.id;
    }
  },

  switchSimulatorTab: function(tab) {
    const plannerPanel = document.getElementById('sim-panel-planner');
    const scenarioPanel = document.getElementById('sim-panel-scenario');
    const affordPanel = document.getElementById('sim-panel-afford');
    const plannerBtn = document.getElementById('sim-tab-btn-planner');
    const scenarioBtn = document.getElementById('sim-tab-btn-scenario');
    const affordBtn = document.getElementById('sim-tab-btn-afford');

    [plannerPanel, scenarioPanel, affordPanel].forEach((p) => { if (p) p.classList.add('hidden'); });
    [plannerBtn, scenarioBtn, affordBtn].forEach((b) => {
      if (!b) return;
      b.classList.remove('text-brand-600', 'dark:text-brand-400', 'border-brand-600');
      b.classList.add('text-slate-400', 'border-transparent');
    });

    if (tab !== 'planner' && window.LifeScenarioPlanner) {
      LifeScenarioPlanner.closeAllModals();
    }

    if (tab === 'planner') {
      if (plannerPanel) plannerPanel.classList.remove('hidden');
      if (plannerBtn) {
        plannerBtn.classList.remove('text-slate-400', 'border-transparent');
        plannerBtn.classList.add('text-brand-600', 'dark:text-brand-400', 'border-brand-600');
      }
      if (window.LifeScenarioPlanner) window.LifeScenarioPlanner.init();
    } else if (tab === 'scenario') {
      if (scenarioPanel) scenarioPanel.classList.remove('hidden');
      if (scenarioBtn) {
        scenarioBtn.classList.remove('text-slate-400', 'border-transparent');
        scenarioBtn.classList.add('text-brand-600', 'dark:text-brand-400', 'border-brand-600');
      }
      this.runSimulation();
    } else {
      if (affordPanel) affordPanel.classList.remove('hidden');
      if (affordBtn) {
        affordBtn.classList.remove('text-slate-400', 'border-transparent');
        affordBtn.classList.add('text-brand-600', 'dark:text-brand-400', 'border-brand-600');
      }
      this.evaluateAffordability();
    }
  },

  updateScenarioInputs: function() {
    const type = document.getElementById('sim-scenario-type')?.value;
    const catContainer = document.getElementById('sim-cat-select-container');
    const amtLabel = document.getElementById('sim-amt-label');
    const sym = this.state.user?.currency || '₹';

    if (type === 'category_reduction') {
      if (catContainer) catContainer.classList.remove('hidden');
      if (amtLabel) amtLabel.innerHTML = `Monthly Category Spend Reduction (${sym})`;
    } else {
      if (catContainer) catContainer.classList.add('hidden');
      if (type === 'one_time_purchase') {
        if (amtLabel) amtLabel.innerHTML = `Purchase Price of Item (${sym})`;
      } else if (type === 'expense_increase') {
        if (amtLabel) amtLabel.innerHTML = `Monthly Expense Increase (${sym})`;
      } else if (type === 'income_decrease') {
        if (amtLabel) amtLabel.innerHTML = `Monthly Income Reduction (${sym})`;
      } else if (type === 'salary') {
        if (amtLabel) amtLabel.innerHTML = `Monthly Income Increase (${sym})`;
      } else if (type === 'extra_savings') {
        if (amtLabel) amtLabel.innerHTML = `Extra Monthly Savings Target (${sym})`;
      } else {
        if (amtLabel) amtLabel.innerHTML = `Simulated Monthly Change (${sym})`;
      }
    }
    this.runSimulation();
  },

  setScenarioChartMode: function(mode) {
    this.state.scenarioChartMode = mode;
    const trendBtn = document.getElementById('sim-chart-mode-trend-btn');
    const cashflowBtn = document.getElementById('sim-chart-mode-cashflow-btn');
    if (mode === 'trend') {
      if (trendBtn) trendBtn.className = 'px-2.5 py-1 rounded-lg bg-brand-100 dark:bg-brand-900/50 text-brand-700 dark:text-brand-300 transition';
      if (cashflowBtn) cashflowBtn.className = 'px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition';
    } else {
      if (cashflowBtn) cashflowBtn.className = 'px-2.5 py-1 rounded-lg bg-brand-100 dark:bg-brand-900/50 text-brand-700 dark:text-brand-300 transition';
      if (trendBtn) trendBtn.className = 'px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition';
    }
    if (this.state.lastScenarioData) {
      this.renderScenarioChart(this.state.lastScenarioData);
    }
  },

  renderScenarioChart: function(res) {
    const ctx = document.getElementById('sim-scenario-chart');
    if (!ctx || typeof Chart === 'undefined') return;
    if (this.simScenarioChart) {
      this.simScenarioChart.destroy();
      this.simScenarioChart = null;
    }

    const mode = this.state.scenarioChartMode || 'trend';
    const chartTheme = this.getChartTheme();
    const textColor = chartTheme.textColor;
    const gridColor = chartTheme.gridColor;

    if (mode === 'trend') {
      const lineColor = res.impact === 'negative' ? '#f43f5e' : (res.impact === 'positive' ? '#16a34a' : '#3b82f6');
      const areaColor = res.impact === 'negative' ? 'rgba(244, 63, 94, 0.08)' : (res.impact === 'positive' ? 'rgba(22, 163, 74, 0.08)' : 'rgba(59, 130, 246, 0.08)');

      this.simScenarioChart = new Chart(ctx, {
        type: 'line',
        data: {
          labels: res.months_labels || ['Now', 'Month 1', 'Month 2', 'Month 3', 'Month 4', 'Month 5', 'Month 6', 'Month 7', 'Month 8', 'Month 9', 'Month 10', 'Month 11', 'Month 12'],
          datasets: [
            {
              label: window.MoneyTrackI18n ? window.MoneyTrackI18n.t('sim.chart_baseline_traj', 'Baseline Trajectory') : 'Baseline Trajectory',
              data: res.baseline_trend || [],
              borderColor: '#94a3b8',
              backgroundColor: 'transparent',
              borderDash: [5, 5],
              borderWidth: 2,
              tension: 0.25,
              pointRadius: 2.5
            },
            {
              label: window.MoneyTrackI18n ? window.MoneyTrackI18n.t('sim.chart_sim_scenario', 'Simulated Scenario') : 'Simulated Scenario',
              data: res.simulated_trend || [],
              borderColor: lineColor,
              backgroundColor: areaColor,
              fill: true,
              borderWidth: 2.5,
              tension: 0.25,
              pointRadius: 3.5,
              pointHoverRadius: 5
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              display: true,
              position: 'top',
              labels: { color: textColor, boxWidth: 12, font: { size: 10, weight: 600 } }
            },
            tooltip: {
              ...chartTheme.tooltip,
              callbacks: {
                label: function(context) {
                  return `${context.dataset.label}: ₹${Number(context.raw).toLocaleString()}`;
                }
              }
            }
          },
          scales: {
            y: {
              grid: { color: gridColor },
              ticks: {
                color: textColor,
                font: { size: 10 },
                callback: function(v) { return '₹' + Number(v).toLocaleString(); }
              }
            },
            x: {
              grid: { display: false },
              ticks: { color: textColor, font: { size: 10 } }
            }
          }
        }
      });
    } else {
      // Cashflow mode
      this.simScenarioChart = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: [
            window.MoneyTrackI18n ? window.MoneyTrackI18n.t('dashboard.monthly_income', 'Monthly Income') : 'Monthly Income',
            window.MoneyTrackI18n ? window.MoneyTrackI18n.t('dashboard.monthly_expenses', 'Monthly Expenses') : 'Monthly Expenses',
            window.MoneyTrackI18n ? window.MoneyTrackI18n.t('dashboard.monthly_savings', 'Monthly Savings') : 'Monthly Savings'
          ],
          datasets: [
            {
              label: window.MoneyTrackI18n ? window.MoneyTrackI18n.t('sim.chart_curr_baseline', 'Current Baseline') : 'Current Baseline',
              data: [res.base_income || 0, res.base_expenses || 0, res.curr_savings || 0],
              backgroundColor: '#94a3b8',
              borderRadius: 6
            },
            {
              label: window.MoneyTrackI18n ? window.MoneyTrackI18n.t('sim.chart_sim_scenario', 'Simulated Scenario') : 'Simulated Scenario',
              data: [res.sim_income || 0, res.sim_expenses || 0, res.sim_savings || 0],
              backgroundColor: ['#3b82f6', '#f43f5e', (res.sim_savings >= res.curr_savings ? '#16a34a' : '#f59e0b')],
              borderRadius: 6
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              display: true,
              position: 'top',
              labels: { color: textColor, boxWidth: 12, font: { size: 10, weight: 600 } }
            },
            tooltip: {
              ...chartTheme.tooltip,
              callbacks: {
                label: function(context) {
                  return `${context.dataset.label}: ₹${Number(context.raw).toLocaleString()}`;
                }
              }
            }
          },
          scales: {
            y: {
              grid: { color: gridColor },
              ticks: {
                color: textColor,
                font: { size: 10 },
                callback: function(v) { return '₹' + Number(v).toLocaleString(); }
              }
            },
            x: {
              grid: { display: false },
              ticks: { color: textColor, font: { size: 10 } }
            }
          }
        }
      });
    }
  },

  runSimulation: function() {
    const scenarioType = document.getElementById('sim-scenario-type')?.value || 'salary';
    const changeAmount = parseFloat(document.getElementById('sim-change-amt')?.value) || 0;
    const categoryId = document.getElementById('sim-category-id')?.value || null;

    fetch('/api/simulate/what-if', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario_type: scenarioType, change_amount: changeAmount, category_id: categoryId })
    }).then(r => r.json()).then(res => {
      this.state.lastScenarioData = res;

      const currSavingsEl = document.getElementById('sim-curr-savings');
      const simSavingsEl = document.getElementById('sim-simulated-savings');
      const currAnnualEl = document.getElementById('sim-curr-annual');
      const simAnnualEl = document.getElementById('sim-simulated-annual');
      const currRateEl = document.getElementById('sim-curr-rate');
      const simRateEl = document.getElementById('sim-simulated-rate');
      const diffMonthlyEl = document.getElementById('sim-diff-monthly-lbl');
      const diffBalanceEl = document.getElementById('sim-diff-balance-lbl');
      const goalAccelEl = document.getElementById('sim-goal-accel');
      const goalAccelPill = document.getElementById('sim-goal-accel-pill');
      const card = document.getElementById('sim-simulated-savings-card');
      const label = document.getElementById('sim-simulated-savings-label');
      const num = document.getElementById('sim-simulated-savings-num');

      const sym = this.state.user?.currency || '₹';

      if (currSavingsEl) currSavingsEl.textContent = Number(res.curr_savings || 0).toLocaleString();
      if (simSavingsEl) simSavingsEl.textContent = Number(res.sim_savings || 0).toLocaleString();
      if (currAnnualEl) currAnnualEl.textContent = Number(res.curr_annual || 0).toLocaleString();
      if (simAnnualEl) simAnnualEl.textContent = Number(res.sim_annual || 0).toLocaleString();
      if (currRateEl) currRateEl.textContent = res.curr_rate || '0.0%';
      if (simRateEl) simRateEl.textContent = res.sim_rate || '0.0%';

      if (diffMonthlyEl) {
        if (res.diff_monthly > 0) {
          diffMonthlyEl.className = 'font-bold text-emerald-600 dark:text-emerald-400';
          diffMonthlyEl.innerHTML = `+${sym}${res.diff_monthly.toLocaleString()}/month`;
        } else if (res.diff_monthly < 0) {
          diffMonthlyEl.className = 'font-bold text-rose-600 dark:text-rose-400';
          diffMonthlyEl.innerHTML = `-${sym}${Math.abs(res.diff_monthly).toLocaleString()}/month`;
        } else {
          diffMonthlyEl.className = 'font-bold text-slate-900 dark:text-white';
          diffMonthlyEl.innerHTML = `${sym}0/month`;
        }
      }

      if (diffBalanceEl) {
        if (res.diff_balance_12m > 0) {
          diffBalanceEl.className = 'font-bold text-emerald-600 dark:text-emerald-400';
          diffBalanceEl.innerHTML = `+${sym}${res.diff_balance_12m.toLocaleString()}`;
        } else if (res.diff_balance_12m < 0) {
          diffBalanceEl.className = 'font-bold text-rose-600 dark:text-rose-400';
          diffBalanceEl.innerHTML = `-${sym}${Math.abs(res.diff_balance_12m).toLocaleString()}`;
        } else {
          diffBalanceEl.className = 'font-bold text-slate-900 dark:text-white';
          diffBalanceEl.innerHTML = `${sym}0`;
        }
      }

      if (goalAccelEl) goalAccelEl.textContent = res.goal_accel;

      // Card styling based on impact
      if (res.impact === 'negative') {
        if (card) card.className = 'p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 text-center transition-colors';
        if (label) label.className = 'text-xs text-rose-700 dark:text-rose-300 font-semibold uppercase';
        if (num) num.className = 'text-xl font-bold text-rose-700 dark:text-rose-300 mt-1';
        if (goalAccelPill) goalAccelPill.className = 'font-bold text-rose-600 dark:text-rose-400';
      } else if (res.impact === 'neutral') {
        if (card) card.className = 'p-4 rounded-xl bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-center transition-colors';
        if (label) label.className = 'text-xs text-slate-500 font-semibold uppercase';
        if (num) num.className = 'text-xl font-bold text-slate-700 dark:text-slate-300 mt-1';
        if (goalAccelPill) goalAccelPill.className = 'font-bold text-slate-600 dark:text-slate-400';
      } else {
        if (card) card.className = 'p-4 rounded-xl bg-brand-50 dark:bg-brand-900/20 border border-brand-200 dark:border-brand-900/40 text-center transition-colors';
        if (label) label.className = 'text-xs text-brand-700 dark:text-brand-300 font-semibold uppercase';
        if (num) num.className = 'text-xl font-bold text-brand-700 dark:text-brand-300 mt-1';
        if (goalAccelPill) goalAccelPill.className = 'font-bold text-brand-600 dark:text-brand-400';
      }

      this.renderScenarioChart(res);
    }).catch(err => console.error("Error running simulation:", err));
  },

  renderAffordChart: function(res) {
    const ctx = document.getElementById('sim-afford-chart');
    if (!ctx || typeof Chart === 'undefined') return;
    if (this.simAffordChart) {
      this.simAffordChart.destroy();
      this.simAffordChart = null;
    }

    const chartTheme = this.getChartTheme();
    const textColor = chartTheme.textColor;
    const gridColor = chartTheme.gridColor;

    const postAccColor = (res.status === 'critical') ? '#f43f5e' : ((res.status === 'warning') ? '#f59e0b' : '#16a34a');

    this.simAffordChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: ['Account Before', 'Purchase Price', 'Account After', 'Committed Bills', 'Protected Goals'],
        datasets: [{
          label: 'Amount (₹)',
          data: [
            Math.max(0, res.account_balance || 0),
            res.price || 0,
            Math.max(0, res.account_post_balance || 0),
            res.committed_expenses || 0,
            res.savings_wallets_total || 0
          ],
          backgroundColor: [
            '#3b82f6',   // Blue: Account before
            '#f59e0b',   // Amber: Price
            postAccColor, // Status color: Account after
            '#8b5cf6',   // Purple: Committed bills
            '#10b981'    // Emerald: Protected goal funds
          ],
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            ...chartTheme.tooltip,
            callbacks: {
              label: function(context) {
                return `Amount: ₹${Number(context.raw).toLocaleString()}`;
              }
            }
          }
        },
        scales: {
          y: {
            grid: { color: gridColor },
            ticks: {
              color: textColor,
              font: { size: 10 },
              callback: function(v) { return '₹' + Number(v).toLocaleString(); }
            }
          },
          x: {
            grid: { display: false },
            ticks: {
              color: textColor,
              font: { size: 9 },
              maxRotation: 0,
              autoSkip: false
            }
          }
        }
      }
    });
  },

  evaluateAffordability: function() {
    const itemName = document.getElementById('afford-item-name')?.value || 'Purchase';
    const price = parseFloat(document.getElementById('afford-item-price')?.value) || 0;
    const accountId = document.getElementById('afford-account-id')?.value || null;
    const categoryId = document.getElementById('afford-category-id')?.value || null;

    fetch('/api/simulate/affordability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        item_name: itemName,
        price: price,
        account_id: accountId,
        category_id: categoryId
      })
    }).then(r => r.json()).then(res => {
      this.state.lastAffordData = res;

      // Populate metrics
      const accBalEl = document.getElementById('afford-acc-balance');
      const accPostEl = document.getElementById('afford-acc-post-balance');
      const accPostContainer = document.getElementById('afford-acc-post-container');
      const totalLiqEl = document.getElementById('afford-total-liquid');
      const postLiqEl = document.getElementById('afford-total-post-liquid');
      const postLiqContainer = document.getElementById('afford-post-liquid-container');
      const committedEl = document.getElementById('afford-committed-expenses');
      const goalWalletsEl = document.getElementById('afford-goal-wallets-total');
      const monthsCovEl = document.getElementById('afford-months-cov');
      const covBadgeEl = document.getElementById('afford-cov-badge');
      const summaryTextEl = document.getElementById('afford-summary-text');
      const budgetContainer = document.getElementById('afford-budget-status-container');
      const budgetStatusText = document.getElementById('afford-budget-status-text');

      if (accBalEl) accBalEl.textContent = Number(res.account_balance || 0).toLocaleString();
      if (accPostEl) accPostEl.textContent = Number(res.account_post_balance || 0).toLocaleString();
      if (totalLiqEl) totalLiqEl.textContent = Number(res.total_liquid_available || 0).toLocaleString();
      if (postLiqEl) postLiqEl.textContent = Number(res.total_post_liquid || 0).toLocaleString();
      if (committedEl) committedEl.textContent = Number(res.committed_expenses || 0).toLocaleString();
      if (goalWalletsEl) goalWalletsEl.textContent = Number(res.savings_wallets_total || 0).toLocaleString();
      if (monthsCovEl) monthsCovEl.textContent = `${res.coverage_months || 0} Months`;
      if (summaryTextEl) summaryTextEl.textContent = res.summary_text;

      // Color coding for account post-balance
      if (accPostContainer) {
        if (!res.is_credit_card && res.account_post_balance < 0) {
          accPostContainer.className = 'text-sm font-bold text-rose-600 dark:text-rose-400 mt-1';
        } else {
          accPostContainer.className = 'text-sm font-bold text-slate-900 dark:text-white mt-1';
        }
      }

      // Color coding for total post liquid
      if (postLiqContainer) {
        if (res.total_post_liquid < 0) {
          postLiqContainer.className = 'text-sm font-bold text-rose-600 dark:text-rose-400 mt-1';
        } else {
          postLiqContainer.className = 'text-sm font-bold text-slate-900 dark:text-white mt-1';
        }
      }

      // Emergency buffer badge
      if (covBadgeEl) {
        if (res.coverage_months >= 3.0) {
          covBadgeEl.className = 'text-xs font-semibold text-emerald-600 dark:text-emerald-400';
          covBadgeEl.textContent = '(Healthy Emergency Cushion)';
        } else if (res.coverage_months > 0) {
          covBadgeEl.className = 'text-xs font-semibold text-amber-600 dark:text-amber-400';
          covBadgeEl.textContent = '(Tight - Under 3 Months)';
        } else {
          covBadgeEl.className = 'text-xs font-semibold text-rose-600 dark:text-rose-400';
          covBadgeEl.textContent = '(Insufficient / Depleted)';
        }
      }

      // Category budget check
      if (budgetContainer && budgetStatusText) {
        if (res.budget) {
          budgetContainer.classList.remove('hidden');
          const sym = this.state.user?.currency || '₹';
          if (res.budget.exceeded) {
            budgetStatusText.className = 'font-bold text-rose-600 dark:text-rose-400';
            budgetStatusText.textContent = `Exceeded by ${sym}${Math.abs(res.budget.post_remaining).toLocaleString()} (Limit: ${sym}${res.budget.limit.toLocaleString()})`;
          } else {
            budgetStatusText.className = 'font-bold text-emerald-600 dark:text-emerald-400';
            budgetStatusText.textContent = `${sym}${res.budget.post_remaining.toLocaleString()} left (Limit: ${sym}${res.budget.limit.toLocaleString()})`;
          }
        } else {
          budgetContainer.classList.add('hidden');
        }
      }

      // VERDICT BANNER - Fixed Green Highlight Bug
      const banner = document.getElementById('afford-verdict-banner');
      const icon = document.getElementById('afford-verdict-icon');
      const verdictText = document.getElementById('afford-verdict-text');

      if (res.status === 'safe') {
        if (banner) banner.className = 'p-4 rounded-xl border transition-all flex items-start space-x-3.5 bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300';
        if (icon) icon.innerHTML = '<svg class="w-5 h-5 text-emerald-600 dark:text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
        if (verdictText) {
          verdictText.className = 'text-base font-bold text-emerald-700 dark:text-emerald-300';
          verdictText.textContent = 'You can afford this.';
        }
      } else if (res.status === 'warning') {
        if (banner) banner.className = 'p-4 rounded-xl border transition-all flex items-start space-x-3.5 bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300';
        if (icon) icon.innerHTML = '<svg class="w-5 h-5 text-amber-600 dark:text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
        if (verdictText) {
          verdictText.className = 'text-base font-bold text-amber-700 dark:text-amber-300';
          verdictText.textContent = 'This purchase may affect your savings.';
        }
      } else {
        if (banner) banner.className = 'p-4 rounded-xl border transition-all flex items-start space-x-3.5 bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300';
        if (icon) icon.innerHTML = '<svg class="w-5 h-5 text-rose-600 dark:text-rose-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
        if (verdictText) {
          verdictText.className = 'text-base font-bold text-rose-700 dark:text-rose-300';
          verdictText.textContent = 'This purchase exceeds your available balance.';
        }
      }

      this.renderAffordChart(res);
    }).catch(err => console.error("Error evaluating affordability:", err));
  },

  // ==========================================
  // Financial Calculators & Wealth Planning
  // ==========================================
  initCalculators: function() {
    if (window.MoneyTrackCalculators) MoneyTrackCalculators.init();
  },

  filterCalculators: function(category) {
    if (window.MoneyTrackCalculators) MoneyTrackCalculators.filterCalculators(category);
  },

  setCalcPreset: function(type, val1, val2, val3, val4) {
    if (window.MoneyTrackCalculators) MoneyTrackCalculators.setCalcPreset(type, val1, val2, val3, val4);
  },

  calculateEMI: function() {
    if (window.MoneyTrackCalculators) MoneyTrackCalculators.calculateEMI();
  },

  resetEMI: function() {
    if (window.MoneyTrackCalculators) MoneyTrackCalculators.resetEMI();
  },

  renderEmiChart: function(res) {
    if (window.MoneyTrackCalculators) MoneyTrackCalculators.renderEmiChart(res);
  },

  calculateCI: function() {
    if (window.MoneyTrackCalculators) MoneyTrackCalculators.calculateCI();
  },

  resetCI: function() {
    if (window.MoneyTrackCalculators) MoneyTrackCalculators.resetCI();
  },

  renderCiChart: function(res) {
    if (window.MoneyTrackCalculators) MoneyTrackCalculators.renderCiChart(res);
  },

  calculateSavingsGrowth: function() {
    if (window.MoneyTrackCalculators) MoneyTrackCalculators.calculateSavingsGrowth();
  },

  resetSavingsGrowth: function() {
    if (window.MoneyTrackCalculators) MoneyTrackCalculators.resetSavingsGrowth();
  },

  renderSavingsGrowthChart: function(res) {
    if (window.MoneyTrackCalculators) MoneyTrackCalculators.renderSavingsGrowthChart(res);
  },

  calculateInflation: function() {
    if (window.MoneyTrackCalculators) MoneyTrackCalculators.calculateInflation();
  },

  resetInflation: function() {
    if (window.MoneyTrackCalculators) MoneyTrackCalculators.resetInflation();
  },

  // Settings
  saveProfileSettings: function() {
    const name = document.getElementById('setting-user-name').value;
    const currency = document.getElementById('setting-currency-select').value;
    const langEl = document.getElementById('setting-language-select');
    const language = langEl ? langEl.value : 'en';

    fetch('/api/settings/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, currency, language })
    }).then(r => r.json()).then(res => {
      if (res.success) {
        if (window.MoneyTrackI18n) {
          this.showToast(
            window.MoneyTrackI18n.t('toast.profile_saved', 'Profile Saved'),
            window.MoneyTrackI18n.t('toast.profile_saved_desc', 'Your profile and preferences have been updated.'),
            'success',
            2500
          );
        } else {
          alert('Profile preferences updated.');
        }
        this.refreshAllData();
      }
    });
  },

  changeCurrency: function() {
    this.saveProfileSettings();
  },

  _transferInFlight: false,
  _transferTicker: null,
  _transferBeforeUnloadBound: false,

  _bindTransferUnloadGuard: function() {
    if (this._transferBeforeUnloadBound) return;
    this._transferBeforeUnloadBound = true;
    window.addEventListener('beforeunload', (e) => {
      if (this._transferInFlight) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  },

  _clearTransferTicker: function() {
    if (this._transferTicker) {
      clearInterval(this._transferTicker);
      this._transferTicker = null;
    }
  },

  showTransferOverlay: function(title, status, pct, stageLabel) {
    this._bindTransferUnloadGuard();
    const overlay = document.getElementById('data-transfer-overlay');
    const titleEl = document.getElementById('transfer-progress-title');
    const statusEl = document.getElementById('transfer-progress-status');
    const stageEl = document.getElementById('transfer-progress-stage');
    const pctEl = document.getElementById('transfer-progress-pct');
    const barEl = document.getElementById('transfer-progress-bar');
    const errEl = document.getElementById('transfer-progress-error');
    const closeBtn = document.getElementById('transfer-progress-close-btn');
    const ringEl = document.getElementById('transfer-progress-ring');

    this._transferInFlight = true;
    this._clearTransferTicker();

    if (titleEl) titleEl.textContent = title || 'Processing Data…';
    if (statusEl) statusEl.textContent = status || 'Please wait and do not close this tab.';
    if (stageEl) stageEl.textContent = stageLabel || 'Progress';
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
    if (closeBtn) closeBtn.classList.add('hidden');
    if (ringEl) ringEl.classList.remove('hidden');
    if (barEl) {
      barEl.classList.remove('bg-rose-500');
      barEl.classList.add('bg-brand-600');
    }
    if (pctEl) {
      pctEl.classList.remove('text-rose-500');
      pctEl.classList.add('text-brand-600', 'dark:text-brand-400');
    }
    if (overlay) overlay.classList.remove('hidden');
    this.updateTransferOverlay(pct || 0, status, stageLabel);
  },

  updateTransferOverlay: function(pct, status, stageLabel) {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    const pctEl = document.getElementById('transfer-progress-pct');
    const barEl = document.getElementById('transfer-progress-bar');
    const statusEl = document.getElementById('transfer-progress-status');
    const stageEl = document.getElementById('transfer-progress-stage');

    if (pctEl) pctEl.textContent = `${clamped}%`;
    if (barEl) barEl.style.width = `${clamped}%`;
    if (status && statusEl) statusEl.textContent = status;
    if (stageLabel && stageEl) stageEl.textContent = stageLabel;
  },

  finishTransferOverlay: function(doneStatus, onDone) {
    this._clearTransferTicker();
    const ringEl = document.getElementById('transfer-progress-ring');
    if (ringEl) ringEl.classList.add('hidden');
    this.updateTransferOverlay(100, doneStatus || 'Completed successfully!', 'Complete');
    this._transferInFlight = false;
    setTimeout(() => {
      this.hideTransferOverlay();
      if (typeof onDone === 'function') onDone();
    }, 550);
  },

  failTransferOverlay: function(errorMessage) {
    this._clearTransferTicker();
    this._transferInFlight = false;
    const ringEl = document.getElementById('transfer-progress-ring');
    const barEl = document.getElementById('transfer-progress-bar');
    const pctEl = document.getElementById('transfer-progress-pct');
    const errEl = document.getElementById('transfer-progress-error');
    const closeBtn = document.getElementById('transfer-progress-close-btn');
    const stageEl = document.getElementById('transfer-progress-stage');
    const statusEl = document.getElementById('transfer-progress-status');

    if (ringEl) ringEl.classList.add('hidden');
    if (barEl) {
      barEl.classList.remove('bg-brand-600');
      barEl.classList.add('bg-rose-500');
    }
    if (pctEl) {
      pctEl.classList.remove('text-brand-600', 'dark:text-brand-400');
      pctEl.classList.add('text-rose-500');
    }
    if (stageEl) stageEl.textContent = 'Stopped';
    if (statusEl) statusEl.textContent = 'The operation could not be completed.';
    if (errEl) {
      errEl.textContent = errorMessage || 'An unexpected error occurred.';
      errEl.classList.remove('hidden');
    }
    if (closeBtn) closeBtn.classList.remove('hidden');
  },

  hideTransferOverlay: function() {
    this._clearTransferTicker();
    this._transferInFlight = false;
    const overlay = document.getElementById('data-transfer-overlay');
    if (overlay) overlay.classList.add('hidden');
  },

  _extractDownloadFilename: function(xhr, fallback) {
    try {
      const disp = xhr.getResponseHeader('Content-Disposition') || '';
      const match = disp.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i);
      if (match && match[1]) {
        return decodeURIComponent(match[1].replace(/"/g, '').trim());
      }
    } catch (_) {
      // ignore header parse error
    }
    return fallback;
  },

  _downloadExportWithProgress: function(url, label, fallbackFilename) {
    if (this._transferInFlight) return;
    this.showTransferOverlay(`Exporting ${label}…`, 'Preparing your local data snapshot…', 8, 'Preparing');

    let currentPct = 8;
    const setPct = (next, status, stage) => {
      if (next > currentPct) currentPct = next;
      this.updateTransferOverlay(currentPct, status, stage);
    };

    const xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.responseType = 'blob';
    if (this.currentUserProfileId) {
      xhr.setRequestHeader('X-Profile-ID', String(this.currentUserProfileId));
    }

    this._transferTicker = setInterval(() => {
      if (currentPct < 40) {
        setPct(currentPct + 6, 'Gathering accounts, ledger & goals…', 'Preparing');
      }
    }, 120);

    xhr.onprogress = (e) => {
      this._clearTransferTicker();
      if (e.lengthComputable && e.total > 0) {
        const mapped = 35 + Math.round((e.loaded / e.total) * 55);
        setPct(mapped, `Downloading ${label} (${Math.round((e.loaded / e.total) * 100)}%)…`, 'Downloading');
      } else {
        setPct(Math.min(85, currentPct + 12), `Downloading ${label}…`, 'Downloading');
      }
    };

    xhr.onload = () => {
      this._clearTransferTicker();
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response) {
        setPct(92, 'Finalizing download file…', 'Saving');
        const filename = this._extractDownloadFilename(xhr, fallbackFilename);
        const blobUrl = URL.createObjectURL(xhr.response);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        setTimeout(() => {
          link.remove();
          URL.revokeObjectURL(blobUrl);
        }, 1000);
        this.finishTransferOverlay(`${label} exported successfully (${filename}).`);
      } else {
        this.failTransferOverlay(`Export failed (HTTP ${xhr.status}). Please try again.`);
      }
    };

    xhr.onerror = () => {
      this.failTransferOverlay('Could not reach the local server to export your data.');
    };

    xhr.send();
  },

  exportDataJSON: function() {
    const pid = this.currentUserProfileId || '';
    const dateStr = new Date().toISOString().slice(0, 10);
    this._downloadExportWithProgress(
      `/api/settings/export/json?profile_id=${encodeURIComponent(pid)}`,
      'JSON Backup',
      `moneytrack_backup_${dateStr}.json`
    );
  },

  exportDataCSV: function() {
    const pid = this.currentUserProfileId || '';
    const dateStr = new Date().toISOString().slice(0, 10);
    this._downloadExportWithProgress(
      `/api/settings/export/csv?profile_id=${encodeURIComponent(pid)}`,
      'CSV Statement',
      `moneytrack_statement_${dateStr}.csv`
    );
  },

  openPrintReport: function() {
    const pid = this.currentUserProfileId || '';
    const month = new Date().toISOString().slice(0, 7);
    const reportUrl = `/report/monthly?profile_id=${pid}&month=${month}&autoprint=1`;
    const win = window.open(reportUrl, '_blank');
    if (!win || win.closed || typeof win.closed === 'undefined') {
      window.location.href = reportUrl;
    }
  },

  importDataJSON: function(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (this._transferInFlight) {
      event.target.value = '';
      return;
    }

    const inputEl = event.target;
    const pid = this.currentUserProfileId || '';
    this.showTransferOverlay('Importing JSON Backup…', `Reading ${file.name}…`, 5, 'Reading file');

    let currentPct = 5;
    const setPct = (next, status, stage) => {
      if (next > currentPct) currentPct = next;
      this.updateTransferOverlay(currentPct, status, stage);
    };

    const reader = new FileReader();
    reader.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) {
        const mapped = 5 + Math.round((e.loaded / e.total) * 20);
        setPct(mapped, `Reading ${file.name}…`, 'Reading file');
      }
    };

    reader.onload = (e) => {
      setPct(28, 'Validating backup file format…', 'Validating');
      let rawPayload;
      try {
        const parsed = JSON.parse(e.target.result);
        rawPayload = JSON.stringify(parsed);
      } catch (_) {
        inputEl.value = '';
        this.failTransferOverlay('Invalid JSON file format. Please select a valid MoneyTrack backup file.');
        return;
      }

      setPct(35, 'Uploading backup to local database…', 'Uploading');

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/settings/import/json?profile_id=${encodeURIComponent(pid)}`, true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      if (pid) xhr.setRequestHeader('X-Profile-ID', String(pid));

      xhr.upload.onprogress = (up) => {
        if (up.lengthComputable && up.total > 0) {
          const mapped = 35 + Math.round((up.loaded / up.total) * 35);
          setPct(mapped, 'Uploading backup to local database…', 'Uploading');
        }
      };

      xhr.upload.onload = () => {
        setPct(72, 'Restoring accounts, transactions & goals…', 'Restoring');
        this._clearTransferTicker();
        this._transferTicker = setInterval(() => {
          if (currentPct < 92) {
            setPct(currentPct + 3, 'Restoring accounts, transactions & goals…', 'Restoring');
          }
        }, 160);
      };

      xhr.onload = () => {
        this._clearTransferTicker();
        inputEl.value = '';
        let res = {};
        try {
          res = JSON.parse(xhr.responseText || '{}');
        } catch (_) {
          res = {};
        }

        if (xhr.status >= 200 && xhr.status < 300 && res.success) {
          setPct(96, 'Refreshing your dashboard & ledger…', 'Finishing');
          this.refreshAllData();
          this.finishTransferOverlay('Data snapshot successfully restored!');
        } else {
          this.failTransferOverlay(res.error || `Failed to import backup (HTTP ${xhr.status}).`);
        }
      };

      xhr.onerror = () => {
        inputEl.value = '';
        this.failTransferOverlay('Network error while sending backup data to the local server.');
      };

      xhr.send(rawPayload);
    };

    reader.onerror = () => {
      inputEl.value = '';
      this.failTransferOverlay('Error reading the selected backup file.');
    };

    reader.readAsText(file);
  },

  // ==========================================
  // REAL-TIME ANALYTICS & FINANCIAL TRENDS
  // ==========================================
  initAnalytics: function() {
    if (window.MoneyTrackAnalytics) MoneyTrackAnalytics.init(this);
  },

  onAnalyticsFilterChange: function() {
    if (window.MoneyTrackAnalytics) MoneyTrackAnalytics.onFilterChange(this);
  },

  loadAnalyticsView: function() {
    if (window.MoneyTrackAnalytics) MoneyTrackAnalytics.load(this);
  },

  renderAnalyticsCharts: function(data) {
    if (window.MoneyTrackAnalytics && data) MoneyTrackAnalytics.renderAll(this, data);
  },

  initChart: function() {
    this.initAnalytics();
  },

  updateAnalyticsChart: function() {
    this.loadAnalyticsView();
  },

  // Modals
  handleBackdropClick: function(event, modalId) {
    if (event && event.target === event.currentTarget) {
      this.closeModal(modalId);
    }
  },

  openConfirmModal: function(title, message, actionLabel, onConfirm) {
    const titleEl = document.getElementById('confirm-modal-title');
    const msgEl = document.getElementById('confirm-modal-message');
    const actionBtn = document.getElementById('confirm-modal-action-btn');

    if (titleEl) titleEl.textContent = title || 'Confirm Action';
    if (msgEl) msgEl.textContent = message || 'Are you sure you want to proceed?';
    this.pendingConfirmAction = typeof onConfirm === 'function' ? onConfirm : null;

    if (actionBtn) {
      actionBtn.textContent = actionLabel || 'Confirm';
      actionBtn.onclick = () => {
        const fn = this.pendingConfirmAction;
        this.pendingConfirmAction = null;
        this.closeModal('confirm-modal');
        if (fn) fn();
      };
    }

    this.openModal('confirm-modal');
  },

  openModal: function(modalId) {
    const m = document.getElementById(modalId);
    if (m) {
      m.classList.remove('hidden');
      if (modalId === 'notifications-modal') {
        this.switchNotifTab(this.state.activeNotifTab || 'alerts');
      }
    }
  },

  closeModal: function(modalId) {
    const m = document.getElementById(modalId);
    if (m) m.classList.add('hidden');
    if (modalId === 'confirm-modal') {
      this.pendingConfirmAction = null;
    }
  }
};

window.MoneyTrackApp = MoneyTrackApp;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function() {
    MoneyTrackApp.init();
  });
} else {
  MoneyTrackApp.init();
}
