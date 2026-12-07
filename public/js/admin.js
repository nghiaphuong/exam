// Admin console: overview statistics, users, attempts, item analysis, labs, reports, content & settings, audit.
(function () {
  const { h, md, api, toast, modal, confirm, fmtDur, fmtDate, fmtDay, ago, barChart, meter } = window.UI;
  const link = (href, text, cls) => h('a', { href, 'data-link': '', class: cls }, text);
  const tbl = (heads, rows, empty = 'No data') => h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ...heads.map(x => h('th', {}, x)))), h('tbody', {}, ...(rows.length ? rows : [h('tr', {}, h('td', { colspan: heads.length, class: 'muted' }, empty))]))));
  const sc = (s, pass = 700) => (s === null || s === undefined ? '–' : h('strong', { class: s >= pass ? 'ok' : 'bad' }, s));
  const stat = (k, v, sub) => h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, String(v)), h('div', { class: 'stat-k' }, k), sub ? h('div', { class: 'small muted' }, sub) : null);
  const qs = o => Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

  const TABS = [['/', 'Overview'], ['/users', 'Users'], ['/attempts', 'Exam attempts'], ['/items', 'Item analysis'], ['/labs', 'Labs'], ['/reports', 'Reports'], ['/content', 'Content'], ['/settings', 'Settings'], ['/audit', 'Audit log']];

  async function run(main, sub) {
    const path = sub || '/';
    const params = new URLSearchParams(location.search);
    const nav = h('div', { class: 'admin-tabs' }, ...TABS.map(([p, l]) => link(`/admin${p === '/' ? '' : p}`, l, `admin-tab ${(p === '/' ? path === '/' : path.startsWith(p)) ? 'on' : ''}`)));
    const body = h('div', { class: 'admin-body' }, h('div', { class: 'loading' }, 'Loading…'));
    main.innerHTML = '';
    main.append(h('div', { class: 'page wide' }, h('h1', {}, 'Administration'), nav, body));
    const m = /^\/(users|attempts|labs)\/(\d+)$/.exec(path);
    try {
      if (m) await ({ users: userDetail, attempts: attemptDetail, labs: labDetail })[m[1]](body, m[2]);
      else await ({ '/': overview, '/users': users, '/attempts': attempts, '/items': items, '/labs': labs, '/reports': reports, '/content': contentPage, '/settings': settings, '/audit': audit })[path.replace(/\/$/, '') || '/'](body, params);
    } catch (e) { body.innerHTML = ''; body.append(h('p', { class: 'error' }, e.message)); }
  }
  const nav = (p) => window.App.navigate(p);
  const setQuery = o => { const s = qs(o); nav(`${location.pathname}${s ? `?${s}` : ''}`); };
  function pager(total, page, size, params) {
    const pages = Math.max(1, Math.ceil(total / size));
    if (pages <= 1) return h('div', { class: 'small muted' }, `${total} record(s)`);
    const go = p => { const o = Object.fromEntries(params); o.page = p; setQuery(o); };
    return h('div', { class: 'pager' }, h('button', { class: 'btn small', disabled: page <= 1, onclick: () => go(page - 1) }, '‹ Prev'), h('span', { class: 'small' }, ` Page ${page} of ${pages} · ${total} records `), h('button', { class: 'btn small', disabled: page >= pages, onclick: () => go(page + 1) }, 'Next ›'));
  }

  // ---------- overview ----------
  async function overview(body, params) {
    const days = params.get('days') || 30;
    const [o, dom] = await Promise.all([api('GET', `/admin/overview?days=${days}`), api('GET', '/admin/domains')]);
    const t = o.totals;
    const sel = h('select', { onchange: e => setQuery({ days: e.target.value }) }, ...[7, 30, 90, 365].map(d => h('option', { value: d, selected: Number(days) === d }, `Last ${d} days`)));
    body.innerHTML = '';
    body.append(
      h('div', { class: 'actions' }, sel, h('a', { class: 'btn small', href: '/api/admin/export/attempts.csv' }, '⬇ Attempts CSV'), h('a', { class: 'btn small', href: '/api/admin/export/users.csv' }, '⬇ Users CSV')),
      h('div', { class: 'stat-row' }, stat('Users', t.users, `+${t.newUsers} new · ${t.activeUsers} active`), stat('Completed exams', t.attempts, `${t.attemptsPeriod} in period`), stat('In progress', t.inProgress), stat('Avg score', t.avgScore, 'period'), stat('Pass rate', `${t.passRate}%`, 'period'), stat('Labs done', t.labAttempts), stat('Open reports', t.openReports)),
      h('div', { class: 'dash-grid' },
        h('div', { class: 'card' }, h('h3', {}, 'Completed exams per day'), barChart(o.daily, { label: d => d.day, value: d => d.attempts })),
        h('div', { class: 'card' }, h('h3', {}, 'Average score per day'), barChart(o.daily, { label: d => d.day, value: d => d.avg, max: 1000, color: d => (d.avg >= 700 ? 'var(--ok)' : 'var(--bad)') })),
        h('div', { class: 'card' }, h('h3', {}, 'Sign-ups per day'), barChart(o.signups, { label: d => d.day, value: d => d.users })),
        h('div', { class: 'card' }, h('h3', {}, 'Score distribution (all time)'), barChart(o.distribution, { label: d => String(d.bucket), value: d => d.count, color: d => (d.bucket >= 700 ? 'var(--ok)' : 'var(--bad)') }))),
      h('h2', {}, 'By certification'), tbl(['Cert', 'Attempts', 'Users', 'Avg score', 'Pass rate'], o.byCert.map(c => h('tr', {}, h('td', {}, c.code), h('td', {}, c.attempts), h('td', {}, c.users), h('td', {}, sc(c.avg)), h('td', {}, `${c.passRate}%`)))),
      h('h2', {}, 'By exam'), tbl(['Cert', 'Exam', 'Mode', 'Attempts', 'Avg', 'Min', 'Max', 'Pass rate', 'Avg time', ''], o.byExam.map(x => h('tr', {}, h('td', {}, x.cert), h('td', {}, x.title), h('td', {}, x.mode), h('td', {}, x.attempts), h('td', {}, sc(x.avg)), h('td', {}, x.min), h('td', {}, x.max), h('td', {}, `${x.passRate}%`), h('td', {}, `${x.avgMin} min`), h('td', {}, link(`/admin/items?exam=${x.examId}`, 'Items'))))),
      h('h2', {}, 'Weakest skill areas (all users)'), tbl(['Cert', 'Skill area', 'Attempts', 'Score'], dom.domains.sort((a, b) => a.pct - b.pct).map(d => h('tr', {}, h('td', {}, d.code), h('td', {}, d.name), h('td', {}, d.attempts), h('td', {}, h('div', { class: 'domain-row compact' }, meter(d.pct, { pass: d.pct >= 70 }), h('span', {}, ` ${d.pct}%`)))))),
      h('div', { class: 'two-col' },
        h('div', {}, h('h2', {}, 'Most active users'), tbl(['User', 'Attempts', 'Avg', 'Best'], o.top.map(u => h('tr', {}, h('td', {}, link(`/admin/users/${u.id}`, u.name || u.email)), h('td', {}, u.attempts), h('td', {}, sc(u.avg)), h('td', {}, sc(u.best)))))),
        h('div', {}, h('h2', {}, 'Recent attempts'), tbl(['When', 'User', 'Exam', 'Score'], o.recent.map(a => h('tr', {}, h('td', { class: 'small' }, ago(a.finishedAt)), h('td', {}, a.name || a.email), h('td', { class: 'small' }, `${a.cert} ${a.title}`), h('td', {}, link(`/admin/attempts/${a.id}`, String(a.score)))))))));
  }

  // ---------- users ----------
  async function users(body, params) {
    const page = Number(params.get('page')) || 1;
    const p = { q: params.get('q') || '', filter: params.get('filter') || '', sort: params.get('sort') || 'created', page };
    const d = await api('GET', `/admin/users?${qs({ ...p, size: 50 })}`);
    const q = h('input', { type: 'search', placeholder: 'Search name or e-mail', value: p.q });
    const f = h('select', {}, ...[['', 'All users'], ['admins', 'Administrators'], ['disabled', 'Disabled'], ['inactive', 'Inactive 30+ days']].map(([v, l]) => h('option', { value: v, selected: v === p.filter }, l)));
    const s = h('select', {}, ...[['created', 'Newest'], ['seen', 'Last seen'], ['name', 'Name'], ['attempts', 'Most attempts'], ['score', 'Best average']].map(([v, l]) => h('option', { value: v, selected: v === p.sort }, `Sort: ${l}`)));
    const apply = () => setQuery({ q: q.value, filter: f.value, sort: s.value });
    q.addEventListener('keydown', e => { if (e.key === 'Enter') apply(); }); f.addEventListener('change', apply); s.addEventListener('change', apply);
    body.innerHTML = '';
    body.append(h('div', { class: 'actions' }, q, f, s, h('button', { class: 'btn small', onclick: apply }, 'Search'), h('button', { class: 'btn small primary', onclick: createUser }, '+ New user')),
      tbl(['Name', 'E-mail', 'Role', 'Exams', 'Avg', 'Best', 'Labs', 'Joined', 'Last seen'], d.users.map(u => h('tr', { class: u.isDisabled ? 'dim' : '' }, h('td', {}, link(`/admin/users/${u.id}`, u.name || '(no name)')), h('td', { class: 'small' }, u.email), h('td', {}, u.isAdmin ? h('span', { class: 'badge' }, 'Admin') : '', u.isDisabled ? h('span', { class: 'badge bad' }, 'Disabled') : ''),
        h('td', {}, u.attempts), h('td', {}, sc(u.avgScore)), h('td', {}, sc(u.best)), h('td', {}, u.labs), h('td', { class: 'small' }, fmtDay(u.createdAt)), h('td', { class: 'small' }, ago(u.lastSeen))))),
      pager(d.total, d.page, d.size, params));
  }
  async function createUser() {
    const fields = { name: h('input', {}), email: h('input', { type: 'email' }), password: h('input', { type: 'text', placeholder: 'min. 8 characters' }), isAdmin: h('input', { type: 'checkbox' }), note: h('input', {}) };
    const v = await modal({ title: 'Create user', body: h('div', { class: 'form' }, ...Object.entries(fields).map(([k, el]) => h('label', { class: el.type === 'checkbox' ? 'field inline' : 'field' }, h('span', {}, { name: 'Name', email: 'E-mail', password: 'Initial password', isAdmin: 'Administrator', note: 'Note (admins only)' }[k]), el))),
      buttons: [{ label: 'Cancel', value: null }, { label: 'Create', primary: true, value: () => ({ name: fields.name.value, email: fields.email.value, password: fields.password.value, isAdmin: fields.isAdmin.checked, note: fields.note.value }) }] });
    if (!v) return;
    try { const r = await api('POST', '/admin/users', v); toast('User created', 'ok'); nav(`/admin/users/${r.id}`); } catch (e) { toast(e.message, 'err'); }
  }
  async function userDetail(body, id) {
    const d = await api('GET', `/admin/users/${id}`);
    const u = d.user;
    const inp = { name: h('input', { value: u.name || '' }), email: h('input', { value: u.email, type: 'email' }), note: h('textarea', { rows: 3 }, u.note || ''), password: h('input', { placeholder: 'Leave empty to keep', type: 'text' }) };
    const isAdmin = h('input', { type: 'checkbox', checked: u.isAdmin }); const isDisabled = h('input', { type: 'checkbox', checked: u.isDisabled });
    const save = async () => {
      const b = { name: inp.name.value, email: inp.email.value, note: inp.note.value, isAdmin: isAdmin.checked, isDisabled: isDisabled.checked };
      if (inp.password.value) b.password = inp.password.value;
      try { await api('PATCH', `/admin/users/${id}`, b); toast('Saved', 'ok'); nav(location.pathname); } catch (e) { toast(e.message, 'err'); }
    };
    const completed = d.attempts.filter(a => a.status === 'completed');
    const avg = completed.length ? Math.round(completed.reduce((s, a) => s + a.score, 0) / completed.length) : '–';
    body.innerHTML = '';
    body.append(h('div', { class: 'crumbs' }, link('/admin/users', 'Users'), ' / ', u.email),
      h('div', { class: 'two-col' },
        h('div', { class: 'card form' }, h('h2', {}, u.name || u.email),
          h('p', { class: 'small muted' }, `Joined ${fmtDate(u.createdAt)} · last login ${fmtDate(u.lastLogin)} · last seen ${ago(u.lastSeen)}`),
          ...[['Name', inp.name], ['E-mail', inp.email], ['Reset password', inp.password], ['Admin note', inp.note]].map(([l, el]) => h('label', { class: 'field' }, h('span', {}, l), el)),
          h('label', { class: 'field inline' }, isAdmin, h('span', {}, ' Administrator')), h('label', { class: 'field inline' }, isDisabled, h('span', {}, ' Disabled (cannot sign in)')),
          h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: save }, 'Save'), h('button', { class: 'btn danger', onclick: async () => { if (await confirm('Delete user', `Delete ${u.email} and ALL their attempts? This cannot be undone.`, 'Delete', true)) { try { await api('DELETE', `/admin/users/${id}`); toast('Deleted', 'ok'); nav('/admin/users'); } catch (e) { toast(e.message, 'err'); } } } }, 'Delete user'))),
        h('div', {}, h('div', { class: 'stat-row' }, stat('Exams', completed.length), stat('Avg score', avg), stat('Passed', completed.filter(a => a.passed).length), stat('Labs', d.labs.filter(l => l.status === 'completed').length)),
          h('h3', {}, 'Skill areas'), ...d.domains.map(x => h('div', { class: 'domain-row compact' }, h('div', { class: 'domain-name small' }, `${x.code} · ${x.name}`), meter(x.pct, { pass: x.pct >= 70 }), h('div', { class: 'domain-pct small' }, `${x.pct}%`))),
          completed.length ? barChart(completed.slice().reverse(), { label: a => fmtDay(a.finishedAt), value: a => a.score, max: 1000, height: 110, color: a => (a.passed ? 'var(--ok)' : 'var(--bad)') }) : null)),
      h('h2', {}, 'Exam attempts'), attemptTable(d.attempts, false),
      h('h2', {}, 'Lab attempts'), tbl(['Started', 'Lab', 'Status', 'Tasks', 'Time', '💡', ''], d.labs.map(l => h('tr', {}, h('td', { class: 'small' }, fmtDate(l.startedAt)), h('td', {}, `${l.cert} ${l.title}`), h('td', {}, l.status.replace('_', ' ')), h('td', {}, l.passed === null ? '–' : `${l.passed}/${l.total}`), h('td', {}, fmtDur(l.elapsedSec)), h('td', {}, l.revealed || ''), h('td', {}, link(`/admin/labs/${l.id}`, 'Details'))))));
  }
  function attemptTable(rows, withUser = true) {
    return tbl([...(withUser ? ['User'] : []), 'Started', 'Exam', 'Mode', 'Status', 'Score', 'Time', '💡', ''], rows.map(a => h('tr', {}, withUser ? h('td', {}, link(`/admin/users/${a.userId}`, a.name || a.email)) : null, h('td', { class: 'small' }, fmtDate(a.startedAt)), h('td', {}, `${a.cert} ${a.title}`), h('td', {}, a.mode), h('td', {}, a.status.replace('_', ' ')),
      h('td', {}, sc(a.score)), h('td', {}, fmtDur(a.elapsedSec)), h('td', {}, a.revealed || ''), h('td', {}, link(`/admin/attempts/${a.id}`, 'Details')))));
  }

  // ---------- attempts ----------
  async function attempts(body, params) {
    const settingsRes = await api('GET', '/admin/settings');
    const cat = settingsRes.catalog;
    const p = { cert: params.get('cert') || '', exam: params.get('exam') || '', mode: params.get('mode') || '', status: params.get('status') || '', passed: params.get('passed') || '', q: params.get('q') || '', from: params.get('from') || '', to: params.get('to') || '', page: Number(params.get('page')) || 1 };
    const d = await api('GET', `/admin/attempts?${qs({ ...p, size: 50 })}`);
    const ctl = {
      q: h('input', { type: 'search', placeholder: 'User', value: p.q }),
      cert: h('select', {}, h('option', { value: '' }, 'All certs'), ...cat.map(c => h('option', { value: c.id, selected: c.id === p.cert }, c.code))),
      exam: h('select', {}, h('option', { value: '' }, 'All exams'), ...cat.flatMap(c => c.exams.map(e => h('option', { value: e.id, selected: e.id === p.exam }, `${c.code} ${e.title}`)))),
      mode: h('select', {}, ...[['', 'Any mode'], ['exam', 'Exam'], ['practice', 'Practice']].map(([v, l]) => h('option', { value: v, selected: v === p.mode }, l))),
      status: h('select', {}, ...[['', 'Any status'], ['completed', 'Completed'], ['in_progress', 'In progress'], ['abandoned', 'Abandoned']].map(([v, l]) => h('option', { value: v, selected: v === p.status }, l))),
      passed: h('select', {}, ...[['', 'Pass + fail'], ['1', 'Passed'], ['0', 'Failed']].map(([v, l]) => h('option', { value: v, selected: v === p.passed }, l))),
      from: h('input', { type: 'date', value: p.from }), to: h('input', { type: 'date', value: p.to }),
    };
    const apply = () => setQuery(Object.fromEntries(Object.entries(ctl).map(([k, el]) => [k, el.value])));
    body.innerHTML = '';
    body.append(h('div', { class: 'actions wrap' }, ...Object.values(ctl), h('button', { class: 'btn small primary', onclick: apply }, 'Filter'), h('a', { class: 'btn small', href: '/api/admin/export/attempts.csv' }, '⬇ CSV')),
      attemptTable(d.attempts), pager(d.total, d.page, d.size, params));
  }
  async function attemptDetail(body, id) {
    const { attempt: a, exam } = await api('GET', `/admin/attempts/${id}`);
    body.innerHTML = '';
    body.append(h('div', { class: 'crumbs' }, link('/admin/attempts', 'Attempts'), ' / ', `#${a.id}`));
    body.append(h('div', { class: 'score-report card' }, h('div', { class: 'sr-left' }, h('div', {}, link(`/admin/users/${a.userId}`, `${a.name || ''} <${a.email}>`)), h('h2', {}, exam ? `${exam.certCode} ${exam.title}` : a.examId),
      h('div', { class: 'small muted' }, `${a.mode} · ${a.status} · started ${fmtDate(a.startedAt)} · finished ${fmtDate(a.finishedAt)} · time ${fmtDur(a.elapsedSec)} / ${fmtDur(a.timeLimitSec)} · revealed ${a.revealed}`)),
      h('div', { class: 'sr-score' }, h('div', { class: `sr-num ${a.passed ? 'ok' : 'bad'}` }, a.score === null ? '–' : a.score)),
      h('div', {}, h('button', { class: 'btn small danger', onclick: async () => { if (await confirm('Delete attempt', 'Delete this attempt permanently?', 'Delete', true)) { await api('DELETE', `/admin/attempts/${a.id}`); nav('/admin/attempts'); } } }, 'Delete'))));
    if (!exam) return;
    const res = a.result; const st = a.state || {};
    if (res) body.append(h('h3', {}, 'Skill areas'), ...res.domains.filter(d => d.max).map(d => h('div', { class: 'domain-row compact' }, h('div', { class: 'domain-name small' }, d.name), meter(d.pct, { pass: d.pct >= 70 }), h('div', { class: 'domain-pct small' }, `${d.pct}%`))));
    const itemBy = res ? Object.fromEntries(res.items.map(i => [i.id, i])) : {};
    let n = 0;
    const rows = [];
    exam.sections.forEach(sec => ((st.order && st.order[sec.id]) || sec.questions.map(q => q.id)).forEach(qid => {
      const q = sec.questions.find(x => x.id === qid); if (!q) return; n++;
      const it = itemBy[q.id] || {}; const resp = (st.responses || {})[q.id];
      const sc2 = window.Scoring.scoreQuestion(q, resp);
      const det = h('details', {}, h('summary', {}, q.stem.replace(/[#*`>|]/g, '').slice(0, 90) + '…'));
      det.addEventListener('toggle', () => { if (det.open && det.childElementCount === 1) det.append(window.QView.render(q, { response: resp, optOrder: (st.optOrder || {})[q.id], readonly: true, reveal: true }), window.QView.explanation(q, { response: resp, optOrder: (st.optOrder || {})[q.id] })); });
      rows.push(h('tr', {}, h('td', {}, n), h('td', {}, h('span', { class: `badge ${sc2.correct ? 'ok' : sc2.points ? 'part' : 'bad'}` }, `${sc2.points}/${sc2.max}`)), h('td', { class: 'small' }, q.domain), h('td', { class: 'small' }, `${Math.round((st.times || {})[q.id] || it.time || 0)}s`), h('td', {}, (st.flags || {})[q.id] ? '⚑' : ''), h('td', {}, (st.revealed || {})[q.id] ? '💡' : ''), h('td', {}, det)));
    }));
    body.append(h('h3', {}, 'Answers'), tbl(['#', 'Points', 'Domain', 'Time', '⚑', '💡', 'Question'], rows));
  }

  // ---------- item analysis ----------
  async function items(body, params) {
    const { catalog } = await api('GET', '/admin/settings');
    const exams = catalog.flatMap(c => c.exams.map(e => ({ ...e, code: c.code })));
    const examId = params.get('exam') || (exams[0] || {}).id;
    const sel = h('select', { onchange: e => setQuery({ exam: e.target.value }) }, ...exams.map(e => h('option', { value: e.id, selected: e.id === examId }, `${e.code} ${e.title}`)));
    body.innerHTML = '';
    body.append(h('div', { class: 'actions' }, sel, examId ? h('a', { class: 'btn small', href: `/key/${examId}`, 'data-link': '' }, 'Answer key') : null));
    if (!examId) return;
    const d = await api('GET', `/admin/questions?exam=${examId}`);
    let sort = params.get('sort') || 'no';
    const sorted = d.items.slice().sort((a, b) => (sort === 'hard' ? (a.pctPoints ?? 999) - (b.pctPoints ?? 999) : sort === 'reports' ? b.reports - a.reports : sort === 'reveal' ? (b.revealRate ?? -1) - (a.revealRate ?? -1) : sort === 'time' ? (b.avgTime ?? -1) - (a.avgTime ?? -1) : a.no - b.no));
    const sortSel = h('select', { onchange: e => setQuery({ exam: examId, sort: e.target.value }) }, ...[['no', 'Exam order'], ['hard', 'Hardest first'], ['reveal', 'Most revealed'], ['time', 'Slowest'], ['reports', 'Most reported']].map(([v, l]) => h('option', { value: v, selected: v === sort }, l)));
    body.append(h('p', { class: 'muted small' }, `${d.attempts} completed attempt(s). % points = average share of points earned (difficulty index). Items under 30% or with reports deserve a review.`), h('div', { class: 'actions' }, sortSel),
      tbl(['#', 'Type', 'Domain', 'Question', 'n', '% correct', '% points', 'Avg time', 'Revealed', 'Blank', 'Reports'], sorted.map(i => h('tr', { class: (i.pctPoints !== null && i.pctPoints < 30) || i.reports ? 'warn' : '' }, h('td', {}, i.no), h('td', { class: 'small' }, i.type), h('td', { class: 'small' }, i.domain), h('td', { class: 'small' }, link(`/key/${examId}#q-${i.id}`, i.stem.slice(0, 110))),
        h('td', {}, i.attempts), h('td', {}, i.pctCorrect ?? '–'), h('td', {}, i.pctPoints ?? '–'), h('td', {}, i.avgTime === null ? '–' : `${i.avgTime}s`), h('td', {}, i.revealRate === null ? '–' : `${i.revealRate}%`), h('td', {}, i.unanswered), h('td', {}, i.reports ? link(`/admin/reports`, String(i.reports)) : '')))));
  }

  // ---------- labs ----------
  async function labs(body, params) {
    const d = await api('GET', `/admin/lab-attempts?${qs({ page: Number(params.get('page')) || 1, size: 50, status: params.get('status') || '' })}`);
    body.innerHTML = '';
    body.append(h('h2', {}, 'Lab statistics'), tbl(['Lab', 'Completed', 'Avg tasks passed', 'Avg time'], d.stats.map(s => h('tr', {}, h('td', {}, s.title), h('td', {}, s.attempts), h('td', {}, `${s.avgPct}%`), h('td', {}, `${s.avgMin} min`)))),
      h('h2', {}, 'Lab attempts'), tbl(['User', 'Started', 'Lab', 'Status', 'Tasks', 'Time', '💡', ''], d.attempts.map(l => h('tr', {}, h('td', {}, link(`/admin/users/${l.userId}`, l.name || l.email)), h('td', { class: 'small' }, fmtDate(l.startedAt)), h('td', {}, `${l.cert} ${l.title}`), h('td', {}, l.status.replace('_', ' ')), h('td', {}, l.passed === null ? '–' : `${l.passed}/${l.total}`), h('td', {}, fmtDur(l.elapsedSec)), h('td', {}, l.revealed || ''), h('td', {}, link(`/admin/labs/${l.id}`, 'Details'))))),
      pager(d.total, d.page, d.size, params));
  }
  async function labDetail(body, id) {
    const { attempt: l } = await api('GET', `/admin/lab-attempts/${id}`);
    body.innerHTML = '';
    body.append(h('div', { class: 'crumbs' }, link('/admin/labs', 'Labs'), ' / ', `#${l.id}`),
      h('div', { class: 'card' }, h('h2', {}, l.title), h('p', { class: 'small muted' }, `${l.name || ''} <${l.email}> · ${l.status} · started ${fmtDate(l.startedAt)} · time ${fmtDur(l.elapsedSec)} · tasks ${l.passed === null ? '–' : `${l.passed}/${l.total}`} · solutions revealed ${l.revealed}`)),
      l.result ? [h('h3', {}, 'Task results'), ...l.result.tasks.map(t => h('div', { class: `card lab-task-result ${t.passed ? 'ok' : 'bad'}` }, h('strong', {}, `${t.passed ? '✅' : '❌'} ${t.title}`), h('ul', { class: 'checks small' }, ...t.checks.map(c => h('li', { class: c.passed ? 'ok' : 'bad' }, `${c.passed ? '✓' : '✗'} ${c.label}`)))))] : null,
      h('h3', {}, 'Cloud Shell history'), l.cli.length ? h('pre', { class: 'p-json' }, l.cli.map(c => `${c.ok ? ' ' : '✗'} ${c.cmd}`).join('\n')) : h('p', { class: 'muted' }, 'No commands.'),
      h('h3', {}, 'Portal activity'), tbl(['#', 'Operation', 'Target', 'Result', 'Detail'], l.activity.map(x => h('tr', {}, h('td', {}, x.n), h('td', {}, x.op), h('td', {}, x.target), h('td', { class: x.ok ? 'ok' : 'bad' }, x.ok ? 'OK' : 'Failed'), h('td', { class: 'small' }, x.detail)))));
  }

  // ---------- reports ----------
  async function reports(body, params) {
    const status = params.get('status') || 'open';
    const d = await api('GET', `/admin/reports?status=${status}`);
    const sel = h('select', { onchange: e => setQuery({ status: e.target.value }) }, ...['open', 'fixed', 'rejected', 'all'].map(s => h('option', { value: s, selected: s === status }, s)));
    body.innerHTML = '';
    body.append(h('div', { class: 'actions' }, sel), ...d.reports.filter(r => status === 'all' || r.status === status).map(r => {
      const note = h('textarea', { rows: 2, placeholder: 'Admin note' }, r.adminNote);
      const upd = async st => { await api('PATCH', `/admin/reports/${r.id}`, { status: st, adminNote: note.value }); toast('Updated', 'ok'); nav(location.pathname + location.search); };
      return h('div', { class: 'card report' }, h('div', { class: 'small muted' }, `${fmtDate(r.createdAt)} · ${r.name || r.email} · ${r.examTitle} · `, link(`/key/${r.examId}#q-${r.questionId}`, r.questionId), ` · ${r.status}`),
        h('blockquote', {}, r.message), h('details', {}, h('summary', { class: 'small' }, 'Question'), h('div', { class: 'md small', html: md(r.stem) })), note,
        h('div', { class: 'actions' }, h('button', { class: 'btn small primary', onclick: () => upd('fixed') }, 'Mark fixed'), h('button', { class: 'btn small', onclick: () => upd('rejected') }, 'Reject'), h('button', { class: 'btn small ghost', onclick: () => upd('open') }, 'Re-open')));
    }), d.reports.length ? null : h('p', { class: 'muted' }, 'No reports.'));
  }

  // ---------- content (enable/disable, durations) ----------
  async function contentPage(body) {
    const { settings: s, catalog } = await api('GET', '/admin/settings');
    const co = JSON.parse(JSON.stringify(s.certOverrides || {})); const eo = JSON.parse(JSON.stringify(s.examOverrides || {})); const lo = JSON.parse(JSON.stringify(s.labOverrides || {}));
    const num = (obj, id, k, val, ph) => h('input', { type: 'number', class: 'narrow-input', value: (obj[id] || {})[k] ?? '', placeholder: ph, oninput: e => { obj[id] = obj[id] || {}; if (e.target.value === '') delete obj[id][k]; else obj[id][k] = Number(e.target.value); } });
    const chk = (obj, id, enabled) => h('input', { type: 'checkbox', checked: enabled, onchange: e => { obj[id] = obj[id] || {}; obj[id].enabled = e.target.checked; } });
    body.innerHTML = '';
    body.append(h('p', { class: 'muted' }, 'Certifications are modules: each one is a folder in content/<cert>/ (cert.json, exams/*.json, labs/*.json). Add a folder and select Reload content, or disable modules here without deleting them.'),
      h('div', { class: 'actions' }, h('button', { class: 'btn small', onclick: async () => { await api('POST', '/admin/content/reload'); toast('Content reloaded', 'ok'); nav('/admin/content'); } }, '⟳ Reload content from disk')));
    catalog.forEach(c => {
      body.append(h('div', { class: 'card' }, h('h3', {}, h('label', {}, chk(co, c.id, c.enabled), ` ${c.code}: ${c.name}`)),
        h('div', { class: 'actions' }, h('label', { class: 'small' }, 'Duration (min) ', num(co, c.id, 'durationMin', null, String(c.durationMin))), h('label', { class: 'small' }, 'Passing score ', num(co, c.id, 'passingScore', null, String(c.passingScore)))),
        tbl(['Enabled', 'Exam', 'Questions', 'Duration override (min)', ''], c.exams.map(e => h('tr', {}, h('td', {}, chk(eo, e.id, e.enabled)), h('td', {}, e.title), h('td', {}, e.questions), h('td', {}, num(eo, e.id, 'durationMin', null, String(e.durationMin))), h('td', {}, h('a', { href: `/key/${e.id}`, 'data-link': '' }, 'Preview'))))),
        c.labs.length ? tbl(['Enabled', 'Lab', 'Tasks', 'Minutes'], c.labs.map(l => h('tr', {}, h('td', {}, chk(lo, l.id, l.enabled)), h('td', {}, l.title), h('td', {}, l.tasks), h('td', {}, l.durationMin)))) : null));
    });
    body.append(h('button', { class: 'btn primary', onclick: async () => { await api('PUT', '/admin/settings', { certOverrides: co, examOverrides: eo, labOverrides: lo }); toast('Saved', 'ok'); nav('/admin/content'); } }, 'Save content settings'));
  }

  // ---------- settings ----------
  async function settings(body) {
    const { settings: s, driver } = await api('GET', '/admin/settings');
    const el = {
      registrationOpen: h('input', { type: 'checkbox', checked: s.registrationOpen }), inviteCode: h('input', { value: s.inviteCode || '', placeholder: 'empty = no code needed' }),
      allowRevealInExamMode: h('input', { type: 'checkbox', checked: s.allowRevealInExamMode }), shuffleQuestions: h('input', { type: 'checkbox', checked: s.shuffleQuestions }), shuffleOptions: h('input', { type: 'checkbox', checked: s.shuffleOptions }),
      siteNotice: h('textarea', { rows: 2, placeholder: 'Banner shown on every page (markdown inline)' }, s.siteNotice || ''),
    };
    const row = (label, input, help) => h('label', { class: input.type === 'checkbox' ? 'field inline' : 'field' }, input.type === 'checkbox' ? [input, h('span', {}, ` ${label}`)] : [h('span', {}, label), input], help ? h('div', { class: 'small muted' }, help) : null);
    body.innerHTML = '';
    body.append(h('div', { class: 'card form' }, h('h3', {}, 'Access'), row('Open registration', el.registrationOpen, 'When off, only administrators can create accounts.'), row('Invite code', el.inviteCode, 'If set, new users must enter this code to register.'),
      h('h3', {}, 'Exam behaviour'), row('Allow “Show answer” in exam-simulation mode', el.allowRevealInExamMode, 'Practice mode always has it.'), row('Shuffle question order within standard sections (new attempts)', el.shuffleQuestions), row('Shuffle answer options of multiple-choice questions (new attempts)', el.shuffleOptions),
      h('h3', {}, 'Site'), row('Site notice', el.siteNotice),
      h('button', { class: 'btn primary', onclick: async () => { await api('PUT', '/admin/settings', { registrationOpen: el.registrationOpen.checked, inviteCode: el.inviteCode.value.trim(), allowRevealInExamMode: el.allowRevealInExamMode.checked, shuffleQuestions: el.shuffleQuestions.checked, shuffleOptions: el.shuffleOptions.checked, siteNotice: el.siteNotice.value.trim() }); toast('Settings saved', 'ok'); } }, 'Save settings'),
      h('p', { class: 'small muted' }, `Database: ${driver}`)));
  }

  async function audit(body) {
    const d = await api('GET', '/admin/audit');
    body.innerHTML = '';
    body.append(tbl(['When', 'Admin', 'Action', 'Detail'], d.audit.map(a => h('tr', {}, h('td', { class: 'small' }, fmtDate(a.at)), h('td', {}, a.admin || '–'), h('td', {}, a.action), h('td', { class: 'small' }, JSON.stringify(a.detail))))));
  }

  window.Admin = { run };
})();
