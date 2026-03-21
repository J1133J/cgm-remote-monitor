const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DB_DIR, 'budget.db');

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const db = new Database(DB_PATH);

// Enable WAL mode for better concurrent access
db.pragma('journal_mode = WAL');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS account (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    balance REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    allocated REAL NOT NULL DEFAULT 0,
    spent REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL COLLATE NOCASE,
    amount REAL NOT NULL,
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Ensure a single account row exists
  INSERT OR IGNORE INTO account (id, balance) VALUES (1, 0);
`);

// ─── Account ──────────────────────────────────────────────────────────────────

function getBalance() {
  return db.prepare('SELECT balance FROM account WHERE id = 1').get().balance;
}

function setBalance(amount) {
  db.prepare(
    "UPDATE account SET balance = ?, updated_at = datetime('now') WHERE id = 1"
  ).run(amount);
}

// ─── Categories ───────────────────────────────────────────────────────────────

function getCategories() {
  return db.prepare('SELECT * FROM categories ORDER BY name').all();
}

function getCategory(name) {
  return db.prepare('SELECT * FROM categories WHERE name = ?').get(name);
}

function upsertCategory(name, allocated) {
  db.prepare(`
    INSERT INTO categories (name, allocated)
    VALUES (?, ?)
    ON CONFLICT(name) DO UPDATE SET allocated = excluded.allocated
  `).run(name, allocated);
}

function recordSpend(categoryName, amount, note) {
  const cat = getCategory(categoryName);
  if (!cat) return null;

  db.prepare('UPDATE categories SET spent = spent + ? WHERE name = ?')
    .run(amount, categoryName);

  db.prepare(
    'INSERT INTO transactions (category, amount, note) VALUES (?, ?, ?)'
  ).run(categoryName, amount, note || null);

  // Deduct from account balance
  db.prepare(
    "UPDATE account SET balance = balance - ?, updated_at = datetime('now') WHERE id = 1"
  ).run(amount);

  return getCategory(categoryName);
}

function resetSpending() {
  db.prepare('UPDATE categories SET spent = 0').run();
}

// ─── Summary ──────────────────────────────────────────────────────────────────

function getSummary() {
  const balance = getBalance();
  const categories = getCategories();
  const totalAllocated = categories.reduce((s, c) => s + c.allocated, 0);
  const totalSpent = categories.reduce((s, c) => s + c.spent, 0);
  const totalRemaining = totalAllocated - totalSpent;
  return { balance, categories, totalAllocated, totalSpent, totalRemaining };
}

module.exports = {
  getBalance,
  setBalance,
  getCategories,
  getCategory,
  upsertCategory,
  recordSpend,
  resetSpending,
  getSummary,
};
