#!/usr/bin/env node
// Validates every file under content/ against content/SPEC.md (and LABS.md for labs).
// Usage: node scripts/check-content.js [certId|path-to-file ...]
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'content');
const errors = [];
const warns = [];
const err = (f, m) => errors.push(`${f}: ${m}`);
const warn = (f, m) => warns.push(`${f}: ${m}`);
const allIds = new Map();

const TYPES = ['single', 'multi', 'yesno', 'dropdown', 'order', 'match', 'goal'];
const isStr = v => typeof v === 'string' && v.trim().length > 0;

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { err(file, 'invalid JSON: ' + e.message); return null; }
}

function checkQuestion(file, q, ctx) {
  const where = `${file} ${q && q.id ? q.id : '(no id)'}`;
  if (!q || typeof q !== 'object') return err(file, 'question is not an object');
  if (!isStr(q.id)) err(where, 'missing id');
  else if (allIds.has(q.id)) err(where, `duplicate id (also in ${allIds.get(q.id)})`);
  else allIds.set(q.id, file);
  if (!TYPES.includes(q.type)) return err(where, `bad type "${q.type}"`);
  if (!ctx.domains.has(q.domain)) err(where, `unknown domain "${q.domain}"`);
  if (!isStr(q.stem)) err(where, 'missing stem');
  if (!isStr(q.explanation) || q.explanation.length < 80) err(where, 'explanation missing or too short');
  if (!Array.isArray(q.refs) || !q.refs.length) err(where, 'refs missing');
  else q.refs.forEach(r => { if (!r || !isStr(r.url) || !/^https:\/\/learn\.microsoft\.com\//.test(r.url)) warn(where, `ref not on learn.microsoft.com: ${r && r.url}`); });
  if (ctx.kind === 'series' && q.type !== 'goal') err(where, 'series sections may only contain goal questions');
  if (ctx.kind !== 'series' && q.type === 'goal') err(where, 'goal questions must be inside a series section');

  const optIds = Array.isArray(q.options) ? q.options.map(o => o && o.id) : [];
  switch (q.type) {
    case 'single':
    case 'multi': {
      if (!Array.isArray(q.options) || q.options.length < 2) { err(where, 'needs >= 2 options'); break; }
      if (new Set(optIds).size !== optIds.length) err(where, 'duplicate option ids');
      q.options.forEach(o => { if (!o || !isStr(o.id) || !isStr(o.text)) err(where, 'option needs id and text'); });
      if (!Array.isArray(q.answer) || !q.answer.length) { err(where, 'answer must be a non-empty array'); break; }
      q.answer.forEach(a => { if (!optIds.includes(a)) err(where, `answer "${a}" not an option`); });
      if (q.type === 'single' && q.answer.length !== 1) err(where, 'single needs exactly one answer');
      if (q.type === 'multi') {
        if (!Number.isInteger(q.select) || q.select < 2) err(where, 'multi needs select >= 2');
        else if (q.select !== q.answer.length) err(where, `select (${q.select}) != answer count (${q.answer.length})`);
        if (q.options.length <= q.answer.length) err(where, 'multi needs more options than answers');
      }
      if (!q.optionNotes || typeof q.optionNotes !== 'object') warn(where, 'optionNotes missing');
      else optIds.forEach(id => { if (!isStr(q.optionNotes[id])) warn(where, `optionNotes missing for ${id}`); });
      break;
    }
    case 'yesno':
      if (!Array.isArray(q.statements) || q.statements.length < 2) { err(where, 'needs >= 2 statements'); break; }
      q.statements.forEach(s => { if (!s || !isStr(s.text) || typeof s.answer !== 'boolean') err(where, 'statement needs text and boolean answer'); });
      break;
    case 'dropdown': {
      if (!Array.isArray(q.blanks) || !q.blanks.length) { err(where, 'needs blanks'); break; }
      const ph = [...q.stem.matchAll(/\[\[(\w+)\]\]/g)].map(m => m[1]);
      q.blanks.forEach(b => {
        if (!b || !isStr(b.id)) return err(where, 'blank needs id');
        if (!ph.includes(b.id)) err(where, `placeholder [[${b.id}]] not in stem`);
        if (!Array.isArray(b.options) || b.options.length < 2) err(where, `blank ${b.id} needs >= 2 options`);
        else if (!b.options.includes(b.answer)) err(where, `blank ${b.id} answer not among options`);
        else if (new Set(b.options).size !== b.options.length) err(where, `blank ${b.id} has duplicate options`);
      });
      ph.forEach(p => { if (!q.blanks.some(b => b.id === p)) err(where, `placeholder [[${p}]] has no blank`); });
      break;
    }
    case 'order': {
      if (!Array.isArray(q.items) || q.items.length < 3) { err(where, 'needs >= 3 items'); break; }
      const ids = q.items.map(i => i && i.id);
      if (new Set(ids).size !== ids.length) err(where, 'duplicate item ids');
      if (!Array.isArray(q.answer) || q.answer.length < 2) { err(where, 'answer must list >= 2 item ids'); break; }
      q.answer.forEach(a => { if (!ids.includes(a)) err(where, `answer "${a}" not an item`); });
      if (new Set(q.answer).size !== q.answer.length) err(where, 'answer repeats an item');
      if (q.pick !== q.answer.length) err(where, `pick (${q.pick}) != answer length (${q.answer.length})`);
      break;
    }
    case 'match': {
      if (!Array.isArray(q.choices) || q.choices.length < 2) { err(where, 'needs >= 2 choices'); break; }
      if (!Array.isArray(q.targets) || !q.targets.length) { err(where, 'needs targets'); break; }
      const cids = q.choices.map(c => c && c.id);
      if (!q.answer || typeof q.answer !== 'object') { err(where, 'answer must be an object'); break; }
      q.targets.forEach(t => {
        if (!t || !isStr(t.id) || !isStr(t.text)) return err(where, 'target needs id and text');
        if (!cids.includes(q.answer[t.id])) err(where, `target ${t.id} answer not a choice`);
      });
      if (!q.reuse) {
        const used = Object.values(q.answer);
        if (new Set(used).size !== used.length) err(where, 'reuse is false but a choice is used twice');
      }
      break;
    }
    case 'goal':
      if (!isStr(q.series)) err(where, 'goal needs series');
      if (!isStr(q.solution)) err(where, 'goal needs solution');
      if (typeof q.answer !== 'boolean') err(where, 'goal answer must be boolean');
      break;
  }
}

function checkExam(file, ex, cert) {
  if (!ex) return;
  const base = path.basename(file, '.json');
  if (ex.id !== `${cert.id}-${base}`) err(file, `id must be "${cert.id}-${base}"`);
  if (ex.cert !== cert.id) err(file, 'cert mismatch');
  if (!isStr(ex.title)) err(file, 'missing title');
  const cs = new Map((ex.caseStudies || []).map(c => [c.id, c]));
  (ex.caseStudies || []).forEach(c => {
    if (!isStr(c.id) || !isStr(c.title) || !Array.isArray(c.tabs) || !c.tabs.length) err(file, `case study ${c.id} incomplete`);
    else c.tabs.forEach(t => { if (!isStr(t.title) || !isStr(t.body)) err(file, `case study ${c.id} tab incomplete`); });
  });
  if (!Array.isArray(ex.sections) || !ex.sections.length) return err(file, 'no sections');
  const domains = new Set(cert.domains.map(d => d.key));
  let n = 0;
  const perDomain = {};
  ex.sections.forEach(s => {
    if (!['standard', 'series', 'case'].includes(s.kind)) err(file, `section ${s.id} bad kind`);
    if (s.kind === 'case' && !cs.has(s.caseStudy)) err(file, `section ${s.id} unknown caseStudy`);
    if (!Array.isArray(s.questions) || !s.questions.length) return err(file, `section ${s.id} has no questions`);
    s.questions.forEach(q => { n++; perDomain[q.domain] = (perDomain[q.domain] || 0) + 1; checkQuestion(file, q, { domains, kind: s.kind }); });
    if (s.kind === 'series') {
      const groups = {};
      s.questions.forEach(q => { (groups[q.series] = groups[q.series] || []).push(q); });
      Object.entries(groups).forEach(([g, qs]) => {
        if (qs.length < 2) warn(file, `series ${g} has only ${qs.length} question`);
        if (new Set(qs.map(q => q.stem)).size !== 1) err(file, `series ${g} questions must share the same stem`);
      });
    }
  });
  if (n < 20) warn(file, `only ${n} questions`);
  return { n, perDomain };
}

function checkLab(file, lab, cert) {
  if (!lab) return;
  const base = path.basename(file, '.json');
  if (lab.id !== `${cert.id}-${base}`) err(file, `id must be "${cert.id}-${base}"`);
  // field names follow content/LABS.md and public/js/lab/portal.js (description, task text); scenario/body accepted as legacy aliases
  if (!isStr(lab.title) || !(isStr(lab.description) || isStr(lab.scenario))) err(file, 'title/description missing');
  if (!Array.isArray(lab.tasks) || !lab.tasks.length) return err(file, 'no tasks');
  lab.tasks.forEach(t => {
    if (!isStr(t.id) || !isStr(t.title) || !(isStr(t.text) || isStr(t.body))) err(file, `task ${t.id} incomplete (id, title, text)`);
    if (!Array.isArray(t.checks) || !t.checks.length) err(file, `task ${t.id} has no checks`);
    if (!isStr(t.solution)) err(file, `task ${t.id} needs a solution`);
  });
  try {
    const sim = require('../public/js/lab/engine.js');
    const errs = sim.validateLab(lab);
    errs.forEach(e => err(file, e));
  } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') err(file, 'lab engine: ' + e.message); }
}

const filter = process.argv.slice(2);
const certs = fs.readdirSync(ROOT, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name);
let totalQ = 0;
for (const id of certs) {
  const dir = path.join(ROOT, id);
  const cfile = path.join(dir, 'cert.json');
  if (!fs.existsSync(cfile)) { warn(dir, 'no cert.json, skipped'); continue; }
  const cert = readJson(cfile);
  if (!cert) continue;
  if (cert.id !== id) err(cfile, 'id must equal folder name');
  ['code', 'name', 'durationMin', 'passingScore', 'domains'].forEach(k => { if (cert[k] === undefined) err(cfile, `missing ${k}`); });
  if (!Array.isArray(cert.domains)) continue;
  for (const sub of ['exams', 'labs']) {
    const d = path.join(dir, sub);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d).filter(f => f.endsWith('.json')).sort()) {
      const file = path.join(d, f);
      if (filter.length && !filter.some(x => x === id || path.resolve(x) === file)) continue;
      const data = readJson(file);
      if (sub === 'exams') {
        const r = checkExam(file, data, cert);
        if (r) {
          totalQ += r.n;
          console.log(`${cert.code} ${f}: ${r.n} questions  ` + cert.domains.map(dm => `${dm.key}=${r.perDomain[dm.key] || 0}`).join(' '));
        }
      } else checkLab(file, data, cert);
    }
  }
}
warns.forEach(w => console.log('WARN ' + w));
errors.forEach(e => console.log('ERROR ' + e));
console.log(`\n${totalQ} questions, ${errors.length} errors, ${warns.length} warnings`);
process.exit(errors.length ? 1 : 0);
