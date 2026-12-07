const express = require('express');
const db = require('../db');
const content = require('../content');
const config = require('../config');
const Scoring = require('../../public/js/scoring');
const LabEngine = require('../../public/js/lab/engine');
const { setSession, clearSession, hashPassword, checkPassword, requireUser, limiter } = require('../auth');

const r = express.Router();
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const parse = (s, d = null) => { try { return s ? JSON.parse(s) : d; } catch (e) { return d; } };
const emailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 190;

async function publicUser(id) {
  const u = (await db.q('SELECT id, email, name, is_admin, created_at FROM users WHERE id = ?', [id]))[0];
  return u ? { id: u.id, email: u.email, name: u.name, isAdmin: !!Number(u.is_admin), createdAt: u.created_at } : null;
}

// ---- config & auth ------------------------------------------------------------------------------
r.get('/config', (req, res) => {
  const s = db.getSettings();
  res.json({ registrationOpen: s.registrationOpen, inviteRequired: !!s.inviteCode, siteNotice: s.siteNotice, allowRevealInExamMode: s.allowRevealInExamMode });
});

r.post('/auth/register', limiter(10, 15 * 60e3), wrap(async (req, res) => {
  const s = db.getSettings();
  const email = String(req.body.email || '').trim().toLowerCase();
  const name = String(req.body.name || '').trim().slice(0, 120);
  const password = String(req.body.password || '');
  const count = Number((await db.q('SELECT COUNT(*) n FROM users'))[0].n);
  if (count > 0 && !s.registrationOpen) return res.status(403).json({ error: 'Registration is closed. Ask the administrator for an account.' });
  if (count > 0 && s.inviteCode && String(req.body.invite || '').trim() !== s.inviteCode) return res.status(403).json({ error: 'Invalid invite code.' });
  if (!emailOk(email)) return res.status(400).json({ error: 'Enter a valid e-mail address.' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  if ((await db.q('SELECT id FROM users WHERE email = ?', [email])).length) return res.status(409).json({ error: 'An account with this e-mail already exists.' });
  const admin = count === 0 || config.adminEmails.includes(email) ? 1 : 0; // first account = administrator
  const t = db.now();
  const ins = await db.q('INSERT INTO users (email, name, pw, is_admin, created_at, last_login, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?)', [email, name || email.split('@')[0], hashPassword(password), admin, t, t, t]);
  setSession(res, ins.insertId);
  res.json({ user: await publicUser(ins.insertId) });
}));

r.post('/auth/login', limiter(20, 15 * 60e3), wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const u = (await db.q('SELECT * FROM users WHERE email = ?', [email]))[0];
  if (!u || !checkPassword(req.body.password || '', u.pw)) return res.status(401).json({ error: 'Wrong e-mail or password.' });
  if (Number(u.is_disabled)) return res.status(403).json({ error: 'This account has been disabled.' });
  const promote = config.adminEmails.includes(email) && !Number(u.is_admin);
  await db.q(`UPDATE users SET last_login = ?${promote ? ', is_admin = 1' : ''} WHERE id = ?`, [db.now(), u.id]);
  setSession(res, u.id);
  res.json({ user: await publicUser(u.id) });
}));

r.post('/auth/logout', (req, res) => { clearSession(res); res.json({ ok: true }); });

r.get('/me', wrap(async (req, res) => res.json({ user: req.userId ? await publicUser(req.userId) : null })));

