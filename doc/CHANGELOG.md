# Changelog

All notable changes to the MoneyTrack project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.8.17-beta] - 2027-01-01

### Added
- **Lightweight Offline Multilingual System (`app/services/i18n_service.py`, `app/translations/`, `static/js/i18n.js`):**
  - Added offline localization infrastructure for **English (`en`, default)**, **Kannada (`kn`)**, **Hindi (`hi`)**, **Telugu (`te`)**, **Tamil (`ta`)**, and **Malayalam (`ml`)**, with 873 synchronized UTF-8 keys per language.
  - Implemented lazy per-language loading and in-memory caching on both backend (`_TRANSLATION_CACHE`) and frontend (`MoneyTrackI18n._cache`), with English fallback and zero startup overhead when English is active.
  - Added non-destructive `user_profiles.language` column migration in SQLite, `GET /api/i18n/<lang>` endpoint with cache headers, and language selectors in Account Creation (`#reg-language-input`) and Settings & Offline Data (`#setting-language-select`).
  - Language switching updates registered static text and cached dashboard, calendar, analytics, calculator, and planner views without full-page reloads or financial data refetches.
  - Added local Indian-script system font stack and wrapping safeguards in `static/css/custom.css`.
  - Added missing-key diagnostics, catalog audit coverage, localized calendar actions, and expanded goal, notification/modal, planner, calendar, analytics, affordability, simulator, and calculator copy.
  - Added 16 focused i18n tests covering catalog integrity, localized key coverage, profile language persistence, user-data preservation, and locale formatting.
- **Known localization work remaining:** All six catalogs have matching key sets, but the catalog audit still finds 51 Kannada, 52 Hindi, and 125 each Telugu, Tamil, and Malayalam values identical to English. Hardcoded dynamic copy also remains in application modules. Full translation coverage and interactive six-language UI verification are not complete.

---

## [0.8.16-beta] - 2026-12-26

### Fixed
- **Assumptions dialog stays in the viewport (`templates/components/planner/life_scenario_planner.html`, `static/css/planner.css`, `static/js/scenario_planner.js`, `static/js/app.js`):** The Life Scenario Planner “Assumptions, Commitments & Emergency Reserve” dialog no longer grows past the screen. The header and Save/Cancel footer stay visible, and only the form body scrolls. The dialog is mounted on `document.body` so the planner view’s fade transform cannot trap it. Opening it locks background scrolling; Escape, the backdrop, Cancel, save, switching away from the planner tab, and leaving Financial Planner all close it and restore scrolling. Long account and commitment names wrap without horizontal overflow on desktop and phone widths.
- **All Financial Planner dialogs are viewport responsive:** The Custom Scenario, Assumptions, CSV Import, What-If Add/Edit, and Save Plan dialogs now share bounded sizing, fixed headers/footers, independently scrolling bodies, scroll locking, and safe stacking/navigation behavior. The Quick What-If Simulator and Check Before You Buy remain inline workspaces; no calculation or data workflows changed.

---

## [0.8.15-beta] - 2026-12-26

### Added
- **Life Scenario Planner Module (`app/services/scenario_engine.py`, `financial_data_source.py`, `csv_import_service.py`, `scenario_planner_service.py`, `app/routes/planner_api.py`):**
  - Converted the standalone HTML prototype (`sample-ui/uiux fix/life_scenario_planner_moneytrack.html`) into a real, offline-first, database-backed 5-tab module mounted inside Financial Planner (`#view-simulator`) while keeping **Quick What-If Simulator** and **Check Before You Buy** intact.
  - Added 6 normalized SQLite tables (`recurring_commitments`, `user_planner_settings`, `scenario_templates`, `planner_drafts`, `saved_plans`, `what_if_versions`) with `created_at`/`updated_at` timestamps and indexes, plus non-destructive column migrations (`accounts.is_protected_emergency`, `transactions.source`, `transactions.external_hash` with partial unique index for CSV deduplication).
  - Seeded all 9 INR scenario presets + Custom Scenario into `scenario_templates` in integer paise (zero hardcoded `SampleData` profile or `localStorage` financial records).
  - Added `FinancialDataSource` adapter interface (`LiveSQLiteDataSource` implemented; `CasPdfDataSource` and `AccountAggregatorDataSource` for Setu/Finvu/OneMoney/Anumati stubbed strictly offline).
  - Implemented strict **read-only isolation**: drafts, saved plans, what-if versions, and overrides never mutate `accounts` balances or insert into `transactions`.
  - Fixed all 3 prototype flaws: (1) consistent compounding of starting `goal_savings_paise` in both `required_monthly_savings_paise` and `future_value_series_paise` (and `estimate_months_to_reach`), (2) `use_return_rate` honored across both Analysis and What-If Compare, (3) debounced server-side auto-save of active drafts to `planner_drafts`.
  - Added safe CSV bank statement import (`POST /api/planner/import/csv`) with `Decimal`-to-paise parsing, dry-run preview, and SHA-256 deduplication.
  - Built 5-tab UI (`templates/components/planner/life_scenario_planner.html`, `static/css/planner.css`, `static/js/scenario_planner.js`) with 5 locally bundled Chart.js 4.x charts, per-user Privacy Mask, dark/light theme support, collapsible rules drawer, recurring commitments CRUD + Calendar import, docked bottom action bar, and `Escape` modal handling.
- **Verification:** Added `tests/test_scenario_engine.py` (10 tests) and `tests/test_scenario_planner_api.py` (6 tests); full suite passes **126/126** tests.

---

## [0.8.14-beta] - 2026-12-25

### Added
- **Brand Logo & Offline Favicons (`static/logo/`, `app/routes/views.py`, `templates/index.html`, `templates/report.html`):**
  - Generated cropped, anti-aliased transparent-background assets from `static/logo/1798192791353~2.jpg`: `logo.png` (256×256, 57.4 KB), `apple-touch-icon.png` (180×180, 33.5 KB), `favicon-32.png` (32×32, 2.8 KB), and multi-resolution `favicon.ico` (16/32/48px, 8.9 KB).
  - Added `GET /favicon.ico` in `app/routes/views.py` and linked `favicon-32.png`, `favicon.ico`, and `apple-touch-icon.png` in both `templates/index.html` and `templates/report.html`.
  - Replaced all placeholder inline brand SVGs across the startup loader, auth screen, desktop sidebar header, offline mode badge, mobile header, and printable monthly report header with the MoneyTrack logo.
