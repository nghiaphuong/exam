const crypto = require('crypto');
const config = require('./config');
const db = require('./db');

const COOKIE = 'exam_session';
const MAX_AGE = 60 * 24 * 3600 * 1000;
const sign = v => crypto.createHmac('sha256', config.sessionSecret).update(v).digest('hex');

function makeToken(userId) {
  const v = `${userId}.${Date.now() + MAX_AGE}`;
  return `${v}.${sign(v)}`;
}
function readToken(token) {
  if (!token) return null;
  const parts = String(token).split('.');
  if (parts.length !== 3) return null;
  const v = `${parts[0]}.${parts[1]}`;
  const a = Buffer.from(sign(v));
  const b = Buffer.from(parts[2]);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Number(parts[1]) < Date.now()) return null;
  return Number(parts[0]);
}
const setSession = (res, id) => res.cookie(COOKIE, makeToken(id), { httpOnly: true, sameSite: 'lax', secure: 'auto', maxAge: MAX_AGE });
const clearSession = res => res.clearCookie(COOKIE);

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `scrypt$${salt}$${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}
function checkPassword(pw, stored) {
  const [, salt, hash] = String(stored).split('$');
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, 'hex');
  const b = crypto.scryptSync(String(pw), salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const seen = new Map();
function touch(id) {
  const t = Date.now();
  if (t - (seen.get(id) || 0) < 5 * 60e3) return;
  seen.set(id, t);
  db.q('UPDATE users SET last_seen = ? WHERE id = ?', [db.now(), id]).catch(() => {});
}

function attachUser(req, res, next) {
  const id = readToken(req.cookies[COOKIE]);
  req.userId = id && !db.isDisabled(id) ? id : null;
  if (req.userId) touch(req.userId);
  next();
}
function requireUser(req, res, next) {
  if (req.userId) return next();
  res.status(401).json({ error: 'Please sign in first.' });
}
async function requireAdmin(req, res, next) {
  try {
    if (!req.userId) return res.status(401).json({ error: 'Please sign in first.' });
    const r = await db.q('SELECT is_admin FROM users WHERE id = ?', [req.userId]);
    if (!r[0] || !Number(r[0].is_admin)) return res.status(403).json({ error: 'Administrators only.' });
    next();
  } catch (e) { next(e); }
}

// Simple in-memory limiter for login / register (per IP).
const hits = new Map();
function limiter(max, windowMs) {
  return (req, res, next) => {
    const key = `${req.path}|${req.ip}`;
    const t = Date.now();
    const arr = (hits.get(key) || []).filter(x => t - x < windowMs);
    if (arr.length >= max) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
    arr.push(t);
    hits.set(key, arr);
    next();
  };
}

module.exports = { setSession, clearSession, hashPassword, checkPassword, attachUser, requireUser, requireAdmin, limiter };
