// Simulated Azure portal + Cloud Shell for hands-on labs. All state lives in an engine "env" object
// (see engine.js) that is autosaved to the server and graded there when the lab ends.
(function () {
  const { h, md, api, toast, modal, confirm, fmtDur } = window.UI;
  const E = window.LabEngine;
  const T = E.TYPES;
  const locName = k => (E.LOCATIONS.find(l => l[0] === k) || [k, k])[1];
  const CATS = ['Compute', 'Containers', 'Networking', 'Storage', 'Databases', 'Security', 'Identity', 'Monitoring', 'Management'];
  const ICON = { storage: '🗄️', vnet: '🔗', shield: '🛡️', ip: '🌐', route: '🧭', nat: '↗️', lb: '⚖️', bastion: '🏰', dns: '📇', vm: '🖥️', avset: '🧩', vmss: '🖥️', plan: '📋', web: '🌍', container: '📦', registry: '📦', app: '🧱', key: '🔑', identity: '🪪', logs: '📈', bell: '🔔', vault: '🧰', sql: '🛢️', cosmos: '🪐', globe: '🌐', money: '💰', pe: '🔒', snapshot: '📸', gateway: '🚪', lgw: '🏢', conn: '🔌', flowlog: '🌊' };
  ['Web', 'Integration', 'Backup'].forEach(c => { if (!CATS.includes(c)) CATS.push(c); }); // AZ-305 labs 4-6: categories of the added resource types
  Object.assign(ICON, { bus: '📨', grid: '⚡', func: 'ƒ', api: '🚪', redis: '🧠', defender: '🛡️', pool: '🛢️' }); // AZ-305 labs 4-6
  const icon = t => ICON[(T[t] || {}).icon] || '▫️';

  async function run(root, attemptId) {
    root.innerHTML = '';
    root.append(h('div', { class: 'loading' }, 'Starting lab environment…'));
    let attempt; let lab;
    try {
      attempt = (await api('GET', `/lab-attempts/${attemptId}`)).attempt;
      if (attempt.status !== 'in_progress') { window.App.navigate(`/lab-result/${attempt.id}`, true); return; }
      lab = (await api('GET', `/labs/${attempt.labId}`)).lab;
    } catch (e) { root.innerHTML = ''; root.append(h('p', { class: 'error page' }, e.message)); return; }

    const st = attempt.state || {};
    const env = st.env || E.initialEnv(lab);
    st.env = env; st.revealed = st.revealed || {}; st.cli = st.cli || []; st.checks = st.checks || {};
    let elapsed = attempt.elapsedSec || 0; let last = Date.now(); let dirty = false; let finished = false; let warned = false;
    const limit = attempt.timeLimitSec;
    const nav = []; // blade stack
    let shellOpen = !!st.shellOpen; let tasksOpen = st.tasksOpen !== false;

    const touch = () => { dirty = true; };
    async function save(force) {
      if (finished || (!dirty && !force)) return;
      dirty = false;
      try { await api('PUT', `/lab-attempts/${attempt.id}`, { state: st, elapsedSec: Math.round(elapsed) }); } catch (e) { dirty = true; }
    }
    const saveTimer = setInterval(() => save(), 10000);
    const timer = setInterval(() => {
      const n = Date.now(); elapsed += (n - last) / 1000; last = n;
      const left = limit - elapsed;
      timerEl.textContent = left >= 0 ? fmtDur(left) : `-${fmtDur(-left)}`;
      timerEl.classList.toggle('low', left < 300);
      if (left < 0 && !warned) { warned = true; toast('Lab time is up. You can keep working – overtime is recorded – or end the lab.', 'warn'); }
    }, 1000);
    const unload = () => { if (!finished) fetch(`/api/lab-attempts/${attempt.id}`, { method: 'PUT', keepalive: true, headers: { 'content-type': 'application/json', 'x-exam': '1' }, body: JSON.stringify({ state: st, elapsedSec: Math.round(elapsed) }) }).catch(() => {}); };
    window.addEventListener('beforeunload', unload);
    function cleanup() { clearInterval(saveTimer); clearInterval(timer); window.removeEventListener('beforeunload', unload); }
    window.__labCleanup = () => { save(true); cleanup(); };

    // ---------- layout ----------
    const timerEl = h('span', { class: 'p-timer' }, fmtDur(limit - elapsed));
    const search = h('input', { class: 'p-search', placeholder: 'Search resources, services and docs (G+/)', 'aria-label': 'Search' });
    const top = h('header', { class: 'p-top' },
      h('div', { class: 'p-brand' }, h('span', { class: 'p-waffle' }, '☰'), 'Microsoft Azure', h('span', { class: 'p-sim' }, 'Lab simulation')),
      h('div', { class: 'p-search-wrap' }, search),
      h('div', { class: 'p-top-right' },
        h('button', { type: 'button', class: 'p-topbtn', title: 'Cloud Shell', onclick: () => toggleShell() }, '>_'),
        h('span', { class: 'p-user' }, `labadmin@${env.tenant.domain}`),
        h('span', { class: 'p-clock' }, '⏱ ', timerEl),
        h('button', { type: 'button', class: 'p-topbtn', onclick: () => { tasksOpen = !tasksOpen; st.tasksOpen = tasksOpen; layout(); } }, 'Tasks'),
        h('button', { type: 'button', class: 'p-end', onclick: endLab }, 'End lab')));
    const side = h('nav', { class: 'p-side' });
    const crumbs = h('div', { class: 'p-crumbs' });
    const blade = h('div', { class: 'p-blade' });
    const content = h('section', { class: 'p-content' }, crumbs, blade);
    const taskPane = h('aside', { class: 'p-tasks' });
    const shell = h('div', { class: 'p-shell' });
    const mainArea = h('div', { class: 'p-main' }, side, content, taskPane);
    const wrap = h('div', { class: 'p-wrap' }, top, mainArea, shell);
    root.innerHTML = ''; root.append(wrap);

    search.addEventListener('keydown', e => { if (e.key === 'Enter') { go({ v: 'search', q: search.value.trim() }); } });

    // ---------- side menu ----------
    function drawSide() {
      side.innerHTML = '';
      const item = (ico, label, view) => h('button', { type: 'button', class: 'p-side-item', onclick: () => { nav.length = 0; go(view); } }, h('span', { class: 'p-ico' }, ico), h('span', {}, label));
      side.append(...[item('➕', 'Create a resource', { v: 'create' }), item('🏠', 'Home', { v: 'home' }), item('📋', 'All resources', { v: 'list' }), item('📦', 'Resource groups', { v: 'rgs' }),
        h('div', { class: 'p-side-sep' }),
        item('🖥️', 'Virtual machines', { v: 'list', type: 'vm' }), item('🔗', 'Virtual networks', { v: 'list', type: 'vnet' }), item('🗄️', 'Storage accounts', { v: 'list', type: 'storageAccount' }), item('🌍', 'App Services', { v: 'list', type: 'webApp' }),
        h('div', { class: 'p-side-sep' }),
        item('🪪', 'Microsoft Entra ID', { v: 'entra' }), item('🔑', 'Subscriptions', { v: 'sub' }), item('🏢', 'Management groups', { v: 'mgs' }),
        item('📜', 'Policy', { v: 'policy' }), item('📈', 'Monitor', { v: 'list', cat: 'Monitoring' }), item('🔭', 'Network Watcher', { v: 'netwatcher' }), item('💰', 'Cost Management', { v: 'list', type: 'budget' }), item('🕘', 'Activity log', { v: 'activity' })].filter(Boolean));
    }

    // ---------- navigation ----------
    function go(view, push = true) {
      if (push) nav.push(view);
      drawCrumbs(); blade.innerHTML = '';
      try { VIEWS[view.v](view); } catch (e) { blade.append(h('p', { class: 'error' }, e.message)); console.error(e); }
      blade.scrollTop = 0;
    }
    function back() { nav.pop(); go(nav[nav.length - 1] || { v: 'home' }, false); }
    function refresh() { go(nav[nav.length - 1] || { v: 'home' }, false); }
    function drawCrumbs() {
      crumbs.innerHTML = '';
      crumbs.append(h('a', { href: '#', onclick: e => { e.preventDefault(); nav.length = 0; go({ v: 'home' }); } }, 'Home'));
      nav.forEach((v, i) => { if (i === 0 && v.v === 'home') return; crumbs.append(' › ', h('a', { href: '#', onclick: e => { e.preventDefault(); nav.length = i + 1; go(v, false); } }, viewTitle(v))); });
    }
    function viewTitle(v) {
      switch (v.v) {
        case 'home': return 'Home'; case 'create': return v.type ? `Create ${T[v.type].label.toLowerCase()}` : 'Create a resource';
        case 'list': return v.type ? T[v.type].plural : v.cat || 'All resources'; case 'rgs': return 'Resource groups'; case 'rg': return v.name; case 'res': return v.name;
        case 'entra': return 'Microsoft Entra ID'; case 'user': return v.upn.split('@')[0]; case 'group': return v.name; case 'sub': return env.subscription.name;
        case 'policy': return 'Policy'; case 'netwatcher': return 'Network Watcher'; case 'activity': return 'Activity log'; case 'mgs': return 'Management groups'; case 'mg': return v.name; case 'search': return `Search “${v.q}”`;
        default: return v.v;
      }
    }
    const findRes = v => env.resources.find(r => r.type === v.type && r.name === v.name && r.resourceGroup === (v.rg || ''));
    const resView = r => ({ v: 'res', type: r.type, name: r.name, rg: r.resourceGroup });
    function result(r, okMsg, after) {
      if (!r.ok) { toast(r.error, 'err'); return false; }
      touch(); toast(okMsg || 'Succeeded', 'ok');
      if (after) after(); else refresh();
      return true;
    }
    const titleBar = (title, sub, ...actions) => h('div', { class: 'p-title' }, h('div', {}, h('h1', {}, title), sub ? h('div', { class: 'p-subtitle' }, sub) : null), h('div', { class: 'p-actions' }, ...actions));
    const cmd = (label, fn, cls = '') => h('button', { type: 'button', class: `p-cmd ${cls}`, onclick: fn }, label);
    const table = (heads, rows, empty = 'No items to display') => h('div', { class: 'p-table-wrap' }, h('table', { class: 'p-table' }, h('thead', {}, h('tr', {}, ...heads.map(x => h('th', {}, x)))), h('tbody', {}, ...(rows.length ? rows : [h('tr', {}, h('td', { colspan: heads.length, class: 'muted' }, empty))]))));
    const a = (text, fn) => h('a', { href: '#', onclick: e => { e.preventDefault(); fn(); } }, text);

    // ---------- form engine ----------
    // fields: engine field defs. values: object. Returns { el, values, validate }
    function form(fields, values, opts = {}) {
      const el = h('div', { class: 'p-form' });
      function draw() {
        el.innerHTML = '';
        fields.forEach(f => {
          if (opts.only && !opts.only(f)) return;
          const id = `f-${Math.random().toString(36).slice(2)}`;
          const v = values[f.k];
          let input;
          const set = val => { values[f.k] = val; if (fields.some(x => x.of === f.k)) draw(); };
          switch (f.kind) {
            case 'bool': input = h('input', { type: 'checkbox', id, checked: !!v, onchange: e => set(e.target.checked) }); break;
            case 'number': input = h('input', { type: 'number', id, value: v === null || v === undefined ? '' : v, min: f.min, max: f.max, oninput: e => set(e.target.value === '' ? '' : Number(e.target.value)) }); break;
            case 'select': input = h('select', { id, onchange: e => set(e.target.value) }, ...f.options.map(o => h('option', { value: o, selected: o === v }, (f.labels && f.labels[o]) || o || '(none)'))); break;
            case 'multi': case 'locations': case 'vmSizes': case 'types': {
              const opts2 = f.kind === 'locations' ? E.LOCATIONS.map(l => [l[0], l[1]]) : f.kind === 'vmSizes' ? E.VM_SIZES.map(x => [x, x]) : f.kind === 'types' ? Object.values(T).map(t => [t.provider, `${t.label} (${t.provider})`]) : f.options.map(x => [x, x]);
              const cur = Array.isArray(v) ? v : [];
              input = h('div', { class: 'p-multi', id }, ...opts2.map(([val, lab]) => h('label', { class: 'p-chk' }, h('input', { type: 'checkbox', checked: cur.includes(val), onchange: e => { const s = new Set(Array.isArray(values[f.k]) ? values[f.k] : []); if (e.target.checked) s.add(val); else s.delete(val); values[f.k] = [...s]; } }), ' ', lab)));
              break;
            }
            case 'list': case 'cidrs': case 'ips': input = h('input', { type: 'text', id, value: Array.isArray(v) ? v.join(', ') : (v || ''), oninput: e => set(e.target.value) }); break;
            case 'ref': {
              const items = env.resources.filter(r => r.type === f.ref);
              input = h('select', { id, onchange: e => set(e.target.value) }, h('option', { value: '' }, f.optional ? '(none)' : 'Select…'), ...items.map(r => h('option', { value: r.name, selected: r.name === v }, `${r.name}${r.resourceGroup ? ` (${r.resourceGroup})` : ''}`)));
              break;
            }
            case 'subnet': {
              const vn = env.resources.find(r => r.type === 'vnet' && r.name === values[f.of]);
              input = h('select', { id, onchange: e => set(e.target.value) }, h('option', { value: '' }, vn ? (f.optional ? '(none)' : 'Select…') : 'Select a virtual network first'), ...(vn ? vn.props.subnets.map(s => h('option', { value: s.name, selected: s.name === v }, `${s.name} (${s.prefix})`)) : []));
              break;
            }
            case 'principal': {
              input = h('select', { id, onchange: e => set(e.target.value) }, h('option', { value: '' }, 'Select…'),
                h('optgroup', { label: 'Users' }, ...env.users.map(u => h('option', { value: u.upn, selected: u.upn === v }, `${u.displayName} (${u.upn})`))),
                h('optgroup', { label: 'Groups' }, ...env.groups.map(g => h('option', { value: g.name, selected: g.name === v }, g.name))),
                h('optgroup', { label: 'Managed identities' }, ...env.resources.filter(r => r.type === 'userAssignedIdentity' || (r.props && r.props.systemAssignedIdentity)).map(r => h('option', { value: r.name, selected: r.name === v }, `${r.name} (${r.type === 'userAssignedIdentity' ? 'user-assigned' : 'system-assigned'})`))));
              break;
            }
            case 'textarea': input = h('textarea', { id, rows: 3, oninput: e => set(e.target.value) }, v || ''); break;
            default: input = h('input', { type: 'text', id, value: v === undefined || v === null ? '' : v, placeholder: f.placeholder || '', oninput: e => set(e.target.value) });
          }
          const required = !f.optional && f.def === undefined && f.kind !== 'bool';
          el.append(h('div', { class: `p-field ${f.kind === 'bool' ? 'inline' : ''}` },
            h('label', { for: id }, f.label, required ? h('span', { class: 'req' }, ' *') : null),
            h('div', { class: 'p-input' }, input, f.help ? h('div', { class: 'p-help' }, f.help) : null)));
        });
      }
      draw();
      return { el, values, redraw: draw };
    }
    const defaults = fields => Object.fromEntries(fields.map(f => [f.k, f.def !== undefined ? E.clone(f.def) : f.kind === 'bool' ? false : '']));
    const tagsEditor = tags => {
      const rows = h('div', { class: 'p-tags' });
      const data = Object.entries(tags || {}).map(([k, v]) => ({ k, v }));
      const draw = () => {
        rows.innerHTML = '';
        data.forEach((t, i) => rows.append(h('div', { class: 'p-tag-row' }, h('input', { placeholder: 'Name', value: t.k, oninput: e => { t.k = e.target.value; } }), h('span', {}, ':'), h('input', { placeholder: 'Value', value: t.v, oninput: e => { t.v = e.target.value; } }), h('button', { type: 'button', class: 'p-x', title: 'Delete', onclick: () => { data.splice(i, 1); draw(); } }, '🗑'))));
        rows.append(h('button', { type: 'button', class: 'p-link', onclick: () => { data.push({ k: '', v: '' }); draw(); } }, '+ Add tag'));
      };
      draw();
      return { el: rows, get: () => Object.fromEntries(data.filter(t => t.k.trim()).map(t => [t.k.trim(), t.v])) };
    };

    // ---------- views ----------
    const VIEWS = {
      home() {
        blade.append(titleBar('Azure services'),
          h('div', { class: 'p-tiles' }, tile('➕', 'Create a resource', () => go({ v: 'create' })), tile('🖥️', 'Virtual machines', () => go({ v: 'list', type: 'vm' })), tile('📦', 'Resource groups', () => go({ v: 'rgs' })), tile('🗄️', 'Storage accounts', () => go({ v: 'list', type: 'storageAccount' })), tile('🔗', 'Virtual networks', () => go({ v: 'list', type: 'vnet' })), tile('🪪', 'Microsoft Entra ID', () => go({ v: 'entra' })), tile('📜', 'Policy', () => go({ v: 'policy' })), tile('>_', 'Cloud Shell', () => toggleShell(true))),
          h('h2', {}, 'Resources'), resourceTable(env.resources.slice(0, 50)));
      },
      search(v) {
        const q = v.q.toLowerCase();
        const res = env.resources.filter(r => r.name.toLowerCase().includes(q));
        const svc = Object.entries(T).filter(([, t]) => t.label.toLowerCase().includes(q) || t.plural.toLowerCase().includes(q));
        const extra = [['management groups', '🏢', 'Management groups', { v: 'mgs' }], ['subscriptions', '🔑', 'Subscriptions', { v: 'sub' }], ['microsoft entra id users groups', '🪪', 'Microsoft Entra ID', { v: 'entra' }], ['policy', '📜', 'Policy', { v: 'policy' }]].filter(([k]) => k.includes(q));
        blade.append(titleBar(`Results for “${v.q}”`), h('h3', {}, 'Services'), h('div', { class: 'p-tiles' }, ...extra.map(([, ic, label, to]) => tile(ic, label, () => go(to))), ...svc.map(([k, t]) => tile(icon(k), t.plural, () => go({ v: 'list', type: k })))), h('h3', {}, 'Resources'), resourceTable(res),
          env.users.some(u => u.displayName.toLowerCase().includes(q)) ? [h('h3', {}, 'Users'), ...env.users.filter(u => u.displayName.toLowerCase().includes(q)).map(u => h('div', {}, a(u.displayName, () => go({ v: 'user', upn: u.upn }))))] : null);
      },
      create(v) {
        if (!v.type) {
          const grid = h('div', { class: 'p-market' });
          CATS.forEach(c => { const ts = Object.entries(T).filter(([, t]) => t.category === c); if (!ts.length) return; grid.append(h('div', { class: 'p-market-cat' }, h('h3', {}, c), ...ts.map(([k, t]) => h('button', { type: 'button', class: 'p-market-item', onclick: () => go({ v: 'create', type: k }) }, h('span', { class: 'p-ico' }, icon(k)), t.label)))); });
          blade.append(titleBar('Create a resource', 'Select a service'), grid);
          return;
        }
        createForm(v.type, v.rg);
      },
      list(v) {
        let items = env.resources;
        if (v.type) items = items.filter(r => r.type === v.type);
        if (v.cat) items = items.filter(r => T[r.type].category === v.cat);
        const actions = v.type ? [cmd('+ Create', () => go({ v: 'create', type: v.type }), 'primary')] : v.cat ? Object.entries(T).filter(([, t]) => t.category === v.cat).map(([k, t]) => cmd(`+ ${t.label}`, () => go({ v: 'create', type: k }))) : [cmd('+ Create', () => go({ v: 'create' }), 'primary')];
        blade.append(titleBar(v.type ? T[v.type].plural : v.cat || 'All resources', `${items.length} record(s)`, ...actions), resourceTable(items));
      },
      rgs() {
        blade.append(titleBar('Resource groups', env.subscription.name, cmd('+ Create', createRg, 'primary')),
          table(['Name', 'Location', 'Resources', 'Tags'], env.resourceGroups.map(g => h('tr', {}, h('td', {}, a(`📦 ${g.name}`, () => go({ v: 'rg', name: g.name }))), h('td', {}, locName(g.location)), h('td', {}, env.resources.filter(r => r.resourceGroup === g.name).length), h('td', { class: 'small' }, tagText(g.tags))))));
      },
      rg(v) {
        const g = env.resourceGroups.find(x => x.name === v.name);
        if (!g) { blade.append(h('p', {}, 'Resource group not found.')); return; }
        const tab = v.tab || 'overview';
        const tabs = tabBar(['overview', 'Overview'], ['iam', 'Access control (IAM)'], ['tags', 'Tags'], ['locks', 'Locks'], ['policies', 'Policies'], ['deploy', 'Deployments']);
        blade.append(titleBar(g.name, `Resource group · ${locName(g.location)}`, cmd('+ Create', () => go({ v: 'create', rg: g.name }), 'primary'), cmd('🗑 Delete resource group', async () => {
          const typed = await promptText(`Delete ${g.name}`, `This deletes the resource group and ALL its resources. Type the resource group name to confirm.`);
          if (typed === null) return; if (typed !== g.name) return toast('The name does not match.', 'err');
          result(E.deleteResourceGroup(env, g.name), `Deleted ${g.name}`, () => back());
        }, 'danger')), tabs.el(tab, t => go({ ...v, tab: t }, false)));
        const scope = `rg:${g.name}`;
        if (tab === 'overview') blade.append(props([['Subscription', env.subscription.name], ['Location', locName(g.location)], ['Tags', tagText(g.tags) || '—']]), resourceTable(env.resources.filter(r => r.resourceGroup === g.name)));
        if (tab === 'iam') blade.append(iam(scope));
        if (tab === 'locks') blade.append(locks(scope));
        if (tab === 'policies') blade.append(policyList(scope));
        if (tab === 'deploy') blade.append(h('p', { class: 'muted' }, 'Deployment history is not simulated. Use the Activity log to review operations.'));
        if (tab === 'tags') { const te = tagsEditor(g.tags); blade.append(h('div', { class: 'p-card' }, te.el, cmd('Apply', () => result(E.updateResourceGroup(env, g.name, { tags: te.get() }), 'Tags saved'), 'primary'))); }
      },
      res(v) { resourceBlade(v); },
      entra(v) {
        const tab = v.tab || 'users';
        const tabs = tabBar(['overview', 'Overview'], ['users', 'Users'], ['groups', 'Groups']);
        blade.append(titleBar('Microsoft Entra ID', env.tenant.domain), tabs.el(tab, t => go({ ...v, tab: t }, false)));
        if (tab === 'overview') blade.append(props([['Tenant', env.tenant.name], ['Primary domain', env.tenant.domain], ['Users', env.users.length], ['Groups', env.groups.length]]));
        if (tab === 'users') {
          blade.append(h('div', { class: 'p-actions-row' }, cmd('+ New user', createUser, 'primary'), cmd('Invite external user', inviteGuest)),
            table(['Display name', 'User principal name', 'User type', 'Department', 'Job title', 'Usage location', 'Account'], env.users.map(u => h('tr', {}, h('td', {}, a(u.displayName, () => go({ v: 'user', upn: u.upn }))), h('td', { class: 'small' }, u.upn), h('td', {}, u.userType), h('td', {}, u.department || ''), h('td', {}, u.jobTitle || ''), h('td', {}, u.usageLocation || ''), h('td', {}, u.accountEnabled ? 'Enabled' : 'Disabled')))));
        }
        if (tab === 'groups') {
          blade.append(h('div', { class: 'p-actions-row' }, cmd('+ New group', createGroup, 'primary')),
            table(['Name', 'Group type', 'Membership type', 'Members'], env.groups.map(g => h('tr', {}, h('td', {}, a(g.name, () => go({ v: 'group', name: g.name }))), h('td', {}, g.type), h('td', {}, g.membership), h('td', {}, g.members.length)))));
        }
      },
      user(v) {
        const u = env.users.find(x => x.upn === v.upn);
        if (!u) { blade.append(h('p', {}, 'User not found.')); return; }
        const fields = [{ k: 'displayName', label: 'Display name', kind: 'text' }, { k: 'jobTitle', label: 'Job title', kind: 'text', optional: true }, { k: 'department', label: 'Department', kind: 'text', optional: true }, { k: 'city', label: 'City', kind: 'text', optional: true },
          { k: 'usageLocation', label: 'Usage location (country code, e.g. NO, US)', kind: 'text', optional: true }, { k: 'manager', label: 'Manager (UPN)', kind: 'text', optional: true }, { k: 'accountEnabled', label: 'Account enabled', kind: 'bool' }, { k: 'licenses', label: 'Licenses (comma-separated, e.g. ENTERPRISEPREMIUM)', kind: 'list', optional: true }];
        const f = form(fields, { ...u, licenses: (u.licenses || []).join(', ') });
        const groups = env.groups.filter(g => g.members.includes(u.upn));
        blade.append(titleBar(u.displayName, `${u.upn} · ${u.userType}`, cmd('🗑 Delete', async () => { if (await confirm('Delete user', `Delete ${u.upn}?`, 'Delete', true)) result(E.deleteUser(env, u.upn), 'User deleted', back); }, 'danger')),
          h('div', { class: 'p-card' }, h('h3', {}, 'Properties'), f.el, cmd('Save', () => result(E.updateUser(env, u.upn, f.values), 'User updated'), 'primary')),
          h('div', { class: 'p-card' }, h('h3', {}, 'Groups'), groups.length ? h('ul', {}, ...groups.map(g => h('li', {}, a(g.name, () => go({ v: 'group', name: g.name })), ` (${g.membership})`))) : h('p', { class: 'muted' }, 'Not a member of any group.')),
          h('div', { class: 'p-card' }, h('h3', {}, 'Azure role assignments'), table(['Role', 'Scope'], E.effectiveRoles(env, u.upn, 'sub').concat(env.roleAssignments.filter(x => x.principal === u.upn && x.scope !== 'sub')).filter((x, i, arr) => arr.indexOf(x) === i).map(x => h('tr', {}, h('td', {}, x.role), h('td', {}, E.describeScope(env, x.scope)))))));
      },
      group(v) {
        const g = env.groups.find(x => x.name === v.name);
        if (!g) { blade.append(h('p', {}, 'Group not found.')); return; }
        blade.append(titleBar(g.name, `${g.type} group · ${g.membership}`, cmd('🗑 Delete', async () => { if (await confirm('Delete group', `Delete ${g.name}?`, 'Delete', true)) result(E.deleteGroup(env, g.name), 'Group deleted', back); }, 'danger')));
        if (g.membership !== 'Assigned') {
          const ta = h('textarea', { rows: 3, class: 'p-code' }, g.rule);
          blade.append(h('div', { class: 'p-card' }, h('h3', {}, 'Dynamic membership rule'), ta, h('div', { class: 'p-help' }, 'Example: (user.department -eq "Sales") -and (user.usageLocation -eq "NO")'), cmd('Save rule', () => result(E.updateGroup(env, g.name, { rule: ta.value }), 'Rule saved'), 'primary')));
        }
        const pick = h('select', {}, h('option', { value: '' }, 'Select a user or group…'), ...env.users.filter(u => !g.members.includes(u.upn)).map(u => h('option', { value: u.upn }, `${u.displayName} (${u.upn})`)), ...env.groups.filter(x => x !== g && !g.members.includes(x.name)).map(x => h('option', { value: x.name }, `Group: ${x.name}`)));
        blade.append(h('div', { class: 'p-card' }, h('h3', {}, `Members (${g.members.length})`),
          g.membership === 'Assigned' ? h('div', { class: 'p-actions-row' }, pick, cmd('+ Add member', () => pick.value && result(E.addMember(env, g.name, pick.value), 'Member added'), 'primary')) : h('p', { class: 'p-help' }, 'Members are calculated from the rule.'),
          table(['Member', ''], g.members.map(m => h('tr', {}, h('td', {}, m), h('td', {}, g.membership === 'Assigned' ? a('Remove', () => result(E.removeMember(env, g.name, m), 'Member removed')) : ''))))));
        blade.append(h('div', { class: 'p-card' }, h('h3', {}, 'Properties'), props([['Description', g.description || '—'], ['Owners', (g.owners || []).join(', ') || '—'], ['Microsoft Entra roles can be assigned to the group', g.assignableToRoles ? 'Yes' : 'No']])));
      },
      sub(v) {
        const tab = v.tab || 'overview';
        const tabs = tabBar(['overview', 'Overview'], ['iam', 'Access control (IAM)'], ['policies', 'Policies'], ['locks', 'Resource locks'], ['budgets', 'Budgets']);
        blade.append(titleBar(env.subscription.name, `Subscription ID ${env.subscription.id}`), tabs.el(tab, t => go({ ...v, tab: t }, false)));
        if (tab === 'overview') blade.append(props([['Subscription ID', env.subscription.id], ['Directory', env.tenant.domain], ['Management group', subMg() ? (subMg().displayName || subMg().name) : 'Tenant Root Group'], ['Resource groups', env.resourceGroups.length], ['Resources', env.resources.length]]));
        if (tab === 'iam') blade.append(iam('sub'));
        if (tab === 'policies') blade.append(policyList('sub'));
        if (tab === 'locks') blade.append(locks('sub'));
        if (tab === 'budgets') { blade.append(h('div', { class: 'p-actions-row' }, cmd('+ Add budget', () => go({ v: 'create', type: 'budget' }), 'primary')), resourceTable(env.resources.filter(r => r.type === 'budget'))); }
      },
      mgs() {
        const groups = env.managementGroups || [];
        const rows = [];
        const pad = depth => ({ style: `padding-left:${depth * 18}px` });
        const subRow = (depth, parent) => h('tr', {}, h('td', {}, h('span', pad(depth), a(`🔑 ${env.subscription.name}`, () => go({ v: 'sub' })))), h('td', { class: 'p-code' }, env.subscription.id), h('td', {}, 'Subscription'), h('td', {}, parent || 'Tenant Root Group'));
        const walk = (parent, depth) => groups.filter(g => (g.parent || '') === parent).forEach(g => {
          rows.push(h('tr', {}, h('td', {}, h('span', pad(depth), a(`🏢 ${g.displayName || g.name}`, () => go({ v: 'mg', name: g.name })))), h('td', { class: 'p-code' }, g.name), h('td', {}, 'Management group'), h('td', {}, g.parent || 'Tenant Root Group')));
          if ((g.subscriptions || []).length) rows.push(subRow(depth + 1, g.name));
          walk(g.name, depth + 1);
        });
        rows.push(h('tr', {}, h('td', {}, '🏛️ Tenant Root Group'), h('td', { class: 'p-code' }, env.tenant.id || env.tenant.domain), h('td', {}, 'Management group'), h('td', {}, '')));
        if (!subMg()) rows.push(subRow(1, ''));
        walk('', 1);
        blade.append(titleBar('Management groups', 'Organize subscriptions into a hierarchy for unified policy and access management'),
          h('div', { class: 'p-actions-row' }, cmd('+ Create', () => createMgDlg(), 'primary'), cmd('Move subscription', () => moveSubDlg())),
          table(['Name', 'ID', 'Type', 'Parent'], rows));
      },
      mg(v) {
        const g = (env.managementGroups || []).find(x => x.name === v.name);
        if (!g) { blade.append(titleBar(v.name), h('p', {}, 'This management group no longer exists.'), a('Back to management groups', () => go({ v: 'mgs' }))); return; }
        const tab = v.tab || 'overview';
        const tabs = tabBar(['overview', 'Overview'], ['iam', 'Access control (IAM)'], ['policies', 'Policies']);
        blade.append(titleBar(g.displayName || g.name, 'Management group'),
          h('div', { class: 'p-actions-row' },
            cmd('+ Add management group', () => createMgDlg(g.name)),
            cmd('+ Add subscription', () => moveSubDlg(g.name)),
            cmd('Rename / move', () => {
              const fields = [{ k: 'displayName', label: 'Management group display name', kind: 'text' }, { k: 'parent', label: 'Parent management group', ...parentField(g.name) }];
              formDialog('Edit management group', fields, { displayName: g.displayName || g.name, parent: g.parent || '' }, x => { const r = E.updateManagementGroup(env, g.name, x); if (r.ok) { touch(); toast('Management group updated', 'ok'); refresh(); } return r; }, 'Save');
            }),
            cmd('Delete', async () => {
              if (!(await confirm('Delete management group', `Delete management group ${g.name}? It must not contain child management groups or subscriptions.`, 'Delete', true))) return;
              const r = E.deleteManagementGroup(env, g.name);
              if (r.ok) { touch(); toast('Management group deleted', 'ok'); go({ v: 'mgs' }); } else toast(r.error, 'bad');
            }, 'danger')),
          tabs.el(tab, t => go({ ...v, tab: t }, false)));
        if (tab === 'overview') {
          const kids = env.managementGroups.filter(x => x.parent === g.name);
          blade.append(props([['ID', g.name], ['Display name', g.displayName || g.name], ['Parent management group', g.parent || 'Tenant Root Group'], ['Resource ID', `/providers/Microsoft.Management/managementGroups/${g.name}`]]),
            h('h3', {}, 'Children'),
            table(['Name', 'Type', ''], [
              ...kids.map(k => h('tr', {}, h('td', {}, a(`🏢 ${k.displayName || k.name}`, () => go({ v: 'mg', name: k.name }))), h('td', {}, 'Management group'), h('td', {}, ''))),
              ...(g.subscriptions || []).map(s2 => h('tr', {}, h('td', {}, a(`🔑 ${s2}`, () => go({ v: 'sub' }))), h('td', {}, 'Subscription'), h('td', {}, a('Move', () => moveSubDlg()))))]));
        }
        if (tab === 'iam') blade.append(iam(`mg:${g.name}`));
        if (tab === 'policies') blade.append(policyList(`mg:${g.name}`));
      },
      policy(v) {
        const tab = v.tab || 'assignments';
        const tabs = tabBar(['assignments', 'Assignments'], ['definitions', 'Definitions'], ['compliance', 'Compliance']);
        blade.append(titleBar('Policy', 'Azure Policy'), tabs.el(tab, t => go({ ...v, tab: t }, false)));
        if (tab === 'assignments') blade.append(policyList(null));
        if (tab === 'definitions') blade.append(table(['Name', 'Effect', 'Description', ''], E.POLICIES.map(p => h('tr', {}, h('td', {}, p.name), h('td', {}, p.effect), h('td', { class: 'small' }, p.desc), h('td', {}, a('Assign', () => assignPolicyDlg(null, p.id)))))));
        if (tab === 'compliance') blade.append(table(['Assignment', 'Non-compliant resources'], E.compliance(env).map(c => h('tr', {}, h('td', {}, c.assignment), h('td', {}, c.nonCompliant.length ? c.nonCompliant.join(', ') : h('span', { class: 'ok' }, 'Compliant'))))), h('p', { class: 'p-help' }, 'Compliance is evaluated immediately in the lab (in Azure it can take up to 30 minutes after an assignment).'));
      },
      netwatcher(v) {
        const tab = v.tab || 'ipflow';
        const tabs = tabBar(['ipflow', 'IP flow verify'], ['flowlogs', 'Flow logs']);
        blade.append(titleBar('Network Watcher', 'Network diagnostic and monitoring tools'), tabs.el(tab, t => go({ ...v, tab: t }, false)));
        if (tab === 'ipflow') {
          const vms = env.resources.filter(r => r.type === 'vm');
          const fields = [{ k: 'vm', label: 'Virtual machine', kind: 'select', options: vms.map(x => x.name), labels: Object.fromEntries(vms.map(x => [x.name, `${x.name} (${x.resourceGroup}) – ${x.props.privateIp || ''}`])) },
            { k: 'protocol', label: 'Protocol', kind: 'select', options: ['TCP', 'UDP'], def: 'TCP' }, { k: 'direction', label: 'Direction', kind: 'select', options: ['Inbound', 'Outbound'], def: 'Inbound' },
            { k: 'localPort', label: 'Local port', kind: 'text', def: '80' }, { k: 'remoteIp', label: 'Remote IP address', kind: 'text', def: '' }, { k: 'remotePort', label: 'Remote port', kind: 'text', def: '60000' }];
          const vals = { vm: (vms[0] || {}).name || '', protocol: 'TCP', direction: 'Inbound', localPort: '80', remoteIp: '', remotePort: '60000' };
          const f = form(fields, vals);
          const out = h('div', { class: 'p-card' });
          blade.append(h('div', { class: 'p-card' }, h('p', { class: 'p-help' }, 'IP flow verify checks whether a packet is allowed or denied to or from a virtual machine, and names the security rule that made the decision.'), f.el,
            cmd('Check', () => {
              const vm = vms.find(x => x.name === vals.vm);
              const r = E.ipFlowVerify(env, { vm: vals.vm, rg: vm && vm.resourceGroup, direction: vals.direction, protocol: vals.protocol, local: `${(vm && vm.props.privateIp) || ''}:${vals.localPort}`, remote: `${vals.remoteIp}:${vals.remotePort}` });
              out.innerHTML = '';
              if (!r.ok) { out.append(h('p', { class: 'error' }, r.error)); return; }
              out.append(props([['Access', h('span', { class: r.access === 'Allow' ? 'ok' : 'bad' }, r.access)], ['Network security group', r.nsg || '—'], ['Security rule', r.ruleName]]));
            }, 'primary')), out);
        }
        if (tab === 'flowlogs') {
          blade.append(h('div', { class: 'p-actions-row' }, cmd('+ Create', () => go({ v: 'create', type: 'flowLog' }), 'primary')), resourceTable(env.resources.filter(r => r.type === 'flowLog')));
        }
      },
      activity() {
        blade.append(titleBar('Activity log', 'Operations performed in this lab'), table(['#', 'Operation', 'Resource', 'Status', 'Details'], env.activity.map(x => h('tr', {}, h('td', {}, x.n), h('td', {}, x.op), h('td', {}, x.target), h('td', { class: x.ok ? 'ok' : 'bad' }, x.ok ? 'Succeeded' : 'Failed'), h('td', { class: 'small' }, x.detail)))));
      },
    };

    // ---------- reusable blade parts ----------
    function tile(ico, label, fn) { return h('button', { type: 'button', class: 'p-tile', onclick: fn }, h('span', { class: 'p-tile-ico' }, ico), h('span', {}, label)); }
    const tagText = t => Object.entries(t || {}).map(([k, v]) => `${k}: ${v}`).join(', ');
    function props(rows) { return h('dl', { class: 'p-props' }, ...rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v === undefined || v === null || v === '' ? '—' : (v instanceof Node ? v : String(v)))]).flat()); }
    function resourceTable(items) {
      return table(['Name', 'Type', 'Resource group', 'Location'], items.map(r => h('tr', {}, h('td', {}, a(`${icon(r.type)} ${r.name}`, () => go(resView(r)))), h('td', {}, T[r.type].label), h('td', {}, r.resourceGroup ? a(r.resourceGroup, () => go({ v: 'rg', name: r.resourceGroup })) : '—'), h('td', {}, r.location === 'global' ? 'Global' : locName(r.location)))));
    }
    function tabBar(...tabs) {
      return { el: (cur, onPick) => h('div', { class: 'p-tabs', role: 'tablist' }, ...tabs.map(([k, label]) => h('button', { type: 'button', role: 'tab', class: `p-tab ${k === cur ? 'on' : ''}`, onclick: () => onPick(k) }, label))) };
    }
    async function promptText(title, text, def = '') {
      const inp = h('input', { type: 'text', value: def, style: { width: '100%' } });
      return modal({ title, body: h('div', {}, h('p', {}, text), inp), buttons: [{ label: 'Cancel', value: null }, { label: 'OK', value: () => inp.value, primary: true }] });
    }
    // modal with a form; onSubmit(values) returns engine result
    function subMg() { return (env.managementGroups || []).find(g => (g.subscriptions || []).some(x => x.toLowerCase() === env.subscription.name.toLowerCase())); }
    function mgLabel(g) { return g.displayName && g.displayName !== g.name ? `${g.displayName} (${g.name})` : g.name; }
    function parentField(exclude) {
      // when editing a group, it can't be placed under itself or a descendant
      const groups = env.managementGroups || [];
      const isUnder = g => { for (let cur = g; cur; cur = groups.find(x => x.name === cur.parent)) if (cur.name === exclude) return true; return false; };
      const opts = groups.filter(g => !exclude || !isUnder(g));
      return { kind: 'select', options: ['', ...opts.map(g => g.name)], labels: Object.fromEntries([['', 'Tenant Root Group'], ...opts.map(g => [g.name, mgLabel(g)])]) };
    }
    function createMgDlg(parent) {
      const fields = [
        { k: 'name', label: 'Management group ID', kind: 'text', help: "Can't be changed later. Up to 90 characters: letters, digits, hyphens, underscores, periods and parentheses." },
        { k: 'displayName', label: 'Management group display name', kind: 'text', optional: true },
        { k: 'parent', label: 'Parent management group', ...parentField() }];
      formDialog('Create management group', fields, { name: '', displayName: '', parent: parent || '' }, x => { const r = E.createManagementGroup(env, { ...x, displayName: x.displayName || x.name }); if (r.ok) { touch(); toast('Management group created', 'ok'); refresh(); } return r; }, 'Submit');
    }
    function moveSubDlg(target) {
      const groups = env.managementGroups || [];
      if (!groups.length) { toast('Create a management group first.', 'bad'); return; }
      const cur = subMg();
      const fields = [{ k: 'subscription', label: 'Subscription', kind: 'select', options: [env.subscription.name] }, { k: 'mg', label: 'Target management group', kind: 'select', options: groups.map(g => g.name), labels: Object.fromEntries(groups.map(g => [g.name, mgLabel(g)])) }];
      formDialog('Move subscription', fields, { subscription: env.subscription.name, mg: target || (cur ? cur.name : groups[0].name) }, x => { const r = E.moveSubscription(env, x.mg, x.subscription); if (r.ok) { touch(); toast('Subscription moved', 'ok'); refresh(); } return r; }, 'Save', `Current parent: ${cur ? mgLabel(cur) : 'Tenant Root Group'}`);
    }
    async function formDialog(title, fields, values, onSubmit, okLabel = 'Create', intro) {
      const f = form(fields, values);
      const err = h('div', { class: 'p-error' });
      return modal({ title, wide: fields.length > 5, body: h('div', {}, intro ? h('p', { class: 'p-help' }, intro) : null, f.el, err), buttons: [{ label: 'Cancel', value: null }, { label: okLabel, primary: true, value: () => 'submit' }],
        onOpen: (box, close) => {
          const btn = box.querySelector('.modal-actions .btn.primary');
          const clone = btn.cloneNode(true); btn.replaceWith(clone);
          clone.addEventListener('click', () => { const r = onSubmit(f.values); if (r && r.ok === false) { err.textContent = r.error; return; } close(true); });
        } });
    }

    function createRg() {
      const fields = [{ k: 'name', label: 'Resource group name', kind: 'text' }, { k: 'location', label: 'Region', kind: 'select', options: E.LOC_KEYS, def: 'eastus' }];
      let tags = {};
      formDialog('Create a resource group', fields, { name: '', location: 'eastus' }, vals => {
        const r = E.createResourceGroup(env, { ...vals, tags });
        if (r.ok) { touch(); toast(`Created ${r.item.name}`, 'ok'); refresh(); }
        return r;
      }, 'Create').then(() => { tags = {}; });
    }

    function createForm(type, rgPreset) {
      const t = T[type];
      const tabs = [...new Set(['Basics', ...t.fields.map(f => f.tab || 'Basics'), 'Tags', 'Review + create'])];
      let cur = 'Basics';
      const base = { name: '', resourceGroup: rgPreset || (env.resourceGroups[0] || {}).name || '', location: rgPreset ? (env.resourceGroups.find(g => g.name === rgPreset) || {}).location : ((env.resourceGroups[0] || {}).location || 'eastus') };
      const values = defaults(t.fields);
      const childVals = {};
      const te = tagsEditor({});
      const err = h('div', { class: 'p-error', role: 'alert' });
      const body = h('div', { class: 'p-create-body' });
      const tabEl = h('div', { class: 'p-tabs' });
      function draw() {
        tabEl.innerHTML = '';
        tabs.forEach(tb => tabEl.append(h('button', { type: 'button', class: `p-tab ${tb === cur ? 'on' : ''}`, onclick: () => { cur = tb; draw(); } }, tb)));
        body.innerHTML = '';
        if (cur === 'Basics') {
          const rgSel = h('select', { onchange: e => { base.resourceGroup = e.target.value; const g = env.resourceGroups.find(x => x.name === base.resourceGroup); if (g && !t.global) { base.location = g.location; draw(); } } }, h('option', { value: '' }, 'Select a resource group'), ...env.resourceGroups.map(g => h('option', { value: g.name, selected: g.name === base.resourceGroup }, g.name)));
          body.append(h('h3', {}, 'Project details'),
            row('Subscription', h('select', { disabled: true }, h('option', {}, env.subscription.name))),
            row('Resource group', h('div', {}, rgSel, ' ', h('button', { type: 'button', class: 'p-link', onclick: () => { createRg(); } }, 'Create new'))),
            h('h3', {}, 'Instance details'),
            row(`${t.label} name`, h('input', { type: 'text', value: base.name, oninput: e => { base.name = e.target.value; } }), t.nameRule ? t.nameRule.msg : ''),
            t.global ? null : row('Region', h('select', { onchange: e => { base.location = e.target.value; } }, ...E.LOCATIONS.map(([k, n]) => h('option', { value: k, selected: k === base.location }, `(${k}) ${n}`)))));
        }
        if (cur === 'Tags') body.append(h('p', { class: 'p-help' }, 'Tags are name/value pairs that let you categorize resources and view consolidated billing.'), te.el);
        if (cur === 'Review + create') {
          const rows = [['Subscription', env.subscription.name], ['Resource group', base.resourceGroup], ['Name', base.name], ['Region', t.global ? 'Global' : locName(base.location)]];
          t.fields.forEach(f => { const v = values[f.k]; rows.push([f.label, Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v]); });
          body.append(h('div', { class: 'p-validation' }, '✓ Validation runs when you select Create.'), props(rows));
        }
        const tabFields = t.fields.filter(f => (f.tab || 'Basics') === cur);
        if (tabFields.length) { const f = form(t.fields, values, { only: x => (x.tab || 'Basics') === cur }); body.append(f.el); }
        if (cur === 'Basics' && type === 'vnet') {
          // first subnet, like the portal's IP addresses tab
          childVals.subnet = childVals.subnet || { name: 'default', prefix: '10.0.0.0/24', on: true };
          const s = childVals.subnet;
          body.append(h('h3', {}, 'Initial subnet'), row('Add a subnet', h('input', { type: 'checkbox', checked: s.on, onchange: e => { s.on = e.target.checked; } })),
            row('Subnet name', h('input', { value: s.name, oninput: e => { s.name = e.target.value; } })), row('Subnet address range', h('input', { value: s.prefix, oninput: e => { s.prefix = e.target.value; } })));
        }
      }
      function row(label, input, help) { return h('div', { class: 'p-field' }, h('label', {}, label), h('div', { class: 'p-input' }, input, help ? h('div', { class: 'p-help' }, help) : null)); }
      function submit() {
        err.textContent = '';
        const p = { ...values };
        if (type === 'vnet' && childVals.subnet && childVals.subnet.on) p.subnets = [{ name: childVals.subnet.name, prefix: childVals.subnet.prefix }];
        const r = E.createResource(env, type, { name: base.name, resourceGroup: base.resourceGroup, location: base.location, tags: te.get(), props: p });
        if (!r.ok) { err.textContent = `Validation failed. ${r.error}`; cur = cur === 'Review + create' ? cur : cur; return; }
        touch(); toast(`Deployment succeeded: ${r.item.name}`, 'ok');
        nav.pop(); go(resView(r.item));
      }
      draw();
      blade.append(titleBar(`Create ${t.label.toLowerCase()}`, t.provider), tabEl, body, err,
        h('div', { class: 'p-footer' }, cmd('Review + create', () => { if (cur !== 'Review + create') { cur = 'Review + create'; draw(); } else submit(); }, 'primary'), cmd('Create', submit), cmd('< Previous', () => { const i = tabs.indexOf(cur); if (i > 0) { cur = tabs[i - 1]; draw(); } }), cmd('Next >', () => { const i = tabs.indexOf(cur); if (i < tabs.length - 1) { cur = tabs[i + 1]; draw(); } })));
    }

    function resourceBlade(v) {
      const r = findRes(v);
      if (!r) { blade.append(h('p', {}, 'This resource no longer exists.')); return; }
      const t = T[r.type];
      const menu = [['overview', 'Overview'], ['iam', 'Access control (IAM)'], ['tags', 'Tags']];
      if (t.fields.some(f => f.edit)) menu.push(['config', 'Configuration']);
      Object.entries(t.children || {}).forEach(([ck, c]) => menu.push([`child:${ck}`, c.label]));
      menu.push(['locks', 'Locks'], ['props', 'Properties'], ['json', 'JSON View']);
      const tab = v.tab || 'overview';
      const scope = E.scopeOf(r);
      const left = h('div', { class: 'p-resmenu' }, ...menu.map(([k, l]) => h('button', { type: 'button', class: `p-resmenu-item ${k === tab ? 'on' : ''}`, onclick: () => go({ ...v, tab: k }, false) }, l)));
      const right = h('div', { class: 'p-respane' });
      const actions = [];
      if (r.type === 'vm') {
        const ps = r.props.powerState;
        actions.push(cmd('▶ Start', () => result(E.vmPower(env, r.name, r.resourceGroup, 'start'), 'Started')), cmd('⟳ Restart', () => result(E.vmPower(env, r.name, r.resourceGroup, 'restart'), 'Restarted')), cmd('■ Stop', () => result(E.vmPower(env, r.name, r.resourceGroup, ps === 'running' ? 'deallocate' : 'deallocate'), 'Stopped (deallocated)')));
      }
      actions.push(cmd('🗑 Delete', async () => { if (await confirm(`Delete ${r.name}`, `Are you sure you want to delete ${t.label.toLowerCase()} ${r.name}?`, 'Delete', true)) result(E.deleteResource(env, r.type, r.name, r.resourceGroup), `Deleted ${r.name}`, back); }, 'danger'));
      blade.append(titleBar(`${icon(r.type)} ${r.name}`, t.label, ...actions), h('div', { class: 'p-res' }, left, right));
      if (tab === 'overview') {
        const rows = [['Resource group', r.resourceGroup ? a(r.resourceGroup, () => go({ v: 'rg', name: r.resourceGroup })) : '—'], ['Location', r.location === 'global' ? 'Global' : locName(r.location)], ['Subscription', env.subscription.name], ['Tags', tagText(r.tags) || '—']];
        if (r.props.powerState) rows.unshift(['Status', r.props.powerState === 'running' ? 'Running' : r.props.powerState === 'deallocated' ? 'Stopped (deallocated)' : 'Stopped']);
        if (r.props.privateIp) rows.push(['Private IP address', r.props.privateIp]);
        t.fields.slice(0, 10).forEach(f => { const val = r.props[f.k]; rows.push([f.label, Array.isArray(val) ? val.join(', ') : typeof val === 'boolean' ? (val ? 'Enabled' : 'Disabled') : val]); });
        if (r.type === 'vnet') r.props.peerings.forEach(p => rows.push([`Peering ${p.name}`, `${p.remoteVnet} – ${E.peeringState(env, r, p)}`]));
        right.append(h('h2', {}, 'Essentials'), props(rows));
      }
      if (tab === 'props') right.append(props([['Resource ID', E.armId(env, r)], ['Type', t.provider], ...Object.entries(r.props).filter(([, val]) => !Array.isArray(val) || typeof val[0] !== 'object').map(([k, val]) => [k, Array.isArray(val) ? val.join(', ') : String(val)])]));
      if (tab === 'json') right.append(h('pre', { class: 'p-json' }, JSON.stringify({ id: E.armId(env, r), name: r.name, type: t.provider, location: r.location, tags: r.tags, properties: r.props }, null, 2)));
      if (tab === 'iam') right.append(iam(scope));
      if (tab === 'locks') right.append(locks(scope));
      if (tab === 'tags') { const te = tagsEditor(r.tags); right.append(h('div', { class: 'p-card' }, te.el, cmd('Apply', () => result(E.updateResource(env, r.type, r.name, r.resourceGroup, { tags: te.get() }), 'Tags saved'), 'primary'))); }
      if (tab === 'config') {
        const editable = t.fields.filter(f => f.edit);
        const vals = Object.fromEntries(editable.map(f => [f.k, E.clone(r.props[f.k])]));
        const ro = t.fields.filter(f => !f.edit);
        const f = form(editable, vals);
        right.append(h('div', { class: 'p-card' }, f.el, cmd('Save', () => result(E.updateResource(env, r.type, r.name, r.resourceGroup, { props: vals }), 'Saved'), 'primary')),
          ro.length ? h('details', { class: 'p-card' }, h('summary', {}, 'Settings that can only be set at creation'), props(ro.map(x => [x.label, Array.isArray(r.props[x.k]) ? r.props[x.k].join(', ') : String(r.props[x.k])]))) : null);
      }
      if (tab.startsWith('child:')) {
        const ck = tab.slice(6); const c = t.children[ck];
        const cols = c.fields.slice(0, 6);
        right.append(h('div', { class: 'p-actions-row' }, cmd(`+ Add ${c.singular}`, () => childDialog(r, ck, null), 'primary')),
          table([...cols.map(x => x.label.replace(/\s*\(.*\)$/, '')), ''], r.props[ck].map(item => h('tr', {}, ...cols.map(x => h('td', { class: 'small' }, Array.isArray(item[x.k]) ? item[x.k].join(', ') : typeof item[x.k] === 'boolean' ? (item[x.k] ? 'Yes' : 'No') : String(item[x.k] ?? ''))),
            h('td', {}, ...(c.actions || []).flatMap(act => [a(act.label, () => result(E.childAction(env, r.type, r.name, r.resourceGroup, ck, item[c.key], act.id), `${act.label}: done`)), ' · ']), a('Edit', () => childDialog(r, ck, item)), ' · ', a('Delete', async () => { if (await confirm('Delete', `Delete ${c.singular} ${item[c.key]}?`, 'Delete', true)) result(E.removeChild(env, r.type, r.name, r.resourceGroup, ck, item[c.key]), 'Deleted'); }))))));
        if (r.type === 'nsg' && ck === 'rules') right.append(h('details', { class: 'p-card' }, h('summary', {}, 'Default security rules'), table(['Priority', 'Name', 'Direction', 'Source', 'Destination', 'Action'], [
          ['65000', 'AllowVnetInBound', 'Inbound', 'VirtualNetwork', 'VirtualNetwork', 'Allow'], ['65001', 'AllowAzureLoadBalancerInBound', 'Inbound', 'AzureLoadBalancer', 'Any', 'Allow'], ['65500', 'DenyAllInBound', 'Inbound', 'Any', 'Any', 'Deny'],
          ['65000', 'AllowVnetOutBound', 'Outbound', 'VirtualNetwork', 'VirtualNetwork', 'Allow'], ['65001', 'AllowInternetOutBound', 'Outbound', 'Any', 'Internet', 'Allow'], ['65500', 'DenyAllOutBound', 'Outbound', 'Any', 'Any', 'Deny']].map(x => h('tr', {}, ...x.map(y => h('td', { class: 'small' }, y)))))));
      }
    }
    function childDialog(r, ck, item) {
      const c = T[r.type].children[ck];
      const fields = (item ? c.fields.filter(f => f.k !== c.key) : c.fields).filter(f => !f.readOnly);
      const vals = item ? E.clone(item) : defaults(c.fields);
      formDialog(item ? `Edit ${c.singular} ${item[c.key]}` : `Add ${c.singular}`, fields, vals, x => {
        const res = item ? E.updateChild(env, r.type, r.name, r.resourceGroup, ck, item[c.key], x) : E.addChild(env, r.type, r.name, r.resourceGroup, ck, x);
        if (res.ok) { touch(); toast('Saved', 'ok'); refresh(); }
        return res;
      }, item ? 'Save' : 'Add');
    }

    function ancestors(scope) {
      const out = [scope];
      const m = /^res:[^:]+:([^:]*):/.exec(scope);
      if (m && m[1]) out.push(`rg:${m[1]}`);
      if (scope !== 'sub' && !/^mg:/.test(scope)) out.push('sub');
      (env.managementGroups || []).forEach(g => out.push(`mg:${g.name}`));
      return [...new Set(out)];
    }
    function iam(scope) {
      const box = h('div', {});
      const chain = ancestors(scope);
      const rows = env.roleAssignments.filter(x => chain.includes(x.scope)).map(x => h('tr', {}, h('td', {}, x.principal), h('td', {}, x.principalType || ''), h('td', {}, x.role), h('td', {}, x.scope === scope ? 'This resource' : `${E.describeScope(env, x.scope)} (Inherited)`),
        h('td', {}, x.scope === scope ? a('Remove', async () => { if (await confirm('Remove role assignment', `Remove ${x.role} from ${x.principal}?`, 'Remove', true)) result(E.removeRole(env, x.id), 'Role assignment removed'); }) : '')));
      const checkSel = h('select', {}, h('option', { value: '' }, 'Check access for…'), ...env.users.map(u => h('option', { value: u.upn }, u.displayName)), ...env.groups.map(g => h('option', { value: g.name }, `Group: ${g.name}`)), ...env.resources.filter(x => x.type === 'userAssignedIdentity').map(x => h('option', { value: x.name }, `Identity: ${x.name}`)));
      const checkOut = h('div', { class: 'p-help' });
      checkSel.addEventListener('change', () => { const rs = checkSel.value ? E.effectiveRoles(env, checkSel.value, scope) : []; checkOut.textContent = checkSel.value ? (rs.length ? `Effective roles: ${rs.map(x => `${x.role} (${E.describeScope(env, x.scope)}${x.principal !== checkSel.value ? ` via ${x.principal}` : ''})`).join('; ')}` : 'No role assignments at this scope.') : ''; });
      box.append(h('div', { class: 'p-actions-row' }, cmd('+ Add role assignment', () => {
        const fields = [{ k: 'role', label: 'Role', kind: 'select', options: E.ROLE_NAMES, def: 'Reader' }, { k: 'principal', label: 'Members (user, group or managed identity)', kind: 'principal' }];
        formDialog('Add role assignment', fields, { role: 'Reader', principal: '' }, x => { const res = E.assignRole(env, { ...x, scope }); if (res.ok) { touch(); toast('Role assigned', 'ok'); refresh(); } return res; }, 'Review + assign', `Scope: ${E.describeScope(env, scope)}. Role descriptions: ${''}`);
      }, 'primary'), checkSel), checkOut,
      h('h3', {}, 'Role assignments'), table(['Name', 'Type', 'Role', 'Scope', ''], rows),
      h('details', { class: 'p-card' }, h('summary', {}, 'Built-in roles'), table(['Role', 'Description'], E.ROLES.map(x => h('tr', {}, h('td', {}, x[0]), h('td', { class: 'small' }, x[1]))))));
      return box;
    }
    function locks(scope) {
      const chain = ancestors(scope);
      const rows = env.locks.filter(l => chain.includes(l.scope)).map(l => h('tr', {}, h('td', {}, l.name), h('td', {}, l.level === 'ReadOnly' ? 'Read-only' : 'Delete'), h('td', {}, l.scope === scope ? 'This resource' : E.describeScope(env, l.scope)), h('td', {}, l.notes || ''),
        h('td', {}, l.scope === scope ? a('Delete', () => result(E.removeLock(env, l.id), 'Lock deleted')) : '')));
      return h('div', {}, h('div', { class: 'p-actions-row' }, cmd('+ Add', () => {
        const fields = [{ k: 'name', label: 'Lock name', kind: 'text' }, { k: 'level', label: 'Lock type', kind: 'select', options: ['CanNotDelete', 'ReadOnly'], def: 'CanNotDelete', help: 'CanNotDelete = Delete lock; ReadOnly = Read-only lock' }, { k: 'notes', label: 'Notes', kind: 'text', optional: true }];
        formDialog('Add lock', fields, { name: '', level: 'CanNotDelete', notes: '' }, x => { const res = E.createLock(env, { ...x, scope }); if (res.ok) { touch(); toast('Lock created', 'ok'); refresh(); } return res; }, 'OK');
      }, 'primary')), table(['Lock name', 'Lock type', 'Scope', 'Notes', ''], rows));
    }
    function policyList(scope) {
      const items = scope ? env.policyAssignments.filter(p => ancestors(scope).includes(p.scope)) : env.policyAssignments;
      return h('div', {}, h('div', { class: 'p-actions-row' }, cmd('Assign policy', () => assignPolicyDlg(scope), 'primary')),
        table(['Name', 'Definition', 'Scope', 'Parameters', 'Enforcement', ''], items.map(p => h('tr', {}, h('td', {}, p.name), h('td', {}, p.policyName), h('td', {}, E.describeScope(env, p.scope)), h('td', { class: 'small' }, Object.entries(p.params).map(([k, val]) => `${k}: ${Array.isArray(val) ? val.join(', ') : val}`).join('; ')), h('td', {}, p.enforcement),
          h('td', {}, a('Delete', () => result(E.removePolicy(env, p.id), 'Assignment deleted')))))));
    }
    function assignPolicyDlg(scope, policyId) {
      const scopes = ['sub', ...(env.managementGroups || []).map(g => `mg:${g.name}`), ...env.resourceGroups.map(g => `rg:${g.name}`)];
      const vals = { policy: policyId || E.POLICIES[0].id, scope: scope || 'sub', name: '', enforcement: 'Default', exclusions: [], identityLocation: (env.resourceGroups[0] && env.resourceGroups[0].location) || E.LOC_KEYS[0], createRemediation: true };
      const box = h('div', {});
      const err = h('div', { class: 'p-error' });
      function draw() {
        box.innerHTML = '';
        const def = E.POLICIES.find(p => p.id === vals.policy);
        const fields = [{ k: 'scope', label: 'Scope', kind: 'select', options: scopes, def: 'sub' }, { k: 'policy', label: 'Policy definition', kind: 'select', options: E.POLICIES.map(p => p.id) }, { k: 'name', label: 'Assignment name (optional)', kind: 'text', optional: true, placeholder: def.name },
          ...def.params.map(p => ({ k: `p_${p.k}`, label: p.label, kind: p.kind })), { k: 'enforcement', label: 'Policy enforcement', kind: 'select', options: ['Default', 'Disabled'], def: 'Default' },
          // deployIfNotExists: the assignment needs a managed identity (granted def.roles) and optionally a remediation task for existing resources
          ...(def.effect === 'DeployIfNotExists' ? [{ k: 'identityLocation', label: `System-assigned managed identity location (granted: ${(def.roles || []).join(', ')})`, kind: 'select', options: E.LOC_KEYS }, { k: 'createRemediation', label: 'Create a remediation task (fix existing resources)', kind: 'bool' }] : [])];
        const f = form(fields, vals);
        f.el.querySelectorAll('select').forEach(s => { if ([...s.options].some(o => o.value === vals.policy)) { [...s.options].forEach(o => { const p = E.POLICIES.find(x => x.id === o.value); if (p) o.textContent = p.name; }); s.addEventListener('change', () => setTimeout(draw)); } });
        f.el.querySelectorAll('select').forEach(s => [...s.options].forEach(o => { if (scopes.includes(o.value)) o.textContent = E.describeScope(env, o.value); }));
        box.append(h('p', { class: 'p-help' }, `${def.effect}: ${def.desc}`), f.el, err);
      }
      draw();
      modal({ title: 'Assign policy', wide: true, body: box, buttons: [{ label: 'Cancel', value: null }, { label: 'Review + create', primary: true, value: 'x' }],
        onOpen: (b, close) => {
          const btn = b.querySelector('.modal-actions .btn.primary'); const c2 = btn.cloneNode(true); btn.replaceWith(c2);
          c2.addEventListener('click', () => {
            const def = E.POLICIES.find(p => p.id === vals.policy);
            const params = Object.fromEntries(def.params.map(p => [p.k, vals[`p_${p.k}`]]));
            const dine = def.effect === 'DeployIfNotExists' ? { identity: 'SystemAssigned', identityLocation: vals.identityLocation, role: (def.roles || [])[0], createRemediation: !!vals.createRemediation } : {};
            const res = E.assignPolicy(env, { policy: vals.policy, scope: vals.scope, name: vals.name || def.name, params, enforcement: vals.enforcement, ...dine });
            if (!res.ok) { err.textContent = res.error; return; }
            touch(); toast('Policy assigned', 'ok'); close(true); refresh();
          });
        } });
    }
    function createUser() {
      const fields = [{ k: 'upn', label: `User principal name (alias, @${env.tenant.domain} is added)`, kind: 'text' }, { k: 'displayName', label: 'Display name', kind: 'text' }, { k: 'jobTitle', label: 'Job title', kind: 'text', optional: true }, { k: 'department', label: 'Department', kind: 'text', optional: true },
        { k: 'usageLocation', label: 'Usage location (e.g. NO, US)', kind: 'text', optional: true }, { k: 'city', label: 'City', kind: 'text', optional: true }, { k: 'accountEnabled', label: 'Account enabled', kind: 'bool' }];
      formDialog('Create new user', fields, { accountEnabled: true }, x => { const r = E.createUser(env, x); if (r.ok) { touch(); toast(`Created ${r.item.upn}`, 'ok'); refresh(); } return r; });
    }
    function inviteGuest() {
      formDialog('Invite external user', [{ k: 'email', label: 'Email', kind: 'text' }, { k: 'displayName', label: 'Display name', kind: 'text', optional: true }], {}, x => { const r = E.inviteGuest(env, x); if (r.ok) { touch(); toast('Invitation sent', 'ok'); refresh(); } return r; }, 'Invite');
    }
    function createGroup() {
      const fields = [{ k: 'type', label: 'Group type', kind: 'select', options: ['Security', 'Microsoft 365'], def: 'Security' }, { k: 'name', label: 'Group name', kind: 'text' }, { k: 'description', label: 'Group description', kind: 'text', optional: true },
        { k: 'assignableToRoles', label: 'Microsoft Entra roles can be assigned to the group', kind: 'bool' }, { k: 'membership', label: 'Membership type', kind: 'select', options: ['Assigned', 'Dynamic User', 'Dynamic Device'], def: 'Assigned' },
        { k: 'rule', label: 'Dynamic membership rule (for dynamic groups)', kind: 'textarea', optional: true, help: 'e.g. (user.department -eq "Sales") -and (user.usageLocation -eq "NO")' },
        { k: 'members', label: 'Members (assigned groups; comma-separated UPNs or group names)', kind: 'list', optional: true }, { k: 'owners', label: 'Owners (comma-separated UPNs)', kind: 'list', optional: true }];
      formDialog('New group', fields, { type: 'Security', membership: 'Assigned' }, x => { const r = E.createGroup(env, x); if (r.ok) { touch(); toast(`Created ${r.item.name}`, 'ok'); refresh(); } return r; });
    }

    // ---------- Cloud Shell ----------
    const out = h('pre', { class: 'p-shell-out', 'aria-live': 'polite' });
    const inp = h('input', { class: 'p-shell-in', spellcheck: false, autocomplete: 'off', 'aria-label': 'Cloud Shell command' });
    let hist = st.cli.map(x => x.cmd); let hi = hist.length;
    function shellPrint(text, cls) { out.append(h('span', { class: cls || '' }, `${text}\n`)); out.scrollTop = out.scrollHeight; }
    function drawShell() {
      shell.innerHTML = '';
      if (!shellOpen) { shell.style.display = 'none'; return; }
      shell.style.display = '';
      shell.append(h('div', { class: 'p-shell-bar' }, h('span', {}, 'Bash'), h('span', { class: 'muted small' }, ' · Azure CLI (simulated) – type "az help" for the supported commands'), h('button', { type: 'button', class: 'p-x', onclick: () => toggleShell(false) }, '✕')),
        out, h('div', { class: 'p-shell-line' }, h('span', { class: 'p-prompt' }, 'labadmin@Azure:~$ '), inp));
      if (!out.childElementCount) { shellPrint('Requesting a Cloud Shell. Succeeded.\nConnecting terminal...\n\nWelcome to Azure Cloud Shell (lab simulation)\nType "az help" to list the supported Azure CLI commands.\n', 'muted'); st.cli.slice(-20).forEach(x => { shellPrint(`labadmin@Azure:~$ ${x.cmd}`, 'cmd'); }); }
      setTimeout(() => inp.focus(), 30);
    }
    inp.addEventListener('keydown', e => {
      if (e.key === 'ArrowUp') { if (hi > 0) { hi--; inp.value = hist[hi]; } e.preventDefault(); return; }
      if (e.key === 'ArrowDown') { if (hi < hist.length - 1) { hi++; inp.value = hist[hi]; } else { hi = hist.length; inp.value = ''; } e.preventDefault(); return; }
      if (e.key !== 'Enter') return;
      const line = inp.value; inp.value = '';
      shellPrint(`labadmin@Azure:~$ ${line}`, 'cmd');
      if (!line.trim()) return;
      hist.push(line); hi = hist.length;
      let r; try { r = E.cli(env, line); } catch (x) { r = { err: `ERROR: ${x.message}` }; }
      if (r.clear) { out.innerHTML = ''; return; }
      if (r.err) shellPrint(r.err, 'err'); else if (r.out) shellPrint(r.out);
      st.cli.push({ cmd: line, ok: !r.err, at: Math.round(elapsed) }); if (st.cli.length > 500) st.cli.shift();
      touch(); if (!r.err && /^az\s+\S+\s+(create|update|delete|set|add|remove|start|stop|deallocate|restart|assign|invite)/.test(line.trim())) refresh();
    });
    function toggleShell(v) { shellOpen = v === undefined ? !shellOpen : v; st.shellOpen = shellOpen; layout(); }

    // ---------- Task pane ----------
    function drawTasks() {
      taskPane.innerHTML = '';
      if (!tasksOpen) { taskPane.style.display = 'none'; return; }
      taskPane.style.display = '';
      taskPane.append(h('div', { class: 'p-tasks-head' }, h('strong', {}, lab.title), h('button', { type: 'button', class: 'p-x', title: 'Hide tasks', onclick: () => { tasksOpen = false; st.tasksOpen = false; layout(); } }, '✕')),
        h('details', { class: 'p-lab-desc' }, h('summary', {}, 'Lab instructions'), h('div', { class: 'md', html: md(lab.description || '') }),
          h('p', { class: 'p-help' }, 'Complete the tasks in the portal or in Cloud Shell. Some tasks depend on earlier ones. Select Check to see whether a task is complete. Your work is saved automatically; select End lab when you are done.')));
      lab.tasks.forEach((t, i) => {
        const res = st.checks[t.id];
        const box = h('div', { class: `p-task ${res ? (res.passed ? 'ok' : 'bad') : ''}` },
          h('div', { class: 'p-task-head' }, h('span', { class: 'p-task-no' }, res && res.passed ? '✓' : i + 1), h('strong', {}, t.title)),
          h('div', { class: 'md small', html: md(t.text) }));
        const resBox = h('div', {});
        if (res) resBox.append(h('ul', { class: 'checks small' }, ...res.checks.map(c => h('li', { class: c.passed ? 'ok' : 'bad' }, `${c.passed ? '✓' : '✗'} ${c.label}`))));
        const sol = h('div', {});
        if (st.revealed[t.id] && t.solution) sol.append(h('div', { class: 'p-solution md small', html: md(t.solution) }));
        box.append(h('div', { class: 'p-task-actions' },
          h('button', { type: 'button', class: 'p-cmd small', onclick: () => { st.checks[t.id] = E.gradeTask(env, t); touch(); drawTasks(); } }, 'Check'),
          t.solution ? h('button', { type: 'button', class: 'p-cmd small', onclick: () => { st.revealed[t.id] = !st.revealed[t.id]; touch(); drawTasks(); } }, st.revealed[t.id] ? 'Hide solution' : '💡 Show solution') : null), resBox, sol);
        taskPane.append(box);
      });
      const done = lab.tasks.filter(t => st.checks[t.id] && st.checks[t.id].passed).length;
      taskPane.append(h('div', { class: 'p-task-foot small muted' }, `${done}/${lab.tasks.length} tasks verified`));
    }

    function layout() { drawTasks(); drawShell(); wrap.classList.toggle('shell-open', shellOpen); mainArea.classList.toggle('no-tasks', !tasksOpen); }

    async function endLab() {
      const graded = E.gradeLab(lab, env); const n = graded.filter(x => x.passed).length;
      if (!(await confirm('End lab', `You are about to end the lab. ${n} of ${lab.tasks.length} tasks currently pass the checks. After you end the lab you cannot make changes. End now?`, 'End lab'))) return;
      finished = true; cleanup();
      try { await api('POST', `/lab-attempts/${attempt.id}/finish`, { state: st, elapsedSec: Math.round(elapsed) }); window.__labCleanup = null; window.App.navigate(`/lab-result/${attempt.id}`, true); } catch (e) { finished = false; toast(e.message, 'err'); }
    }

    drawSide(); layout(); go({ v: 'home' });
    if (!st.started) { st.started = true; touch(); modal({ title: lab.title, wide: true, body: h('div', {}, h('div', { class: 'md', html: md(lab.description || '') }), h('p', {}, h('strong', {}, `${lab.tasks.length} tasks · ${Math.round(limit / 60)} minutes`)), h('p', { class: 'p-help' }, 'This is a simulated Azure environment. Nothing is deployed to a real subscription. Use the portal or the Cloud Shell (>_ button) to complete the tasks listed on the right.')), buttons: [{ label: 'Start lab', value: true, primary: true }] }); }
  }

  window.LabPortal = { run };
})();
