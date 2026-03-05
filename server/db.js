const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'data.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error opening database:', err.message);
  }
});

db.serialize(() => {
  db.run('PRAGMA journal_mode = DELETE');
  db.run('PRAGMA synchronous = NORMAL');
  db.run('PRAGMA foreign_keys = ON');
  db.run('PRAGMA busy_timeout = 5000');

  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    department TEXT,
    batch TEXT,
    group_name TEXT,
    role TEXT DEFAULT 'user'
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS tests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    type TEXT,
    questions TEXT,
    duration INTEGER,
    attempt_count INTEGER DEFAULT 1,
    scheduled_time DATETIME,
    extension_config TEXT,
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users (id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    test_id INTEGER,
    question_id INTEGER,
    answer TEXT,
    is_correct BOOLEAN,
    submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users (id),
    FOREIGN KEY (test_id) REFERENCES tests (id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS test_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    test_code TEXT UNIQUE NOT NULL,
    test_url TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`ALTER TABLE tests ADD COLUMN scheduled_time DATETIME`, () => {});
  db.run(`ALTER TABLE tests ADD COLUMN extension_config TEXT`, () => {});
  db.run(`ALTER TABLE tests ADD COLUMN created_by INTEGER`, () => {});
  db.run(`ALTER TABLE tests ADD COLUMN deadline DATETIME`, () => {});
  db.run(`ALTER TABLE tests ADD COLUMN mcq_questions TEXT`, () => {});
  db.run(`ALTER TABLE tests ADD COLUMN leetcode_questions TEXT`, () => {});
  db.run(`ALTER TABLE tests ADD COLUMN test_code TEXT`, () => {});
  db.run(`ALTER TABLE tests ADD COLUMN scoring_config TEXT`, () => {});
  db.run(`ALTER TABLE tests ADD COLUMN attempt_count INTEGER DEFAULT 1`, () => {});

  db.run('CREATE INDEX IF NOT EXISTS idx_tests_created_by ON tests(created_by)');
  db.run('CREATE INDEX IF NOT EXISTS idx_tests_test_code ON tests(test_code)');
  db.run('CREATE INDEX IF NOT EXISTS idx_submissions_test_id ON submissions(test_id)');
  db.run('CREATE INDEX IF NOT EXISTS idx_submissions_test_user ON submissions(test_id, user_id)');
  db.run('CREATE INDEX IF NOT EXISTS idx_submissions_test_submitted_at ON submissions(test_id, submitted_at)');
  db.run('CREATE INDEX IF NOT EXISTS idx_test_codes_test_code ON test_codes(test_code)');

});

module.exports = db;