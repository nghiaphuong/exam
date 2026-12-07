#!/usr/bin/env node
// End-to-end test of every lab under content/*/labs/*.json (run: node scripts/test-labs-content.js [certId ...]).
// For each lab:
//   (a) LabEngine.validateLab returns no errors;
//   (b) no task passes in the fresh initialEnv;
//   (c) every task's `cli` commands, run in order through LabEngine.cli on ONE environment, return no `err`;
//   (d) gradeLab passes every task at the end.
// Also checks that each task passes right after its own commands (so tasks are solvable in order).
const fs = require('fs');
const path = require('path');
const E = require('../public/js/lab/engine');

const ROOT = path.join(__dirname, '..', 'content');
const filter = process.argv.slice(2);
let failures = 0;
let labsTested = 0;

function fail(file, msg) { failures++; console.log(`FAIL ${file}: ${msg}`); }

for (const cert of fs.readdirSync(ROOT, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name)) {
  if (filter.length && !filter.includes(cert)) continue;
  const dir = path.join(ROOT, cert, 'labs');
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.json')).sort()) {
    const file = `${cert}/labs/${f}`;
    let lab;
    try { lab = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { fail(file, `invalid JSON: ${e.message}`); continue; }
    labsTested++;
    const before = failures;

    // (a) validateLab
    const errs = E.validateLab(lab);
    errs.forEach(e => fail(file, `validateLab: ${e}`));

    // (b) nothing passes in the fresh environment
    const fresh = E.initialEnv(lab);
    E.gradeLab(lab, fresh).forEach(r => { if (r.passed) fail(file, `(b) task ${r.id} already passes in the initial state`); });

    // (c) run all cli commands in order on one environment
    const env = E.initialEnv(lab);
    for (const t of lab.tasks || []) {
      if (!Array.isArray(t.cli) || !t.cli.length) { fail(file, `(c) task ${t.id} has no cli commands`); continue; }
      for (const line of t.cli) {
        let r;
        try { r = E.cli(env, line); } catch (e) { r = { err: `threw ${e.message}` }; }
        if (r.err) fail(file, `(c) task ${t.id}: ${line}\n      -> ${r.err.split('\n')[0]}`);
      }
      const g = E.gradeTask(env, t);
      if (!g.passed) fail(file, `(c) task ${t.id} does not pass right after its own cli: ${g.checks.filter(c => !c.passed).map(c => c.label).join('; ')}`);
    }

    // (d) everything passes at the end
    E.gradeLab(lab, env).forEach(r => { if (!r.passed) fail(file, `(d) task ${r.id} fails at the end: ${r.checks.filter(c => !c.passed).map(c => c.label).join('; ')}`); });

    const nChecks = (lab.tasks || []).reduce((n, t) => n + (t.checks || []).length, 0);
    const nCmds = (lab.tasks || []).reduce((n, t) => n + (t.cli || []).length, 0);
    console.log(`${failures === before ? 'ok  ' : 'FAIL'} ${file}: ${(lab.tasks || []).length} tasks, ${nChecks} checks, ${nCmds} cli commands`);
  }
}
console.log(`\n${labsTested} lab(s) tested, ${failures} failure(s)`);
process.exit(failures ? 1 : 0);
