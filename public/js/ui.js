// DOM helpers, API client, toasts and dialogs shared by every page.
(function () {
  // Let append() accept null/false (skipped) and nested arrays (flattened) – used for conditional UI throughout.
  const nativeAppend = Element.prototype.append;
  Element.prototype.append = function (...kids) { return nativeAppend.apply(this, kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false)); };
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'checked' || k === 'selected' || k === 'disabled' || k === 'value') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    const add = c => { if (c === null || c === undefined || c === false) return; if (Array.isArray(c)) c.forEach(add); else el.append(c instanceof Node ? c : document.createTextNode(String(c))); };
    kids.forEach(add);
    return el;
  }
  const md = s => window.MD.render(s);

  async function api(method, path, body) {
    const opt = { method, headers: { 'x-exam': '1' }, credentials: 'same-origin' };
    if (body !== undefined) { opt.headers['content-type'] = 'application/json'; opt.body = JSON.stringify(body); }
    let r;
    try { r = await fetch('/api' + path, opt); } catch (e) { throw new Error('Network error – check your connection.'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const err = new Error(j.error || `Request failed (${r.status})`); err.status = r.status; throw err; }
    return j;
  }

  let toastTimer;
  function toast(msg, kind) {
    let t = document.getElementById('toast');
    if (!t) { t = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.append(t); }
    t.textContent = msg; t.className = `show ${kind || ''}`;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ''; }, 3200);
  }

  // Modal dialog. buttons: [{ label, value, primary, danger }]. Resolves with the value (or null).
  function modal({ title, body, buttons = [{ label: 'OK', value: true, primary: true }], wide, onOpen }) {
    return new Promise(resolve => {
      const prev = document.activeElement;
      const close = v => { back.remove(); document.removeEventListener('keydown', key); if (prev && prev.focus) prev.focus(); resolve(v); };
      const box = h('div', { class: `modal${wide ? ' wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title || 'Dialog' },
        title ? h('h3', {}, title) : null,
        h('div', { class: 'modal-body' }, body),
        h('div', { class: 'modal-actions' }, ...buttons.map(b => h('button', { type: 'button', class: `btn ${b.primary ? 'primary' : ''} ${b.danger ? 'danger' : ''}`, onclick: () => close(typeof b.value === 'function' ? b.value(box) : b.value) }, b.label))));
      const back = h('div', { class: 'modal-back', onclick: e => { if (e.target === back) close(null); } }, box);
      const key = e => { if (e.key === 'Escape') close(null); };
      document.addEventListener('keydown', key);
      document.body.append(back);
      const f = box.querySelector('input, textarea, select, .btn.primary');
      if (f) f.focus();
      if (onOpen) onOpen(box, close);
    });
  }
  const confirm = (title, text, okLabel = 'OK', danger) => modal({ title, body: h('p', {}, text), buttons: [{ label: 'Cancel', value: false }, { label: okLabel, value: true, primary: !danger, danger }] });

  async function reportQuestion(examId, questionId) {
    const ta = h('textarea', { rows: 5, placeholder: 'What is wrong? e.g. outdated feature name, wrong answer, unclear wording, broken link…', style: { width: '100%' } });
    const v = await modal({ title: 'Report a problem', body: h('div', {}, h('p', { class: 'muted' }, `Question ${questionId}`), ta), buttons: [{ label: 'Cancel', value: null }, { label: 'Send report', value: () => ta.value, primary: true }] });
    if (!v || !v.trim()) return;
    try { await api('POST', '/reports', { examId, questionId, message: v }); toast('Thank you – the report was sent to the administrator.', 'ok'); } catch (e) { toast(e.message, 'err'); }
  }

  const fmtDur = sec => { sec = Math.max(0, Math.round(sec || 0)); const hh = Math.floor(sec / 3600); const mm = Math.floor((sec % 3600) / 60); const ss = sec % 60; return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`; };
  const fmtMin = sec => `${Math.round((sec || 0) / 60)} min`;
  // Server stores UTC "YYYY-MM-DD HH:MM:SS"
  const toDate = s => (s ? new Date(s.replace(' ', 'T') + 'Z') : null);
  const fmtDate = s => { const d = toDate(s); return d ? d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '–'; };
  const fmtDay = s => { const d = toDate(s); return d ? d.toLocaleDateString(undefined, { dateStyle: 'medium' }) : '–'; };
  const ago = s => { const d = toDate(s); if (!d) return 'never'; const m = Math.round((Date.now() - d) / 60000); if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`; if (m < 1440) return `${Math.round(m / 60)} h ago`; return `${Math.round(m / 1440)} d ago`; };

  // Tiny SVG charts (no library)
  function barChart(data, { label = d => d.label, value = d => d.value, max, height = 160, color = 'var(--accent)', fmt = v => v } = {}) {
    const W = Math.max(320, data.length * 26); const H = height; const pad = 24;
    const m = max || Math.max(1, ...data.map(value));
    const bw = (W - pad) / Math.max(1, data.length);
    const svg = [`<svg viewBox="0 0 ${W} ${H + 30}" class="chart" role="img" preserveAspectRatio="none">`];
    [0, 0.5, 1].forEach(f => { const y = H - f * (H - 10); svg.push(`<line x1="${pad}" x2="${W}" y1="${y}" y2="${y}" class="grid"/><text x="0" y="${y + 4}" class="axis">${fmt(Math.round(m * f))}</text>`); });
    data.forEach((d, i) => {
      const v = value(d); const bh = (v / m) * (H - 10);
      const x = pad + i * bw + 3;
      svg.push(`<rect x="${x}" y="${H - bh}" width="${Math.max(2, bw - 6)}" height="${bh}" rx="2" fill="${typeof color === 'function' ? color(d) : color}"><title>${window.MD.esc(label(d))}: ${fmt(v)}</title></rect>`);
      if (data.length <= 16 || i % Math.ceil(data.length / 12) === 0) svg.push(`<text x="${x + bw / 2 - 3}" y="${H + 16}" class="axis" text-anchor="middle">${window.MD.esc(String(label(d)).slice(-5))}</text>`);
    });
    svg.push('</svg>');
    return h('div', { class: 'chart-wrap', html: svg.join('') });
  }
  function meter(pct, { pass } = {}) {
    return h('div', { class: 'meter' }, h('div', { class: `meter-fill ${pass === undefined ? '' : pass ? 'ok' : 'bad'}`, style: { width: `${Math.max(0, Math.min(100, pct))}%` } }));
  }

  window.UI = { h, md, api, toast, modal, confirm, reportQuestion, fmtDur, fmtMin, fmtDate, fmtDay, ago, toDate, barChart, meter };
})();
