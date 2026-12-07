// Question rendering (exam runner, result review, answer key and admin preview).
(function () {
  const { h, md } = window.UI;

  const TYPE_LABEL = { single: 'Multiple choice', multi: 'Multiple choice (multiple answers)', yesno: 'Hot area – Yes / No', dropdown: 'Hot area – drop-down lists', order: 'Drag and drop – build a sequence', match: 'Drag and drop – match', goal: 'Yes / No – does the solution meet the goal?' };

  function optionList(q, optOrder) {
    if (!optOrder) return q.options;
    const by = Object.fromEntries(q.options.map(o => [o.id, o]));
    return optOrder.map(id => by[id]).filter(Boolean);
  }

  // Letters shown to the candidate follow display order (A, B, C…), even when options are shuffled.
  function letterMap(q, optOrder) {
    const m = {};
    optionList(q, optOrder).forEach((o, i) => { m[o.id] = String.fromCharCode(65 + i); });
    return m;
  }

  /**
   * render(q, opts) → element
   * opts: response, onChange(resp), readonly, optOrder, reveal (bool), compact
   */
  function render(q, opts = {}) {
    const wrap = h('div', { class: `q q-${q.type}` });
    const resp = opts.response;
    const ro = !!opts.readonly;
    const change = r => { if (!ro && opts.onChange) opts.onChange(r); };

    if (q.type !== 'dropdown') wrap.append(h('div', { class: 'q-stem md', html: md(q.stem) }));

    switch (q.type) {
      case 'single':
      case 'multi': {
        const sel = Array.isArray(resp) ? resp.slice() : [];
        const letters = letterMap(q, opts.optOrder);
        if (q.type === 'multi') wrap.append(h('div', { class: 'q-hint' }, `Select ${q.select} answers.`));
        const ul = h('div', { class: 'q-options', role: q.type === 'single' ? 'radiogroup' : 'group' });
        optionList(q, opts.optOrder).forEach(o => {
          const id = `${q.id}-${o.id}`;
          const input = h('input', { type: q.type === 'single' ? 'radio' : 'checkbox', name: q.id, id, value: o.id, checked: sel.includes(o.id), disabled: ro });
          input.addEventListener('change', () => {
            if (q.type === 'single') change([o.id]);
            else {
              let next = [...ul.querySelectorAll('input:checked')].map(x => x.value);
              if (next.length > q.select) { input.checked = false; next = next.filter(x => x !== o.id); window.UI.toast(`You can select only ${q.select} answers.`); }
              change(next);
            }
          });
          const row = h('label', { class: 'q-opt', for: id }, input, h('span', { class: 'q-letter' }, letters[o.id] + '.'), h('span', { class: 'q-opt-text md', html: md(o.text) }));
          if (opts.reveal) {
            const right = q.answer.includes(o.id);
            row.classList.add(right ? 'is-correct' : sel.includes(o.id) ? 'is-wrong' : 'is-neutral');
          }
          ul.append(row);
        });
        wrap.append(ul);
        break;
      }
      case 'yesno': {
        const arr = Array.isArray(resp) ? resp.slice() : q.statements.map(() => null);
        const tbl = h('table', { class: 'q-yesno' }, h('thead', {}, h('tr', {}, h('th', {}, 'Statements'), h('th', {}, 'Yes'), h('th', {}, 'No'))));
        const tb = h('tbody');
        q.statements.forEach((s, i) => {
          const cell = val => {
            const inp = h('input', { type: 'radio', name: `${q.id}-s${i}`, checked: arr[i] === val, disabled: ro, 'aria-label': `${val ? 'Yes' : 'No'}: statement ${i + 1}` });
            inp.addEventListener('change', () => { arr[i] = val; change(arr.slice()); });
            const td = h('td', { class: 'q-yn-cell' }, h('label', {}, inp));
            if (opts.reveal) td.classList.add(s.answer === val ? 'is-correct' : arr[i] === val ? 'is-wrong' : 'is-neutral');
            return td;
          };
          tb.append(h('tr', {}, h('td', { class: 'md', html: md(s.text) }), cell(true), cell(false)));
        });
        tbl.append(tb);
        wrap.append(h('div', { class: 'q-hint' }, 'For each of the following statements, select Yes if the statement is true. Otherwise, select No.'), tbl);
        break;
      }
      case 'dropdown': {
        const cur = resp && typeof resp === 'object' ? { ...resp } : {};
        const blanks = Object.fromEntries(q.blanks.map(b => [b.id, b]));
        const stem = h('div', { class: 'q-stem md', html: window.MD.render(q.stem, { placeholder: id => `<span class="dd-slot" data-blank="${window.MD.esc(id)}"></span>` }) });
        stem.querySelectorAll('.dd-slot').forEach(slot => {
          const b = blanks[slot.dataset.blank];
          if (!b) return;
          const s = h('select', { class: 'dd', disabled: ro, 'aria-label': `Answer area ${b.id}` }, h('option', { value: '' }, '▼'), ...b.options.map(o => h('option', { value: o, selected: cur[b.id] === o }, o)));
          s.addEventListener('change', () => { cur[b.id] = s.value; change({ ...cur }); });
          if (opts.reveal) { s.classList.add(cur[b.id] === b.answer ? 'is-correct' : 'is-wrong'); slot.append(s); if (cur[b.id] !== b.answer) slot.append(h('span', { class: 'dd-answer' }, `✓ ${b.answer}`)); } else slot.append(s);
        });
        wrap.append(h('div', { class: 'q-hint' }, 'To answer, select the appropriate options in the answer area. NOTE: Each correct selection is worth one point.'), stem);
        break;
      }
      case 'order': {
        let answer = Array.isArray(resp) ? resp.slice() : [];
        const by = Object.fromEntries(q.items.map(it => [it.id, it]));
        const pool = h('div', { class: 'dnd-list dnd-pool', 'data-zone': 'pool' });
        const area = h('div', { class: 'dnd-list dnd-area', 'data-zone': 'area' });
        let selected = null;
        const draw = () => {
          pool.innerHTML = ''; area.innerHTML = '';
          q.items.filter(it => !answer.includes(it.id)).forEach(it => pool.append(tile(it, 'pool')));
          answer.forEach((id, i) => area.append(tile(by[id], 'area', i)));
          if (!answer.length) area.append(h('div', { class: 'dnd-empty' }, ro ? '(no answer)' : 'Move actions here and arrange them in the correct order.'));
        };
        const commit = () => { draw(); change(answer.slice()); };
        function tile(it, zone, idx) {
          const t = h('div', { class: 'dnd-tile' + (selected === it.id ? ' sel' : ''), draggable: !ro, tabindex: ro ? -1 : 0, 'data-id': it.id }, h('span', { class: 'md', html: md(it.text) }));
          if (opts.reveal && zone === 'area') t.classList.add(q.answer[idx] === it.id ? 'is-correct' : 'is-wrong');
          if (!ro) {
            t.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', it.id); t.classList.add('dragging'); });
            t.addEventListener('dragend', () => t.classList.remove('dragging'));
            t.addEventListener('click', () => { selected = selected === it.id ? null : it.id; draw(); });
            t.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selected = it.id; draw(); } });
          }
          return t;
        }
        const dropAt = (zone, e) => {
          const id = e.dataTransfer.getData('text/plain');
          if (!id) return;
          answer = answer.filter(x => x !== id);
          if (zone === 'area') {
            const tiles = [...area.querySelectorAll('.dnd-tile')].filter(x => x.dataset.id !== id);
            let pos = tiles.length;
            for (let i = 0; i < tiles.length; i++) { const r = tiles[i].getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { pos = i; break; } }
            const ids = tiles.map(x => x.dataset.id);
            ids.splice(pos, 0, id);
            answer = ids;
            if (answer.length > q.pick) { window.UI.toast(`The answer area holds ${q.pick} actions.`); answer = answer.slice(0, q.pick); }
          }
          commit();
        };
        if (!ro) [pool, area].forEach(z => {
          z.addEventListener('dragover', e => { e.preventDefault(); z.classList.add('over'); });
          z.addEventListener('dragleave', () => z.classList.remove('over'));
          z.addEventListener('drop', e => { e.preventDefault(); z.classList.remove('over'); dropAt(z.dataset.zone, e); });
        });
        const btn = (label, title, fn) => { const b = h('button', { type: 'button', class: 'btn-icon', title, 'aria-label': title, disabled: ro }, label); b.addEventListener('click', fn); return b; };
        const controls = h('div', { class: 'dnd-controls' },
          btn('›', 'Move to answer area', () => { if (selected && !answer.includes(selected)) { if (answer.length >= q.pick) return window.UI.toast(`The answer area holds ${q.pick} actions.`); answer.push(selected); commit(); } }),
          btn('‹', 'Move back to actions', () => { if (selected && answer.includes(selected)) { answer = answer.filter(x => x !== selected); commit(); } }),
          btn('▲', 'Move up', () => { const i = answer.indexOf(selected); if (i > 0) { [answer[i - 1], answer[i]] = [answer[i], answer[i - 1]]; commit(); } }),
          btn('▼', 'Move down', () => { const i = answer.indexOf(selected); if (i >= 0 && i < answer.length - 1) { [answer[i + 1], answer[i]] = [answer[i], answer[i + 1]]; commit(); } }));
        draw();
        wrap.append(h('div', { class: 'q-hint' }, `To answer, move the appropriate actions from the list of actions to the answer area and arrange them in the correct order. (${q.pick} actions)`),
          h('div', { class: 'dnd' }, h('div', { class: 'dnd-col' }, h('div', { class: 'dnd-title' }, 'Actions'), pool), controls, h('div', { class: 'dnd-col' }, h('div', { class: 'dnd-title' }, 'Answer Area'), area)));
        break;
      }
      case 'match': {
        const cur = resp && typeof resp === 'object' ? { ...resp } : {};
        const choiceBy = Object.fromEntries(q.choices.map(c => [c.id, c]));
        let selected = null;
        const pool = h('div', { class: 'dnd-list dnd-pool' });
        const targets = h('div', { class: 'match-targets' });
        const draw = () => {
          pool.innerHTML = ''; targets.innerHTML = '';
          const used = Object.values(cur);
          q.choices.forEach(c => {
            if (!q.reuse && used.includes(c.id)) return;
            const t = h('div', { class: 'dnd-tile' + (selected === c.id ? ' sel' : ''), draggable: !ro, tabindex: ro ? -1 : 0 }, h('span', { class: 'md', html: md(c.text) }));
            if (!ro) {
              t.addEventListener('dragstart', e => e.dataTransfer.setData('text/plain', c.id));
              t.addEventListener('click', () => { selected = selected === c.id ? null : c.id; draw(); });
              t.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selected = c.id; draw(); } });
            }
            pool.append(t);
          });
          q.targets.forEach(tg => {
            const val = cur[tg.id];
            const slot = h('div', { class: 'match-slot' + (val ? ' filled' : ''), tabindex: ro ? -1 : 0 }, val ? h('span', { class: 'md', html: md(choiceBy[val].text) }) : h('span', { class: 'muted' }, ro ? '(empty)' : 'Drop value here'));
            if (opts.reveal) { slot.classList.add(val === q.answer[tg.id] ? 'is-correct' : 'is-wrong'); }
            if (!ro) {
              slot.addEventListener('dragover', e => { e.preventDefault(); slot.classList.add('over'); });
              slot.addEventListener('dragleave', () => slot.classList.remove('over'));
              slot.addEventListener('drop', e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (id) { cur[tg.id] = id; selected = null; draw(); change({ ...cur }); } });
              slot.addEventListener('click', () => {
                if (selected) { cur[tg.id] = selected; selected = null; } else if (val) delete cur[tg.id];
                draw(); change({ ...cur });
              });
              slot.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); slot.click(); } if (e.key === 'Delete' || e.key === 'Backspace') { delete cur[tg.id]; draw(); change({ ...cur }); } });
            }
            const row = h('div', { class: 'match-row' }, h('div', { class: 'match-label md', html: md(tg.text) }), slot);
            if (opts.reveal && val !== q.answer[tg.id]) row.append(h('div', { class: 'match-answer' }, '✓ ', h('span', { class: 'md', html: md(choiceBy[q.answer[tg.id]].text) })));
            targets.append(row);
          });
        };
        draw();
        wrap.append(h('div', { class: 'q-hint' }, `To answer, drag the appropriate values to the correct targets. Each value may be used ${q.reuse ? 'once, more than once, or not at all' : 'only once'}. (Click a value, then click a target, if you prefer.) NOTE: Each correct match is worth one point.`),
          h('div', { class: 'dnd match' }, h('div', { class: 'dnd-col' }, h('div', { class: 'dnd-title' }, 'Values'), pool), h('div', { class: 'dnd-col wide' }, h('div', { class: 'dnd-title' }, 'Answer Area'), targets)));
        break;
      }
      case 'goal': {
        wrap.append(h('div', { class: 'q-solution md', html: md(q.solution) }), h('div', { class: 'q-hint' }, 'Does this meet the goal?'));
        const box = h('div', { class: 'q-options' });
        [['Yes', true], ['No', false]].forEach(([label, val], i) => {
          const id = `${q.id}-${label}`;
          const inp = h('input', { type: 'radio', name: q.id, id, checked: resp === val, disabled: ro });
          inp.addEventListener('change', () => change(val));
          const row = h('label', { class: 'q-opt', for: id }, inp, h('span', { class: 'q-letter' }, String.fromCharCode(65 + i) + '.'), h('span', {}, label));
          if (opts.reveal) row.classList.add(q.answer === val ? 'is-correct' : resp === val ? 'is-wrong' : 'is-neutral');
          box.append(row);
        });
        wrap.append(box);
        break;
      }
      default:
        wrap.append(h('p', {}, `Unsupported question type ${q.type}`));
    }
    return wrap;
  }

  // Text form of the correct answer (used in the explanation panel and answer key).
  function answerText(q, optOrder) {
    switch (q.type) {
      case 'single': case 'multi': { const L = letterMap(q, optOrder); return q.answer.map(a => `${L[a]}. ${(q.options.find(o => o.id === a) || {}).text || a}`); }
      case 'yesno': return q.statements.map((s, i) => `Statement ${i + 1}: ${s.answer ? 'Yes' : 'No'}`);
      case 'dropdown': return q.blanks.map(b => `Box ${b.id}: ${b.answer}`);
      case 'order': return q.answer.map((id, i) => `${i + 1}. ${(q.items.find(x => x.id === id) || {}).text || id}`);
      case 'match': return q.targets.map(t => `${t.text} → ${(q.choices.find(c => c.id === q.answer[t.id]) || {}).text}`);
      case 'goal': return [q.answer ? 'Yes – the solution meets the goal.' : 'No – the solution does not meet the goal.'];
      default: return [];
    }
  }

  function explanation(q, opts = {}) {
    const box = h('div', { class: 'explain' });
    const sc = opts.response !== undefined ? window.Scoring.scoreQuestion(q, opts.response) : null;
    const head = h('div', { class: 'explain-head' });
    if (sc) head.append(h('span', { class: `badge ${sc.correct ? 'ok' : sc.points ? 'part' : 'bad'}` }, sc.correct ? 'Correct' : sc.points ? `Partially correct (${sc.points}/${sc.max})` : (window.Scoring.isAnswered(q, opts.response) ? 'Incorrect' : 'Not answered')));
    head.append(h('strong', {}, 'Correct answer'));
    box.append(head);
    box.append(h('ul', { class: 'answer-list' }, ...answerText(q, opts.optOrder).map(t => h('li', { class: 'md', html: window.MD.inline(t) }))));
    box.append(h('div', { class: 'md explain-body', html: md(q.explanation) }));
    if (q.optionNotes && (q.type === 'single' || q.type === 'multi')) {
      const L = letterMap(q, opts.optOrder);
      const notes = h('div', { class: 'option-notes' }, h('strong', {}, 'Why each option is right or wrong'));
      optionList(q, opts.optOrder).forEach(o => {
        if (!q.optionNotes[o.id]) return;
        notes.append(h('div', { class: `note ${q.answer.includes(o.id) ? 'right' : 'wrong'}` }, h('span', { class: 'q-letter' }, `${L[o.id]}.`), h('span', { class: 'md', html: window.MD.inline(q.optionNotes[o.id]) })));
      });
      box.append(notes);
    }
    if (q.refs && q.refs.length) box.append(h('div', { class: 'refs' }, h('strong', {}, 'Microsoft Learn: '), ...q.refs.map((r, i) => [i ? ' · ' : '', h('a', { href: r.url, target: '_blank', rel: 'noopener' }, r.title || r.url)]).flat()));
    const meta = [q.skill, q.difficulty ? `Difficulty ${['', 'easy', 'medium', 'hard'][q.difficulty]}` : '', TYPE_LABEL[q.type]].filter(Boolean).join(' · ');
    box.append(h('div', { class: 'explain-meta' }, meta));
    if (opts.examId) {
      const rep = h('button', { type: 'button', class: 'link small' }, 'Report a problem with this question');
      rep.addEventListener('click', () => window.UI.reportQuestion(opts.examId, q.id));
      box.append(rep);
    }
    return box;
  }

  window.QView = { render, explanation, answerText, TYPE_LABEL, letterMap };
})();
