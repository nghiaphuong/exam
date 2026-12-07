// Exam runner modelled on the Pearson VUE delivery experience: sections, review screen,
// mark for review, case-study split view, "no going back" series, countdown timer.
// Improvement over the real thing: an optional "Show answer" button with full explanation.
(function () {
  const { h, md, api, toast, modal, confirm, fmtDur } = window.UI;

  async function run(root, attemptId) {
    root.innerHTML = '';
    root.append(h('div', { class: 'loading' }, 'Loading exam…'));
    let attempt; let exam; let config;
    try {
      attempt = (await api('GET', `/attempts/${attemptId}`)).attempt;
      if (attempt.status === 'completed') { location.replace(`/result/${attempt.id}`); return; }
      if (attempt.status !== 'in_progress') { root.innerHTML = ''; root.append(h('div', { class: 'page narrow' }, h('h2', {}, 'This attempt was abandoned.'), h('a', { href: '/', 'data-link': '' }, 'Back to home'))); return; }
      [exam, config] = await Promise.all([api('GET', `/exams/${attempt.examId}`).then(r => r.exam), api('GET', '/config')]);
    } catch (e) { root.innerHTML = ''; root.append(h('div', { class: 'page narrow' }, h('p', { class: 'error' }, e.message))); return; }

    const st = attempt.state || {};
    st.responses = st.responses || {}; st.flags = st.flags || {}; st.revealed = st.revealed || {}; st.times = st.times || {}; st.locked = st.locked || {};
    st.sectionsDone = st.sectionsDone || []; st.order = st.order || {}; st.optOrder = st.optOrder || {};
    st.sectionIndex = st.sectionIndex || 0; st.index = st.index || 0; st.zoom = st.zoom || 100;
    const isPractice = attempt.mode === 'practice';
    const canReveal = isPractice || config.allowRevealInExamMode;
    const qById = {};
    exam.sections.forEach(s => s.questions.forEach(q => { qById[q.id] = q; }));
    const sections = exam.sections.map(s => ({ ...s, ids: (st.order[s.id] && st.order[s.id].length === s.questions.length) ? st.order[s.id] : s.questions.map(q => q.id) }));
    const total = sections.reduce((n, s) => n + s.ids.length, 0);
    const globalNo = (si, qi) => sections.slice(0, si).reduce((n, s) => n + s.ids.length, 0) + qi + 1;
    const caseById = Object.fromEntries((exam.caseStudies || []).map(c => [c.id, c]));

    let elapsed = attempt.elapsedSec || 0;
    let lastTick = Date.now();
    let screen = st.started ? (st.screen || 'question') : 'welcome'; // welcome | section-intro | question | review | case-intro
    let reviewFilter = 'all';
    let qStart = Date.now();
    let dirty = false; let saving = false; let finished = false; let timeUpShown = false;
    const limit = attempt.timeLimitSec;

    // ---------- persistence ----------
    function noteTime() {
      const sec = sections[st.sectionIndex];
      if (screen === 'question' && sec) { const id = sec.ids[st.index]; st.times[id] = (st.times[id] || 0) + (Date.now() - qStart) / 1000; }
      qStart = Date.now();
    }
    async function save(force) {
      if (finished || (!dirty && !force) || saving) return;
      saving = true; dirty = false;
      st.screen = screen;
      try { await api('PUT', `/attempts/${attempt.id}`, { state: st, elapsedSec: Math.round(elapsed) }); setSaved(true); } catch (e) { dirty = true; setSaved(false, e.message); }
      saving = false;
    }
    const touch = () => { dirty = true; };
    const saveTimer = setInterval(() => save(), 10000);
    window.addEventListener('beforeunload', onUnload);
    function onUnload() { if (!finished) { noteTime(); try { navigator.sendBeacon && fetch(`/api/attempts/${attempt.id}`, { method: 'PUT', keepalive: true, headers: { 'content-type': 'application/json', 'x-exam': '1' }, body: JSON.stringify({ state: st, elapsedSec: Math.round(elapsed) }) }); } catch (e) { /* ignore */ } } }

    // ---------- timer ----------
    const tick = setInterval(() => {
      const now = Date.now();
      if (st.started && !finished && document.visibilityState !== 'hidden') elapsed += (now - lastTick) / 1000;
      else if (st.started && !finished) elapsed += (now - lastTick) / 1000; // the clock keeps running, like the real exam
      lastTick = now;
      drawTimer();
      if (st.started && !finished && elapsed >= limit) {
        if (!isPractice) { finish(true); } else if (!timeUpShown) { timeUpShown = true; toast('Time is up. Practice mode lets you continue – the overtime is recorded.', 'warn'); }
      }
    }, 1000);

    function cleanup() { clearInterval(tick); clearInterval(saveTimer); window.removeEventListener('beforeunload', onUnload); document.removeEventListener('keydown', keys); }
    window.__examCleanup = () => { noteTime(); save(true); cleanup(); };

    // ---------- layout ----------
    root.innerHTML = '';
    const timerEl = h('span', { class: 'x-timer', 'aria-live': 'off' });
    const counterEl = h('span', { class: 'x-counter' });
    const savedEl = h('span', { class: 'x-saved', title: 'Your answers are saved automatically' });
    const top = h('header', { class: 'x-top' },
      h('div', { class: 'x-title' }, h('strong', {}, `${exam.certCode}: ${exam.certName}`), h('span', { class: 'x-sub' }, `${exam.title} · ${isPractice ? 'Practice mode' : 'Exam simulation'}`)),
      h('div', { class: 'x-top-right' }, savedEl, counterEl, h('span', { class: 'x-clock' }, h('span', { class: 'x-clock-ico', 'aria-hidden': 'true' }, '⏱'), ' Time remaining: ', timerEl)));
    const body = h('main', { class: 'x-body', tabindex: '-1' });
    const bar = h('footer', { class: 'x-bar' });
    const shell = h('div', { class: 'x-shell' }, top, body, bar);
    root.append(shell);
    applyZoom();

    function applyZoom() { body.style.fontSize = `${st.zoom}%`; }
    function setSaved(ok, msg) { savedEl.textContent = ok ? '✓ Saved' : '⚠ Not saved'; savedEl.title = ok ? 'Your answers are saved automatically' : `Saving failed: ${msg || ''} – retrying`; savedEl.className = `x-saved ${ok ? '' : 'bad'}`; }
    function drawTimer() {
      const left = limit - elapsed;
      timerEl.textContent = left >= 0 ? fmtDur(left) : `-${fmtDur(-left)}`;
      timerEl.className = `x-timer ${left < 300 ? 'low' : ''} ${left < 0 ? 'over' : ''}`;
    }
    drawTimer();

    function btn(label, onclick, cls = '', attrs = {}) { return h('button', { type: 'button', class: `x-btn ${cls}`, onclick, ...attrs }, label); }

    // ---------- screens ----------
    function render() {
      body.innerHTML = ''; bar.innerHTML = '';
      const sec = sections[st.sectionIndex];
      counterEl.textContent = screen === 'question' && sec ? `Question ${globalNo(st.sectionIndex, st.index)} of ${total}` : '';
      if (screen === 'welcome') return renderWelcome();
      if (screen === 'section-intro') return renderSectionIntro(sec);
      if (screen === 'review') return renderReview(sec);
      return renderQuestion(sec);
    }

    function renderWelcome() {
      const types = new Set(); exam.sections.forEach(s => s.questions.forEach(q => types.add(q.type)));
      body.append(h('div', { class: 'x-page' },
        h('h1', {}, `Welcome to ${exam.certCode}`),
        h('p', { class: 'lead' }, `${exam.certName} – ${exam.title}`),
        h('div', { class: 'x-facts' },
          fact('Questions', total), fact('Time', `${Math.round(limit / 60)} minutes`), fact('Sections', sections.length), fact('Passing score', `${exam.passingScore} / 1000`), fact('Mode', isPractice ? 'Practice' : 'Exam simulation')),
        h('h3', {}, 'Instructions'),
        h('ul', {},
          h('li', {}, 'The exam is divided into sections. After you finish a section you cannot return to it.'),
          h('li', {}, 'In standard sections you can move between questions, mark questions for review and open the review screen before you finish the section.'),
          sections.some(s => s.kind === 'series') ? h('li', {}, 'Some questions are part of a series that presents the same scenario with different solutions. You cannot go back to a question in a series after you answer it.') : null,
          sections.some(s => s.kind === 'case') ? h('li', {}, 'Case studies show the scenario on the left (use the tabs) and the questions on the right. You can move freely between the questions of a case study until you finish it.') : null,
          h('li', {}, 'Partial credit is given for questions worth more than one point (multiple answers, hot area, drag and drop matches). Sequence questions are all-or-nothing.'),
          h('li', {}, isPractice ? 'The timer keeps running; in practice mode the exam is not ended when time runs out.' : 'The exam ends automatically when the timer reaches zero. Unanswered questions are scored as incorrect – there is no penalty for guessing.'),
          canReveal ? h('li', {}, h('strong', {}, 'Show answer: '), 'the button under each question reveals the correct answer with a detailed explanation. Revealed questions are still scored and are counted in your report.') : null,
          h('li', {}, 'Keyboard: Alt+N next, Alt+P previous, Alt+M mark for review. Use A− / A+ to change the text size.')),
        h('h3', {}, 'Question types in this exam'),
        h('div', { class: 'chips' }, ...[...types].map(t => h('span', { class: 'chip' }, window.QView.TYPE_LABEL[t]))),
        h('p', { class: 'muted small' }, 'Original practice content aligned with the official skills outline. It is not affiliated with Microsoft or Pearson VUE and does not contain actual exam questions.')));
      bar.append(h('div', { class: 'x-bar-left' }, btn('Exit', () => leave(), 'ghost')), h('div', { class: 'x-bar-right' }, btn('Start the exam', () => { st.started = true; lastTick = Date.now(); screen = introNeeded(0) ? 'section-intro' : 'question'; touch(); save(true); render(); }, 'primary')));
    }
    const fact = (k, v) => h('div', { class: 'x-fact' }, h('span', {}, k), h('strong', {}, String(v)));
    const introNeeded = si => sections[si] && (sections[si].kind !== 'standard' || sections.length > 1);

    function renderSectionIntro(sec) {
      const remainingSecs = sections.length - st.sectionIndex;
      const n = sec.ids.length;
      const box = h('div', { class: 'x-page' }, h('h1', {}, sec.title || `Section ${st.sectionIndex + 1}`), h('p', { class: 'lead' }, `Section ${st.sectionIndex + 1} of ${sections.length} · ${n} question${n > 1 ? 's' : ''}`));
      if (sec.kind === 'series') box.append(h('div', { class: 'callout warn' }, h('strong', {}, 'Important: '), 'In this section you will see one or more sets of questions with the same scenario and problem. Each question presents a unique solution that might meet the stated goals. After you answer a question in this section, you will NOT be able to return to it. As a result, these questions will not appear in the review screen.'));
      else if (sec.kind === 'case') {
        const cs = caseById[sec.caseStudy];
        box.append(h('div', { class: 'callout' }, h('p', {}, 'This is a case study. Case studies are not timed separately. You can use as much exam time as you would like to complete each case. However, there may be additional case studies and sections on this exam. You must manage your time to ensure that you are able to complete all questions included on this exam in the time provided.'),
          h('p', {}, 'To answer the questions included in a case study, you will need to reference information that is provided in the case study. Case studies might contain exhibits and other resources that provide more information about the scenario that is described in the case study. Each question is independent of the other questions in this case study.'),
          h('p', {}, 'At the end of this case study, a review screen will appear. This screen allows you to review your answers and to make changes before you move to the next section of the exam. After you begin a new section, you cannot return to this section.')),
          cs ? h('p', {}, h('strong', {}, 'Case: '), cs.title) : null);
      } else box.append(h('p', {}, remainingSecs > 1 ? 'You can review and change your answers in this section until you finish it. After you finish this section you will not be able to return to it.' : 'You can review and change your answers until you end the exam.'));
      body.append(box);
      bar.append(h('div', { class: 'x-bar-left' }), h('div', { class: 'x-bar-right' }, btn(`Begin section`, () => { screen = 'question'; st.index = 0; qStart = Date.now(); touch(); render(); }, 'primary')));
    }

    function renderQuestion(sec) {
      const id = sec.ids[st.index];
      const q = qById[id];
      const locked = sec.kind === 'series' && st.locked[id];
      const qwrap = h('div', { class: 'x-q' });
      const qhead = h('div', { class: 'x-q-head' }, h('span', { class: 'x-q-no' }, `Question ${globalNo(st.sectionIndex, st.index)}`), q.type !== 'goal' && Scoring.maxPoints(q) > 1 ? h('span', { class: 'x-q-pts' }, `${Scoring.maxPoints(q)} points`) : null,
        h('span', { class: 'x-q-sec' }, sec.title || ''));
      qwrap.append(qhead);
      // series stems already contain the standard 'part of a series' note
      const view = window.QView.render(q, { response: st.responses[id], optOrder: st.optOrder[id], readonly: locked, onChange: r => { st.responses[id] = r; touch(); } });
      qwrap.append(view);
      const revealArea = h('div', { class: 'x-reveal-area' });
      if (st.revealed[id]) revealArea.append(window.QView.explanation(q, { response: st.responses[id], optOrder: st.optOrder[id], examId: exam.id }));
      qwrap.append(revealArea);

      if (sec.kind === 'case') {
        const cs = caseById[sec.caseStudy];
        const tabs = h('div', { class: 'cs-tabs', role: 'tablist' });
        const pane = h('div', { class: 'cs-pane md', role: 'tabpanel', tabindex: 0 });
        st.caseTab = st.caseTab || {};
        const cur = st.caseTab[cs.id] || 0;
        cs.tabs.forEach((t, i) => tabs.append(h('button', { type: 'button', role: 'tab', class: `cs-tab ${i === cur ? 'on' : ''}`, 'aria-selected': i === cur ? 'true' : 'false', onclick: () => { st.caseTab[cs.id] = i; render(); } }, t.title)));
        pane.innerHTML = md(cs.tabs[cur].body);
        body.append(h('div', { class: 'x-split' }, h('section', { class: 'x-case' }, h('div', { class: 'cs-title' }, `Case study: ${cs.title}`), tabs, pane), h('section', { class: 'x-qcol' }, qwrap)));
      } else body.append(h('div', { class: 'x-single' }, qwrap));

      // bottom bar
      const left = h('div', { class: 'x-bar-left' });
      const mid = h('div', { class: 'x-bar-mid' });
      const right = h('div', { class: 'x-bar-right' });
      left.append(btn('A−', () => { st.zoom = Math.max(80, st.zoom - 10); applyZoom(); touch(); }, 'ghost small', { title: 'Smaller text' }), btn('A+', () => { st.zoom = Math.min(160, st.zoom + 10); applyZoom(); touch(); }, 'ghost small', { title: 'Larger text' }));
      if (sec.kind !== 'series') {
        const flag = h('input', { type: 'checkbox', id: 'flag', checked: !!st.flags[id] });
        flag.addEventListener('change', () => { st.flags[id] = flag.checked; touch(); });
        left.append(h('label', { class: 'x-flag', for: 'flag' }, flag, ' Mark for review'));
      }
      if (canReveal) {
        mid.append(btn(st.revealed[id] ? 'Hide answer' : '💡 Show answer', () => {
          if (revealArea.childElementCount) { revealArea.innerHTML = ''; render(); return; }
          st.revealed[id] = true; touch();
          revealArea.innerHTML = '';
          revealArea.append(window.QView.explanation(q, { response: st.responses[id], optOrder: st.optOrder[id], examId: exam.id }));
          revealArea.scrollIntoView({ behavior: 'smooth', block: 'start' });
          const b = mid.querySelector('button'); if (b) b.textContent = 'Hide answer';
        }, 'reveal', { title: 'Show the correct answer and explanation' }));
      }
      const last = st.index === sec.ids.length - 1;
      if (sec.kind !== 'series' && st.index > 0) right.append(btn('← Previous', () => go(st.index - 1), '', { accesskey: 'p' }));
      if (sec.kind === 'series') {
        right.append(btn(last ? 'Finish section →' : 'Next →', async () => {
          if (!st.locked[id]) {
            if (!Scoring.isAnswered(q, st.responses[id]) && !(await confirm('Unanswered question', 'You have not answered this question. You will not be able to return to it. Continue?', 'Continue'))) return;
            st.locked[id] = true; touch();
          }
          if (last) endSection(); else go(st.index + 1);
        }, 'primary', { accesskey: 'n' }));
      } else {
        right.append(btn('Review', () => { noteTime(); screen = 'review'; touch(); render(); }, '', { title: 'Open the review screen for this section' }));
        right.append(last ? btn('Review →', () => { noteTime(); screen = 'review'; touch(); render(); }, 'primary', { accesskey: 'n' }) : btn('Next →', () => go(st.index + 1), 'primary', { accesskey: 'n' }));
      }
      bar.append(left, mid, right);
      body.focus({ preventScroll: true });
      body.scrollTop = 0;
    }

    function go(i) { noteTime(); st.index = i; touch(); render(); save(); }

    function status(id) {
      const q = qById[id];
      return { answered: Scoring.isAnswered(q, st.responses[id]), flagged: !!st.flags[id], revealed: !!st.revealed[id] };
    }

    function renderReview(sec) {
      const ids = sec.ids;
      const stats = ids.map(status);
      const nInc = stats.filter(s => !s.answered).length; const nFlag = stats.filter(s => s.flagged).length;
      const lastSec = st.sectionIndex === sections.length - 1;
      const list = h('div', { class: 'x-review-grid' });
      ids.forEach((id, i) => {
        const s = stats[i];
        if (reviewFilter === 'incomplete' && s.answered) return;
        if (reviewFilter === 'marked' && !s.flagged) return;
        const q = qById[id];
        const preview = q.stem.replace(/```[\s\S]*?```/g, ' [code] ').replace(/[#*`>|_]/g, '').replace(/\[\[\w+\]\]/g, '___').replace(/\s+/g, ' ').trim().slice(0, 120);
        list.append(h('button', { type: 'button', class: `x-rv ${s.answered ? 'done' : 'inc'} ${s.flagged ? 'flag' : ''}`, onclick: () => { screen = 'question'; st.index = i; qStart = Date.now(); touch(); render(); } },
          h('span', { class: 'x-rv-no' }, `Question ${globalNo(st.sectionIndex, i)}`),
          h('span', { class: 'x-rv-state' }, s.answered ? 'Answered' : 'Incomplete'),
          s.flagged ? h('span', { class: 'x-rv-flag', title: 'Marked for review' }, '⚑') : null,
          s.revealed ? h('span', { class: 'x-rv-rev', title: 'Answer was revealed' }, '💡') : null,
          h('span', { class: 'x-rv-text' }, preview)));
      });
      const filt = (k, label) => h('button', { type: 'button', class: `seg ${reviewFilter === k ? 'on' : ''}`, onclick: () => { reviewFilter = k; render(); } }, label);
      body.append(h('div', { class: 'x-page wide' },
        h('h1', {}, 'Review screen'),
        h('p', {}, `${sec.title || `Section ${st.sectionIndex + 1}`} – ${ids.length} questions · ${ids.length - nInc} answered · ${nInc} incomplete · ${nFlag} marked for review`),
        h('p', { class: 'muted' }, lastSec ? 'Select a question to return to it. When you are ready, end the exam to see your score report.' : 'Select a question to return to it. After you finish this section you will not be able to return to it.'),
        h('div', { class: 'segs' }, filt('all', `Review all (${ids.length})`), filt('incomplete', `Review incomplete (${nInc})`), filt('marked', `Review marked (${nFlag})`)),
        list));
      bar.append(h('div', { class: 'x-bar-left' }), h('div', { class: 'x-bar-right' },
        btn('Return to question', () => { screen = 'question'; qStart = Date.now(); render(); }),
        btn(lastSec ? 'End exam' : 'Finish section →', () => endSection(), 'primary')));
    }

    async function endSection() {
      noteTime();
      const sec = sections[st.sectionIndex];
      const lastSec = st.sectionIndex === sections.length - 1;
      const inc = sec.ids.filter(id => !Scoring.isAnswered(qById[id], st.responses[id])).length;
      if (sec.kind !== 'series') {
        const msg = lastSec
          ? `${inc ? `You have ${inc} incomplete question${inc > 1 ? 's' : ''} in this section. ` : ''}After you end the exam you will not be able to change your answers. End the exam now?`
          : `${inc ? `You have ${inc} incomplete question${inc > 1 ? 's' : ''}. ` : ''}After you finish this section you will NOT be able to return to it. Continue?`;
        if (!(await confirm(lastSec ? 'End exam' : 'Finish section', msg, lastSec ? 'End exam' : 'Finish section', lastSec))) return;
      }
      if (!st.sectionsDone.includes(sec.id)) st.sectionsDone.push(sec.id);
      if (lastSec) return finish(false);
      st.sectionIndex++; st.index = 0; reviewFilter = 'all';
      screen = introNeeded(st.sectionIndex) ? 'section-intro' : 'question';
      touch(); save(true); render();
    }

    async function finish(timedOut) {
      if (finished) return;
      finished = true; noteTime(); cleanup();
      body.innerHTML = ''; bar.innerHTML = '';
      body.append(h('div', { class: 'x-page' }, h('h1', {}, timedOut ? 'Time is up' : 'Ending the exam…'), h('p', {}, 'Calculating your score…')));
      try {
        await api('POST', `/attempts/${attempt.id}/finish`, { state: st, elapsedSec: Math.round(elapsed), timedOut });
        window.__examCleanup = null;
        window.App.navigate(`/result/${attempt.id}`, true);
      } catch (e) {
        finished = false;
        body.innerHTML = '';
        body.append(h('div', { class: 'x-page' }, h('p', { class: 'error' }, `Could not submit: ${e.message}`), btn('Try again', () => finish(timedOut), 'primary')));
      }
    }

    async function leave() {
      const ok = await confirm('Leave the exam', 'Your answers and remaining time are saved. You can resume this attempt later from the certification page. The clock is paused while you are away.', 'Leave');
      if (!ok) return;
      noteTime(); await save(true); cleanup(); window.__examCleanup = null;
      window.App.navigate(`/cert/${exam.cert}`);
    }

    function keys(e) {
      if (!e.altKey || screen !== 'question') return;
      const k = e.key.toLowerCase();
      const sec = sections[st.sectionIndex];
      if (k === 'n') { e.preventDefault(); const b = [...bar.querySelectorAll('button')].pop(); if (b) b.click(); }
      if (k === 'p' && sec.kind !== 'series' && st.index > 0) { e.preventDefault(); go(st.index - 1); }
      if (k === 'm' && sec.kind !== 'series') { e.preventDefault(); const f = document.getElementById('flag'); if (f) { f.checked = !f.checked; f.dispatchEvent(new Event('change')); } }
    }
    document.addEventListener('keydown', keys);

    // "Exit" in the top bar (always available)
    top.querySelector('.x-top-right').append(btn('Save & exit', () => leave(), 'ghost small light'));
    render();
  }

  window.ExamRunner = { run };
})();