r.put('/me', requireUser, wrap(async (req, res) => {
  const { name, currentPassword, newPassword } = req.body;
  if (name !== undefined) await db.q('UPDATE users SET name = ? WHERE id = ?', [String(name).trim().slice(0, 120), req.userId]);
  if (newPassword) {
    const u = (await db.q('SELECT pw FROM users WHERE id = ?', [req.userId]))[0];
    if (!checkPassword(currentPassword || '', u.pw)) return res.status(400).json({ error: 'Current password is wrong.' });
    if (String(newPassword).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    await db.q('UPDATE users SET pw = ? WHERE id = ?', [hashPassword(String(newPassword)), req.userId]);
  }
  res.json({ user: await publicUser(req.userId) });
}));

// ---- catalog & content --------------------------------------------------------------------------
r.get('/catalog', wrap(async (req, res) => {
  const cat = content.catalog();
  if (req.userId) {
    const rows = await db.q("SELECT exam_id, COUNT(*) n, MAX(score) best, MAX(finished_at) last FROM attempts WHERE user_id = ? AND status = 'completed' GROUP BY exam_id", [req.userId]);
    const prog = await db.q("SELECT id, exam_id FROM attempts WHERE user_id = ? AND status = 'in_progress'", [req.userId]);
    const labRows = await db.q("SELECT lab_id, COUNT(*) n, MAX(passed_tasks * 100 / total_tasks) best FROM lab_attempts WHERE user_id = ? AND status = 'completed' GROUP BY lab_id", [req.userId]);
    const by = Object.fromEntries(rows.map(x => [x.exam_id, x]));
    const ip = Object.fromEntries(prog.map(x => [x.exam_id, x.id]));
    const lb = Object.fromEntries(labRows.map(x => [x.lab_id, x]));
    cat.forEach(c => {
      c.exams.forEach(e => { const m = by[e.id]; e.attempts = m ? Number(m.n) : 0; e.best = m ? Number(m.best) : null; e.inProgress = ip[e.id] || null; });
      c.labs.forEach(l => { const m = lb[l.id]; l.attempts = m ? Number(m.n) : 0; l.best = m ? Math.round(Number(m.best)) : null; });
    });
  }
  res.json({ certs: cat });
}));

function examPayload(ex) {
  const cert = content.getCert(ex.cert);
  return { ...ex, durationMin: content.examDuration(ex), certCode: cert.code, certName: cert.name, passingScore: cert.passingScore, domains: cert.domains };
}

r.get('/exams/:id', requireUser, (req, res) => {
  const ex = content.getExam(req.params.id);
  if (!ex || !content.examEnabled(ex)) return res.status(404).json({ error: 'Exam not found.' });
  res.json({ exam: examPayload(ex) });
});

r.get('/labs/:id', requireUser, (req, res) => {
  const lab = content.getLab(req.params.id);
  if (!lab || !content.labEnabled(lab)) return res.status(404).json({ error: 'Lab not found.' });
  const cert = content.getCert(lab.cert);
  res.json({ lab: { ...lab, certCode: cert.code, certName: cert.name } });
});

// ---- exam attempts --------------------------------------------------------------------------------
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function attemptRow(a, withState = true) {
  return {
    id: a.id, cert: a.cert, examId: a.exam_id, mode: a.mode, status: a.status, startedAt: a.started_at, updatedAt: a.updated_at,
    finishedAt: a.finished_at, timeLimitSec: Number(a.time_limit_sec), elapsedSec: Number(a.elapsed_sec), score: a.score === null ? null : Number(a.score),
    passed: a.passed === null ? null : !!Number(a.passed), revealed: Number(a.revealed),
    ...(withState ? { state: parse(a.state, {}), result: parse(a.result, null) } : {}),
  };
}

async function ownAttempt(req, res) {
  const a = (await db.q('SELECT * FROM attempts WHERE id = ?', [req.params.id]))[0];
  if (!a || Number(a.user_id) !== req.userId) { res.status(404).json({ error: 'Attempt not found.' }); return null; }
  return a;
}

r.post('/attempts', requireUser, wrap(async (req, res) => {
  const ex = content.getExam(req.body.examId);
  if (!ex || !content.examEnabled(ex)) return res.status(404).json({ error: 'Exam not found.' });
  const mode = req.body.mode === 'exam' ? 'exam' : 'practice';
  const existing = (await db.q("SELECT * FROM attempts WHERE user_id = ? AND exam_id = ? AND status = 'in_progress' ORDER BY id DESC LIMIT 1", [req.userId, ex.id]))[0];
  if (existing && !req.body.restart) return res.json({ attempt: attemptRow(existing), resumed: true });
  if (existing) await db.q("UPDATE attempts SET status = 'abandoned', updated_at = ? WHERE id = ?", [db.now(), existing.id]);
  const s = db.getSettings();
  // Order of questions inside standard sections and options of single/multi can be shuffled (admin setting).
  const order = {}; const optOrder = {};
  ex.sections.forEach(sec => {
    const ids = sec.questions.map(q => q.id);
    order[sec.id] = s.shuffleQuestions && sec.kind === 'standard' ? shuffle(ids) : ids;
    if (s.shuffleOptions) sec.questions.forEach(q => { if (q.type === 'single' || q.type === 'multi') optOrder[q.id] = shuffle(q.options.map(o => o.id)); });
  });
  const state = { order, optOrder, responses: {}, flags: {}, revealed: {}, times: {}, comments: {}, sectionIndex: 0, index: 0, sectionsDone: [] };
  const t = db.now();
  const limit = content.examDuration(ex) * 60;
  const ins = await db.q('INSERT INTO attempts (user_id, cert, exam_id, mode, status, started_at, updated_at, time_limit_sec, elapsed_sec, revealed, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)',
    [req.userId, ex.cert, ex.id, mode, 'in_progress', t, t, limit, JSON.stringify(state)]);
  res.json({ attempt: attemptRow((await db.q('SELECT * FROM attempts WHERE id = ?', [ins.insertId]))[0]) });
}));

r.get('/attempts', requireUser, wrap(async (req, res) => {
  const rows = await db.q('SELECT * FROM attempts WHERE user_id = ? ORDER BY id DESC LIMIT 300', [req.userId]);
  res.json({ attempts: rows.map(a => ({ ...attemptRow(a, false), title: (content.getExam(a.exam_id) || {}).title || a.exam_id, certCode: (content.getCert(a.cert) || {}).code || a.cert })) });
}));

r.get('/attempts/:id', requireUser, wrap(async (req, res) => {
  const a = await ownAttempt(req, res); if (!a) return;
  res.json({ attempt: attemptRow(a) });
}));

const cleanState = st => (st && typeof st === 'object' ? st : {});
const revealedCount = st => Object.values(st.revealed || {}).filter(Boolean).length;

r.put('/attempts/:id', requireUser, wrap(async (req, res) => {
  const a = await ownAttempt(req, res); if (!a) return;
  if (a.status !== 'in_progress') return res.status(409).json({ error: 'This attempt is already finished.' });
  const st = cleanState(req.body.state);
  const elapsed = Math.max(Number(a.elapsed_sec), Math.min(Number(req.body.elapsedSec) || 0, 24 * 3600));
  await db.q('UPDATE attempts SET state = ?, elapsed_sec = ?, revealed = ?, updated_at = ? WHERE id = ?', [JSON.stringify(st), elapsed, revealedCount(st), db.now(), a.id]);
  res.json({ ok: true });
}));

r.post('/attempts/:id/finish', requireUser, wrap(async (req, res) => {
  const a = await ownAttempt(req, res); if (!a) return;
  if (a.status === 'completed') return res.json({ attempt: attemptRow(a) });
  const ex = content.getExam(a.exam_id);
  if (!ex) return res.status(404).json({ error: 'Exam no longer exists.' });
  const st = req.body.state ? cleanState(req.body.state) : parse(a.state, {});
  const elapsed = Math.min(Math.max(Number(a.elapsed_sec), Number(req.body.elapsedSec) || 0), Number(a.time_limit_sec) + 120);
  const cert = content.getCert(ex.cert);
  const result = Scoring.scoreExam(ex, cert, st.responses || {}, cert.passingScore);
  result.items.forEach(it => { it.time = Math.round((st.times || {})[it.id] || 0); it.revealed = !!(st.revealed || {})[it.id]; it.flagged = !!(st.flags || {})[it.id]; });
  result.timedOut = !!req.body.timedOut;
  const t = db.now();
  await db.q("UPDATE attempts SET status = 'completed', state = ?, result = ?, score = ?, points = ?, max_points = ?, passed = ?, elapsed_sec = ?, revealed = ?, finished_at = ?, updated_at = ? WHERE id = ?",
    [JSON.stringify(st), JSON.stringify(result), result.score, result.points, result.max, result.passed ? 1 : 0, elapsed, revealedCount(st), t, t, a.id]);
  res.json({ attempt: attemptRow((await db.q('SELECT * FROM attempts WHERE id = ?', [a.id]))[0]) });
}));

r.delete('/attempts/:id', requireUser, wrap(async (req, res) => {
  const a = await ownAttempt(req, res); if (!a) return;
  if (a.status === 'in_progress') await db.q("UPDATE attempts SET status = 'abandoned', updated_at = ? WHERE id = ?", [db.now(), a.id]);
  else await db.q('DELETE FROM attempts WHERE id = ?', [a.id]);
  res.json({ ok: true });
}));

// ---- personal statistics ------------------------------------------------------------------------
r.get('/stats/me', requireUser, wrap(async (req, res) => {
  const rows = await db.q("SELECT cert, exam_id, mode, score, passed, elapsed_sec, finished_at, result FROM attempts WHERE user_id = ? AND status = 'completed' ORDER BY finished_at", [req.userId]);
  const certs = {};
  const wrong = {};
  rows.forEach(a => {
    const c = certs[a.cert] || (certs[a.cert] = { cert: a.cert, code: (content.getCert(a.cert) || {}).code || a.cert, attempts: 0, passed: 0, best: 0, scores: [], domains: {} });
    c.attempts++; if (Number(a.passed)) c.passed++; c.best = Math.max(c.best, Number(a.score));
    c.scores.push({ score: Number(a.score), at: a.finished_at, exam: a.exam_id, mode: a.mode });
    const res2 = parse(a.result, null);
    if (!res2) return;
    res2.domains.forEach(d => { const x = c.domains[d.key] || (c.domains[d.key] = { key: d.key, name: d.name, points: 0, max: 0 }); x.points += d.points; x.max += d.max; });
    res2.items.forEach(it => { if (!it.correct) wrong[it.id] = (wrong[it.id] || 0) + 1; });
  });
  Object.values(certs).forEach(c => { c.domains = Object.values(c.domains).map(d => ({ ...d, pct: d.max ? Math.round(d.points / d.max * 100) : 0 })); });
  const labs = await db.q("SELECT cert, lab_id, passed_tasks, total_tasks, finished_at FROM lab_attempts WHERE user_id = ? AND status = 'completed' ORDER BY finished_at", [req.userId]);
  // Questions missed most often (for a "review weak questions" list)
  const missed = Object.entries(wrong).sort((x, y) => y[1] - x[1]).slice(0, 40).map(([id, n]) => {
    const f = content.getQuestion(id);
    return f ? { id, examId: f.examId, times: n, domain: f.q.domain, skill: f.q.skill, stem: f.q.stem.slice(0, 160) } : null;
  }).filter(Boolean);
  res.json({ certs: Object.values(certs), labs, missed });
}));

// ---- question reports -----------------------------------------------------------------------------
r.post('/reports', requireUser, wrap(async (req, res) => {
  const { examId, questionId } = req.body;
  const message = String(req.body.message || '').trim().slice(0, 4000);
  if (!content.getQuestion(questionId) || !message) return res.status(400).json({ error: 'Describe the problem with this question.' });
  await db.q('INSERT INTO reports (user_id, exam_id, question_id, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?)', [req.userId, String(examId || '').slice(0, 60), questionId, message, 'open', db.now()]);
  res.json({ ok: true });
}));

// ---- lab attempts -----------------------------------------------------------------------------------
function labRow(a, withState = true) {
  return {
    id: a.id, cert: a.cert, labId: a.lab_id, status: a.status, startedAt: a.started_at, finishedAt: a.finished_at,
    timeLimitSec: Number(a.time_limit_sec), elapsedSec: Number(a.elapsed_sec), passedTasks: a.passed_tasks === null ? null : Number(a.passed_tasks),
    totalTasks: a.total_tasks === null ? null : Number(a.total_tasks), revealed: Number(a.revealed),
    ...(withState ? { state: parse(a.state, null), result: parse(a.result, null) } : {}),
  };
}
async function ownLab(req, res) {
  const a = (await db.q('SELECT * FROM lab_attempts WHERE id = ?', [req.params.id]))[0];
  if (!a || Number(a.user_id) !== req.userId) { res.status(404).json({ error: 'Lab attempt not found.' }); return null; }
  return a;
}

r.post('/lab-attempts', requireUser, wrap(async (req, res) => {
  const lab = content.getLab(req.body.labId);
  if (!lab || !content.labEnabled(lab)) return res.status(404).json({ error: 'Lab not found.' });
  const existing = (await db.q("SELECT * FROM lab_attempts WHERE user_id = ? AND lab_id = ? AND status = 'in_progress' ORDER BY id DESC LIMIT 1", [req.userId, lab.id]))[0];
  if (existing && !req.body.restart) return res.json({ attempt: labRow(existing), resumed: true });
  if (existing) await db.q("UPDATE lab_attempts SET status = 'abandoned', updated_at = ? WHERE id = ?", [db.now(), existing.id]);
  const t = db.now();
  const ins = await db.q('INSERT INTO lab_attempts (user_id, cert, lab_id, status, started_at, updated_at, time_limit_sec, elapsed_sec, total_tasks, revealed) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0)',
    [req.userId, lab.cert, lab.id, 'in_progress', t, t, (lab.durationMin || 45) * 60, lab.tasks.length]);
  res.json({ attempt: labRow((await db.q('SELECT * FROM lab_attempts WHERE id = ?', [ins.insertId]))[0]) });
}));

r.put('/lab-attempts/:id', requireUser, wrap(async (req, res) => {
  const a = await ownLab(req, res); if (!a) return;
  if (a.status !== 'in_progress') return res.status(409).json({ error: 'This lab attempt is already finished.' });
  const st = cleanState(req.body.state);
  const elapsed = Math.max(Number(a.elapsed_sec), Math.min(Number(req.body.elapsedSec) || 0, 24 * 3600));
  const body = JSON.stringify(st);
  if (body.length > 3e6) return res.status(413).json({ error: 'Lab state too large.' });
  await db.q('UPDATE lab_attempts SET state = ?, elapsed_sec = ?, revealed = ?, updated_at = ? WHERE id = ?', [body, elapsed, Object.keys(st.revealed || {}).length, db.now(), a.id]);
  res.json({ ok: true });
}));

r.post('/lab-attempts/:id/finish', requireUser, wrap(async (req, res) => {
  const a = await ownLab(req, res); if (!a) return;
  if (a.status === 'completed') return res.json({ attempt: labRow(a) });
  const lab = content.getLab(a.lab_id);
  const st = req.body.state ? cleanState(req.body.state) : parse(a.state, {});
  const results = LabEngine.gradeLab(lab, st.env || LabEngine.initialEnv(lab));
  const passed = results.filter(x => x.passed).length;
  const t = db.now();
  await db.q("UPDATE lab_attempts SET status = 'completed', state = ?, result = ?, passed_tasks = ?, total_tasks = ?, elapsed_sec = ?, revealed = ?, finished_at = ?, updated_at = ? WHERE id = ?",
    [JSON.stringify(st), JSON.stringify({ tasks: results }), passed, lab.tasks.length, Math.max(Number(a.elapsed_sec), Number(req.body.elapsedSec) || 0), Object.keys(st.revealed || {}).length, t, t, a.id]);
  res.json({ attempt: labRow((await db.q('SELECT * FROM lab_attempts WHERE id = ?', [a.id]))[0]) });
}));

r.get('/lab-attempts', requireUser, wrap(async (req, res) => {
  const rows = await db.q('SELECT * FROM lab_attempts WHERE user_id = ? ORDER BY id DESC LIMIT 200', [req.userId]);
  res.json({ attempts: rows.map(a => ({ ...labRow(a, false), title: (content.getLab(a.lab_id) || {}).title || a.lab_id })) });
}));

r.get('/lab-attempts/:id', requireUser, wrap(async (req, res) => {
  const a = await ownLab(req, res); if (!a) return;
  res.json({ attempt: labRow(a) });
}));

module.exports = r;
