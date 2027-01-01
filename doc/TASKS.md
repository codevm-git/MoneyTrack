# MoneyTrack — Development Roadmap & Master Task Checklist

**Document Version:** 1.0.0  
**Status:** Active Engineering Roadmap & Implementation Tracker  
**Project:** MoneyTrack — Smart Financial Literacy and Budget Planner for Public  
**Core Requirement:** 100% Offline and Privacy-First  
**Target Repository Path:** `doc/TASKS.md`  
**Current Release Version:** `v0.8.15-beta` 
**Test Suite Status:** 142/142 Tests Passing (`python3 -m unittest discover -s tests`)

---

## Roadmap Overview & Progress Dashboard

MoneyTrack's development is organized into sequential engineering phases. All tasks adhere to the architectural rules in [`doc/ARCHITECTURE.md`](file:///home/prajwal/College%20Work/PROJECT/Smart%20Financial%20Literacy%20and%20Budget%20Planner%20for%20Public/doc/ARCHITECTURE.md), development standards in [`doc/RULES.md`](file:///home/prajwal/College%20Work/PROJECT/Smart%20Financial%20Literacy%20and%20Budget%20Planner%20for%20Public/doc/RULES.md), and UI specifications in [`doc/DESIGN.md`](file:///home/prajwal/College%20Work/PROJECT/Smart%20Financial%20Literacy%20and%20Budget%20Planner%20for%20Public/doc/DESIGN.md).

```mermaid
gantt
    title MoneyTrack Development Milestones
    dateFormat  YYYY-MM-DD
    section Baseline & Foundations
    Visual Prototype & Design Baseline  :done, p0, 2026-10-15, 2026-10-31
    section Phase 1: MVP Core
    Flask & SQLite Backend Foundation   :done, p1_1, 2026-10-17, 2026-10-19
    Core Ledger, Budgets & Backup       :done, p1_2, 2026-10-17, 2026-10-19
    section Phase 2: Multi-Account & Reports
    Multi-Account Engine & Balance Math :done, p2_1, 2026-10-17, 2026-10-19
    Printable Statement & CSV Export    :done, p2_2, 2026-10-19, 2026-10-31
    section Phase 3: Literacy & Gamification
    Lessons, Quizzes & Achievements     :done, p3_1, 2026-10-17, 2026-10-19
    section Phase 4: Intelligence & Tools
    Precision Calculators & Simulators  :done, p4_1, 2026-10-17, 2026-10-19
    Health Scoring & Smart Alerts       :done, p4_2, 2026-10-17, 2026-10-31
    section Phase 5: Auth & Settings
    Username Auth & Password Hashing    :done, p5_1, 2026-10-19, 2026-10-31
    Offline Bundling & 50 Unit Tests    :done, p5_2, 2026-10-17, 2026-10-31
    section Phase 6: Dashboard & Alerts
    Account-Wise Analytics & Budgets    :done, p6_1, 2026-11-01, 2026-11-08
    Diagnostics & Notifications         :done, p6_2, 2026-11-01, 2026-11-08
    section Phase 7: Money & Transactions
    Transfers, Balances & Edit GUI      :done, p7_1, 2026-11-08, 2026-11-08
    section Phase 8: Savings Goals
    Wallets, Deposits, Withdrawals & GUI:done, p8_1, 2026-11-08, 2026-11-08
    section Phase 9: Financial Planner & Analytics
    Logic Fix, UI/UX & Live Analytics   :done, p9_1, 2026-11-21, 2026-11-21
    section Phase 10: Money Calendar & Analytics
    Calendar Redesign & MoM Visualizer  :done, p10_1, 2026-11-21, 2026-11-21
    section Phase 11: Financial Calculators
    Simplified UI/UX & Visual Charts    :done, p11_1, 2026-11-21, 2026-11-21
    section Future Roadmap
    Standalone OS Binaries (PyInstaller):p12_1, 2026-11-28, 14d
```

### Milestone Progress Summary