- **Export & Import Percentage Progress Loading Screen (`templates/index.html`, `static/css/custom.css`, `static/js/app.js`, `app/routes/api.py`):**
  - Added `#data-transfer-overlay` displaying the MoneyTrack logo, active stage label, live percentage (`0%–100%`), animated progress bar, error message panel with close button, and a `beforeunload` tab-close guard while transfers are running.
  - Added explicit `Content-Length` headers on `GET /api/settings/export/json` and `GET /api/settings/export/csv` so `XMLHttpRequest.onprogress` reports accurate download percentages.
  - Upgraded `exportDataJSON()`, `exportDataCSV()`, and `importDataJSON()` to use `XMLHttpRequest` + `FileReader` progress events (reading → validating → uploading → restoring → refreshing).
- **Verification:** Added `test_brand_logo_favicon_and_transfer_overlay` and `Content-Length` assertions in `tests/test_api.py`; full suite passes **110/110** tests.

---

## [0.8.13-beta] - 2026-12-25

### Changed
- **Money Calendar UI/UX Redesign (`templates/index.html`, `static/css/calendar.css`, `static/js/calendar.js`, `static/js/app.js`):**
  - Implemented the calm, minimal Money Calendar redesign from `sample_ui/FIX UI-UX/moneytrack-calendar-redesign/` (`Agents.txt`) with strict 100% offline CSS/JS and zero example/demo-data toggles (`Show empty view` / `Load sample data` intentionally excluded).
  - **Clean Toolbar & Quiet Summary Strip:** Replaced the type dropdown with instant segmented pill tabs (`All · In · Out · Transfers`, synced with hidden `#calendar-type-filter`), streamlined account selector, single `+ Add planned` button (fixed duplicate `+`), and a quiet inline monthly `In / Out / Net / N items` strip.
  - **Airy Calendar Grid:** Removed heavy cell boxes in favor of transparent cells with hairline borders on active days, clickable outside-month padding dates, green circle badge for Today, soft green outline for Selected, compact desktop amount chips (`+₹24.5k`, `−₹18k`, `⇄ ₹5k`, dashed amber planned chip, `+N more`), mobile colored dots, and hover/focus quick-add `+` button per cell.
  - **Simplified Day Panel:** Weekday + formatted date header, quiet `In / Out / Day net` summary block, conditional `Transfers` row shown only when transfers exist on that day, `Activity` list, and `Planned` list with `+ Add`, mark **Done**, and **Delete** buttons with **Undo** toasts (`#cal-toast-region`).
  - **Upgraded Add Planned Modal:** `Money out | Money in` toggle, pre-filled selected date, optional account selector, inline validation error banner, backdrop click, and `Escape` close.
  - **Keyboard Shortcuts:** `←`/`→` day navigation, `Shift+←`/`Shift+→` month navigation, `T` jump to Today, and `Esc` close modal (active strictly when Calendar is visible and not typing in a field).

### Added
- **Planned Item Account Link & Complete/Undo Workflow (`app/database/schema.sql`, `app/database/connection.py`, `app/services/financial_service.py`, `app/routes/api.py`):**
  - Added nullable `account_id` column to `calendar_events` with non-destructive startup migration.
  - Filtered `get_calendar_data()` scheduled events to `status = 'scheduled'` and applied `account_id` and `tx_type` filters cleanly (excluding planned items when viewing `Transfers`).
  - Added `POST /api/calendar/<event_id>/complete` (atomically logs real ledger transaction and marks event `paid`) and `POST /api/calendar/<event_id>/restore` (supports Undo by removing the created transaction and restoring `status = 'scheduled'`).
- **Verification:** Added `test_14_calendar_planned_account_complete_and_restore` and `test_15_calendar_redesign_ui_contract_no_demo_toggle` in `tests/test_money_calendar_and_analytics.py`; full suite passes **109/109** tests and live smoke tests return HTTP 200 on `/`, static calendar assets, `/api/calendar`, `/api/calendar/month`, and `/api/dashboard` for profiles 26 and 27.
- **Accounts & Wallets Card Parity (`static/js/app.js`, `templates/index.html`):** Aligned the account card layout directly with `sample_ui/FIX UI-UX/moneytrack-Money and traxs/moneytrack_money_transactions_redesign.html` (`gap-4` flex layout, borderless `w-10 h-10` tinted icon box, inline `PRIMARY`/`GOAL`/`FILTERED` badges beside the account name, rounded type pill chip with colored dot, clean 2-button action row for standard accounts, `In:` / `Out:` rounded whole-amount footer, and matching dark-mode filter pill tints); **109/109** tests passing.

---

## [0.8.12-beta] - 2026-12-25

### Changed
- **Money & Transactions UI/UX Redesign (`templates/index.html`, `static/css/custom.css`, `static/js/app.js`):**
  - Replaced `#view-money` following `sample_ui/FIX UI-UX/moneytrack-Money and traxs/` (`Agents.txt`) while preserving the existing `#16a34a` brand green, slate/gray light & dark mode palettes, and strict 100% offline air-gap (zero external CDNs or Google Fonts).
  - **Consolidated Header & Actions:** Single action bar with `Transfer`, `Add Expense`, and `Add Income` (zero duplicate buttons; `New Account` lives solely in the Accounts & Wallets section).
  - **Unified Financial Summary Strip (`renderMoneySummaryStrip()`):** Hairline-divided container showing live scope label, transaction count, Total Balance (`assets - credit_card liabilities` across All Accounts, or exact credit/overdrawn styling when scoped), Total Inflow, Total Outflow, and Net Cash Flow with `tabular-nums`.
  - **Selectable Accounts & Wallets Cards (`renderAccounts()`):** Clickable/keyboard-accessible cards with tinted icon boxes, `PRIMARY` / `GOAL` / `FILTERED` badges, active ring highlight synced with `#active-account-filter-pill` and `#tx-account-filter`, `event.stopPropagation()` on every action button, and all savings-goal wallet controls preserved (`+`, `−`, filter, delete goal).
  - **Unified Transactions Ledger (`renderTransactionsTable()`):** Segmented tabs (`All`, `Income`, `Expenses`, `Transfers`, `Subscriptions`), dynamic category filter populated from actual records, search input with clear button, account & sort selectors (`date_desc`, `date_asc`, `amount_desc`, `amount_asc`), visible entry counter, `Reset filters`, responsive 6-column desktop table + scannable mobile card list, and context-aware empty states.
  - **Upgraded Modals & In-Page Confirmations:** Added `.modal-panel` (`@keyframes modalIn`) and `.mt-num-input` spinner-free numeric fields, backdrop click & global `Escape` close handling, segmented `Expense | Income` switcher (`setAddTxType()`) in `#add-tx-modal`, interactive account color swatches (`syncColorSwatches()`) in `#add-account-modal`, and `#confirm-modal` replacing native browser `confirm()` for deleting transactions and accounts.
