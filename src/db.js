// Thin database layer: MySQL/MariaDB in production, node:sqlite for local development.
// q(sql, params) returns rows for SELECT/SHOW, otherwise { insertId, affectedRows }.
const fs = require('fs');
const path = require('path');
const config = require('./config');

let driver = null; // 'mysql' | 'sqlite'
let pool = null;
let sqlite = null;

const isRead = sql => /^\s*(SELECT|SHOW|WITH|PRAGMA)/i.test(sql);

async function q(sql, params = []) {
  if (driver === 'mysql') {
    const [rows] = await pool.query(sql, params);
    if (Array.isArray(rows)) return rows;
    return { insertId: rows.insertId, affectedRows: rows.affectedRows };
  }
  if (driver === 'sqlite') {
    const p = params.map(v => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
    const st = sqlite.prepare(sql);
    if (isRead(sql)) return st.all(...p);
    const r = st.run(...p);
    return { insertId: Number(r.lastInsertRowid), affectedRows: Number(r.changes) };
  }
  throw new Error('Database not initialised');
}

// UTC timestamp "YYYY-MM-DD HH:MM:SS" (stored as text in both engines).
const now = (d = new Date()) => d.toISOString().slice(0, 19).replace('T', ' ');

function schemaFor(kind) {
  const raw = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  const map = kind === 'mysql'
    ? { PK: 'INT AUTO_INCREMENT PRIMARY KEY', TEXT: 'LONGTEXT', TAIL: ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' }
    : { PK: 'INTEGER PRIMARY KEY AUTOINCREMENT', TEXT: 'TEXT', TAIL: '' };
  return raw.replace(/\{\{(\w+)\}\}/g, (m, k) => map[k]).split(/;\s*\n/).map(s => s.replace(/--.*$/gm, '').trim()).filter(Boolean);
}

async function migrate() {
  if (config.db.database) {
    const mysql = require('mysql2/promise');
    pool = mysql.createPool({ ...config.db, waitForConnections: true, connectionLimit: 6, charset: 'utf8mb4', dateStrings: true, timezone: 'Z' });
    driver = 'mysql';
  } else {
    const { DatabaseSync } = require('node:sqlite');
    fs.mkdirSync(path.dirname(config.sqliteFile), { recursive: true });
    sqlite = new DatabaseSync(config.sqliteFile);
    sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    driver = 'sqlite';
  }
  for (const stmt of schemaFor(driver)) {
    if (/^CREATE INDEX/i.test(stmt)) {
      try { await q(driver === 'sqlite' ? stmt.replace(/^CREATE INDEX/i, 'CREATE INDEX IF NOT EXISTS') : stmt); } catch (e) { if (!/Duplicate key name|already exists/i.test(e.message)) throw e; }
    } else await q(stmt);
  }
  await loadSettings();
  await loadDisabled();
  return driver;
}

// ---- settings (admin-editable, cached in memory) -------------------------------------------
const DEFAULTS = {
  registrationOpen: true,
  inviteCode: '',
  siteNotice: '',
  allowRevealInExamMode: false, // "show answer" button in exam-simulation mode
  shuffleQuestions: false,
  shuffleOptions: false,
  certOverrides: {},            // { pl300: { enabled, durationMin, passingScore } }
  examOverrides: {},            // { 'pl300-mock-01': { enabled, durationMin } }
  labOverrides: {},             // { 'az104-lab-01': { enabled } }
};
let settings = { ...DEFAULTS };
async function loadSettings() {
  const rows = await q('SELECT k, v FROM settings');
  settings = { ...DEFAULTS };
  rows.forEach(r => { try { settings[r.k] = JSON.parse(r.v); } catch (e) { /* ignore */ } });
}
const getSettings = () => settings;
async function setSettings(patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in DEFAULTS)) continue;
    await q('DELETE FROM settings WHERE k = ?', [k]);
    await q('INSERT INTO settings (k, v) VALUES (?, ?)', [k, JSON.stringify(v)]);
  }
  await loadSettings();
}

// ---- disabled accounts (checked on every request without a query) --------------------------
const disabled = new Set();
async function loadDisabled() {
  disabled.clear();
  (await q('SELECT id FROM users WHERE is_disabled = 1')).forEach(r => disabled.add(Number(r.id)));
}
const isDisabled = id => disabled.has(Number(id));

async function audit(adminId, action, detail) {
  try { await q('INSERT INTO audit (admin_id, action, detail, created_at) VALUES (?, ?, ?, ?)', [adminId, action, JSON.stringify(detail || {}), now()]); } catch (e) { /* ignore */ }
}

module.exports = { q, now, migrate, getSettings, setSettings, loadDisabled, isDisabled, audit, driver: () => driver, DEFAULTS };