| Phase | Focus Area | Status | Verification & Ground Truth |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Baseline Specification & Prototype | **Completed (100%)** | `sample_ui/MoneyTrack Financial Planner(DEMO).html` and specification suite in `doc/`. |
| **Phase 1** | MVP Core (Flask, SQLite, Ledger, Budgets) | **Completed (100%)** | `app/database/`, `app/routes/api.py`, `app/services/financial_service.py`. |
| **Phase 2** | Multi-Account System & Statements | **Completed (100%)** | 6 account types (Assets vs Liabilities), `templates/report.html`, CSV export. |
| **Phase 3** | Financial Literacy & Gamification | **Completed (100%)** | Lessons curriculum, interactive quizzes with feedback, achievement catalog. |
| **Phase 4** | Financial Calculators & Intelligence | **Completed (100%)** | Reducing-balance EMI, CI, Inflation, Affordability Evaluator, Health Score (0–100). |
| **Phase 5** | Authentication, Settings & Air-Gap | **Completed (100%)** | Multi-profile username authentication, password hashing, local vendor bundling. |
| **Phase 6** | Dashboard Analytics, Budget Limits, Alerts & Diagnostics | **Completed (100%)** | Account-wise filtering, Budget Manager Modal, Dynamic Insights, 5-point Diagnostics, Toast Stack. |
| **Phase 7** | Money & Transactions Management | **Completed (100%)** | Account creation guard, wallet-to-wallet transfers, opening balance accuracy, custom transaction edit GUI, 65/65 tests passing. |
| **Phase 8** | Savings Goals & Dedicated Wallets | **Completed (100%)** | Dedicated savings wallets, flexible Add/Withdraw money, non-destructive fund return on deletion, transfer integration, custom modals, 73/73 tests passing. |
| **Phase 9** | Financial Planner (Scenarios & Affordability) | **Completed (100%)** | Real financial data integration, account-specific checking, goal wallet protection, commitments & budget bounds, green highlight fix, local Chart.js analytics, 86/86 tests passing. |
| **Phase 10** | Money Calendar & Real-Time Analytics | **Completed (100%)** | Pure database ledger querying, daily activity indicators, Sunday-first navigation, selected-date drawer, MoM delta engine, trend visualizer line graph, 98/98 tests passing. |
| **Phase 11** | Financial Calculators & Wealth Planning | **Completed (100%)** | Verified math formulas, added Monthly Savings Growth (SIP), category filter tabs, educational guidance accordions, quick scenario presets, instant calculation, visual Chart.js graphs, 101/101 tests passing. |
| **Phase 12** | Dashboard UI/UX Redesign & Modularization | **Completed (100%)** | Modular Jinja2 partials (`templates/components/dashboard/`), `static/js/dashboard.js`, Cashflow Overview & Spending Breakdown Chart.js graphs, Recent Transactions & Goals snapshot, `ALL` account scope, 102/102 tests passing. |
| **Phase 13** | Financial Calculators & Wealth Planning Redesign & Cleanup | **Completed (100%)** | Reorganized into `Overview`, `Calculators`, `Wealth Planning`, and `My Plans` (`templates/components/tools/`, `static/js/calculators.js`), focused split-pane layouts, collapsed advanced/guide sections, and removed Learn & Quizzes UI/API, 101/101 tests passing. |
| **Phase 14** | Analytics & Financial Trends Rebuild | **Completed (100%)** | Real-time Necessary vs Optional & Expense Distribution 6-month line charts, explicit unclassified handling, plain-English What Changed? insights, loading/empty/error states (`templates/components/analytics/`, `static/js/analytics.js`), 104/104 tests passing. |
| **Phase 15** | Dashboard Redesign, Performance & Motion Polish | **Completed (100%)** | Example `.mt-dash` layout, Spending Breakdown proportional bar, instant control updates (`window.MoneyTrackApp`), N+1 SQL optimizations, empty-state overlap fix, `get_goals()` clamp fix, dashboard-only privacy toggle, GPU-friendly animations, 106/106 tests passing. |
| **Phase 16** | Money & Transactions UI/UX Redesign | **Completed (100%)** | Unified hairline summary strip (`assets - liabilities`), selectable account cards preserving savings-goal wallet actions, segmented ledger toolbar with search/clear/sort/reset, desktop 6-col table + mobile card list, context-aware empty states, upgraded modals + color swatches + `#confirm-modal`, 107/107 tests passing. |
| **Phase 17** | Money Calendar UI/UX Redesign & Planned Actions | **Completed (100%)** | Scoped `calendar.css`/`calendar.js`, quiet monthly summary strip, pill type filters (`All · In · Out · Transfers`), outside-month navigation, desktop chips & mobile dots, cell quick-add `+`, clean day panel with conditional Transfers row, mark-as-done/delete with Undo toast, optional `account_id` on `calendar_events`, keyboard shortcuts, zero demo/sample toggles, 109/109 tests passing. |
| **Phase 18** | Brand Logo, Offline Favicons & Transfer Progress Screen | **Completed (100%)** | Transparent circular logo/favicon assets generated from `static/logo/1798192791353~2.jpg`, `/favicon.ico` route, all placeholder brand SVGs replaced across SPA & report, `#data-transfer-overlay` with live `%` progress for JSON/CSV export & JSON import + `Content-Length` headers + `beforeunload` guard, 110/110 tests passing. |
| **Phase 19** | Life Scenario Planner (Full-Stack Offline Module) | **Completed (100%)** | 6 normalized SQLite planner tables + 10 seeded INR templates, `scenario_engine.py` (consistent compounding + feasibility + recommendations), `FinancialDataSource` adapter + CSV import with dedup, `/api/planner/*` Blueprint, 5-tab UI + 5 Chart.js charts + debounced draft auto-save + read-only isolation + Privacy Mask, all five dialogs use viewport-bounded fixed-header/footer and independently scrolling bodies, 126/126 tests passing. |
| **Localization Follow-up** | Complete six-language translation and interactive verification | **In Progress** | Catalog key sets are synchronized (873 each), but a catalog audit still finds 125 Kannada, 126 Hindi, and 199 each Telugu, Tamil, and Malayalam values identical to English; hardcoded dynamic copy and interactive locale verification remain. |
| **Backlog** | Standalone Desktop Packaging | **Planned** | Standalone PyInstaller / AppImage distribution. |

---

## Phase 0: Baseline Specification & Prototype (Completed)

- [x] **TASK-001: Authoritative Visual Prototype**
  - **Description:** Implement single-page interactive HTML visual prototype demonstrating all 9 core views, theme switching, and local storage state.
  - **Verification:** Verified in `sample_ui/MoneyTrack Financial Planner(DEMO).html` and `doc/references/moneytrack-ui-reference.html`.
- [x] **TASK-002: Product Requirements Document (PRD)**
  - **Description:** Document all required product specification sections, feature lifecycles, and non-advisory disclaimers.
  - **Verification:** Verified in `doc/PRD.md`.
- [x] **TASK-003: Project Inspection & Codebase Audit**
  - **Description:** Perform complete codebase inspection, audit ground truth versus planned architecture, and document reality.
  - **Verification:** Verified in `doc/PROJECT_AUDIT.md`.
- [x] **TASK-004: System Architecture Specification**
  - **Description:** Define multi-tier layered architecture (Frontend $\rightarrow$ Routes $\rightarrow$ Services $\rightarrow$ Database $\rightarrow$ SQLite).
  - **Verification:** Verified in `doc/ARCHITECTURE.md`.
- [x] **TASK-005: Project Development Rules**
  - **Description:** Establish mandatory coding standards, integer paise financial rules, and AI coding agent protocols.
  - **Verification:** Verified in `doc/RULES.md`.
- [x] **TASK-006: UI/UX Design System Specification**
  - **Description:** Document complete color palette, typography, layout, screen-by-screen specs, and UI consistency rules.
  - **Verification:** Verified in `doc/DESIGN.md`.
- [x] **TASK-007: Development Roadmap & Master Task Checklist**
  - **Description:** Structure all milestones into verifiable engineering tasks.
  - **Verification:** Verified in `doc/TASKS.md`.
- [x] **TASK-008: Persistent AI Context & Project Memory Anchor**
  - **Description:** Document persistent operational context, constraints, and instructions for AI coding agents.
  - **Verification:** Verified in `doc/MEMORY.md`.
- [x] **TASK-009: Database Architecture & Relational Schema Specification**
  - **Description:** Document SQLite configuration, DDL, table definitions, integer paise storage, and ER diagrams.
  - **Verification:** Verified in `doc/DATABASE.md`.
