// Scoring tests: every question type, partial credit, and a full exam where the key scores 1000.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const S = require('../public/js/scoring');

const single = { type: 'single', answer: ['b'] };
assert.deepStrictEqual(S.scoreQuestion(single, ['b']), { points: 1, max: 1, correct: true });
assert.strictEqual(S.scoreQuestion(single, ['a']).points, 0);
const multi = { type: 'multi', answer: ['a', 'c'] };
assert.strictEqual(S.scoreQuestion(multi, ['a', 'd']).points, 1);
assert.strictEqual(S.scoreQuestion(multi, ['a', 'c', 'd']).points, 2); // only first `select` count
const yn = { type: 'yesno', statements: [{ answer: true }, { answer: false }, { answer: true }] };
assert.strictEqual(S.scoreQuestion(yn, [true, true, true]).points, 2);
assert.strictEqual(S.isAnswered(yn, [true, null, true]), false);
const dd = { type: 'dropdown', blanks: [{ id: '1', answer: 'X' }, { id: '2', answer: 'Y' }] };
assert.strictEqual(S.scoreQuestion(dd, { 1: 'X', 2: 'Z' }).points, 1);
const ord = { type: 'order', answer: ['a', 'b', 'c'] };
assert.strictEqual(S.scoreQuestion(ord, ['a', 'b', 'c']).points, 1);
assert.strictEqual(S.scoreQuestion(ord, ['a', 'c', 'b']).points, 0);
assert.strictEqual(S.scoreQuestion(ord, ['a', 'b']).points, 0);
const match = { type: 'match', targets: [{ id: 't1' }, { id: 't2' }], answer: { t1: 'v1', t2: 'v2' } };
assert.strictEqual(S.scoreQuestion(match, { t1: 'v1', t2: 'v1' }).points, 1);
const goal = { type: 'goal', answer: false };
assert.strictEqual(S.scoreQuestion(goal, false).points, 1);
assert.strictEqual(S.isAnswered(goal, undefined), false);

// Every real exam: the answer key scores 1000, an empty attempt scores 0.
const key = q => (q.type === 'yesno' ? q.statements.map(s => s.answer) : q.type === 'dropdown' ? Object.fromEntries(q.blanks.map(b => [b.id, b.answer])) : q.answer);
const root = path.join(__dirname, '..', 'content');
let n = 0;
for (const cert of fs.readdirSync(root).filter(d => fs.existsSync(path.join(root, d, 'cert.json')))) {
  const c = JSON.parse(fs.readFileSync(path.join(root, cert, 'cert.json'), 'utf8'));
  const dir = path.join(root, cert, 'exams');
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.json'))) {
    const ex = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const resp = {}; S.allQuestions(ex).forEach(q => { resp[q.id] = key(q); });
    const full = S.scoreExam(ex, c, resp, c.passingScore);
    assert.strictEqual(full.score, 1000, `${ex.id}: key should score 1000, got ${full.score}`);
    assert.ok(full.passed);
    assert.strictEqual(S.scoreExam(ex, c, {}, c.passingScore).score, 0);
    n++;
  }
}
console.log(`scoring tests passed (${n} exams verified)`);