- **Verification:** Added `test_money_view_redesign_ui_contract` in `tests/test_money_and_transactions.py`; full suite passes **107/107** tests and live smoke tests return HTTP 200 on `/`, `/api/accounts`, `/api/transactions`, and `/api/dashboard` for profiles 26 and 27.

---

## [0.8.11-beta] - 2026-12-25

### Fixed
- **Dashboard & Goals HTTP 500 Crash (`app/services/financial_service.py`):**
  - **Root Cause:** `get_goals()` synced dedicated savings-goal wallet balances directly into `savings_goals.current_amount_paise` without clamping to `>= 0` (or committing via `with conn:`). When a goal wallet had a negative balance, both `/api/goals` and `/api/dashboard` failed with `sqlite3.IntegrityError: CHECK constraint failed: current_amount_paise >= 0`, aborting `Promise.all` inside `refreshAllData()` and preventing income/expense/edit changes from refreshing the Dashboard.
  - **Fix:** Clamped synced wallet balance to `max(0, int(raw_wallet_paise or 0))` and wrapped the update inside `with conn:`.
- **Resilient Live Data Refresh (`static/js/app.js`):**
  - Replaced `Promise.all` in `refreshAllData()` with `Promise.allSettled()` + HTTP status validation so an error on any auxiliary endpoint can never block the Dashboard from refreshing after income, expense, transfer, budget, or goal mutations.
- **Dashboard Empty-State Overlap (`static/css/dashboard.css`, `static/js/dashboard.js`):**
  - Added `.mt-dash .hidden { display: none !important; }` and made `#mt-line-chart-svg` and `#mt-chart-empty` mutually exclusive.
- **Dashboard-Only Privacy Toggle (`static/js/app.js`, `static/js/dashboard.js`):**
  - Scoped the eye/eye-off visibility toggle buttons (`#dash-privacy-toggle-desktop`, `#dash-privacy-toggle-mobile`) so they appear strictly on the Dashboard section and stay hidden on all other views.

### Added
- **Smooth GPU-Friendly Dashboard Motion (`static/css/dashboard.css`, `static/js/dashboard.js`):**
  - Added cancellable horizontal wipe-reveal animation on the Hero SVG spline graph when switching `Cashflow | Net Worth | Expenses` or `3M | 6M | 12M`, smooth progress bar width transitions, breakdown bar/row transitions, subtle hover lift on KPI/account cards, and section fade-slide entry (all respecting `prefers-reduced-motion`).
- **Regression Test:** Added `test_goals_and_dashboard_handle_negative_wallet_without_500` in `tests/test_dashboard_analytics_and_alerts.py` (106/106 tests passing).

---

## [0.8.10-beta] - 2026-12-25

### Fixed
- **Dashboard Interactive Controls Not Refreshing (`static/js/app.js`, `static/js/dashboard.js`):**
  - **Root Cause:** Top-level `const MoneyTrackApp = ...` in `app.js` is not exposed on `window`, so `window.MoneyTrackApp` was `undefined` in `dashboard.js` (and `calculators.js`). Clicking `Cashflow`, `Net Worth`, `Expenses`, `3M | 6M | 12M`, `All | Needs | Wants`, eye toggle, transaction search, or restore alerts updated internal state without triggering a re-render until an account button called `MoneyTrackApp.selectDashboardAccount()`.
  - **Fix:** Exported `window.MoneyTrackApp = MoneyTrackApp;`, bound `_app`/`_data` directly in `MoneyTrackDashboard.render()`, added `AbortController` + duplicate-click guards on account switching, and wired component-scoped instant updates for every dashboard control.

### Changed
- **Dashboard UI/UX Declutter & Removal of Unnecessary Buttons (`templates/components/dashboard/overview_header.html`, `static/css/dashboard.css`):**
  - Removed the `Report` and `Export` buttons from `#view-dashboard` only (all routes and Settings exports remain intact) and tightened header spacing.
  - Streamlined CSS: removed expensive `backdrop-filter: blur(16px)` hover tooltips and entrance animations, reduced card clutter and redundant padding, and kept full light/dark mode and phone-to-PC responsiveness.

### Performance
- **Backend SQLite & N+1 Optimization (`app/database/connection.py`, `app/services/financial_service.py`, `app/routes/api.py`):**
  - Cached per-path `PRAGMA journal_mode = WAL;` initialization so repeat read connections skip redundant WAL PRAGMAs.
  - Added single-query `get_spending_breakdown()` (replacing 3 separate `get_category_spending()` queries).
  - Replaced 40+ sequential per-month queries in `get_analytics_summary()` with 1 grouped aggregate query and 1 grouped category query.
  - Replaced per-account `5 × N` query loops in `get_accounts()` and `8` queries in `get_ledger_totals()` with grouped aggregates, and reused precomputed `account_summaries` totals/health inside `GET /api/dashboard`.
- **Frontend Render & Event Optimization (`static/js/dashboard.js`):**
  - Cached theme color tokens (zero `getComputedStyle` thrashing), skipped duplicate `pointermove` DOM updates via `_lastHoverIdx`, bound stage pointer listeners once, avoided rebuilding account segmented tabs unless the account list changes, and guarded `ResizeObserver` to redraw only when visible and resized by ≥ 2px.

