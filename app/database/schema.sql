-- ==============================================================================
-- MoneyTrack Offline Database Schema
-- Uses SQLite with integer paise representations (1 Rupee = 100 paise)
-- to avoid floating-point inaccuracies in financial calculations.
-- ==============================================================================

PRAGMA foreign_keys = ON;

-- 1. Local User Profiles (Multi-profile ready)
CREATE TABLE IF NOT EXISTS user_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    password_hash TEXT,
    currency TEXT NOT NULL DEFAULT '₹',
    language TEXT NOT NULL DEFAULT 'en',
    status TEXT NOT NULL DEFAULT 'Pro Planner',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Financial Accounts (Multi-Account Support with Types)
CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    account_type TEXT NOT NULL CHECK(account_type IN ('savings', 'current', 'cash', 'credit_card', 'wallet', 'investment')),
    initial_balance_paise INTEGER NOT NULL DEFAULT 0,
    color TEXT NOT NULL DEFAULT '#3b82f6',
    icon TEXT NOT NULL DEFAULT 'bank',
    is_default INTEGER NOT NULL DEFAULT 0,
    savings_goal_id INTEGER,
    is_protected_emergency INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE CASCADE,
    FOREIGN KEY (savings_goal_id) REFERENCES savings_goals(id) ON DELETE SET NULL
);

-- 3. Financial Categories
CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('income', 'expense', 'both')),
    color TEXT NOT NULL DEFAULT '#3b82f6',
    icon TEXT
);

-- 4. Core Financial Transactions Ledger
CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER NOT NULL,
    account_id INTEGER,
    destination_account_id INTEGER,
    date TEXT NOT NULL,
    description TEXT NOT NULL,
    category_id INTEGER NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('income', 'expense', 'transfer')),
    type_tag TEXT NOT NULL DEFAULT 'necessary' CHECK(type_tag IN ('necessary', 'optional', 'savings', 'debt')),
    amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
    source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual', 'csv_import', 'external_sync')),
    external_hash TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE CASCADE,
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE SET NULL,
    FOREIGN KEY (destination_account_id) REFERENCES accounts(id) ON DELETE SET NULL,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
);

-- 4. Category Monthly Budgets
CREATE TABLE IF NOT EXISTS budgets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER NOT NULL,
    category_id INTEGER NOT NULL,
    monthly_limit_paise INTEGER NOT NULL CHECK(monthly_limit_paise > 0),
    month_year TEXT NOT NULL, -- Format: YYYY-MM
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE,
    UNIQUE(profile_id, category_id, month_year)
);

-- 5. Savings Goals
CREATE TABLE IF NOT EXISTS savings_goals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    target_amount_paise INTEGER NOT NULL CHECK(target_amount_paise > 0),
    current_amount_paise INTEGER NOT NULL DEFAULT 0 CHECK(current_amount_paise >= 0),
    target_date TEXT NOT NULL,
    description TEXT,
    funding_account_id INTEGER,
    wallet_account_id INTEGER,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'completed', 'archived')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE CASCADE,
    FOREIGN KEY (funding_account_id) REFERENCES accounts(id) ON DELETE SET NULL,
    FOREIGN KEY (wallet_account_id) REFERENCES accounts(id) ON DELETE SET NULL
);

-- 6. Future Money Calendar & Recurring Cashflow Events
CREATE TABLE IF NOT EXISTS calendar_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
    type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
    due_date TEXT NOT NULL, -- Format: YYYY-MM-DD
    frequency TEXT NOT NULL DEFAULT 'monthly' CHECK(frequency IN ('once', 'weekly', 'monthly', 'yearly')),
    status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'paid', 'cancelled')),
    account_id INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE CASCADE,
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE SET NULL
);

-- 7. Educational Lessons Curriculum
CREATE TABLE IF NOT EXISTS lessons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    difficulty TEXT NOT NULL CHECK(difficulty IN ('Beginner', 'Intermediate', 'Essential', 'Advanced')),
    read_time TEXT NOT NULL,
    summary TEXT NOT NULL,
    content TEXT NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 0
);

-- 8. Interactive Quizzes
CREATE TABLE IF NOT EXISTS quizzes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lesson_id INTEGER NOT NULL,
    question TEXT NOT NULL,
    options_json TEXT NOT NULL, -- JSON array of strings
    correct_index INTEGER NOT NULL CHECK(correct_index >= 0 AND correct_index <= 3),
    explanation TEXT NOT NULL,
    FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE
);

-- 9. User Learning & Quiz Performance
CREATE TABLE IF NOT EXISTS user_quiz_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER NOT NULL,
    lesson_id INTEGER NOT NULL,
    score INTEGER NOT NULL,
    total INTEGER NOT NULL,
    completed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE CASCADE,
    FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE
);

-- 10. Achievements Catalog
CREATE TABLE IF NOT EXISTS achievements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT 'star'
);

-- 11. User Unlocked Achievements
CREATE TABLE IF NOT EXISTS user_achievements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER NOT NULL,
    achievement_id INTEGER NOT NULL,
    unlocked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE CASCADE,
    FOREIGN KEY (achievement_id) REFERENCES achievements(id) ON DELETE CASCADE,
    UNIQUE(profile_id, achievement_id)
);

