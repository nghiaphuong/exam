const express = require('express');
const db = require('../db');
const content = require('../content');
const { hashPassword, requireAdmin } = require('../auth');

const r = express.Router();
r.use(requireAdmin);
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const parse = (s, d = null) => { try { return s ? JSON.parse(s) : d; } catch (e) { return d; } };
const daysAgo = n => db.now(new Date(Date.now() - n * 86400e3));
const pageArgs = req => { const size = Math.min(200, Math.max(10, Number(req.query.size) || 50)); const page = Math.max(1, Number(req.query.page) || 1); return { size, page, offset: (page - 1) * size }; };

// ---- overview & statistics ---------------------------------------------------------------------
r.get('/overview', wrap(async (req, res) => {
  const days = Math.min(365, Math.max(7, Number(req.query.days) || 30));
  const since = daysAgo(days);
  const n = async (sql, p = []) => Number((await db.q(sql, p))[0].n || 0);
  const totals = {
    users: await n('SELECT COUNT(*) n FROM users'),
    newUsers: await n('SELECT COUNT(*) n FROM users WHERE created_at >= ?', [since]),
    activeUsers: await n('SELECT COUNT(*) n FROM users WHERE last_seen >= ?', [since]),
    attempts: await n("SELECT COUNT(*) n FROM attempts WHERE status = 'completed'"),
    attemptsPeriod: await n("SELECT COUNT(*) n FROM attempts WHERE status = 'completed' AND finished_at >= ?", [since]),
    inProgress: await n("SELECT COUNT(*) n FROM attempts WHERE status = 'in_progress'"),
    labAttempts: await n("SELECT COUNT(*) n FROM lab_attempts WHERE status = 'completed'"),
    openReports: await n("SELECT COUNT(*) n FROM reports WHERE status = 'open'"),
    passRate: 0, avgScore: 0,
  };
  const agg = (await db.q("SELECT AVG(score) a, SUM(passed) p, COUNT(*) c FROM attempts WHERE status = 'completed' AND finished_at >= ?", [since]))[0];
  totals.avgScore = agg.c ? Math.round(Number(agg.a)) : 0;
  totals.passRate = agg.c ? Math.round(Number(agg.p) / Number(agg.c) * 100) : 0;
  const daily = await db.q("SELECT SUBSTR(finished_at, 1, 10) d, COUNT(*) c, AVG(score) a, SUM(passed) p FROM attempts WHERE status = 'completed' AND finished_at >= ? GROUP BY SUBSTR(finished_at, 1, 10) ORDER BY d", [since]);
  const signups = await db.q('SELECT SUBSTR(created_at, 1, 10) d, COUNT(*) c FROM users WHERE created_at >= ? GROUP BY SUBSTR(created_at, 1, 10) ORDER BY d', [since]);
  const byExam = await db.q("SELECT exam_id, mode, COUNT(*) c, AVG(score) a, MAX(score) mx, MIN(score) mn, SUM(passed) p, AVG(elapsed_sec) t FROM attempts WHERE status = 'completed' GROUP BY exam_id, mode");
  const byCert = await db.q("SELECT cert, COUNT(*) c, AVG(score) a, SUM(passed) p, COUNT(DISTINCT user_id) u FROM attempts WHERE status = 'completed' GROUP BY cert");
  const dist = await db.q("SELECT FLOOR(score / 100) b, COUNT(*) c FROM attempts WHERE status = 'completed' GROUP BY FLOOR(score / 100)");
  const top = await db.q("SELECT u.id, u.name, u.email, COUNT(a.id) c, AVG(a.score) av, MAX(a.score) mx FROM attempts a JOIN users u ON u.id = a.user_id WHERE a.status = 'completed' AND a.finished_at >= ? GROUP BY u.id, u.name, u.email ORDER BY c DESC LIMIT 10", [since]);
  const recent = await db.q("SELECT a.id, a.exam_id, a.mode, a.score, a.passed, a.finished_at, a.elapsed_sec, u.name, u.email FROM attempts a JOIN users u ON u.id = a.user_id WHERE a.status = 'completed' ORDER BY a.finished_at DESC LIMIT 12");
  const title = id => (content.getExam(id) || {}).title || id;
  const certOf = id => ((content.getCert((content.getExam(id) || {}).cert) || {}).code) || '';
  res.json({
    days, totals,
    daily: daily.map(d => ({ day: d.d, attempts: Number(d.c), avg: Math.round(Number(d.a)), passed: Number(d.p) })),
    signups: signups.map(d => ({ day: d.d, users: Number(d.c) })),
    byExam: byExam.map(x => ({ examId: x.exam_id, title: title(x.exam_id), cert: certOf(x.exam_id), mode: x.mode, attempts: Number(x.c), avg: Math.round(Number(x.a)), max: Number(x.mx), min: Number(x.mn), passRate: Math.round(Number(x.p) / Number(x.c) * 100), avgMin: Math.round(Number(x.t) / 60) })),
    byCert: byCert.map(x => ({ cert: x.cert, code: (content.getCert(x.cert) || {}).code || x.cert, attempts: Number(x.c), avg: Math.round(Number(x.a)), passRate: Math.round(Number(x.p) / Number(x.c) * 100), users: Number(x.u) })),
    distribution: Array.from({ length: 11 }, (_, i) => ({ bucket: i * 100, count: Number((dist.find(d => Number(d.b) === i) || {}).c || 0) })),
    top: top.map(t => ({ id: t.id, name: t.name, email: t.email, attempts: Number(t.c), avg: Math.round(Number(t.av)), best: Number(t.mx) })),
    recent: recent.map(a => ({ id: a.id, title: title(a.exam_id), cert: certOf(a.exam_id), mode: a.mode, score: Number(a.score), passed: !!Number(a.passed), finishedAt: a.finished_at, elapsedSec: Number(a.elapsed_sec), name: a.name, email: a.email })),
  });
}));

