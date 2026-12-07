// Shared scoring (browser + Node). A response is stored per question id:
// single/multi: ["A","C"]   yesno: [true,false,null]   dropdown: {"1":"SUM"}
// order: ["c","a","e"]      match: {"t1":"v2"}         goal: true|false
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Scoring = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  function maxPoints(q) {
    switch (q.type) {
      case 'multi': return q.answer.length;
      case 'yesno': return q.statements.length;
      case 'dropdown': return q.blanks.length;
      case 'match': return q.targets.length;
      default: return 1;
    }
  }

  function isAnswered(q, r) {
    if (r === undefined || r === null) return false;
    switch (q.type) {
      case 'single': return Array.isArray(r) && r.length === 1;
      case 'multi': return Array.isArray(r) && r.length > 0;
      case 'yesno': return Array.isArray(r) && r.length === q.statements.length && r.every(v => typeof v === 'boolean');
      case 'dropdown': return q.blanks.every(b => r[b.id]);
      case 'order': return Array.isArray(r) && r.length > 0;
      case 'match': return q.targets.every(t => r[t.id]);
      case 'goal': return typeof r === 'boolean';
      default: return false;
    }
  }

  function scoreQuestion(q, r) {
    const max = maxPoints(q);
    let pts = 0;
    if (r !== undefined && r !== null) {
      switch (q.type) {
        case 'single': pts = Array.isArray(r) && r.length === 1 && r[0] === q.answer[0] ? 1 : 0; break;
        case 'multi': {
          if (!Array.isArray(r)) break;
          const sel = r.slice(0, q.answer.length); // never more than "select" counts
          pts = sel.filter(x => q.answer.includes(x)).length;
          break;
        }
        case 'yesno': if (Array.isArray(r)) pts = q.statements.filter((s, i) => r[i] === s.answer).length; break;
        case 'dropdown': pts = q.blanks.filter(b => r[b.id] === b.answer).length; break;
        case 'order': pts = Array.isArray(r) && r.length === q.answer.length && r.every((x, i) => x === q.answer[i]) ? 1 : 0; break;
        case 'match': pts = q.targets.filter(t => r[t.id] === q.answer[t.id]).length; break;
        case 'goal': pts = r === q.answer ? 1 : 0; break;
      }
    }
    return { points: pts, max, correct: pts === max };
  }

  function allQuestions(exam) {
    const out = [];
    exam.sections.forEach(s => s.questions.forEach(q => out.push(q)));
    return out;
  }

  // Returns the full result of an attempt.
  function scoreExam(exam, cert, responses, passingScore) {
    const domains = {};
    (cert.domains || []).forEach(d => { domains[d.key] = { key: d.key, name: d.name, weight: d.weight, points: 0, max: 0, correct: 0, count: 0 }; });
    let points = 0; let max = 0; let correct = 0; let answered = 0;
    const items = [];
    allQuestions(exam).forEach(q => {
      const r = responses ? responses[q.id] : undefined;
      const s = scoreQuestion(q, r);
      points += s.points; max += s.max;
      if (s.correct) correct++;
      if (isAnswered(q, r)) answered++;
      const d = domains[q.domain] || (domains[q.domain] = { key: q.domain, name: q.domain, points: 0, max: 0, correct: 0, count: 0 });
      d.points += s.points; d.max += s.max; d.count++; if (s.correct) d.correct++;
      items.push({ id: q.id, domain: q.domain, points: s.points, max: s.max, correct: s.correct, answered: isAnswered(q, r) });
    });
    const fraction = max ? points / max : 0;
    const score = Math.round(fraction * 1000);
    const pass = passingScore || cert.passingScore || 700;
    return {
      score, passingScore: pass, passed: score >= pass, points, max, correct, answered, total: items.length,
      domains: Object.values(domains).map(d => ({ ...d, pct: d.max ? Math.round((d.points / d.max) * 100) : 0 })),
      items,
    };
  }

  return { maxPoints, isAnswered, scoreQuestion, scoreExam, allQuestions };
});
