// SPA shell: router, header, and the regular pages (home, auth, certification, result, answer key,
// dashboard, account). The exam runner, lab portal and admin live in their own files.
(function () {
  const { h, md, api, toast, modal, confirm, fmtDur, fmtMin, fmtDate, fmtDay, ago, barChart, meter } = window.UI;
  const root = document.getElementById('app');
  const S = { user: null, config: {}, catalog: null };

  // ---------- helpers ----------
  const link = (href, text, cls) => h('a', { href, 'data-link': '', class: cls }, text);
  const page = (...kids) => h('div', { class: 'page' }, ...kids);
  const scoreClass = (s, pass = 700) => (s >= pass ? 'ok' : 'bad');
  function correctResponse(q) {
    switch (q.type) {
      case 'yesno': return q.statements.map(s => s.answer);
      case 'dropdown': return Object.fromEntries(q.blanks.map(b => [b.id, b.answer]));
      default: return q.answer;
    }
  }
  async function loadCatalog(force) { if (!S.catalog || force) S.catalog = (await api('GET', '/catalog')).certs; return S.catalog; }
  function needLogin() { navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`, true); }

  // ---------- router ----------
  const routes = [
    [/^\/$/, home], [/^\/login$/, login], [/^\/register$/, register], [/^\/cert\/([\w-]+)$/, certPage],
    [/^\/exam\/(\d+)$/, examPage, { bare: true, auth: true }], [/^\/lab\/(\d+)$/, labPage, { bare: true, auth: true }],
    [/^\/result\/(\d+)$/, resultPage, { auth: true }], [/^\/lab-result\/(\d+)$/, labResultPage, { auth: true }],
    [/^\/key\/([\w-]+)$/, keyPage, { auth: true }], [/^\/dashboard$/, dashboard, { auth: true }], [/^\/account$/, account, { auth: true }],
    [/^\/admin(\/.*)?$/, adminPage, { auth: true, admin: true }],
  ];
  function navigate(path, replace) {
    if (window.__examCleanup) { window.__examCleanup(); window.__examCleanup = null; }
    if (window.__labCleanup) { window.__labCleanup(); window.__labCleanup = null; }
    history[replace ? 'replaceState' : 'pushState']({}, '', path);
    route();
  }
  async function route() {
    const path = location.pathname;
    let found = null;
    for (const [re, fn, opt] of routes) { const m = re.exec(path); if (m) { found = { fn, m, opt: opt || {} }; break; } }
    if (!found) found = { fn: notFound, m: [], opt: {} };
    if (found.opt.auth && !S.user) return needLogin();
    if (found.opt.admin && !S.user.isAdmin) return render(page(h('h2', {}, 'Administrators only.')));
    document.body.classList.toggle('bare', !!found.opt.bare);
    if (found.opt.bare) { root.innerHTML = ''; const box = h('div', { class: 'bare-root' }); root.append(box); return found.fn(box, ...found.m.slice(1)); }
    const main = h('main', { id: 'main', class: 'main' }, h('div', { class: 'loading' }, 'Loading…'));
    root.innerHTML = '';
    root.append(...[header(), notice(), main, footer()].filter(Boolean));
    try { await found.fn(main, ...found.m.slice(1)); } catch (e) {
      if (e.status === 401) return needLogin();
      main.innerHTML = ''; main.append(page(h('p', { class: 'error' }, e.message)));
    }
    window.scrollTo(0, 0);
    if (location.hash) { const el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView(); }
  }
  function render(el) { const m = document.getElementById('main'); if (m) { m.innerHTML = ''; m.append(el); } }
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-link]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || a.target === '_blank') return;
    e.preventDefault(); navigate(a.getAttribute('href'));
  });
  window.addEventListener('popstate', route);

  function header() {
    const nav = h('nav', { class: 'nav' }, link('/', 'Certifications'));
    if (S.user) {
      nav.append(link('/dashboard', 'My progress'));
      if (S.user.isAdmin) nav.append(link('/admin', 'Admin'));
      nav.append(h('span', { class: 'nav-sep' }), link('/account', S.user.name || S.user.email, 'nav-user'), h('button', { type: 'button', class: 'link', onclick: logout }, 'Sign out'));
    } else nav.append(h('span', { class: 'nav-sep' }), link('/login', 'Sign in'), S.config.registrationOpen !== false ? link('/register', 'Create account', 'btn small primary') : null);
    return h('header', { class: 'top' }, h('div', { class: 'top-in' }, h('a', { href: '/', 'data-link': '', class: 'brand' }, h('span', { class: 'brand-mark' }, '✓'), h('span', {}, 'Exam', h('b', {}, 'Sim'))), nav));
  }
  function notice() { return S.config.siteNotice ? h('div', { class: 'site-notice md', html: window.MD.inline(S.config.siteNotice) }) : null; }
  function footer() {
    return h('footer', { class: 'foot' }, h('p', {}, 'Original practice content written against the official Microsoft skills outlines. Not affiliated with Microsoft or Pearson VUE; contains no actual exam questions.'),
      h('p', {}, h('a', { href: 'https://phuongcode.com', target: '_blank', rel: 'noopener' }, 'phuongcode.com')));
  }
  async function logout() { await api('POST', '/auth/logout'); S.user = null; S.catalog = null; navigate('/'); }
  function notFound(main) { main.innerHTML = ''; main.append(page(h('h2', {}, 'Page not found'), link('/', 'Back to certifications'))); }

  // ---------- home ----------
  async function home(main) {
    const certs = await loadCatalog(true);
    const grid = h('div', { class: 'cert-grid' });
    certs.forEach(c => {
      const done = c.exams.filter(e => e.attempts).length;
      grid.append(h('a', { href: `/cert/${c.id}`, 'data-link': '', class: 'cert-card' },
        h('div', { class: 'cert-code' }, c.code), h('div', { class: 'cert-name' }, c.name),
        h('p', { class: 'muted small' }, c.description || ''),
        h('div', { class: 'cert-meta' }, h('span', {}, `${c.exams.length} practice exam${c.exams.length === 1 ? '' : 's'}`), c.labs.length ? h('span', {}, `${c.labs.length} lab${c.labs.length === 1 ? '' : 's'}`) : null, h('span', {}, `${c.durationMin} min`), h('span', {}, `Pass ${c.passingScore}`)),
        S.user && c.exams.length ? h('div', { class: 'cert-progress' }, meter(done / c.exams.length * 100), h('span', { class: 'small muted' }, `${done}/${c.exams.length} taken`)) : null));
    });
    main.innerHTML = '';
    main.append(page(
      h('section', { class: 'hero' }, h('h1', {}, 'Practice like the real exam'), h('p', { class: 'lead' }, 'Full-length Microsoft certification practice exams with the Pearson VUE look and timing: sections, case studies, “no going back” series, review screen and a 1,000-point scaled score. Need help? Every question has a Show answer button with a detailed explanation of why each option is right or wrong.'),
        S.user ? null : h('div', { class: 'hero-cta' }, link('/register', 'Create a free account', 'btn primary'), link('/login', 'Sign in', 'btn'))),
      h('h2', {}, 'Certifications'), grid,
      h('section', { class: 'features' },
        feat('⏱', 'Real format', 'Same number of questions, 100 minutes, section locking, case studies with tabs, mark for review and a review screen.'),
        feat('💡', 'Learn as you go', 'Practice mode reveals the answer for any question, with explanations and Microsoft Learn links.'),
        feat('🧪', 'Simulated labs', 'Hands-on tasks in a simulated Azure portal and Cloud Shell, graded automatically.'),
        feat('📊', 'Track progress', 'Score history, skill-area breakdown and the questions you miss most often.'))));
  }
  const feat = (ico, t, d) => h('div', { class: 'feature' }, h('div', { class: 'feature-ico' }, ico), h('h3', {}, t), h('p', {}, d));

  // ---------- auth ----------
  function authForm(main, kind) {
    const next = new URLSearchParams(location.search).get('next') || '/';
    const err = h('p', { class: 'error', role: 'alert' });
    const f = h('form', { class: 'card form narrow' });
    const field = (label, name, type = 'text', extra = {}) => h('label', { class: 'field' }, h('span', {}, label), h('input', { name, type, required: true, ...extra }));
    f.append(h('h1', {}, kind === 'login' ? 'Sign in' : 'Create account'));
    if (kind === 'register') {
      if (S.config.registrationOpen === false) { f.append(h('p', {}, 'Registration is currently closed. Ask the administrator for an account.')); main.innerHTML = ''; main.append(page(f)); return; }
      f.append(field('Name', 'name', 'text', { autocomplete: 'name', maxlength: 120 }));
    }
    f.append(field('Email', 'email', 'email', { autocomplete: 'email' }), field('Password', 'password', 'password', { autocomplete: kind === 'login' ? 'current-password' : 'new-password', minlength: kind === 'login' ? 1 : 8 }));
    if (kind === 'register' && S.config.inviteRequired) f.append(field('Invite code', 'invite', 'text'));
    f.append(err, h('button', { class: 'btn primary block', type: 'submit' }, kind === 'login' ? 'Sign in' : 'Create account'),
      h('p', { class: 'small muted' }, kind === 'login' ? ['No account yet? ', link(`/register?next=${encodeURIComponent(next)}`, 'Create one')] : ['Already registered? ', link(`/login?next=${encodeURIComponent(next)}`, 'Sign in')]));
    f.addEventListener('submit', async e => {
      e.preventDefault(); err.textContent = '';
      const body = Object.fromEntries(new FormData(f));
      try {
        S.user = (await api('POST', kind === 'login' ? '/auth/login' : '/auth/register', body)).user;
        S.catalog = null; navigate(next.startsWith('/') ? next : '/', true);
      } catch (x) { err.textContent = x.message; }
    });
    main.innerHTML = ''; main.append(page(f));
    f.querySelector('input').focus();
  }
  function login(main) { return authForm(main, 'login'); }
  function register(main) { return authForm(main, 'register'); }

  // ---------- certification page ----------
  async function certPage(main, id) {
    const certs = await loadCatalog(true);
    const c = certs.find(x => x.id === id);
    if (!c) return notFound(main);
    const mine = S.user ? (await api('GET', '/attempts')).attempts.filter(a => a.cert === id) : [];
    const myLabs = S.user ? (await api('GET', '/lab-attempts')).attempts.filter(a => a.cert === id) : [];
    const exams = h('div', { class: 'exam-list' });
    c.exams.forEach(e => {
      exams.append(h('div', { class: 'exam-row card' },
        h('div', { class: 'exam-info' }, h('h3', {}, e.title), h('div', { class: 'muted small' }, `${e.questions} questions · ${e.durationMin} minutes · ${e.sections} section${e.sections > 1 ? 's' : ''}${e.caseStudies ? ` · ${e.caseStudies} case stud${e.caseStudies > 1 ? 'ies' : 'y'}` : ''}`),
          S.user && e.attempts ? h('div', { class: 'small' }, `Taken ${e.attempts}× · best `, h('strong', { class: scoreClass(e.best, c.passingScore) }, e.best)) : null),
        h('div', { class: 'exam-actions' },
          e.inProgress ? h('button', { class: 'btn primary', onclick: () => navigate(`/exam/${e.inProgress}`) }, 'Resume') : null,
          h('button', { class: `btn ${e.inProgress ? '' : 'primary'}`, onclick: () => start(e, 'exam'), title: 'Timed, answers hidden until the end – like the real exam' }, 'Exam simulation'),
          h('button', { class: 'btn', onclick: () => start(e, 'practice'), title: 'Show the answer and explanation for any question while you work' }, 'Practice mode'),
          S.user ? link(`/key/${e.id}`, 'Answer key', 'btn ghost') : null)));
    });
    if (!c.exams.length) exams.append(h('p', { class: 'muted' }, 'No practice exams are available yet.'));
    const labs = h('div', { class: 'exam-list' });
    c.labs.forEach(l => labs.append(h('div', { class: 'exam-row card' },
      h('div', { class: 'exam-info' }, h('h3', {}, l.title), h('div', { class: 'muted small' }, `${l.tasks} tasks · ${l.durationMin} minutes${l.level ? ` · ${l.level}` : ''}`), S.user && l.attempts ? h('div', { class: 'small' }, `Done ${l.attempts}× · best ${l.best}%`) : null),
      h('div', { class: 'exam-actions' }, h('button', { class: 'btn primary', onclick: () => startLab(l) }, 'Start lab')))));
    const domains = h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, h('th', {}, 'Skills measured'), h('th', {}, 'Weight'))), h('tbody', {}, ...c.domains.map(d => h('tr', {}, h('td', {}, d.name), h('td', {}, d.weight)))));
    const hist = h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, h('th', {}, 'Date'), h('th', {}, 'Exam'), h('th', {}, 'Mode'), h('th', {}, 'Status'), h('th', {}, 'Score'), h('th', {}, ''))),
      h('tbody', {}, ...mine.slice(0, 20).map(a => h('tr', {}, h('td', {}, fmtDate(a.finishedAt || a.startedAt)), h('td', {}, a.title), h('td', {}, a.mode), h('td', {}, a.status.replace('_', ' ')),
        h('td', {}, a.score === null ? '–' : h('strong', { class: scoreClass(a.score, c.passingScore) }, a.score)),
        h('td', {}, a.status === 'completed' ? link(`/result/${a.id}`, 'Report') : a.status === 'in_progress' ? link(`/exam/${a.id}`, 'Resume') : '')))));
    main.innerHTML = '';
    main.append(page(
      h('div', { class: 'crumbs' }, link('/', 'Certifications'), ' / ', c.code),
      h('div', { class: 'cert-head' }, h('div', {}, h('h1', {}, `${c.code}: ${c.name}`), h('p', { class: 'lead' }, c.description || '')),
        h('div', { class: 'cert-facts' }, h('div', {}, h('strong', {}, c.durationMin), ' minutes'), h('div', {}, 'Passing score ', h('strong', {}, c.passingScore)), c.outlineDate ? h('div', { class: 'small muted' }, `Skills outline as of ${c.outlineDate}`) : null)),
      S.user ? null : h('div', { class: 'callout' }, link(`/login?next=/cert/${c.id}`, 'Sign in'), ' or ', link(`/register?next=/cert/${c.id}`, 'create a free account'), ' to take the exams and save your progress.'),
      h('div', { class: 'two-col' },
        h('div', {}, h('h2', {}, 'Practice exams'), exams, c.labs.length ? [h('h2', {}, 'Simulated labs'), labs] : null),
        h('aside', {}, h('h3', {}, 'Exam modes'), h('p', { class: 'small' }, h('strong', {}, 'Exam simulation: '), 'timed like the real exam; ends at zero; answers are shown in the score report.'),
          h('p', { class: 'small' }, h('strong', {}, 'Practice mode: '), 'the timer keeps running but does not end the exam; a Show answer button reveals the answer and explanation for each question.'),
          domains)),
      mine.length ? [h('h2', {}, 'My attempts'), h('div', { class: 'table-wrap' }, hist)] : null,
      myLabs.length ? [h('h2', {}, 'My labs'), h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' }, h('tbody', {}, ...myLabs.slice(0, 10).map(a => h('tr', {}, h('td', {}, fmtDate(a.finishedAt || a.startedAt)), h('td', {}, a.title), h('td', {}, a.status.replace('_', ' ')), h('td', {}, a.passedTasks === null ? '–' : `${a.passedTasks}/${a.totalTasks}`), h('td', {}, a.status === 'completed' ? link(`/lab-result/${a.id}`, 'Report') : a.status === 'in_progress' ? link(`/lab/${a.id}`, 'Resume') : ''))))))] : null));

    async function start(e, mode) {
      if (!S.user) return needLogin();
      let restart = false;
      if (e.inProgress) {
        const v = await modal({ title: 'Attempt in progress', body: h('p', {}, 'You already have an unfinished attempt of this exam. Resume it, or abandon it and start a new one?'), buttons: [{ label: 'Cancel', value: null }, { label: 'Start new', value: 'new' }, { label: 'Resume', value: 'resume', primary: true }] });
        if (!v) return; if (v === 'resume') return navigate(`/exam/${e.inProgress}`); restart = true;
      }
      try { const r = await api('POST', '/attempts', { examId: e.id, mode, restart }); navigate(`/exam/${r.attempt.id}`); } catch (x) { toast(x.message, 'err'); }
    }
    async function startLab(l) {
      if (!S.user) return needLogin();
      try {
        let r = await api('POST', '/lab-attempts', { labId: l.id });
        if (r.resumed) {
          const v = await modal({ title: 'Lab in progress', body: h('p', {}, 'Resume your unfinished lab, or reset the environment and start again?'), buttons: [{ label: 'Cancel', value: null }, { label: 'Start over', value: 'new' }, { label: 'Resume', value: 'resume', primary: true }] });
          if (!v) return; if (v === 'new') r = await api('POST', '/lab-attempts', { labId: l.id, restart: true });
        }
        navigate(`/lab/${r.attempt.id}`);
      } catch (x) { toast(x.message, 'err'); }
    }
  }

  // ---------- exam / lab (full screen) ----------
  function examPage(box, id) { return window.ExamRunner.run(box, id); }
  function labPage(box, id) { return window.LabPortal.run(box, id); }

  // ---------- result page (score report + review) ----------
  async function resultPage(main, id) {
    const { attempt } = await api('GET', `/attempts/${id}`);
    if (attempt.status !== 'completed') { if (attempt.status === 'in_progress') return navigate(`/exam/${id}`, true); main.innerHTML = ''; main.append(page(h('p', {}, 'This attempt was abandoned.'))); return; }
    const { exam } = await api('GET', `/exams/${attempt.examId}`);
    const res = attempt.result; const st = attempt.state || {};
    const itemBy = Object.fromEntries(res.items.map(i => [i.id, i]));
    const order = [];
    exam.sections.forEach(s => { const ids = (st.order && st.order[s.id]) || s.questions.map(q => q.id); ids.forEach(qid => order.push({ q: s.questions.find(x => x.id === qid), sec: s })); });
    const domains = h('div', { class: 'domain-bars' }, ...res.domains.filter(d => d.max).map(d => h('div', { class: 'domain-row' },
      h('div', { class: 'domain-name' }, d.name, d.weight ? h('span', { class: 'muted small' }, ` (${d.weight})`) : null),
      meter(d.pct, { pass: d.pct >= 70 }), h('div', { class: 'domain-pct' }, `${d.pct}%`), h('div', { class: 'muted small' }, `${d.correct}/${d.count} correct`))));
    const flagged = res.items.filter(i => i.flagged).length; const revealed = res.items.filter(i => i.revealed).length;
    let filter = 'wrong';
    const list = h('div', { class: 'review-list' });
    const filters = h('div', { class: 'segs' });
    const counts = { all: order.length, wrong: res.items.filter(i => !i.correct).length, flagged, revealed };
    const labels = { all: 'All', wrong: 'Incorrect / partial', flagged: 'Marked for review', revealed: 'Answer revealed' };
    function drawFilters() { filters.innerHTML = ''; Object.keys(labels).forEach(k => filters.append(h('button', { type: 'button', class: `seg ${filter === k ? 'on' : ''}`, onclick: () => { filter = k; drawFilters(); drawList(); } }, `${labels[k]} (${counts[k]})`))); }
    function drawList() {
      list.innerHTML = '';
      order.forEach((o, i) => {
        const it = itemBy[o.q.id];
        if (filter === 'wrong' && it.correct) return; if (filter === 'flagged' && !it.flagged) return; if (filter === 'revealed' && !it.revealed) return;
        const body = h('div', { class: 'rv-body' });
        const det = h('details', { class: `rv-item ${it.correct ? 'ok' : it.points ? 'part' : 'bad'}`, id: `q-${o.q.id}` },
          h('summary', {}, h('span', { class: 'rv-no' }, `Question ${i + 1}`), h('span', { class: `badge ${it.correct ? 'ok' : it.points ? 'part' : 'bad'}` }, it.correct ? 'Correct' : it.points ? `${it.points}/${it.max}` : it.answered ? 'Incorrect' : 'Not answered'),
            it.flagged ? h('span', { title: 'Marked for review' }, '⚑') : null, it.revealed ? h('span', { title: 'Answer revealed during the exam' }, '💡') : null,
            h('span', { class: 'rv-dom muted small' }, (exam.domains.find(d => d.key === o.q.domain) || {}).name || o.q.domain), h('span', { class: 'muted small' }, `${it.time || 0}s`)), body);
        det.addEventListener('toggle', () => {
          if (!det.open || body.childElementCount) return;
          if (o.sec.kind === 'case') { const cs = (exam.caseStudies || []).find(c => c.id === o.sec.caseStudy); if (cs) body.append(caseBlock(cs)); }
          body.append(window.QView.render(o.q, { response: (st.responses || {})[o.q.id], optOrder: (st.optOrder || {})[o.q.id], readonly: true, reveal: true }),
            window.QView.explanation(o.q, { response: (st.responses || {})[o.q.id], optOrder: (st.optOrder || {})[o.q.id], examId: exam.id }));
        });
        list.append(det);
      });
      if (!list.childElementCount) list.append(h('p', { class: 'muted' }, 'Nothing to show for this filter.'));
    }
    drawFilters(); drawList();
    main.innerHTML = '';
    main.append(page(
      h('div', { class: 'crumbs' }, link('/', 'Certifications'), ' / ', link(`/cert/${exam.cert}`, exam.certCode), ' / Score report'),
      h('div', { class: 'score-report card' },
        h('div', { class: 'sr-left' }, h('div', { class: 'muted' }, `${exam.certCode}: ${exam.certName}`), h('h1', {}, exam.title),
          h('div', { class: 'small muted' }, `${attempt.mode === 'exam' ? 'Exam simulation' : 'Practice mode'} · ${fmtDate(attempt.finishedAt)} · time used ${fmtDur(attempt.elapsedSec)} of ${fmtMin(attempt.timeLimitSec)}${res.timedOut ? ' · time expired' : ''}`)),
        h('div', { class: 'sr-score' }, h('div', { class: `sr-num ${res.passed ? 'ok' : 'bad'}` }, res.score), h('div', { class: 'small' }, `Passing score: ${res.passingScore}`),
          h('div', { class: `sr-verdict ${res.passed ? 'ok' : 'bad'}` }, res.passed ? 'PASS' : 'FAIL'))),
      h('div', { class: 'stat-row' }, stat('Correct', `${res.correct}/${res.total}`), stat('Points', `${res.points}/${res.max}`), stat('Answered', `${res.answered}/${res.total}`), stat('Marked', flagged), stat('Revealed', revealed)),
      revealed ? h('p', { class: 'small muted' }, `You revealed ${revealed} answer${revealed > 1 ? 's' : ''} during this attempt – those questions still count, but the score is not a reliable readiness indicator.`) : null,
      h('h2', {}, 'Performance by skill area'), domains,
      h('p', { class: 'small muted' }, 'The score is scaled 1–1,000 from the points earned; questions worth several points give partial credit. Microsoft’s real scaled score is not a simple percentage, so use this as an estimate.'),
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: async () => { const r = await api('POST', '/attempts', { examId: exam.id, mode: attempt.mode, restart: true }); navigate(`/exam/${r.attempt.id}`); } }, 'Retake this exam'), link(`/key/${exam.id}`, 'Full answer key', 'btn'), link('/dashboard', 'My progress', 'btn ghost')),
      h('h2', {}, 'Review your answers'), filters, list));
  }
  const stat = (k, v) => h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, String(v)), h('div', { class: 'stat-k' }, k));
  function caseBlock(cs) {
    const tabs = h('div', { class: 'cs-tabs' }); const pane = h('div', { class: 'cs-pane md' });
    const show = i => { [...tabs.children].forEach((b, j) => b.classList.toggle('on', i === j)); pane.innerHTML = md(cs.tabs[i].body); };
    cs.tabs.forEach((t, i) => tabs.append(h('button', { type: 'button', class: 'cs-tab', onclick: () => show(i) }, t.title)));
    const d = h('details', { class: 'case-block' }, h('summary', {}, `Case study: ${cs.title}`), tabs, pane);
    show(0);
    return d;
  }

  // ---------- answer key ----------
  async function keyPage(main, examId) {
    const { exam } = await api('GET', `/exams/${examId}`);
    let showExp = true;
    const body = h('div', { class: 'key-body' });
    const summary = h('div', { class: 'key-summary' });
    let n = 0;
    exam.sections.forEach(sec => {
      body.append(h('h2', { class: 'key-sec' }, sec.title || 'Section', h('span', { class: 'muted small' }, ` · ${sec.kind === 'series' ? 'question series (no going back)' : sec.kind === 'case' ? 'case study' : 'standard'}`)));
      if (sec.kind === 'case') { const cs = (exam.caseStudies || []).find(c => c.id === sec.caseStudy); if (cs) body.append(caseBlock(cs)); }
      sec.questions.forEach(q => {
        n++;
        const resp = correctResponse(q);
        const ans = window.QView.answerText(q).join('; ');
        summary.append(h('a', { href: `#q-${q.id}`, class: 'key-chip', title: ans }, h('b', {}, n), ' ', ans.length > 40 ? `${ans.slice(0, 38)}…` : ans));
        body.append(h('article', { class: 'key-q card', id: `q-${q.id}` },
          h('div', { class: 'key-q-head' }, h('strong', {}, `Question ${n}`), h('span', { class: 'muted small' }, `${(exam.domains.find(d => d.key === q.domain) || {}).name || q.domain} · ${window.QView.TYPE_LABEL[q.type]}`)),
          window.QView.render(q, { response: resp, readonly: true, reveal: true }),
          h('div', { class: 'key-exp' }, window.QView.explanation(q, { examId: exam.id }))));
      });
    });
    const toggle = h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: true, onchange: e => { showExp = e.target.checked; body.classList.toggle('no-exp', !showExp); } }), ' Show explanations');
    main.innerHTML = '';
    main.append(page(
      h('div', { class: 'crumbs no-print' }, link('/', 'Certifications'), ' / ', link(`/cert/${exam.cert}`, exam.certCode), ' / Answer key'),
      h('h1', {}, `Answer key – ${exam.certCode} ${exam.title}`),
      h('p', { class: 'muted' }, `${n} questions · every answer with a full explanation, why the other options are wrong and Microsoft Learn references.`),
      h('div', { class: 'actions no-print' }, toggle, h('button', { class: 'btn small', onclick: () => { document.querySelectorAll('.case-block').forEach(d => { d.open = true; }); window.print(); } }, 'Print / PDF')),
      h('details', { class: 'card key-toc', open: true }, h('summary', {}, 'Quick answer list'), summary), body));
  }

  // ---------- dashboard ----------
  async function dashboard(main) {
    const [stats, att, labs, certs] = await Promise.all([api('GET', '/stats/me'), api('GET', '/attempts'), api('GET', '/lab-attempts'), loadCatalog()]);
    const certBy = Object.fromEntries(certs.map(c => [c.id, c]));
    const cards = h('div', { class: 'dash-grid' });
    stats.certs.forEach(c => {
      const pass = (certBy[c.cert] || {}).passingScore || 700;
      cards.append(h('div', { class: 'card' }, h('h3', {}, c.code), h('div', { class: 'stat-row small' }, stat('Attempts', c.attempts), stat('Passed', c.passed), stat('Best', c.best)),
        barChart(c.scores.slice(-30), { label: d => fmtDay(d.at), value: d => d.score, max: 1000, height: 120, color: d => (d.score >= pass ? 'var(--ok)' : 'var(--bad)') }),
        h('h4', {}, 'Skill areas (all attempts)'), ...c.domains.map(d => h('div', { class: 'domain-row compact' }, h('div', { class: 'domain-name small' }, d.name), meter(d.pct, { pass: d.pct >= 70 }), h('div', { class: 'domain-pct small' }, `${d.pct}%`)))));
    });
    if (!stats.certs.length) cards.append(h('div', { class: 'card' }, h('p', {}, 'No completed exams yet. '), link('/', 'Pick a certification to start', 'btn primary')));
    const rows = att.attempts.map(a => h('tr', {}, h('td', {}, fmtDate(a.finishedAt || a.startedAt)), h('td', {}, a.certCode), h('td', {}, a.title), h('td', {}, a.mode), h('td', {}, a.status.replace('_', ' ')),
      h('td', {}, a.score === null ? '–' : h('strong', { class: scoreClass(a.score) }, a.score)), h('td', {}, fmtDur(a.elapsedSec)), h('td', {}, a.revealed || ''),
      h('td', {}, a.status === 'completed' ? link(`/result/${a.id}`, 'Report') : a.status === 'in_progress' ? link(`/exam/${a.id}`, 'Resume') : '', ' ',
        h('button', { class: 'link small danger', onclick: async () => { if (await confirm('Delete attempt', a.status === 'in_progress' ? 'Abandon this attempt?' : 'Delete this attempt from your history?', 'Delete', true)) { await api('DELETE', `/attempts/${a.id}`); route(); } } }, '✕'))));
    const missed = h('ol', { class: 'missed' }, ...stats.missed.slice(0, 15).map(m => h('li', {}, link(`/key/${m.examId}#q-${m.id}`, m.stem.replace(/[#*`>|]/g, '').slice(0, 120) + '…'), h('span', { class: 'muted small' }, ` missed ${m.times}× · ${m.skill || m.domain}`))));
    main.innerHTML = '';
    main.append(page(h('h1', {}, 'My progress'), cards,
      stats.missed.length ? [h('h2', {}, 'Questions you miss most'), missed] : null,
      h('h2', {}, 'Exam history'), att.attempts.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ...['Date', 'Cert', 'Exam', 'Mode', 'Status', 'Score', 'Time', '💡', ''].map(x => h('th', {}, x)))), h('tbody', {}, ...rows))) : h('p', { class: 'muted' }, 'No attempts yet.'),
      labs.attempts.length ? [h('h2', {}, 'Lab history'), h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ...['Date', 'Lab', 'Status', 'Tasks passed', 'Time', ''].map(x => h('th', {}, x)))),
        h('tbody', {}, ...labs.attempts.map(a => h('tr', {}, h('td', {}, fmtDate(a.finishedAt || a.startedAt)), h('td', {}, a.title), h('td', {}, a.status.replace('_', ' ')), h('td', {}, a.passedTasks === null ? '–' : `${a.passedTasks}/${a.totalTasks}`), h('td', {}, fmtDur(a.elapsedSec)),
          h('td', {}, a.status === 'completed' ? link(`/lab-result/${a.id}`, 'Report') : a.status === 'in_progress' ? link(`/lab/${a.id}`, 'Resume') : ''))))))] : null));
  }

  // ---------- lab result ----------
  async function labResultPage(main, id) {
    const { attempt } = await api('GET', `/lab-attempts/${id}`);
    if (attempt.status === 'in_progress') return navigate(`/lab/${id}`, true);
    const { lab } = await api('GET', `/labs/${attempt.labId}`);
    const results = (attempt.result && attempt.result.tasks) || [];
    main.innerHTML = '';
    main.append(page(
      h('div', { class: 'crumbs' }, link('/', 'Certifications'), ' / ', link(`/cert/${lab.cert}`, lab.certCode), ' / Lab report'),
      h('div', { class: 'score-report card' }, h('div', { class: 'sr-left' }, h('div', { class: 'muted' }, lab.certCode), h('h1', {}, lab.title), h('div', { class: 'small muted' }, `${fmtDate(attempt.finishedAt)} · time used ${fmtDur(attempt.elapsedSec)}`)),
        h('div', { class: 'sr-score' }, h('div', { class: `sr-num ${attempt.passedTasks === attempt.totalTasks ? 'ok' : 'bad'}` }, `${attempt.passedTasks}/${attempt.totalTasks}`), h('div', { class: 'small' }, 'tasks completed'))),
      ...lab.tasks.map((t, i) => {
        const r = results.find(x => x.id === t.id) || { passed: false, checks: [] };
        return h('div', { class: `card lab-task-result ${r.passed ? 'ok' : 'bad'}` }, h('h3', {}, `${r.passed ? '✅' : '❌'} Task ${i + 1}: ${t.title}`), h('div', { class: 'md', html: md(t.text) }),
          r.checks && r.checks.length ? h('ul', { class: 'checks' }, ...r.checks.map(c => h('li', { class: c.passed ? 'ok' : 'bad' }, `${c.passed ? '✓' : '✗'} ${c.label}`))) : null,
          t.solution ? h('details', {}, h('summary', {}, 'Solution'), h('div', { class: 'md', html: md(t.solution) })) : null);
      }),
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: async () => { const r = await api('POST', '/lab-attempts', { labId: lab.id, restart: true }); navigate(`/lab/${r.attempt.id}`); } }, 'Do this lab again'), link(`/cert/${lab.cert}`, 'Back', 'btn'))));
  }

  // ---------- account ----------
  function account(main) {
    const err = h('p', { class: 'error' });
    const f = h('form', { class: 'card form narrow' }, h('h1', {}, 'Account'), h('p', { class: 'muted' }, S.user.email),
      h('label', { class: 'field' }, h('span', {}, 'Name'), h('input', { name: 'name', value: S.user.name || '', maxlength: 120 })),
      h('h3', {}, 'Change password'),
      h('label', { class: 'field' }, h('span', {}, 'Current password'), h('input', { name: 'currentPassword', type: 'password', autocomplete: 'current-password' })),
      h('label', { class: 'field' }, h('span', {}, 'New password (min. 8 characters)'), h('input', { name: 'newPassword', type: 'password', autocomplete: 'new-password', minlength: 8 })),
      err, h('button', { class: 'btn primary', type: 'submit' }, 'Save'));
    f.addEventListener('submit', async e => {
      e.preventDefault(); err.textContent = '';
      const b = Object.fromEntries(new FormData(f)); if (!b.newPassword) { delete b.newPassword; delete b.currentPassword; }
      try { S.user = (await api('PUT', '/me', b)).user; toast('Saved', 'ok'); route(); } catch (x) { err.textContent = x.message; }
    });
    main.innerHTML = ''; main.append(page(f));
  }

  // ---------- admin ----------
  function adminPage(main, sub) { return window.Admin.run(main, sub || '/'); }

  // ---------- boot ----------
  window.App = { navigate, state: S, correctResponse, caseBlock, link };
  (async () => {
    try { const [c, me] = await Promise.all([api('GET', '/config'), api('GET', '/me')]); S.config = c; S.user = me.user; } catch (e) { /* offline */ }
    route();
  })();
})();