// Domain performance across all users (which objective areas are weakest)
r.get('/domains', wrap(async (req, res) => {
  const where = req.query.cert ? ' AND cert = ?' : '';
  const rows = await db.q(`SELECT cert, result FROM attempts WHERE status = 'completed'${where}`, req.query.cert ? [req.query.cert] : []);
  const out = {};
  rows.forEach(a => {
    const rr = parse(a.result); if (!rr) return;
    rr.domains.forEach(d => {
      const k = `${a.cert}|${d.key}`;
      const x = out[k] || (out[k] = { cert: a.cert, code: (content.getCert(a.cert) || {}).code || a.cert, key: d.key, name: d.name, points: 0, max: 0, attempts: 0 });
      x.points += d.points; x.max += d.max; x.attempts++;
    });
  });
  res.json({ domains: Object.values(out).map(d => ({ ...d, pct: d.max ? Math.round(d.points / d.max * 100) : 0 })) });
}));

// Item analysis per exam: difficulty (p-value), time, reveal rate, reports
r.get('/questions', wrap(async (req, res) => {
  const ex = content.getExam(req.query.exam);
  if (!ex) return res.status(404).json({ error: 'Exam not found.' });
  const rows = await db.q("SELECT result FROM attempts WHERE status = 'completed' AND exam_id = ?", [ex.id]);
  const reports = await db.q("SELECT question_id, COUNT(*) c FROM reports WHERE exam_id = ? AND status = 'open' GROUP BY question_id", [ex.id]);
  const rep = Object.fromEntries(reports.map(x => [x.question_id, Number(x.c)]));
  const stats = {};
  rows.forEach(a => { const rr = parse(a.result); if (!rr) return; rr.items.forEach(it => { const s = stats[it.id] || (stats[it.id] = { n: 0, correct: 0, pts: 0, max: 0, time: 0, revealed: 0, unanswered: 0 }); s.n++; if (it.correct) s.correct++; s.pts += it.points; s.max += it.max; s.time += it.time || 0; if (it.revealed) s.revealed++; if (!it.answered) s.unanswered++; }); });
  const items = [];
  let no = 0;
  ex.sections.forEach(sec => sec.questions.forEach(q => {
    no++;
    const s = stats[q.id] || { n: 0, correct: 0, pts: 0, max: 0, time: 0, revealed: 0, unanswered: 0 };
    items.push({ no, id: q.id, section: sec.title || sec.id, type: q.type, domain: q.domain, skill: q.skill, difficulty: q.difficulty || null, stem: q.stem.replace(/[#*`>|]/g, '').slice(0, 220), attempts: s.n, pctCorrect: s.n ? Math.round(s.correct / s.n * 100) : null, pctPoints: s.max ? Math.round(s.pts / s.max * 100) : null, avgTime: s.n ? Math.round(s.time / s.n) : null, revealRate: s.n ? Math.round(s.revealed / s.n * 100) : null, unanswered: s.unanswered, reports: rep[q.id] || 0 });
  }));
  res.json({ exam: { id: ex.id, title: ex.title, cert: ex.cert }, attempts: rows.length, items });
}));

// ---- users ------------------------------------------------------------------------------------------
const userRow = u => ({ id: u.id, email: u.email, name: u.name, isAdmin: !!Number(u.is_admin), isDisabled: !!Number(u.is_disabled), note: u.note || '', createdAt: u.created_at, lastLogin: u.last_login, lastSeen: u.last_seen, attempts: u.attempts !== undefined ? Number(u.attempts) : undefined, avgScore: u.avg_score !== undefined && u.avg_score !== null ? Math.round(Number(u.avg_score)) : null, best: u.best !== undefined && u.best !== null ? Number(u.best) : null, labs: u.labs !== undefined ? Number(u.labs) : undefined });

r.get('/users', wrap(async (req, res) => {
  const { size, offset, page } = pageArgs(req);
  const qs = String(req.query.q || '').trim();
  const cond = []; const p = [];
  if (qs) { cond.push('(u.email LIKE ? OR u.name LIKE ?)'); p.push(`%${qs}%`, `%${qs}%`); }
  if (req.query.filter === 'admins') cond.push('u.is_admin = 1');
  if (req.query.filter === 'disabled') cond.push('u.is_disabled = 1');
  if (req.query.filter === 'inactive') { cond.push('(u.last_seen IS NULL OR u.last_seen < ?)'); p.push(daysAgo(30)); }
  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  const sorts = { created: 'u.created_at DESC', seen: 'u.last_seen DESC', name: 'u.name ASC', attempts: 'attempts DESC', score: 'avg_score DESC' };
  const order = sorts[req.query.sort] || sorts.created;
  const total = Number((await db.q(`SELECT COUNT(*) n FROM users u ${where}`, p))[0].n);
  const rows = await db.q(`SELECT u.*, (SELECT COUNT(*) FROM attempts a WHERE a.user_id = u.id AND a.status = 'completed') attempts,
    (SELECT AVG(score) FROM attempts a WHERE a.user_id = u.id AND a.status = 'completed') avg_score,
    (SELECT MAX(score) FROM attempts a WHERE a.user_id = u.id AND a.status = 'completed') best,
    (SELECT COUNT(*) FROM lab_attempts l WHERE l.user_id = u.id AND l.status = 'completed') labs
    FROM users u ${where} ORDER BY ${order} LIMIT ? OFFSET ?`, [...p, size, offset]);
  res.json({ total, page, size, users: rows.map(userRow) });
}));

r.get('/users/:id', wrap(async (req, res) => {
  const u = (await db.q('SELECT * FROM users WHERE id = ?', [req.params.id]))[0];
  if (!u) return res.status(404).json({ error: 'User not found.' });
  const attempts = await db.q('SELECT id, cert, exam_id, mode, status, started_at, finished_at, elapsed_sec, time_limit_sec, score, passed, revealed, result FROM attempts WHERE user_id = ? ORDER BY id DESC', [u.id]);
  const labs = await db.q('SELECT id, cert, lab_id, status, started_at, finished_at, elapsed_sec, passed_tasks, total_tasks, revealed FROM lab_attempts WHERE user_id = ? ORDER BY id DESC', [u.id]);
  const domains = {};
  attempts.forEach(a => { const rr = parse(a.result); if (!rr) return; rr.domains.forEach(d => { const k = `${a.cert}|${d.key}`; const x = domains[k] || (domains[k] = { code: (content.getCert(a.cert) || {}).code || a.cert, name: d.name, points: 0, max: 0 }); x.points += d.points; x.max += d.max; }); });
  res.json({
    user: userRow(u),
    attempts: attempts.map(a => ({ id: a.id, cert: (content.getCert(a.cert) || {}).code || a.cert, examId: a.exam_id, title: (content.getExam(a.exam_id) || {}).title || a.exam_id, mode: a.mode, status: a.status, startedAt: a.started_at, finishedAt: a.finished_at, elapsedSec: Number(a.elapsed_sec), score: a.score === null ? null : Number(a.score), passed: a.passed === null ? null : !!Number(a.passed), revealed: Number(a.revealed) })),
    labs: labs.map(l => ({ id: l.id, cert: (content.getCert(l.cert) || {}).code || l.cert, labId: l.lab_id, title: (content.getLab(l.lab_id) || {}).title || l.lab_id, status: l.status, startedAt: l.started_at, finishedAt: l.finished_at, elapsedSec: Number(l.elapsed_sec), passed: l.passed_tasks === null ? null : Number(l.passed_tasks), total: Number(l.total_tasks), revealed: Number(l.revealed) })),
    domains: Object.values(domains).map(d => ({ ...d, pct: d.max ? Math.round(d.points / d.max * 100) : 0 })),
  });
}));

r.post('/users', wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid e-mail address.' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  if ((await db.q('SELECT id FROM users WHERE email = ?', [email])).length) return res.status(409).json({ error: 'This e-mail is already registered.' });
  const ins = await db.q('INSERT INTO users (email, name, pw, is_admin, note, created_at) VALUES (?, ?, ?, ?, ?, ?)', [email, String(req.body.name || email.split('@')[0]).slice(0, 120), hashPassword(password), req.body.isAdmin ? 1 : 0, String(req.body.note || ''), db.now()]);
  await db.audit(req.userId, 'user.create', { id: ins.insertId, email });
  res.json({ id: ins.insertId });
}));

r.patch('/users/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const u = (await db.q('SELECT * FROM users WHERE id = ?', [id]))[0];
  if (!u) return res.status(404).json({ error: 'User not found.' });
  const b = req.body;
  if (id === req.userId && (b.isAdmin === false || b.isDisabled === true)) return res.status(400).json({ error: 'You cannot remove your own admin rights or disable yourself.' });
  if (b.isAdmin === false && Number(u.is_admin)) {
    const admins = Number((await db.q('SELECT COUNT(*) n FROM users WHERE is_admin = 1 AND is_disabled = 0'))[0].n);
    if (admins <= 1) return res.status(400).json({ error: 'At least one active administrator is required.' });
  }
  const sets = []; const p = [];
  if (b.name !== undefined) { sets.push('name = ?'); p.push(String(b.name).slice(0, 120)); }
  if (b.email !== undefined) {
    const e = String(b.email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return res.status(400).json({ error: 'Invalid e-mail.' });
    if ((await db.q('SELECT id FROM users WHERE email = ? AND id <> ?', [e, id])).length) return res.status(409).json({ error: 'E-mail already in use.' });
    sets.push('email = ?'); p.push(e);
  }
  if (b.note !== undefined) { sets.push('note = ?'); p.push(String(b.note).slice(0, 4000)); }
  if (b.isAdmin !== undefined) { sets.push('is_admin = ?'); p.push(b.isAdmin ? 1 : 0); }
  if (b.isDisabled !== undefined) { sets.push('is_disabled = ?'); p.push(b.isDisabled ? 1 : 0); }
  if (b.password) { if (String(b.password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' }); sets.push('pw = ?'); p.push(hashPassword(String(b.password))); }
  if (!sets.length) return res.json({ ok: true });
  await db.q(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...p, id]);
  await db.loadDisabled();
  await db.audit(req.userId, 'user.update', { id, fields: Object.keys(b).filter(k => k !== 'password').concat(b.password ? ['password'] : []) });
  res.json({ ok: true });
}));

r.delete('/users/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.userId) return res.status(400).json({ error: 'You cannot delete your own account.' });
  const u = (await db.q('SELECT email FROM users WHERE id = ?', [id]))[0];
  if (!u) return res.status(404).json({ error: 'User not found.' });
  await db.q('DELETE FROM attempts WHERE user_id = ?', [id]);
  await db.q('DELETE FROM lab_attempts WHERE user_id = ?', [id]);
  await db.q('DELETE FROM reports WHERE user_id = ?', [id]);
  await db.q('DELETE FROM users WHERE id = ?', [id]);
  await db.loadDisabled();
  await db.audit(req.userId, 'user.delete', { id, email: u.email });
  res.json({ ok: true });
}));

// ---- attempts -----------------------------------------------------------------------------------
r.get('/attempts', wrap(async (req, res) => {
  const { size, offset, page } = pageArgs(req);
  const cond = []; const p = [];
  ['cert', 'mode', 'status'].forEach(k => { if (req.query[k]) { cond.push(`a.${k} = ?`); p.push(req.query[k]); } });
  if (req.query.exam) { cond.push('a.exam_id = ?'); p.push(req.query.exam); }
  if (req.query.user) { cond.push('a.user_id = ?'); p.push(Number(req.query.user)); }
  if (req.query.passed === '1' || req.query.passed === '0') { cond.push('a.passed = ?'); p.push(Number(req.query.passed)); }
  if (req.query.from) { cond.push('a.started_at >= ?'); p.push(req.query.from); }
  if (req.query.to) { cond.push('a.started_at <= ?'); p.push(`${req.query.to} 23:59:59`); }
  if (req.query.q) { cond.push('(u.email LIKE ? OR u.name LIKE ?)'); p.push(`%${req.query.q}%`, `%${req.query.q}%`); }
  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  const total = Number((await db.q(`SELECT COUNT(*) n FROM attempts a JOIN users u ON u.id = a.user_id ${where}`, p))[0].n);
  const rows = await db.q(`SELECT a.id, a.user_id, a.cert, a.exam_id, a.mode, a.status, a.started_at, a.finished_at, a.elapsed_sec, a.time_limit_sec, a.score, a.passed, a.revealed, u.name, u.email FROM attempts a JOIN users u ON u.id = a.user_id ${where} ORDER BY a.id DESC LIMIT ? OFFSET ?`, [...p, size, offset]);
  res.json({ total, page, size, attempts: rows.map(a => ({ id: a.id, userId: a.user_id, name: a.name, email: a.email, cert: (content.getCert(a.cert) || {}).code || a.cert, examId: a.exam_id, title: (content.getExam(a.exam_id) || {}).title || a.exam_id, mode: a.mode, status: a.status, startedAt: a.started_at, finishedAt: a.finished_at, elapsedSec: Number(a.elapsed_sec), timeLimitSec: Number(a.time_limit_sec), score: a.score === null ? null : Number(a.score), passed: a.passed === null ? null : !!Number(a.passed), revealed: Number(a.revealed) })) });
}));

r.get('/attempts/:id', wrap(async (req, res) => {
  const a = (await db.q('SELECT a.*, u.name, u.email FROM attempts a JOIN users u ON u.id = a.user_id WHERE a.id = ?', [req.params.id]))[0];
  if (!a) return res.status(404).json({ error: 'Attempt not found.' });
  const ex = content.getExam(a.exam_id);
  res.json({
    attempt: { id: a.id, userId: a.user_id, name: a.name, email: a.email, examId: a.exam_id, cert: a.cert, mode: a.mode, status: a.status, startedAt: a.started_at, finishedAt: a.finished_at, elapsedSec: Number(a.elapsed_sec), timeLimitSec: Number(a.time_limit_sec), score: a.score === null ? null : Number(a.score), passed: a.passed === null ? null : !!Number(a.passed), revealed: Number(a.revealed), state: parse(a.state, {}), result: parse(a.result, null) },
    exam: ex ? { ...ex, domains: (content.getCert(ex.cert) || {}).domains, certCode: (content.getCert(ex.cert) || {}).code } : null,
  });
}));

r.delete('/attempts/:id', wrap(async (req, res) => {
  await db.q('DELETE FROM attempts WHERE id = ?', [req.params.id]);
  await db.audit(req.userId, 'attempt.delete', { id: Number(req.params.id) });
  res.json({ ok: true });
}));

r.get('/lab-attempts', wrap(async (req, res) => {
  const { size, offset, page } = pageArgs(req);
  const cond = []; const p = [];
  if (req.query.lab) { cond.push('l.lab_id = ?'); p.push(req.query.lab); }
  if (req.query.user) { cond.push('l.user_id = ?'); p.push(Number(req.query.user)); }
  if (req.query.status) { cond.push('l.status = ?'); p.push(req.query.status); }
  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  const total = Number((await db.q(`SELECT COUNT(*) n FROM lab_attempts l ${where}`, p))[0].n);
  const rows = await db.q(`SELECT l.id, l.user_id, l.cert, l.lab_id, l.status, l.started_at, l.finished_at, l.elapsed_sec, l.passed_tasks, l.total_tasks, l.revealed, u.name, u.email FROM lab_attempts l JOIN users u ON u.id = l.user_id ${where} ORDER BY l.id DESC LIMIT ? OFFSET ?`, [...p, size, offset]);
  const stats = await db.q("SELECT lab_id, COUNT(*) c, AVG(passed_tasks * 100.0 / total_tasks) a, AVG(elapsed_sec) t FROM lab_attempts WHERE status = 'completed' GROUP BY lab_id");
  res.json({
    total, page, size,
    attempts: rows.map(l => ({ id: l.id, userId: l.user_id, name: l.name, email: l.email, cert: (content.getCert(l.cert) || {}).code || l.cert, labId: l.lab_id, title: (content.getLab(l.lab_id) || {}).title || l.lab_id, status: l.status, startedAt: l.started_at, finishedAt: l.finished_at, elapsedSec: Number(l.elapsed_sec), passed: l.passed_tasks === null ? null : Number(l.passed_tasks), total: Number(l.total_tasks), revealed: Number(l.revealed) })),
    stats: stats.map(s => ({ labId: s.lab_id, title: (content.getLab(s.lab_id) || {}).title || s.lab_id, attempts: Number(s.c), avgPct: Math.round(Number(s.a)), avgMin: Math.round(Number(s.t) / 60) })),
  });
}));

r.get('/lab-attempts/:id', wrap(async (req, res) => {
  const l = (await db.q('SELECT l.*, u.name, u.email FROM lab_attempts l JOIN users u ON u.id = l.user_id WHERE l.id = ?', [req.params.id]))[0];
  if (!l) return res.status(404).json({ error: 'Lab attempt not found.' });
  const st = parse(l.state, {});
  res.json({ attempt: { id: l.id, name: l.name, email: l.email, labId: l.lab_id, title: (content.getLab(l.lab_id) || {}).title || l.lab_id, status: l.status, startedAt: l.started_at, finishedAt: l.finished_at, elapsedSec: Number(l.elapsed_sec), passed: l.passed_tasks === null ? null : Number(l.passed_tasks), total: Number(l.total_tasks), revealed: Number(l.revealed), result: parse(l.result, null), activity: ((st.env || {}).activity || []).slice(0, 200), cli: (st.cli || st.cliHistory || []).slice(-200) } });
}));

// ---- reports ----------------------------------------------------------------------------------------
r.get('/reports', wrap(async (req, res) => {
  const status = req.query.status || 'open';
  const rows = await db.q(`SELECT r.*, u.name, u.email FROM reports r JOIN users u ON u.id = r.user_id ${status === 'all' ? '' : 'WHERE r.status = ?'} ORDER BY r.id DESC LIMIT 500`, status === 'all' ? [] : [status]);
  res.json({ reports: rows.map(x => { const f = content.getQuestion(x.question_id); return { id: x.id, examId: x.exam_id, examTitle: (content.getExam(x.exam_id) || {}).title || x.exam_id, questionId: x.question_id, stem: f ? f.q.stem.slice(0, 300) : '(question removed)', message: x.message, status: x.status, adminNote: x.admin_note || '', createdAt: x.created_at, name: x.name, email: x.email }; }) });
}));
r.patch('/reports/:id', wrap(async (req, res) => {
  const status = ['open', 'fixed', 'rejected'].includes(req.body.status) ? req.body.status : 'open';
  await db.q('UPDATE reports SET status = ?, admin_note = ? WHERE id = ?', [status, String(req.body.adminNote || '').slice(0, 4000), req.params.id]);
  await db.audit(req.userId, 'report.update', { id: Number(req.params.id), status });
  res.json({ ok: true });
}));

// ---- settings & content ------------------------------------------------------------------------
r.get('/settings', (req, res) => res.json({ settings: db.getSettings(), catalog: content.catalog({ includeDisabled: true }), driver: db.driver() }));
r.put('/settings', wrap(async (req, res) => {
  const allowed = Object.keys(db.DEFAULTS);
  const patch = {};
  allowed.forEach(k => { if (req.body[k] !== undefined) patch[k] = req.body[k]; });
  await db.setSettings(patch);
  await db.audit(req.userId, 'settings.update', { keys: Object.keys(patch) });
  res.json({ settings: db.getSettings() });
}));
r.post('/content/reload', wrap(async (req, res) => {
  content.load();
  await db.audit(req.userId, 'content.reload', {});
  res.json({ catalog: content.catalog({ includeDisabled: true }) });
}));

// Full exam (with answers) for preview from the admin panel
r.get('/exams/:id', (req, res) => {
  const ex = content.getExam(req.params.id);
  if (!ex) return res.status(404).json({ error: 'Exam not found.' });
  const cert = content.getCert(ex.cert);
  res.json({ exam: { ...ex, certCode: cert.code, domains: cert.domains, durationMin: content.examDuration(ex) } });
});

r.get('/audit', wrap(async (req, res) => {
  const rows = await db.q('SELECT a.*, u.email FROM audit a LEFT JOIN users u ON u.id = a.admin_id ORDER BY a.id DESC LIMIT 300');
  res.json({ audit: rows.map(x => ({ id: x.id, admin: x.email, action: x.action, detail: parse(x.detail, {}), at: x.created_at })) });
}));

// ---- CSV export -----------------------------------------------------------------------------------
function csv(rows, cols) {
  const esc = v => { const s = v === null || v === undefined ? '' : String(v); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + [cols.join(','), ...rows.map(r2 => cols.map(c => esc(r2[c])).join(','))].join('\n');
}
r.get('/export/attempts.csv', wrap(async (req, res) => {
  const rows = await db.q('SELECT a.id, u.email, u.name, a.cert, a.exam_id, a.mode, a.status, a.started_at, a.finished_at, a.elapsed_sec, a.score, a.passed, a.revealed FROM attempts a JOIN users u ON u.id = a.user_id ORDER BY a.id DESC');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="attempts.csv"');
  res.send(csv(rows, ['id', 'email', 'name', 'cert', 'exam_id', 'mode', 'status', 'started_at', 'finished_at', 'elapsed_sec', 'score', 'passed', 'revealed']));
}));
r.get('/export/users.csv', wrap(async (req, res) => {
  const rows = await db.q("SELECT u.id, u.email, u.name, u.is_admin, u.is_disabled, u.created_at, u.last_login, u.last_seen, (SELECT COUNT(*) FROM attempts a WHERE a.user_id = u.id AND a.status = 'completed') attempts, (SELECT AVG(score) FROM attempts a WHERE a.user_id = u.id AND a.status = 'completed') avg_score FROM users u ORDER BY u.id");
  rows.forEach(x => { x.avg_score = x.avg_score === null ? '' : Math.round(Number(x.avg_score)); });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="users.csv"');
  res.send(csv(rows, ['id', 'email', 'name', 'is_admin', 'is_disabled', 'created_at', 'last_login', 'last_seen', 'attempts', 'avg_score']));
}));

module.exports = r;