- [x] **TASK-010: Comprehensive Testing Strategy & Financial Verification**
  - **Description:** Establish automated test strategy, coverage matrix, and financial verification standards.
  - **Verification:** Verified in `doc/TESTING.md`.
- [x] **TASK-011: Security and Privacy Requirements Specification**
  - **Description:** Define privacy-first offline security architecture, air-gap controls, and threat model.
  - **Verification:** Verified in `doc/SECURITY.md`.
- [x] **TASK-012: Project Change History & Keep a Changelog Setup**
  - **Description:** Establish project change history adhering to Keep a Changelog and Semantic Versioning standards.
  - **Verification:** Verified in `doc/CHANGELOG.md`.

---

## Phase 1 — MVP (Minimum Viable Product) Core (Completed)

### 1.1 Database & Connection Lifecycle
- [x] **TASK-101: SQLite Database Engine & Connection Lifecycle**
  - **Description:** Implement `app/database/connection.py` managing SQLite connections with WAL mode, foreign key enforcement (`PRAGMA foreign_keys = ON;`), and non-destructive migrations.
  - **Verification:** Verified in `app/database/connection.py` and `tests/test_api.py`.
- [x] **TASK-102: User Profile Repository & Default Sandbox**
  - **Description:** Implement `user_profiles` table schema and default profile initialization with currency support.
  - **Verification:** Verified in `app/database/schema.sql` and `app/services/financial_service.py`.
- [x] **TASK-103: Account Balance Aggregation Service**
  - **Description:** Implement `FinancialService.get_ledger_totals()` and multi-account balance math in integer paise.
  - **Verification:** Verified in `app/services/financial_service.py` and `tests/test_financial_service.py`.

### 1.2 Income & Expense Management
- [x] **TASK-104: Integer Paise Transaction Schema & DDL**
  - **Description:** Define `transactions` table with `amount_paise INTEGER NOT NULL`, `type CHECK IN ('income', 'expense', 'transfer')`, and `type_tag CHECK IN ('necessary', 'optional', 'savings', 'debt')`.
  - **Verification:** Verified in `app/database/schema.sql` and `tests/test_security_and_integrity.py`.
- [x] **TASK-105: Income & Expense Recording Workflow**
  - **Description:** Implement `POST /api/transactions` and UI modal handling transaction insertion and balance updates.
  - **Verification:** Verified in `app/routes/api.py` and `static/js/app.js`.
- [x] **TASK-106: Transaction Deletion with Balance Recalculation**
  - **Description:** Implement `DELETE /api/transactions/<id>` and UI removal trigger.
  - **Verification:** Verified in `app/routes/api.py` and `tests/test_api.py`.
- [x] **TASK-107: Transaction Ledger Table Filtering & Search**
  - **Description:** Implement real-time client-side and server-side filtering by Type, Category, Account, and search query.
  - **Verification:** Verified in `static/js/app.js` and `app/services/financial_service.py`.

### 1.3 Categories & Internal Transfers
- [x] **TASK-108: Default Category Taxonomy**
  - **Description:** Provision initial seeded categories (`Food & Dining`, `Transport`, `Shopping`, `Bills & Utilities`, `Salary`, `Other`, `Transfer`).
  - **Verification:** Verified in `seed_catalog_data` in `app/database/connection.py`.
- [x] **TASK-109: Account Internal Transfer Mechanism**
  - **Description:** Implement internal transfer transaction allocating funds between accounts with `destination_account_id`.
  - **Verification:** Verified in `app/services/financial_service.py` and `tests/test_accounts.py`.

### 1.4 Budget Management
- [x] **TASK-110: Category Budget Schema & Repository**
  - **Description:** Define `budgets` table tracking monthly category spending ceilings in integer paise (`monthly_limit_paise`).
  - **Verification:** Verified in `app/database/schema.sql` with unique constraint `(profile_id, category_id, month_year)`.
- [x] **TASK-111: Dynamic Budget Tracking & Alert Evaluation**
  - **Description:** Implement `FinancialService.get_budget_overview()` calculating spending percentages and threshold alerts.
  - **Verification:** Verified in `app/services/financial_service.py` and `tests/test_financial_service.py`.

### 1.5 Savings Goals
- [x] **TASK-112: Savings Goal CRUD & Schema**
  - **Description:** Define `savings_goals` table with `target_amount_paise`, `current_amount_paise`, target dates, and statuses.
  - **Verification:** Verified in `app/database/schema.sql` and `app/services/financial_service.py`.
- [x] **TASK-113: One-Click Quick Deposit & Withdrawal**
  - **Description:** Implement `POST /api/goals/<id>/deposit` and `POST /api/goals/<id>/withdraw` with overdraft protection.
  - **Verification:** Verified in `app/routes/api.py` and `tests/test_api.py`.

### 1.6 Dashboard, Analytics & Backup
- [x] **TASK-114: Dashboard KPI Summary Widget**
  - **Description:** Render 4 KPI cards (Total Income, Total Expenses, Net Savings, Net Cash Balance) with dynamic values.
  - **Verification:** Verified in `app/routes/api.py` (`/api/dashboard`) and `templates/index.html`.
- [x] **TASK-115: Category Spending Distribution (Donut Chart)**
  - **Description:** Render SVG donut chart and Chart.js category spending widgets dynamically.
  - **Verification:** Verified in `static/js/app.js` and `templates/index.html`.
- [x] **TASK-116: 50/30/20 Spending Ratios**
  - **Description:** Aggregate expenses by `necessary` (Needs), `optional` (Wants), and savings in integer paise.
  - **Verification:** Verified in `FinancialService.get_spending_by_necessity()`.
- [x] **TASK-117: Single-Click JSON Backup Exporter**
  - **Description:** Implement `GET /api/settings/export/json` generating complete state backup with accounts and budgets.
  - **Verification:** Verified in `app/services/backup_service.py` and `tests/test_api.py`.
- [x] **TASK-118: Schema-Validated JSON Backup Restorer**
  - **Description:** Implement `POST /api/settings/import/json` validating schema structure and restoring records atomically.
  - **Verification:** Verified in `app/services/backup_service.py` and `tests/test_api.py`.
- [x] **TASK-119: Local Database Reset ("Nuclear Reset")**
  - **Description:** Implement confirmation trigger and endpoint `POST /api/backup/reset` to reset database to initial baseline.
  - **Verification:** Verified in `app/routes/api.py` and `static/js/app.js`.