---

## [0.8.9-beta] - 2026-12-25

### Changed
- **Full Dashboard UI/UX Replacement (`sample_ui/FIX UI-UX/moneytrack-dashboard/`):**
  - **Scoped Example Design System (`static/css/dashboard.css`):** Replaced the old Dashboard layout and styling with the exact example design system scoped under `.mt-dash`, supporting seamless dark (`#090d16` / `#101624` / `#10b981`) and light (`#f7f8fa` / `#ffffff` / `#059669`) modes plus full phone-to-PC responsiveness.
  - **Hero Monotone Spline SVG Line Graph (`static/js/dashboard.js`, `templates/components/dashboard/charts_row.html`):** Built a zero-dependency Fritsch-Carlson monotone cubic Hermite spline SVG line graph with `Cashflow | Net Worth | Expenses` mode tabs, `3M | 6M | 12M` range tabs, sliding-thumb segmented controls, toggleable legend pills, wipe-reveal animation, crosshair scrubbing, frosted floating tooltips, period stats footer, and `ResizeObserver`.
  - **KPI Sparklines & Minimal Health Card (`templates/components/dashboard/kpi_cards.html`, `charts_row.html`):** Added 4 example KPI cards with inline monotone spline SVG sparklines and smooth number tweens, paired with the minimal typographic **Financial Health Score** card.
  - **Redesigned Spending Breakdown (`templates/components/dashboard/health_budgets_row.html`, `static/js/dashboard.js`):** Implemented the `All | Needs | Wants` horizontal proportional allocation bar, ranked category rows with transaction counts and micro progress bars, MoM delta pill, hover/click linked highlighting, and insight bar inspired by `Spending Breakdown sample ui.png` (zero pie/doughnut charts).
  - **Accounts, Budgets, Goals, Recent Transactions & Watchlist (`overview_header.html`, `health_budgets_row.html`, `activity_alerts_row.html`):** Added sliding-thumb account scope switcher, compact accounts strip, `Export` & `Report` header actions (with `Add Income` / `Add Expense` / `Transfer` removed from Dashboard only), live transaction search (`#mt-tx-search`) with hover edit/delete actions, Savings Goals `+ Add`, and Watchlist status dot with dismiss/restore.
  - **Dynamic Greeting, Date & Privacy Toggle (`templates/index.html`, `static/js/app.js`, `static/js/dashboard.js`):** Auto-updating local greeting (`Good morning` / `Good afternoon` / `Good evening`, real logged-in username) + formatted date on desktop and mobile, sun/moon theme icon sync, and persistent eye/eye-off masking (`••••••`) across every Dashboard monetary value, chart tick, and tooltip.
  - **Backend Real Data API (`app/services/financial_service.py`, `app/routes/api.py`):** Added integer-paise `get_dashboard_monthly_series()` (`monthly_series_12m` with real asset vs liability balance math), `tx_count` & optional `type_tag` filtering in `get_category_spending()`, plus additive `spending_breakdown` and `mom_previous` fields on `GET /api/dashboard`.
  - **Verification:** Updated `test_api_dashboard_spending_breakdown_and_ui_updates` in `tests/test_dashboard_analytics_and_alerts.py`; full suite passes 105/105 tests.

---

## [0.8.8-beta] - 2026-12-05

### Changed
- **Analytics & Financial Trends Rebuild (Real-Time, Line-Chart Driven & Modular):**
  - **Backend Analytics Accuracy (`app/services/financial_service.py` & `app/routes/api.py`):**
    - Updated `FinancialService.get_analytics_summary()` to return `necessary_optional_trend`, `category_trends`, `what_changed`, `month_options`, `latest_active_month`, `has_any_data`, and `has_period_activity`.
    - Added explicit `unclassified_rupees`, `unclassified_pct`, and `has_unclassified` handling in `ratio_50_30_20` instead of silently forcing untagged/debt/savings expenses into Necessary or Optional.
    - Enhanced `what_changed` plain-English insights to cover total spending shifts, necessary/optional shifts, top category changes, and honest insufficient-data explanations.
    - Wrapped `/api/analytics/summary` error handling in `app/routes/api.py` to return a clean JSON error without exposing technical details.
  - **Clean Modular UI (`templates/components/analytics/analytics_view.html` & `static/js/analytics.js`):**
    - Rebuilt `#view-analytics` with dedicated Loading, Error, and Empty states (including a jump button to the latest month with activity when available).
    - Replaced static bars/doughnut clutter with a 6-month **Necessary vs Optional Spending Ratio** line graph and an **Expense Distribution** multi-category line graph (strictly expense records only, excluding income, transfers, and zero-expense categories).
    - Rebuilt **What Changed?** with plain-English insight cards and a clean category comparison table.
  - **Verification:** Added tests `test_11_analytics_unclassified_and_trends_exclude_income`, `test_12_what_changed_insights_and_insufficient_data`, and `test_13_analytics_ui_and_api_contract` in `tests/test_money_calendar_and_analytics.py`; full suite passes 104/104 tests.

---

## [0.8.7-beta] - 2026-12-05

