#!/usr/bin/env node
// Verifies the AZ-305 labs (content/az305/labs/*.json) against the simulation engine.
// For every lab: (a) validateLab returns no errors, (b) no task passes in a fresh environment,
// (c) every task's `cli` runs in order through LabEngine.cli on one env without `err`,
// (d) gradeLab then passes every task.
// Usage: node scripts/test-labs-az305.js [lab-file ...]
const fs = require('fs');
const path = require('path');
const E = require('../public/js/lab/engine');

const dir = path.join(__dirname, '..', 'content', 'az305', 'labs');
const files = process.argv.slice(2).length ? process.argv.slice(2).map(f => path.resolve(f))
  : fs.readdirSync(dir).filter(f => /^lab-\d+\.json$/.test(f)).sort().map(f => path.join(dir, f));

let failures = 0;
const bad = (lab, msg) => { failures++; console.log(`  FAIL ${lab}: ${msg}`); };

for (const file of files) {
  const lab = JSON.parse(fs.readFileSync(file, 'utf8'));
  const id = lab.id || path.basename(file);
  console.log(`${id}: ${lab.title} (${lab.tasks.length} tasks)`);

  // (a) validateLab
  const errs = E.validateLab(lab);
  errs.forEach(e => bad(id, `validateLab: ${e}`));

  // (b) nothing passes in a fresh environment
  const fresh = E.initialEnv(lab);
  E.gradeLab(lab, fresh).forEach(r => { if (r.passed) bad(id, `task ${r.id} already passes in the fresh environment`); });

  // (c) run every task's cli in order on one env
  const env = E.initialEnv(lab);
  let n = 0;
  for (const t of lab.tasks) {
    if (!Array.isArray(t.cli) || !t.cli.length) { bad(id, `task ${t.id} has no cli`); continue; }
    for (const line of t.cli) {
      n++;
      const r = E.cli(env, line);
      if (r.err) bad(id, `task ${t.id}: \`${line}\` -> ${r.err}`);
    }
    // each task should pass right after its own commands (tasks are meant to be done in order)
    const g = E.gradeTask(env, t);
    if (!g.passed) bad(id, `task ${t.id} does not pass right after its cli: ${g.checks.filter(c => !c.passed).map(c => c.label).join('; ')}`);
  }

  // (d) all tasks pass at the end
  const res = E.gradeLab(lab, env);
  res.forEach(r => { if (!r.passed) bad(id, `task ${r.id} fails after all cli: ${r.checks.filter(c => !c.passed).map(c => c.label).join('; ')}`); });
  console.log(`  ${n} commands, ${res.filter(r => r.passed).length}/${res.length} tasks pass after the solution`);
}

console.log(failures ? `\n${failures} failure(s)` : '\nall AZ-305 labs OK');
process.exit(failures ? 1 : 0);