---

## Phase 2 — Multi-Account System, Cashflow & Reports (Completed)

- [x] **TASK-201: Multi-Account Type Engine**
  - **Description:** Support 6 account types (`savings`, `current`, `cash`, `credit_card`, `wallet`, `investment`) with initial balance and color/icon customization.
  - **Verification:** Verified in `app/database/schema.sql`, `app/services/financial_service.py`, and `tests/test_accounts.py`.
- [x] **TASK-202: Asset vs. Liability Balance Calculations**
  - **Description:** Distinct balance math for Assets (Inflows - Outflows) vs Liabilities (Credit Cards: Outflows - Inflows).
  - **Verification:** Verified in `tests/test_accounts.py` (8 passing tests).
- [x] **TASK-203: Cascade Account Deletion Safety**
  - **Description:** Deleting an account executes `ON DELETE SET NULL` on transactions, preserving ledger integrity.
  - **Verification:** Verified in `tests/test_accounts.py`.
- [x] **TASK-204: Future Cash Flow Calendar & Bill Reminders**
  - **Description:** Define `calendar_events` table for scheduled obligations with frequencies (`once`, `weekly`, `monthly`, `yearly`) and dashboard alerts for upcoming bills within 7 days.
  - **Verification:** Verified in `app/services/financial_service.py` and `/api/dashboard`.
- [x] **TASK-205: CSV Ledger Export**
  - **Description:** Downloadable `.csv` export endpoint (`/api/settings/export/csv`) formatted with dates, accounts, categories, types, and amounts.
  - **Verification:** Verified in `app/services/backup_service.py` and `tests/test_api.py`.
- [x] **TASK-206: Printable Monthly Financial Statement / PDF**
  - **Description:** Formatted printer-ready HTML report endpoint (`/report/monthly`) optimized for paper and browser "Save as PDF".
  - **Verification:** Verified in `app/routes/views.py` and `templates/report.html`.

---

## Phase 3 — Financial Literacy & Interactive Learning (Completed)

- [x] **TASK-301: Lesson Curriculum Schema & Seed Manager**
  - **Description:** Define `lessons` table pre-seeded with beginner lessons on Budgeting (50/30/20 Rule), Debt Management, and Compound Interest vs Inflation.
  - **Verification:** Verified in `app/services/learning_service.py` and `app/database/connection.py`.
- [x] **TASK-302: Interactive Quiz Engine with Instant Feedback**
  - **Description:** Multiple-choice quiz questions with instant scoring, correct answer reveals, and detailed explanations.
  - **Verification:** Verified in `app/routes/api.py` (`/api/learning/quizzes/submit`) and `static/js/app.js`.
- [x] **TASK-303: User Quiz Performance Persistence**
  - **Description:** Track user quiz scores in `user_quiz_results` SQLite table per profile.
  - **Verification:** Verified in `app/database/schema.sql` and `app/services/learning_service.py`.
- [x] **TASK-304: Gamified Achievements Catalog**
  - **Description:** Unlocked badge system tracking milestones (`First Entry`, `Budget Master`, `Goal Setter`, `Financial Scholar`).
  - **Verification:** Verified in `achievements` and `user_achievements` tables.

---

## Phase 4 — Financial Calculators & Intelligence (Completed)

- [x] **TASK-401: Reducing-Balance Loan EMI Calculator**
  - **Description:** Exact actuarial EMI and total interest calculation using standard banking formula.
  - **Verification:** Verified in `app/services/calculator_service.py` and `tests/test_calculators.py`.
- [x] **TASK-402: Compound Interest Calculator**
  - **Description:** Compound interest projections supporting customizable compounding frequencies and tenures.
  - **Verification:** Verified in `app/services/calculator_service.py` and `tests/test_calculators.py`.
- [x] **TASK-403: Inflation & Purchasing Power Calculator**
  - **Description:** Future cost and purchasing power erosion projections over configurable inflation rates and years.
  - **Verification:** Verified in `app/services/calculator_service.py` and `tests/test_calculators.py`.
- [x] **TASK-404: Purchase Affordability Evaluator ("Can I Afford This?")**
  - **Description:** Evaluates purchase price against liquid reserves and checks remaining emergency runway in months.
  - **Verification:** Verified in `app/services/calculator_service.py` and `tests/test_api.py`.
- [x] **TASK-405: What-If Scenario Simulator**
  - **Description:** Dynamic forward-looking scenario modeling the impact of salary changes and expense reductions on net annual savings.
  - **Verification:** Verified in `FinancialService.simulate_scenario()` and `static/js/app.js`.
- [x] **TASK-406: 3-Pillar Financial Health Score Engine (0–100)**
  - **Description:** Dynamic scoring evaluating Savings Rate (40%), Budget Discipline (35%), and Emergency Reserve Runway (25%). Strictly defaults to 0 on empty profiles.
  - **Verification:** Verified in `FinancialService.calculate_health_score()` and `tests/test_security_and_integrity.py`.

---

## Phase 5 — Authentication, Air-Gap & Quality Assurance (Completed)

- [x] **TASK-501: Multi-User Username & Password Authentication System**
  - **Description:** Secure multi-profile authentication using Werkzeug password hashing, session cookies, and login/register endpoints.
  - **Verification:** Verified in `tests/test_username_auth.py` (8 passing tests).
- [x] **TASK-502: Profile Data Isolation**
  - **Description:** Strict multi-tenant scoping (`profile_id = ?`) ensuring no data crossover between distinct local user profiles.
  - **Verification:** Verified in `tests/test_username_auth.py`.
- [x] **TASK-503: 100% Offline Air-Gap Verification**
  - **Description:** Pre-packaged local `static/vendor/tailwind.min.js`, `static/vendor/chart.umd.min.js`, and offline Python package distribution in `vendor/`.
  - **Verification:** Verified in `templates/index.html` and `app/__init__.py`.
- [x] **TASK-504: Comprehensive Test Suite (57 Tests, 100% Pass)**
  - **Description:** Complete automated test suite covering accounts, API, calculators, E2E workflows, financial service, security, authentication, and dashboard analytics/alerts.
  - **Verification:** Verified via `python3 -m unittest discover -s tests` (Ran 57 tests, OK).