### Changed
- **Dashboard UI/UX Redesign (Modern, Minimal & Modular):**
  - **Modular Component Architecture:** Extracted `#view-dashboard` into 5 reusable Jinja2 partial templates under `templates/components/dashboard/` (`overview_header.html`, `kpi_cards.html`, `charts_row.html`, `health_budgets_row.html`, `activity_alerts_row.html`) and a dedicated client controller `static/js/dashboard.js` (`MoneyTrackDashboard`).
  - **Overview Header & Account Scope:** Added Quick Actions bar (`Add Income`, `Add Expense`, `Transfer`, `Report`), Portfolio Net Worth summary chip, consolidated `All Accounts` switcher option (`?account_id=ALL`), and compact scannable Account Mini-Cards strip.
  - **KPI & Visual Hierarchy:** Refined 4 KPI summary cards (`Current Balance`, `Total Income`, `Total Expenses`, `Net Savings`) with `tabular-nums` alignment and Month-over-Month delta pills.
  - **Offline Chart.js Visualizations:** Added a 6-month **Cashflow Overview** grouped bar + net savings line chart and upgraded **Spending Breakdown** to a theme-aware Chart.js doughnut with category progress micro-bars and dynamic Spending Insight callout.
  - **Recent Transactions & Goals Snapshot:** Added a **Recent Transactions** widget with quick edit actions and a **Savings Goals Snapshot** widget with quick deposit actions alongside **Category Budget Limits** and **Alerts & Watchlist**.
  - **Backend API Enrichment (`GET /api/dashboard`):** Added additive fields (`recent_transactions`, `cashflow_trend`, `goals`, `portfolio_summary`, `mom_delta`, `mom_current`, `current_month_label`) and `account_id=ALL` support while preserving all existing response keys.
  - **Verification:** Added `test_api_dashboard_extended_widgets_and_all_scope` in `tests/test_dashboard_analytics_and_alerts.py`; full suite passes 102/102 tests.
- **Financial Calculators & Wealth Planning UI/UX Redesign:**
  - **Decluttered Information Architecture:** Reorganized `#view-tools` into 4 focused sections (`Overview`, `Calculators`, `Wealth Planning`, `My Plans`) backed by modular partials in `templates/components/tools/` (`overview.html`, `calculators_workspace.html`, `wealth_workspace.html`, `my_plans.html`) and `static/js/calculators.js` (`MoneyTrackCalculators`).
  - **Focused Split-Pane Workspaces:** Displays one active calculator at a time in a 12-column split (essential inputs + example selector + collapsed advanced/beginner guides on the left; results, plain-English summary, and Chart.js visualizations on the right), removing multi-colored gradient clutter and repeated buttons.
  - **My Plans (Offline Saved Scenarios):** Added local `localStorage` plan saving, reloading, and deletion scoped by user profile while preserving all backend API endpoints (`/api/calculators/*`) and mathematical formulas.
  - **Verification:** Added UI render assertions in `tests/test_api.py`; full suite passes 101/101 tests.

### Removed
- **Learn & Quizzes Feature:**
  - Removed the `Learn & Quizzes` sidebar navigation item and `#view-learn` section from `templates/index.html`.
  - Removed quiz state, `/api/learning/*` fetches, and quiz/achievement UI handlers from `static/js/app.js`.
  - Removed `/api/learning/lessons`, `/api/learning/quizzes/*`, and `/api/learning/achievements` endpoints from `app/routes/api.py` (while preserving existing SQLite database tables non-destructively for backward compatibility).
  - Updated `tests/test_api.py` (`test_learn_and_quizzes_removed`) and `tests/test_e2e_workflows.py`; full suite passes 101/101 tests.

---

## [0.8.6-beta] - 2026-11-21

### Added
- **Financial Calculators – Simplify UI/UX, Improve Calculations & Add Visual Results:**
  - **Financial Calculator Suite Redesign:**
    - Verified and hardened mathematical calculation logic across all four primary calculators: Loan EMI, Compound Interest, Monthly Savings Growth (SIP), and Inflation Impact.
    - Added Monthly Savings Growth (SIP / Recurring Deposit) Calculator using the monthly compounding wealth accumulation formula ($FV = P \cdot \frac{(1+r)^n - 1}{r} \cdot (1+r)$).
    - Exposed backwards-compatible REST API endpoint `POST /api/calculators/savings` in `app/routes/api.py`.
    - Simplified terminology, removed confusing clutter and technical jargon, and added plain-English summaries.
  - **Educational Guidance & Simplified UI/UX:**
    - Category filter pills (`All Tools`, `Loan EMI`, `Compound Interest`, `Monthly Savings`, `Inflation Cost`) to quickly toggle between tools.
    - Collapsible educational guidance accordion for each calculator answering: "What is this used for?", "What information do I need?", and "What does the result mean?".
    - Quick preset scenario buttons for realistic financial targets:
      - Loan EMI: Home Loan (25L @ 8.5%, 20y), Car Loan (8L @ 9.5%, 5y), Personal Loan (2L @ 12.5%, 3y).
      - Compound Growth: Fixed Deposit (1L @ 7%, 5y), Index Fund (1L @ 12%, 10y), Long-Term Wealth (5L @ 12%, 20y).
      - Monthly Savings: Starter SIP (₹3,000/mo, 10y @ 12%), Balanced SIP (₹10,000/mo, 15y @ 12%), Wealth SIP (₹25,000/mo, 20y @ 12%).
      - Inflation: Near Term (5y @ 6%), Medium Term (10y @ 6%), Long Term (20y @ 7%).
    - Real-time client-side calculation on input change (`oninput`) with sub-10ms feedback, plus dedicated `Calculate` and `Reset` buttons.
    - Preserved 100% offline air-gap and MoneyTrack design system (`#16a34a` brand green, dark/light theme support, `rounded-2xl` card styling).
  - **Enhanced Results Presentation & Visual Charts:**
    - Prominently highlighted primary result metrics with large bold numbers, currency formatting, and descriptive explanation sentences.
    - Detailed breakdown metrics: Loan principal vs interest share with percentages, Compound Interest wealth multiplier (e.g., 3.11x), SIP total deposited vs returns generated, and Inflation purchasing power loss badge.
    - Added dynamic, theme-aware visualizations using bundled local Chart.js (`static/vendor/chart.umd.min.js`):
      - Loan EMI: Doughnut chart displaying Principal vs Interest composition.
      - Compound Growth: Line graph illustrating Initial Principal vs Compounded Wealth over time.
      - Monthly Savings (SIP): Line graph displaying Total Money Deposited vs Projected Wealth curve.
      - Inflation Cost: Visual two-tone progress meter contrasting Retained Buying Power against Inflationary Loss.
  - **Automated Verification:**
    - Added unit tests in `tests/test_calculators.py` for `calculate_savings_growth`, zero interest rate, zero tenure, and schedule generation.
    - Added API test in `tests/test_api.py` for `/api/calculators/savings`.

---

## [0.8.5-beta] - 2026-11-21

