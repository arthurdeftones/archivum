const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

function createDb(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL DEFAULT 'filme',
      title TEXT NOT NULL,
      year INTEGER,
      director TEXT,
      genre TEXT,
      rating INTEGER DEFAULT 0,
      cover_path TEXT,
      cover_source TEXT DEFAULT 'manual',
      banner_path TEXT,
      tmdb_id INTEGER,
      note_text TEXT,
      note_format TEXT DEFAULT 'text',
      note_file_path TEXT,
      note_file_name TEXT,
      reviewed_at TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);

  const cols = db.prepare("PRAGMA table_info(items)").all().map(c => c.name);
  if (!cols.includes('note_format')) {
    db.exec("ALTER TABLE items ADD COLUMN note_format TEXT DEFAULT 'text'");
  }
  if (!cols.includes('reviewed_at')) {
    db.exec("ALTER TABLE items ADD COLUMN reviewed_at TEXT");
  }
  if (!cols.includes('banner_path')) {
    db.exec("ALTER TABLE items ADD COLUMN banner_path TEXT");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS wishlist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      year INTEGER,
      director TEXT,
      genre TEXT,
      cover_path TEXT,
      cover_source TEXT DEFAULT 'manual',
      tmdb_id INTEGER,
      planned_date TEXT,
      last_notified_date TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);

  return db;
}

module.exports = { createDb };