---

## Phase 6 — Dashboard Account-Wise Analytics, Category Budget Management, Real-Time Alerts & Diagnostics (Completed)

- [x] **TASK-601: Account-Wise & Wallet-Wise Financial Dashboard Data**
  - **Description:** Scoped financial summary generation per account/wallet (inflows, outflows, balance, savings rate) with visual switcher pills and accounts breakdown grid; clearly labels Primary account.
  - **Verification:** Verified in `app/services/financial_service.py` (`get_ledger_totals`, `get_accounts`) and `tests/test_dashboard_analytics_and_alerts.py`.
- [x] **TASK-602: Account-Specific Health Score & Visualizations**
  - **Description:** Scopes Health Score (0–100, 3 pillars) and Category Spending SVG donut chart strictly to the selected account without mixing funds from other accounts.
  - **Verification:** Verified in `app/services/financial_service.py` (`calculate_health_score`, `get_category_spending`) and `tests/test_dashboard_analytics_and_alerts.py`.
- [x] **TASK-603: Category Budget Limits Management Interface**
  - **Description:** Dedicated Category Budget Management modal (`#budget-manager-modal`) enabling creating, updating, and deleting monthly category spending limits with real-time spent, remaining, and percentage progress bars.
  - **Verification:** Verified in `templates/index.html`, `static/js/app.js` (`openBudgetManagerModal`, `handleSaveBudget`, `deleteBudget`), and `app/routes/api.py`.
- [x] **TASK-604: Responsive Category Spending Breakdown Layout & Label Wrapping**
  - **Description:** Moved top category labels cleanly below the donut chart with full word-wrapping (`break-words`), eliminating SVG center text clipping and overflow.
  - **Verification:** Verified in `templates/index.html` and `static/js/app.js`.
- [x] **TASK-605: Dynamic English Spending Insights Engine**
  - **Description:** Deterministic month-over-month category variance analysis highlighting spending surges, drops, and large individual purchases (> ₹5,000) using plain English.
  - **Verification:** Verified in `FinancialService.generate_spending_insights()` and `tests/test_dashboard_analytics_and_alerts.py`.
- [x] **TASK-606: Real-Time Financial Alerts & Warning System**
  - **Description:** Live database state evaluation checking budget overruns (>100%), threshold warnings (>=85%), low account balances (< ₹1,000), credit card balances, and upcoming bills. Deduplicated alert records with dismiss controls.
  - **Verification:** Verified in `FinancialService.get_financial_alerts()` and `tests/test_dashboard_analytics_and_alerts.py`.
- [x] **TASK-607: Live System Diagnostics & Background Tab Notifications**
  - **Description:** 5-point database integrity diagnostics engine (ledger consistency, transaction references, category budget bounds, account configuration, and SQLite WAL/FK status). Client toast notification stack and `document.hidden` tab notification integration.
  - **Verification:** Verified in `FinancialService.run_system_diagnostics()`, `GET /api/diagnostics`, `static/js/app.js`, and `tests/test_dashboard_analytics_and_alerts.py`.

---

## Phase 7 — Money & Transactions: Account Transfers, Opening Balance & Complete Transaction Management (Completed)

- [x] **TASK-701: Account & Wallet Creation Requirement for Income & Expense**
  - **Description:** Enforces that users must have at least one account/wallet before adding income or expenses. Disables/warns in UI via `#account-required-modal` and `#tx-no-account-warning`, and rejects unassociated transaction creation at API level (HTTP 400).
  - **Verification:** Verified in `app/routes/api.py`, `static/js/app.js`, `templates/index.html`, and `tests/test_money_and_transactions.py`.
- [x] **TASK-702: Account & Wallet-to-Wallet Money Transfers**
  - **Description:** Direct fund transfers across all account/wallet pairs (Account↔Account, Account↔Wallet, Wallet↔Wallet). Validates source != destination, amount > 0, source balance sufficiency, executes atomically within SQLite transaction, and immediately updates balances.
  - **Verification:** Verified in `FinancialService.transfer_funds()`, `app/routes/api.py`, `static/js/app.js`, and `tests/test_money_and_transactions.py`.
- [x] **TASK-703: Display Transfers in Transaction History & Dedicated Filter Tab**
  - **Description:** Distinguishable display of transfers in transaction history table with Source $\rightarrow$ Destination routing, Transfer In vs Transfer Out context based on active account filter, dedicated "Transfers" filter tab, and exclusion of transfers from regular income/expense aggregations.
  - **Verification:** Verified in `FinancialService.get_transactions()`, `FinancialService.get_ledger_totals()`, `templates/index.html`, and `static/js/app.js`.
- [x] **TASK-704: Opening Balance Mathematical Consistency & Liability Tracking**
  - **Description:** Mathematical audit of opening balances (`initial_balance_paise`). Verified that initial balances reflect immediately upon creation, are not treated as fees or regular income, are not double-counted, and correctly integrate with Credit Card liabilities (`initial_paise + (charges - payments)`).
  - **Verification:** Verified in `FinancialService.get_accounts()`, `FinancialService.get_ledger_totals()`, and `tests/test_money_and_transactions.py`.
- [x] **TASK-705: Fix `FinancialService.update_transaction()` Argument Mismatch**
  - **Description:** Resolved runtime `TypeError: FinancialService.update_transaction() got an unexpected keyword argument 'tx_id'` by aligning function signatures across `api.py` and `financial_service.py` to seamlessly accept `tx_id` and `transaction_id`.
  - **Verification:** Verified in `FinancialService.update_transaction()` and `tests/test_money_and_transactions.py`.
- [x] **TASK-706: Remove Necessity Classification from Add Income Flow**
  - **Description:** Removed necessity classification radio buttons from Add Income modal while cleanly preserving necessity classification for Add Expense. Server-side automatically defaults income transactions to `'necessary'` tag.
  - **Verification:** Verified in `templates/index.html`, `static/js/app.js`, `app/routes/api.py`, and `tests/test_money_and_transactions.py`.
- [x] **TASK-707: Enhanced "+ New Account" Button UI & Quick Transfer Triggers**
  - **Description:** Cleaned up "+ New Account" button styling, removed duplicate "+ +" labels, added dedicated Transfer and New Account action buttons in the Accounts & Wallets section header, and added per-account quick transfer action shortcuts.
  - **Verification:** Verified in `templates/index.html` and `static/js/app.js`.