### Added
- **Money Calendar – Logic Improvements, Real-Time Analytics & UI/UX Redesign:**
  - **Money Calendar Redesign:**
    - Connected calendar directly to the actual SQLite transactions ledger (`date` column).
    - Monthly calendar grid with Sunday-first weekday headers, previous/next month navigation, and quick "Today" selector.
    - Daily financial activity indicators displaying daily income (+₹), daily expenses (-₹), transfers (↔), and transaction counts on each date cell.
    - Highlighted current date (Today) with a distinct emerald accent ring.
    - Selected-Date Details Card: Displays date, total income, total expenses, incoming transfers, outgoing transfers, transaction count, complete itemized transaction list with category badges, and scheduled cashflows.
    - Dynamic filtering by Transaction Type (All, Incomes Only, Expenses Only, Transfers Only) and Account/Wallet.
  - **Analytics & Trends Calculation Logic Fix:**
    - Real-time financial calculations querying actual database transactions.
    - Strict financial isolation: Transfers excluded from regular income/expenses, opening balances excluded from monthly income, and savings goal deposits/withdrawals treated as transfers.
    - Dynamic 50/30/20 Rule: Necessary Needs vs. Optional Wants spending ratio computed dynamically from transaction tags (`necessary` vs `optional`).
    - Account-wise and wallet-wise filtering supported across all analytics widgets.
  - **Category Expense Distribution:**
    - Renamed header from "Category Expense Distribution (Offline Chart.js)" to "Category Expense Distribution", removing technical library implementation details from user-facing UI.
    - Connected doughnut chart to actual category expenditure records with real percentages, colors, and responsive tooltips.
  - **"What Changed?" — Month-over-Month Delta Engine:**
    - Compares current month against previous month using real transaction data.
    - Computes Income Change, Expense Change, Savings Change, Net Cash Flow Change, and Percentage increase or decrease.
    - Dynamic per-category MoM spending comparison table with last month spent, this month spent, delta amounts, delta percentages, and trend direction badges.
    - Contextual plain-English variance summary banner.
  - **Financial Trends Visualizer Line Graph:**
    - Responsive, offline Chart.js line graph supporting 4 interactive visualization modes:
      1. Monthly Income Trends (6-month history)
      2. Monthly Expense Trends (6-month history)
      3. Monthly Savings Trends (6-month history)
      4. Current vs Previous Month Comparison (Day 1 to 31 cumulative spending)
  - **Automated Verification:**
    - Built comprehensive unit test suite `tests/test_money_calendar_and_analytics.py` with 10 unit tests covering daily activity, month navigation, account filtering, transfer isolation, MoM delta math, category distribution, 50/30/20 ratio, line graphs, and empty profile safety.
    - Added REST API tests in `tests/test_api.py` covering `/api/calendar/month` and `/api/analytics/summary`.
    - Entire project test suite achieves 98/98 automated tests passing (100% pass rate across 12 suites).

---

## [0.8.4-beta] - 2026-11-21

### Added
- **Financial Planner (Try a Financial Scenario & Check Before You Buy) Overhaul:**
  - **Financial Logic Review & Accuracy:**
    - Connected both simulation features directly to live, actual financial records (Accounts, Wallets, Transactions, Budgets, Savings Goals, and Scheduled Calendar Events).
    - Multi-account balance isolation: Differentiates asset accounts from credit cards (liabilities) and strictly prevents treating transfers or opening deposits as income/expense.
    - Dedicated Savings Goal Protection: Goal wallet funds are strictly isolated from freely available spending cash.
    - Scheduled Obligations Consideration: Integrates upcoming recurring expenses from `calendar_events` into liquid buffer calculations.
    - Dynamic Category Budget Enforcement: Checks purchases against current category spending ceilings.
  - **Try a Financial Scenario (What-If Scenarios):**
    - Implemented comprehensive scenario engines: Increase Monthly Expenses, Income Decreases, Income Increases (Raise), Save a Fixed Extra Amount Every Month, Purchase an Expensive Item (One-Time Lump Sum), and Reduce Spending in a Category.
    - Real-time calculations: Current vs Expected Position, Monthly Net Cashflow Delta, Annual Cash Accumulation, Savings Rate Impact, and Goal Completion Timeline impact.
    - Data Immutability: Pure mathematical projections guaranteed to never alter underlying database records or balances.
  - **Check Before You Buy (Can I Afford This?):**
    - Account & Wallet Selector: Allows users to select the specific payment account or wallet, checking account-specific balances and preventing misleading overall-balance approvals.
    - Prominent Affordability Verdict Banner: Clear plain-English verdicts:
      - "You can afford this." (Positive / Green)
      - "This purchase may affect your savings." (Warning / Amber)
      - "This purchase exceeds your available balance." (Critical / Rose)
    - Financial Impact Breakdown Grid: Displays Selected Account Balance, Remaining Account Balance, Total Liquid Spending Cash, Remaining Spending Cash, Committed Bills, Protected in Goal Wallets, and Emergency Cushion.
  - **Live Analytics & Interactive Graphs:**
    - Integrated local Chart.js visualizations for both features without external CDN dependencies.
    - Try a Financial Scenario: Toggleable 12-Month Projected Balance Trajectory (Line) and Monthly Cashflow Comparison (Bar).
    - Check Before You Buy: Purchase & Reserve Impact breakdown chart displaying Account Before, Price, Account After, Committed Bills, and Protected Goals.
    - Dynamic chart updates on input changes with automatic dark/light theme styling.
  - **UI/UX & Naming Improvements:**
    - Standardized naming across the application: Financial Planner, Try a Financial Scenario, and Check Before You Buy.
    - Fixed UI green highlight error: Green highlight strictly reserved for safe purchases; never displayed when a purchase exceeds available funds, cuts into commitments, or overdraws an account.
    - Improved responsive layout, spacing, alignment, and accessible color tokens.
  - **Automated Verification:**
    - Created `tests/test_simulator_and_affordability.py` with 12 comprehensive unit tests covering all 10 financial situations and edge cases.
    - Added REST API tests in `tests/test_api.py` covering `/api/simulate/baseline`, `/api/simulate/what-if`, and `/api/simulate/affordability`.
    - Total test suite now at 86/86 automated tests passing with 100% pass rate.

