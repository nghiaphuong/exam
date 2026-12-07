// Loads every certification module from content/<certId>/ at startup.
// A module = cert.json + exams/*.json (+ labs/*.json). Admin overrides come from settings.
const fs = require('fs');
const path = require('path');
const db = require('./db');

const ROOT = path.join(__dirname, '..', 'content');
let certs = new Map();
let exams = new Map();
let labs = new Map();
let questionIndex = new Map(); // question id -> { examId, q }

function readJson(f) { return JSON.parse(fs.readFileSync(f, 'utf8')); }

function load() {
  const c = new Map(); const e = new Map(); const l = new Map(); const qi = new Map();
  if (!fs.existsSync(ROOT)) return;
  for (const d of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const dir = path.join(ROOT, d.name);
    const cf = path.join(dir, 'cert.json');
    if (!fs.existsSync(cf)) continue;
    try {
      const cert = readJson(cf);
      cert.examIds = []; cert.labIds = [];
      for (const [sub, map, ids] of [['exams', e, cert.examIds], ['labs', l, cert.labIds]]) {
        const sd = path.join(dir, sub);
        if (!fs.existsSync(sd)) continue;
        for (const f of fs.readdirSync(sd).filter(x => x.endsWith('.json')).sort()) {
          try {
            const item = readJson(path.join(sd, f));
            item.cert = cert.id;
            map.set(item.id, item);
            ids.push(item.id);
            if (sub === 'exams') item.sections.forEach(s => s.questions.forEach(q => qi.set(q.id, { examId: item.id, q })));
          } catch (err) { console.error(`content: cannot load ${sub}/${f} of ${d.name}:`, err.message); }
        }
      }
      c.set(cert.id, cert);
    } catch (err) { console.error(`content: cannot load ${d.name}:`, err.message); }
  }
  certs = c; exams = e; labs = l; questionIndex = qi;
  console.log(`content: ${c.size} certifications, ${e.size} exams, ${qi.size} questions, ${l.size} labs`);
}

// ---- effective values with admin overrides ---------------------------------------------------
function certView(cert) {
  const o = (db.getSettings().certOverrides || {})[cert.id] || {};
  return {
    ...cert,
    enabled: o.enabled !== false,
    durationMin: Number(o.durationMin) || cert.durationMin,
    passingScore: Number(o.passingScore) || cert.passingScore,
  };
}
function examEnabled(ex) {
  const o = (db.getSettings().examOverrides || {})[ex.id] || {};
  return o.enabled !== false && getCert(ex.cert).enabled;
}
function examDuration(ex) {
  const o = (db.getSettings().examOverrides || {})[ex.id] || {};
  return Number(o.durationMin) || ex.durationMin || getCert(ex.cert).durationMin;
}
function labEnabled(lab) {
  const o = (db.getSettings().labOverrides || {})[lab.id] || {};
  return o.enabled !== false && getCert(lab.cert).enabled;
}

const getCert = id => (certs.has(id) ? certView(certs.get(id)) : null);
const getExam = id => exams.get(id) || null;
const getLab = id => labs.get(id) || null;
const getQuestion = id => questionIndex.get(id) || null;
const countQuestions = ex => ex.sections.reduce((n, s) => n + s.questions.length, 0);

function catalog({ includeDisabled = false } = {}) {
  return [...certs.values()].map(certView).filter(c => includeDisabled || c.enabled)
    .sort((a, b) => (a.order || 99) - (b.order || 99) || a.code.localeCompare(b.code))
    .map(c => ({
      id: c.id, code: c.code, name: c.name, track: c.track, description: c.description, enabled: c.enabled,
      durationMin: c.durationMin, passingScore: c.passingScore, outlineDate: c.outlineDate, domains: c.domains,
      exams: c.examIds.map(getExam).filter(x => includeDisabled || examEnabled(x)).map(x => ({
        id: x.id, title: x.title, questions: countQuestions(x), durationMin: examDuration(x), enabled: examEnabled(x),
        caseStudies: (x.caseStudies || []).length, sections: x.sections.length,
      })),
      labs: c.labIds.map(getLab).filter(x => includeDisabled || labEnabled(x)).map(x => ({
        id: x.id, title: x.title, durationMin: x.durationMin || 45, tasks: x.tasks.length, enabled: labEnabled(x), level: x.level || '',
      })),
    }));
}

module.exports = { load, catalog, getCert, getExam, getLab, getQuestion, examEnabled, examDuration, labEnabled, countQuestions, allCertIds: () => [...certs.keys()], allExams: () => [...exams.values()], allLabs: () => [...labs.values()] };