- [x] **TASK-708: Context-Aware Form Placeholders for Income and Expense**
  - **Description:** Dynamic, context-sensitive form placeholders tailored specifically for Income (e.g., Salary, Freelance project) versus Expense (e.g., Grocery shopping, Electricity bill) with appropriate category and amount hints.
  - **Verification:** Verified in `static/js/app.js` (`openAddTransactionModal`).
- [x] **TASK-709: Complete Custom GUI Transaction Editor Modal**
  - **Description:** Custom modal GUI (`#edit-tx-modal`) allowing users to edit every transaction field (Amount, Description, Category, Account, Destination Account for transfers, Date, and Expense Necessity tag). Atomically reverses old balance impacts and applies new updates without browser native prompts.
  - **Verification:** Verified in `templates/index.html`, `static/js/app.js`, `FinancialService.update_transaction()`, and `tests/test_money_and_transactions.py`.
- [x] **TASK-710: Dedicated Money & Transactions Automated Test Suite (65/65 Tests Passing)**
  - **Description:** Implemented comprehensive automated test suite `tests/test_money_and_transactions.py` covering all 8 core feature areas, achieving 65/65 passing tests across the entire codebase.
  - **Verification:** Verified via `python3 -m unittest discover -s tests`.

---

## Phase 8 — Savings Goals: Dedicated Wallets, Deposits, Withdrawals & Transaction Integration (Completed)

- [x] **TASK-801: Dedicated Savings Wallet Generation on Goal Creation**
  - **Description:** Implemented automatic creation of dedicated savings wallets (`accounts.account_type = 'wallet'`, `savings_goal_id`, `color = '#10b981'`) linked to each savings goal.
  - **Verification:** Verified in `FinancialService.add_goal()`, `FinancialService._get_or_create_goal_wallet()`, and `tests/test_savings_goals_wallets.py`.
- [x] **TASK-802: Safe Initial Deposit Funding & Over-Deduction Bounds Check**
  - **Description:** Allows user to select an existing account to fund initial savings deposit. Validates available balance sufficiency and executes atomic transfer from source account to dedicated wallet. Goal creation without initial deposit does not deduct any funds.
  - **Verification:** Verified in `FinancialService.add_goal()`, `templates/index.html`, and `tests/test_savings_goals_wallets.py`.
- [x] **TASK-803: User-Controlled Deposit & Withdrawal with Balance Validation**
  - **Description:** Replaced static initial deposit logic with flexible deposit and withdrawal functions. Enforces amount > 0, deposits <= available source balance, and withdrawals <= current savings balance.
  - **Verification:** Verified in `FinancialService.deposit_goal()`, `FinancialService.withdraw_goal()`, and `tests/test_savings_goals_wallets.py`.
- [x] **TASK-804: Safe Goal Deletion with Non-Destructive Remaining Funds Return**
  - **Description:** Deleting a savings goal checks remaining savings wallet balance and returns funds to original funding account or user-selected destination account. Prevents accidental loss of money and safely deletes the dedicated wallet only after funds are preserved.
  - **Verification:** Verified in `FinancialService.delete_goal()`, `templates/index.html`, and `tests/test_savings_goals_wallets.py`.
- [x] **TASK-805: Complete Custom GUI Modals for Add Money, Withdraw, Edit, and Delete**
  - **Description:** Replaced all browser-native `prompt()`, `alert()`, and `confirm()` dialogs with customized application modals (`#add-goal-money-modal`, `#withdraw-goal-money-modal`, `#edit-goal-modal`, `#delete-goal-modal`) featuring live balance badges, account dropdowns, validation messages, and toast notifications.
  - **Verification:** Verified in `templates/index.html` and `static/js/app.js`.
- [x] **TASK-806: Transaction Integration: Savings Movements Recorded as Transfers**
  - **Description:** All goal deposits and withdrawals are recorded as `transfer` transactions (`type = 'transfer'`, `type_tag = 'savings'`) between account and goal wallet, ensuring they appear in Money & Transactions and are never counted as regular income or expenses.
  - **Verification:** Verified in `FinancialService.deposit_goal()`, `FinancialService.withdraw_goal()`, `FinancialService.get_ledger_totals()`, and `tests/test_savings_goals_wallets.py`.
- [x] **TASK-807: Real-Time Savings Goal Wallets Display in Accounts & Wallets**
  - **Description:** Dedicated savings wallets are displayed directly in the Accounts & Wallets section with distinct `🎯 Goal:` badges, accurate inflow/outflow tallies, and direct quick-action buttons for Add Money, Withdraw, and Delete.
  - **Verification:** Verified in `FinancialService.get_accounts()`, `static/js/app.js` (`renderAccounts`), and `templates/index.html`.
- [x] **TASK-808: Real-Time Progress, Remaining Amount & Balance Synchronization**
  - **Description:** Derives goal savings amounts and target progress percentages directly from dedicated wallet balances, preventing drift, double-counting, or stale caches.
  - **Verification:** Verified in `FinancialService.get_goals()` and `static/js/app.js`.
- [x] **TASK-809: Dedicated Savings Goals & Wallets Automated Test Suite (73/73 Tests Passing)**
  - **Description:** Created comprehensive test suite `tests/test_savings_goals_wallets.py` containing 8 tests covering wallet creation, funding, deposits, withdrawals, deletion refunds, ledger isolation, and REST APIs. Full test suite achieves 73/73 passing tests.
  - **Verification:** Verified via `python3 -m unittest discover -s tests`.

---

## Phase 9 — Financial Planner & Affordability Engine: Fix Financial Logic, Improve UI/UX & Add Live Analytics (Completed)

- [x] **TASK-901: Review and Correct What-If Scenario Calculation Logic**
  - **Description:** Corrected flawed lifetime aggregate math in `FinancialService.run_what_if_simulation()`. Built dynamic monthly baseline computation querying current/latest monthly income and expenses. Implemented 6 distinct simulation engines: Increase Monthly Expenses, Income Decreases, Save Fixed Monthly Extra, Purchase Expensive Item (one-time impact with replenishment projection), Reduce Category Spending, and Income Increases. Pure calculations with zero database mutations.
  - **Verification:** Verified in `app/services/financial_service.py` and `tests/test_simulator_and_affordability.py`.
