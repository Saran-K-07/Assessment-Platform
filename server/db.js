const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'data.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error opening database:', err.message);
  } else {
    console.log('Connected to SQLite database.');
  }
});

// Create tables
db.serialize(() => {
  // Users table
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    department TEXT,
    batch TEXT,
    group_name TEXT,
    role TEXT DEFAULT 'user'
  )`);

  // Leetcode Questions table
  db.run(`CREATE TABLE IF NOT EXISTS leetcode_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT,
    difficulty TEXT,
    url TEXT,
    tags TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Aptitude Questions table
  db.run(`CREATE TABLE IF NOT EXISTS aptitude_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question TEXT NOT NULL,
    options TEXT, -- JSON string of options
    answer TEXT,
    category TEXT,
    difficulty TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Tests table
  db.run(`CREATE TABLE IF NOT EXISTS tests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    type TEXT, -- 'mcq', 'coding', or 'both'
    questions TEXT, -- JSON array of question IDs
    duration INTEGER, -- in minutes
    scheduled_time DATETIME,
    extension_config TEXT, -- JSON string for extension configuration
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users (id)
  )`);

  // Submissions table
  db.run(`CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    test_id INTEGER,
    question_id INTEGER,
    answer TEXT,
    is_correct BOOLEAN,
    submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users (id),
    FOREIGN KEY (test_id) REFERENCES tests (id),
    FOREIGN KEY (question_id) REFERENCES leetcode_questions (id) ON DELETE CASCADE,
    FOREIGN KEY (question_id) REFERENCES aptitude_questions (id) ON DELETE CASCADE
  )`);

  // Test attempts
  db.run(`CREATE TABLE IF NOT EXISTS test_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    test_id INTEGER,
    started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    completed_at DATETIME,
    score INTEGER,
    FOREIGN KEY (user_id) REFERENCES users (id),
    FOREIGN KEY (test_id) REFERENCES tests (id)
  )`);

  // Schema migrations: add columns that may be missing from older databases
  // SQLite ALTER TABLE ADD COLUMN errors if the column already exists — we suppress those
  db.run(`ALTER TABLE tests ADD COLUMN scheduled_time DATETIME`, () => {});
  db.run(`ALTER TABLE tests ADD COLUMN extension_config TEXT`, () => {});
  db.run(`ALTER TABLE tests ADD COLUMN created_by INTEGER`, () => {});

  console.log('Database tables created or already exist.');
});

module.exports = db;