---

## [0.8.3-beta] - 2026-11-08

### Added
- **Dedicated Savings Wallets for Savings Goals:**
  - Automatic creation of dedicated savings wallets in `accounts` (`account_type = 'wallet'`, `savings_goal_id`, `color = '#10b981'`) upon Savings Goal creation.
  - Linked goal and wallet tracking ensuring target progress is dynamically computed from actual wallet balances without duplicate counting or cache drift.
  - Visible dedicated savings goal wallets in the Accounts & Wallets section featuring distinctive `🎯 Goal:` badges and quick deposit/withdraw action triggers.
- **Flexible User-Controlled Deposits & Withdrawals:**
  - Replaced static initial deposit logic with flexible deposit (`Add Money`) and withdrawal controls.
  - Real-time balance validations ensuring deposits do not exceed available source balance and withdrawals do not exceed accumulated savings.
  - Atomic database transactions maintaining strict consistency during all money movements.
- **Non-Destructive Goal Deletion & Safe Fund Return:**
  - Deleting a savings goal verifies remaining savings balance and returns funds safely to the original funding account or user-selected destination account.
  - Prevents accidental loss of money; deletes the dedicated savings wallet only after funds are preserved.
- **Full Ledger & Transaction Integration:**
  - All savings goal deposits and withdrawals are recorded as `transfer` transactions (`type = 'transfer'`, `type_tag = 'savings'`).
  - Distinguishable display in transaction history (`Source Account → Dedicated Savings Wallet` on deposit, and `Dedicated Savings Wallet → Destination Account` on withdrawal).
  - Complete isolation from regular income and expenses in financial summaries.
- **Custom Application GUI Modals (Zero Browser-Native Popups):**
  - Implemented custom application-styled modals: `#add-goal-money-modal`, `#withdraw-goal-money-modal`, `#edit-goal-modal`, and `#delete-goal-modal`.
  - Replaced all browser-native `prompt()`, `alert()`, and `confirm()` dialogs across the Savings Goals interface.
  - Integrated with the customized toast notification stack (`showToast`).
- **Dedicated Automated Test Suite:**
  - Created `tests/test_savings_goals_wallets.py` with 8 comprehensive unit tests covering all wallet creation, deposit, withdrawal, deletion fund return, isolation, and REST API flows (totaling 73/73 tests passing).

---

## [0.8.2-beta] - 2026-11-08

### Added
- **Account & Wallet Creation Guard:**
  - Added strict guard preventing creation of Income or Expense transactions when no account or wallet exists.
  - Implemented warning banner and modal (`#account-required-modal`) directing user to create an account first.
  - Added server-side validation in `app/routes/api.py` returning HTTP 400 with a clear message if an account is missing.
- **Account & Wallet-to-Wallet Money Transfers:**
  - Added transfer feature supporting all combinations: Account $\rightarrow$ Account, Account $\rightarrow$ Wallet, Wallet $\rightarrow$ Account, Wallet $\rightarrow$ Wallet.
  - Integrated transfer options in the Accounts & Wallets section header and individual account cards.
  - Atomic transfer execution debiting source and crediting destination within an isolated SQLite transaction.
  - Strict validation preventing transfers between identical accounts, zero/negative transfers, or transfers exceeding available balance.
- **Transfers in Transaction History & Dedicated Filter:**
  - Added "Transfers" filter tab (`#tab-btn-transfer`) in the transaction history table.
  - Contextual transfer display showing "Transfer In" vs "Transfer Out" when viewing an account, or "Source $\rightarrow$ Destination" in All Accounts view.
  - Ledger isolation ensuring transfers do not pollute income or expense aggregations.
- **Complete Custom GUI Transaction Editor Modal:**
  - Replaced browser `prompt()` with a dedicated `#edit-tx-modal` custom GUI matching the application design system.
  - Allows editing Amount, Description, Category, Account, Destination Account (for transfers), Date, and Necessity Classification (for expenses).
  - Atomic reversal of previous balance impacts and re-application of updated amounts across accounts.
- **Dedicated Test Suite:**
  - Created `tests/test_money_and_transactions.py` with 8 comprehensive unit tests covering all transfer, validation, opening balance, and edit flows (totaling 65 passing tests).

### Fixed
- Fixed runtime `TypeError` in `FinancialService.update_transaction()` by supporting both `tx_id` and `transaction_id` keyword arguments.
- Fixed Credit Card opening balance handling in `get_accounts()` and `get_ledger_totals()` to properly track initial liability balance.
- Completely removed necessity classification radio buttons from the Add Income interface and creation flow while retaining it for expenses.
- Fixed "+ New Account" button UI alignment, duplicate label, and added quick transfer actions.
- Reviewed and polished all form placeholders in Add Income and Add Expense modals with contextual, user-friendly hints.

---

## [0.8.1-beta] - 2026-11-08

## Release And Correction of Version History

- Resolved with developing version history numbering 
- Getting ready for 0.9.0-rc.1 phase 

## [0.2.2-beta] - 2026-11-08

### Added
- **Account-Wise & Wallet-Wise Dashboard Analytics:**
  - Individual financial data generation for every existing account and wallet (Total Income, Total Expenses, Current Balance, Inflows, Outflows, Net Savings).
  - Clear visual identification of Primary Account/Wallet (`PRIMARY` badge).
  - Interactive Account Switcher pills and All Accounts & Wallets Summary Grid.
  - Dedicated account-wise Financial Health Scores and category spending distributions.
- **Dedicated Category Budget Limits Manager Modal (`#budget-manager-modal`):**
  - Full creation, updating, and deletion of category budget limits.
  - Calculation and display of Budget Limit, Amount Spent, Remaining Budget, and Spending Percentage Progress based on actual transaction records.
  - Real-time updates when transactions or budget limits are modified.
- **Dynamic Spending Insights Engine:**
  - Natural English month-over-month comparisons (e.g. comparing current month vs previous month).
  - Dynamic detection of top spending categories, spending surges/drops, and unusual large purchases without static or dummy strings.