- [x] **TASK-902: Overhaul "Check Before You Buy" Affordability Logic**
  - **Description:** Implemented account-specific affordability checks via `FinancialService.evaluate_affordability()`. Enforces that money locked inside dedicated Savings Goal wallets (`savings_goal_id IS NOT NULL`) cannot be counted as free spending money, checks source account balance sufficiency, incorporates calendar recurring commitments due this month, evaluates category budget limits, and outputs simple, clear verdicts ("You can afford this.", "This purchase may affect your savings.", "This purchase exceeds your available balance.").
  - **Verification:** Verified in `app/services/financial_service.py` and `tests/test_simulator_and_affordability.py`.
- [x] **TASK-903: Fix UI Error – Green Highlight and Harmonize Color Indicators**
  - **Description:** Fixed UI styling bug where green highlight was inappropriately displayed on warning or critical affordability statuses. Established a deterministic 3-tier color system across What-If and Affordability: Safe (Emerald/Green `#16a34a`), Warning (Amber `#d97706`), and Danger/Exceeded (Rose `#e11d48`).
  - **Verification:** Verified in `templates/index.html` and `static/js/app.js` (`evaluateAffordability()`).
- [x] **TASK-904: UI/UX Redesign and Naming Alignment**
  - **Description:** Renamed all legacy components to user-friendly titles: Financial Simulator $\rightarrow$ **Financial Planner**, What-If Scenarios $\rightarrow$ **Try a Financial Scenario**, Can I Afford This? $\rightarrow$ **Check Before You Buy**. Polished form layouts with clear labels, helpful placeholders, responsive metric cards, and application-styled custom modals.
  - **Verification:** Verified in `templates/index.html` and `static/js/app.js`.
- [x] **TASK-905: Real-Time Dynamic Financial Data Integration**
  - **Description:** Exposed `GET /api/simulate/baseline` to dynamically fetch live accounts, liquid reserves, committed expenses, and category budgets. Wired real-time updates upon account creation, transaction logging, and tab switching (`refreshAllData()`, `navigateTo('simulator')`).
  - **Verification:** Verified in `app/routes/api.py`, `static/js/app.js`, and `tests/test_api.py`.
- [x] **TASK-906: Live Chart.js Visual Projections & Dynamic View Modes**
  - **Description:** Integrated offline Chart.js visualizations into the Financial Planner. Provided 12-Month Net Balance Projection line chart and Cash Flow / Reserve Breakdown bar charts with interactive mode toggle buttons (`Line Trend` vs `Bar Breakdown`), dynamic axis formatting, responsive height containers, and dark/light theme switching support.
  - **Verification:** Verified in `static/js/app.js` (`renderScenarioChart`, `renderAffordChart`) and `templates/index.html`.
- [x] **TASK-907: Dedicated Automated Test Suite & Multi-Scenario Edge Case Verification (86/86 Tests Passing)**
  - **Description:** Created comprehensive test suite `tests/test_simulator_and_affordability.py` covering all 12 edge cases and financial situations, plus API endpoint testing in `tests/test_api.py`. The entire MoneyTrack test suite achieves 86/86 passing tests with zero errors.
  - **Verification:** Verified via `python3 -m unittest discover -s tests` (Ran 86 tests, OK).

---

## Phase 10 — Money Calendar & Real-Time Analytics (Completed)

- [x] **TASK-1001: Money Calendar – Logic & UI/UX Redesign**
  - **Description:** Redesigned Money Calendar to query actual ledger transactions (`date` column). Displays daily financial activity, daily income (+₹), daily expenses (-₹), transfers (↔), and transaction counts. Built Sunday-first monthly navigation, today's date highlighting, and selected-date details drawer displaying itemized transactions, category badges, accounts, amounts, and scheduled bills. Added filters for transaction type and account/wallet.
  - **Verification:** Verified in `app/services/financial_service.py` (`get_calendar_data`), `templates/index.html`, `static/js/app.js`, and `tests/test_money_calendar_and_analytics.py`.
- [x] **TASK-1002: Analytics & Trends Calculation Logic Overhaul**
  - **Description:** Overhauled Analytics & Trends calculations to use pure database records. Strictly excludes transfers from income and expenses, prevents opening balances from counting as regular income, and isolates savings goal deposits/withdrawals. Supports account-wise and wallet-wise filtering across all metrics.
  - **Verification:** Verified in `FinancialService.get_analytics_summary()`, `app/routes/api.py`, and `tests/test_money_calendar_and_analytics.py`.
- [x] **TASK-1003: Rename Category Expense Distribution & Real Data Integration**
  - **Description:** Renamed title from "Category Expense Distribution (Offline Chart.js)" to "Category Expense Distribution", removing technical implementation details from user-facing UI. Connected doughnut chart and spending breakdown list directly to real category expenditure data.
  - **Verification:** Verified in `templates/index.html`, `static/js/app.js` (`renderCategoryExpenseChart`), and `tests/test_money_calendar_and_analytics.py`.
- [x] **TASK-1004: "What Changed?" — Month-over-Month Delta Engine**
  - **Description:** Built real-time month-over-month comparison engine computing income change, expense change, savings change, net cash flow change, and percentage increase or decrease. Displays a dynamic category spending delta table with last month, this month, net delta, and trend badges, plus a plain-English variance banner.
  - **Verification:** Verified in `FinancialService.get_analytics_summary()` and `tests/test_money_calendar_and_analytics.py`.
- [x] **TASK-1005: Financial Trends Visualizer Line Graph Implementation**
  - **Description:** Added responsive, offline Chart.js line graph supporting 4 interactive visualization modes: Monthly Income Trends (6-month), Monthly Expense Trends (6-month), Monthly Savings Trends (6-month), and Current vs Previous Month 31-day cumulative comparison.
  - **Verification:** Verified in `static/js/app.js` (`renderAnalyticsTrendLineChart`), `templates/index.html`, and `tests/test_money_calendar_and_analytics.py`.
- [x] **TASK-1006: Real-Time Dynamic Data Synchronization**
  - **Description:** Wired calendar and analytics into SPA navigation (`navigateTo('calendar')`, `navigateTo('analytics')`), `refreshAllData()`, transaction CRUD operations, account transfers, savings goal actions, and theme switcher (`applyTheme()`).
  - **Verification:** Verified in `static/js/app.js`.