-- Indexes for lightning fast queries
CREATE INDEX IF NOT EXISTS idx_tx_profile_date ON transactions(profile_id, date);
CREATE INDEX IF NOT EXISTS idx_tx_category ON transactions(category_id);
CREATE INDEX IF NOT EXISTS idx_budgets_lookup ON budgets(profile_id, month_year);
CREATE INDEX IF NOT EXISTS idx_goals_profile ON savings_goals(profile_id);
CREATE INDEX IF NOT EXISTS idx_calendar_date ON calendar_events(profile_id, due_date);

-- ==============================================================================
-- Life Scenario Planner Tables (Strict Read-Only Isolation from Ledger)
-- All monetary amounts stored as integer paise (1 INR = 100 paise).
-- ==============================================================================

-- 12. Recurring Commitments (EMIs, Insurance, Fixed Recurring Outflows)
CREATE TABLE IF NOT EXISTS recurring_commitments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('emi', 'insurance', 'recurring')),
    monthly_amount_paise INTEGER NOT NULL CHECK(monthly_amount_paise > 0),
    active INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE CASCADE
);

-- 13. Per-User Planner Settings & Temporary Stress-Test Overrides
CREATE TABLE IF NOT EXISTS user_planner_settings (
    profile_id INTEGER PRIMARY KEY,
    emergency_reserve_override_paise INTEGER,
    income_override_paise INTEGER,
    expense_override_paise INTEGER,
    annual_return_bps INTEGER NOT NULL DEFAULT 600 CHECK(annual_return_bps >= 0 AND annual_return_bps <= 5000),
    privacy_mask INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE CASCADE
);

-- 14. Scenario Templates Catalog (9 System INR Presets + Custom + User Templates)
CREATE TABLE IF NOT EXISTS scenario_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER,
    slug TEXT NOT NULL,
    name TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT 'custom',
    description TEXT NOT NULL DEFAULT '',
    default_expenses_json TEXT NOT NULL DEFAULT '[]',
    is_system INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 100,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(slug),
    FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE CASCADE
);

-- 15. Active Planner Drafts (Debounced Server-Side Auto-Save)
CREATE TABLE IF NOT EXISTS planner_drafts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER NOT NULL,
    scenario_slug TEXT NOT NULL,
    editing_saved_plan_id INTEGER,
    expenses_json TEXT NOT NULL DEFAULT '[]',
    sync_budget INTEGER NOT NULL DEFAULT 1,
    target_budget_paise INTEGER NOT NULL DEFAULT 0 CHECK(target_budget_paise >= 0),
    target_date TEXT NOT NULL,
    goal_savings_paise INTEGER NOT NULL DEFAULT 0 CHECK(goal_savings_paise >= 0),
    planned_monthly_paise INTEGER NOT NULL DEFAULT 0 CHECK(planned_monthly_paise >= 0),
    use_return_rate INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(profile_id, scenario_slug),
    FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE CASCADE
);

-- 16. Saved Life Scenario Plans (Independent of Real Accounts & Transactions)
CREATE TABLE IF NOT EXISTS saved_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER NOT NULL,
    scenario_slug TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    expenses_json TEXT NOT NULL DEFAULT '[]',
    target_budget_paise INTEGER NOT NULL DEFAULT 0 CHECK(target_budget_paise >= 0),
    goal_savings_paise INTEGER NOT NULL DEFAULT 0 CHECK(goal_savings_paise >= 0),
    target_date TEXT NOT NULL,
    planned_monthly_paise INTEGER NOT NULL DEFAULT 0 CHECK(planned_monthly_paise >= 0),
    use_return_rate INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'achieved', 'archived')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE CASCADE
);

-- 17. What-If Comparison Versions
CREATE TABLE IF NOT EXISTS what_if_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER NOT NULL,
    scenario_slug TEXT NOT NULL,
    name TEXT NOT NULL,
    budget_paise INTEGER NOT NULL DEFAULT 0 CHECK(budget_paise >= 0),
    goal_savings_paise INTEGER NOT NULL DEFAULT 0 CHECK(goal_savings_paise >= 0),
    target_date TEXT NOT NULL,
    planned_monthly_paise INTEGER NOT NULL DEFAULT 0 CHECK(planned_monthly_paise >= 0),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE CASCADE
);

-- Planner Indexes (idx_tx_external_hash created in connection.py after ALTER TABLE migration)
CREATE INDEX IF NOT EXISTS idx_commitments_profile ON recurring_commitments(profile_id, active);
CREATE INDEX IF NOT EXISTS idx_templates_profile ON scenario_templates(profile_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_drafts_profile ON planner_drafts(profile_id, scenario_slug);
CREATE INDEX IF NOT EXISTS idx_saved_plans_profile ON saved_plans(profile_id, status);
CREATE INDEX IF NOT EXISTS idx_what_if_lookup ON what_if_versions(profile_id, scenario_slug, sort_order);
