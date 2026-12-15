-- DineCast PostgreSQL Database Schema

CREATE TABLE IF NOT EXISTS messes (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  location VARCHAR(160) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('student', 'manager', 'admin')),
  mess_id INTEGER REFERENCES messes(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_mess_id ON users(mess_id);

CREATE TABLE IF NOT EXISTS registration_email_verifications (
  email VARCHAR(160) PRIMARY KEY,
  otp_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 5),
  last_sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS menus (
  id SERIAL PRIMARY KEY,
  mess_id INTEGER NOT NULL REFERENCES messes(id) ON DELETE CASCADE,
  menu_date DATE NOT NULL,
  meal_type VARCHAR(20) NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'snacks', 'dinner')),
  items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (mess_id, menu_date, meal_type)
);

CREATE INDEX IF NOT EXISTS idx_menus_mess_date ON menus(mess_id, menu_date DESC);

CREATE TABLE IF NOT EXISTS feedbacks (
  id SERIAL PRIMARY KEY,
  mess_id INTEGER NOT NULL REFERENCES messes(id) ON DELETE CASCADE,
  menu_id INTEGER REFERENCES menus(id) ON DELETE SET NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  issue_tag VARCHAR(20) NOT NULL DEFAULT 'none' CHECK (issue_tag IN ('taste', 'hygiene', 'quantity', 'none')),
  comment TEXT NOT NULL DEFAULT '',
  sentiment_label VARCHAR(20) NOT NULL CHECK (sentiment_label IN ('positive', 'neutral', 'negative')),
  sentiment_confidence DOUBLE PRECISION NOT NULL CHECK (sentiment_confidence >= 0 AND sentiment_confidence <= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (is_anonymous = FALSE OR user_id IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_feedbacks_mess_created ON feedbacks(mess_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedbacks_menu_id ON feedbacks(menu_id);
CREATE INDEX IF NOT EXISTS idx_feedbacks_sentiment ON feedbacks(sentiment_label);

CREATE TABLE IF NOT EXISTS attendance_logs (
  id SERIAL PRIMARY KEY,
  mess_id INTEGER NOT NULL REFERENCES messes(id) ON DELETE CASCADE,
  log_date DATE NOT NULL,
  meal_type VARCHAR(20) NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'snacks', 'dinner')),
  actual_count INTEGER NOT NULL CHECK (actual_count >= 0),
  predicted_count INTEGER CHECK (predicted_count IS NULL OR predicted_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (mess_id, log_date, meal_type)
);

CREATE INDEX IF NOT EXISTS idx_attendance_mess_meal_date ON attendance_logs(mess_id, meal_type, log_date DESC);

CREATE TABLE IF NOT EXISTS waste_audits (
  id SERIAL PRIMARY KEY,
  mess_id INTEGER NOT NULL REFERENCES messes(id) ON DELETE CASCADE,
  audit_date DATE NOT NULL,
  meal_type VARCHAR(20) NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'snacks', 'dinner')),
  prepared_portions INTEGER NOT NULL CHECK (prepared_portions >= 0),
  leftover_kg NUMERIC(8, 2) NOT NULL CHECK (leftover_kg >= 0),
  notes TEXT NOT NULL DEFAULT '',
  logged_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_waste_mess_date ON waste_audits(mess_id, audit_date DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  mess_id INTEGER REFERENCES messes(id) ON DELETE SET NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(60) NOT NULL,
  entity_id INTEGER,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_mess_id ON audit_logs(mess_id);