- [x] **TASK-1007: Dedicated Automated Test Suite & Regression Verification (98/98 Tests Passing)**
  - **Description:** Created comprehensive test suite `tests/test_money_calendar_and_analytics.py` containing 10 unit tests covering daily activity, navigation, filtering, transfer isolation, MoM delta math, category distribution, 50/30/20 ratio, line graphs, and empty profile safety. Added REST API tests in `tests/test_api.py`. Entire test suite passes 98/98 tests with zero errors.
  - **Verification:** Verified via `python3 -m unittest discover -s tests` (Ran 98 tests, OK).

---

## Phase 11 — Financial Calculators & Wealth Planning (Completed)

- [x] **TASK-1101: Review and Verify Calculation Formulas & Add Savings Growth**
  - **Description:** Verified exact mathematical formulas for Loan Reducing Balance EMI, Compound Interest, and Inflation. Added Monthly Savings Growth (SIP / Recurring Deposit) calculating monthly compounding wealth accumulation ($FV = P \cdot \frac{(1+r)^n - 1}{r} \cdot (1+r)$). Added REST API endpoint `POST /api/calculators/savings`.
  - **Verification:** Verified in `app/services/calculator_service.py`, `app/routes/api.py`, and `tests/test_calculators.py`.
- [x] **TASK-1102: Simplified UI/UX with Educational Guidance & Presets**
  - **Description:** Redesigned calculator cards with plain-English terminology, tooltips, and collapsible guidance accordions answering "What is this used for?", "What information do I need?", and "What does the result mean?". Added realistic one-click scenario presets for loans, fixed deposits, index funds, monthly SIPs, and inflation periods.
  - **Verification:** Verified in `templates/index.html` and `static/js/app.js`.
- [x] **TASK-1103: Instant Recalculation, Calculate & Reset Controls**
  - **Description:** Wired real-time recalculation on input change (`oninput`) with sub-10ms response, accompanied by dedicated `Calculate` and `Reset` buttons for each calculator. Added top filter pills (`All Tools`, `Loan EMI`, `Compound Interest`, `Monthly Savings`, `Inflation Cost`) to quickly switch focus.
  - **Verification:** Verified in `templates/index.html` and `static/js/app.js`.
- [x] **TASK-1104: Clear Results Breakdown & Dynamic Chart.js Visualizations**
  - **Description:** Prominently highlighted primary results with large font badges and plain-English summary sentences. Built detailed breakdown cards (Principal vs Interest %, Wealth Multipliers, Total Deposited vs Wealth, Purchasing Power Erosion). Integrated responsive offline Chart.js visualizations: EMI Doughnut composition chart, Compound Interest growth line graph, Monthly Savings (SIP) line graph, and Inflation purchasing power retention meter. Full dark/light theme awareness.
  - **Verification:** Verified in `static/js/app.js` and `templates/index.html`.
- [x] **TASK-1105: Comprehensive Unit & API Testing (101/101 Tests Passing)**
  - **Description:** Created unit tests in `tests/test_calculators.py` for `calculate_savings_growth`, zero interest rate, zero tenure, and schedule generation. Added API test in `tests/test_api.py` for `/api/calculators/savings`. Entire project test suite achieves 101/101 passing tests with zero errors.
  - **Verification:** Verified via `python3 -m unittest discover -s tests` (Ran 101 tests, OK).

---

## Phase 15 — Full Dashboard UI/UX Replacement (Completed)

- [x] **TASK-1501: Replace Old Dashboard UI with Example Design System**
  - **Description:** Replaced `#view-dashboard` with the full example UI/UX from `sample_ui/FIX UI-UX/moneytrack-dashboard/` (`static/css/dashboard.css`, `.mt-dash`), featuring sliding-thumb segmented controls, compact account strip, 4 KPI cards with inline monotone spline sparklines & number tweens, interactive **Monotone Cubic Hermite Spline SVG Line Graph** (`Cashflow | Net Worth | Expenses`, `3M | 6M | 12M`, toggleable legends, crosshair scrubbing, frosted tooltip), minimal typographic Financial Health Score card, Category Budgets, Savings Goals, Recent Transactions (live search + edit/delete), and Watchlist (status dot + restore). Full light/dark mode and phone-to-PC responsiveness.
  - **Verification:** Verified in `static/css/dashboard.css`, `templates/components/dashboard/*`, `static/js/dashboard.js`, and `tests/test_dashboard_analytics_and_alerts.py`.
- [x] **TASK-1502: Redesign Dashboard Spending Breakdown & Remove Quick Actions**
  - **Description:** Implemented the redesigned Spending Breakdown (`All | Needs | Wants` proportional horizontal allocation bar, ranked category rows with transaction counts and inline micro progress bars, MoM delta pill, hover/click linked highlighting, insight line) matching `Spending Breakdown sample ui.png`, and removed `Add Income` / `Add Expense` / `Transfer` buttons from `#view-dashboard` only (preserving `#view-money` and APIs).
  - **Verification:** Verified via `test_api_dashboard_spending_breakdown_and_ui_updates`.
- [x] **TASK-1503: Real 12-Month Series API, Dynamic Greeting, Local Date & Visibility Toggle**
  - **Description:** Added integer-paise `FinancialService.get_dashboard_monthly_series()` (`monthly_series_12m`) for `3M | 6M | 12M` asset/liability-accurate spline trajectories, dynamic local-time greeting & formatted date on desktop and mobile, and persistent eye/eye-off privacy masking (`••••••`) across all Dashboard values, chart axes, and tooltips.
  - **Verification:** Verified via `python3 -m unittest discover -s tests` (`105/105` tests passing).

---

## Phase 12 — Future Packaging & Distribution (Planned)

- [ ] **TASK-1201: PyInstaller Standalone Windows Executable**
  - **Description:** Package MoneyTrack as a single-file portable `.exe` bundle for offline Windows execution.
  - **Priority:** Medium
  - **Dependencies:** None (App is fully functional via `python run.py`).
- [ ] **TASK-1202: Linux AppImage / Debian Package**
  - **Description:** Package MoneyTrack with desktop launcher integration for Linux workstations.
  - **Priority:** Medium
  - **Dependencies:** None.