- **Real-Time Financial Alerts & Warning System:**
  - Real database evaluation for exceeded budgets (>100%), budgets at capacity (100%), budget threshold warnings (>=85%), overdrawn and low-balance accounts, credit card payments due, and scheduled calendar bills within 7 days.
  - Deduplication of alerts and user dismissal controls.
- **Live System Diagnostics Engine & Modal:**
  - 5-point data integrity check evaluating ledger math consistency, transaction/category foreign key references, budget calculation health, primary account configuration, and SQLite WAL/FK PRAGMA engine integrity.
- **Real-Time Notification Popups & Tab Background Behavior:**
  - Customized toast popup cards with status colors (Success, Warning, Danger/Error, Info/Diagnostics).
  - Browser Web Notification API support alerting users even when switching tabs or running in the background.
  - Automatic `document.title` indicator when alerts occur while the tab is hidden, resetting upon tab return.
- **Dedicated Automated Test Suite:**
  - Created `tests/test_dashboard_analytics_and_alerts.py` containing 7 comprehensive unit tests (all 57 tests passing in test suite).

### Fixed
- Fixed Category Budget Limits "Manage" button navigation, now opening the dedicated Category Budget Manager rather than navigating to Money & Transactions.
- Fixed overflowing and overlapping text labels in Category Spending Breakdown donut chart by moving category labels cleanly below the chart with word-wrapping.

### Added
- **Monthly Financial Statement Report (`/report/monthly`):** Printer-ready and PDF-exportable comprehensive statement showing net worth, total assets, total liabilities, category breakdowns, budgets, goals, and complete ledger records.
- **Enhanced Settings & Security Modal:** Password change capability with current password verification and persistent profile updates.
- **Dynamic Diagnostic Alerts:** Real-time dashboard warnings for exceeded budgets ($>100\%$), approaching budget thresholds ($\ge 85\%$), upcoming scheduled calendar obligations within 7 days, and negative account balances.

### Changed
- Refactored `FinancialService.calculate_health_score()` to enforce brand-new profile initialization strictly at Score 0 ("Getting Started").
- Optimized multi-account balance calculation engine distinguishing Asset vs Liability (Credit Card) accounts.
- Updated `templates/index.html` and `static/js/app.js` with active account selection badges and filter pills.

### Fixed
- Fixed profile password migration and empty password hash fallback.
- Fixed non-destructive schema migrations for `account_id` and `destination_account_id` in `transactions`.

---

## [0.1.9] - 2026-10-19

### Changed
- Cleared sample user transactional data to establish a clean, production-ready baseline for new users.
- Maintained core catalog seeds (categories, lessons, quizzes, achievements) while ensuring fresh profile sandboxes initialize cleanly.

---

## [0.1.8-beta] - 2026-10-19

### Added
- **Multi-User Profile & Username Authentication System:**
  - Local user profile management with password hashing via Werkzeug (`generate_password_hash`, `check_password_hash`).
  - Session-based authentication endpoints: `/api/auth/users`, `/api/auth/current`, `/api/auth/login`, `/api/auth/register`, `/api/auth/logout`, and `/api/auth/users/<id>` (DELETE).
  - Strict profile data isolation: all transactions, budgets, goals, and accounts scoped by `profile_id`.
- **Application Version Display:** Visible version badge (`v0.1.8-beta` / `v0.2.1-beta`) displayed in the navigation sidebar and settings panel.
- **Dedicated Authentication Test Suite:** Created `tests/test_username_auth.py` verifying registration, duplicate username rejection, login, and data isolation.

---

## [0.0.1-alpha] - 2026-10-17

### Added
- **Full-Stack Application Architecture:**
  - Application factory in `app/__init__.py` with session cookie security (`SESSION_COOKIE_HTTPONLY=True`, `SESSION_COOKIE_SAMESITE='Lax'`) and 5MB upload limits.
  - Entry point `run.py` launching local server on `http://127.0.0.1:5000`.
  - Embedded SQLite database engine with Write-Ahead Logging (`WAL`), foreign key enforcement (`PRAGMA foreign_keys = ON;`), and non-destructive migrations.
- **Relational Database Schema (`app/database/schema.sql`):**
  - Integer paise currency storage standard ($₹1 = 100\text{ paise}$, `amount_paise INTEGER`).
  - 11 core relational tables: `user_profiles`, `accounts`, `categories`, `transactions`, `budgets`, `savings_goals`, `calendar_events`, `lessons`, `quizzes`, `user_quiz_results`, `achievements`, and `user_achievements`.
- **Multi-Account Engine:**
  - 6 account types (`savings`, `current`, `cash`, `credit_card`, `wallet`, `investment`).
  - Distinct asset balance vs credit card debt calculations.
  - Safe cascade deletion with `ON DELETE SET NULL`.
- **Financial Services & Calculators:**
  - Precision loan EMI amortization (`calculate_emi`).
  - Compound interest projections (`calculate_compound_interest`).
  - Inflation & purchasing power erosion engine (`calculate_inflation`).
  - Pre-purchase affordability evaluator ("Can I Afford This?").
  - 3-pillar financial health score engine (Savings Rate 40%, Budget Discipline 35%, Emergency Runway 25%).
- **Financial Literacy Curriculum & Quizzes:**
  - Offline lessons covering 50/30/20 Budgeting, Debt Management, and Compound Growth vs Inflation.
  - Interactive quizzes with instant grading, correct answer reveals, and detailed explanations.
  - Gamified achievement badges unlocking on milestones.
- **Offline Air-Gap Guarantee:**
  - Bundled offline Python package distribution in `vendor/` included in `sys.path`.
  - Locally bundled `static/vendor/tailwind.min.js` and `static/vendor/chart.umd.min.js`.
  - Zero external CDN links or cloud APIs.
- **Automated Verification:**
  - Comprehensive unit, integration, and E2E test suites in `tests/` verifying all math and services.

---

## [0.0.1-prototype] - 2026-10-31

### Added
- Initial standalone HTML prototype (`sample_ui/MoneyTrack Financial Planner(DEMO).html` and `doc/references/moneytrack-ui-reference.html`) establishing visual identity, 9 core views, color tokens, and layout patterns.
