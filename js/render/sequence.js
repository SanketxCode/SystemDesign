/* render/sequence.js: sequence diagrams with lifelines, self-calls, notes, numbered steps and a step-through player. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h, s } = SDH.kit, ui = SDH.ui, util = SDH.util;
  const R = SDH.render = SDH.render || { blocks: {} };
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', F_A = '600 13px ' + FONT, F_M = '500 12.5px ' + FONT, F_N = '400 11.5px ' + FONT;
  let cv = null; const cache = new Map();
  function tw(t, f) { const k = f + '|' + t; let v = cache.get(k); if (v != null) return v; try { cv = cv || document.createElement('canvas').getContext('2d'); cv.font = f; v = cv.measureText(t).width * 1.04; } catch (e) { v = t.length * 7; } cache.set(k, v); return v; }
  function wrap(text, maxW, font, maxLines) {
    const words = String(text).split(/\s+/).filter(Boolean), lines = []; let cur = '';
    words.forEach(w => { const t = cur ? cur + ' ' + w : w; if (!cur || tw(t, font) <= maxW) cur = t; else { lines.push(cur); cur = w; } }); if (cur) lines.push(cur);
    if (lines.length > maxLines) { const rest = lines.slice(maxLines - 1).join(' '); lines.length = maxLines - 1; lines.push(rest); }
    return lines.map(l => { if (tw(l, font) <= maxW) return l; let t = l; while (t.length > 1 && tw(t + '…', font) > maxW) t = t.slice(0, -1); return t + '…'; });
  }

  function layout(b) {
    const actors = (b.actors || []).map((a, i) => ({ id: String(a.id), label: String(a.label || a.id), i }));
    const A = {}; actors.forEach(a => { A[a.id] = a; });
    const steps = (b.steps || []).filter(st => A[st.from] && A[st.to]);
    if (!actors.length) return null;
    const boxW = util.clamp(Math.max(...actors.map(a => tw(a.label, F_A))) + 30, 92, 150);
    actors.forEach(a => { a.lines = wrap(a.label, boxW - 16, F_A, 2); });
    const boxH = actors.some(a => a.lines.length > 1) ? 50 : 40;
    const gap = new Array(Math.max(0, actors.length - 1)).fill(Math.max(boxW + 14, 150));
    const msgW = st => tw(st.text || '', F_M) + 56;
    steps.map(st => ({ a: Math.min(A[st.from].i, A[st.to].i), c: Math.max(A[st.from].i, A[st.to].i), st })).filter(m => m.c > m.a).sort((x, y) => (x.c - x.a) - (y.c - y.a)).forEach(m => {
      const need = Math.min(msgW(m.st), 320 * (m.c - m.a)); let sum = 0; for (let i = m.a; i < m.c; i++) sum += gap[i];
      if (sum < need) for (let i = m.a; i < m.c; i++) gap[i] += (need - sum) / (m.c - m.a);
    });
    steps.filter(st => st.from === st.to).forEach(st => { const i = A[st.from].i; if (i < gap.length) gap[i] = Math.max(gap[i], tw(st.text || '', F_M) + 74); });
    let x = 20 + boxW / 2; actors.forEach((a, i) => { a.x = x; x += gap[i] || 0; });
    let right = actors[actors.length - 1].x + boxW / 2 + 20;
    let y = 20 + boxH + 14;
    const rows = steps.map((st, k) => {
      const f = A[st.from], t = A[st.to], self = f === t, dirR = t.x >= f.x;
      const span = Math.abs(t.x - f.x), maxText = self ? 220 : Math.max(80, span - 22 - 26);
      const lines = wrap(st.text || '', maxText, F_M, 2);
      let noteLines = null, noteW = 0, noteH = 0, noteX = 0;
      if (st.note) {
        noteLines = wrap(st.note, 168, F_N, 4); noteW = Math.max(...noteLines.map(l => tw(l, F_N))) + 18; noteH = noteLines.length * 15 + 12;
        const atEnd = t.i === actors.length - 1 || (self && f.i === actors.length - 1);
        noteX = atEnd ? (self ? f.x + 52 : t.x + 12) : (self ? f.x + 52 : t.x + 12);
        if (self) noteX = f.x + 40 + Math.min(260, tw(st.text || '', F_M)) + 30;
        right = Math.max(right, noteX + noteW + 14);
      }
      const textH = lines.length * 15, rowH = Math.max(textH + 26, noteH ? noteH + 14 : 0, self ? 52 : 0, 44);
      const row = { st, f, t, self, dirR, lines, y, rowH, lineY: y + rowH - 14, num: k + 1, noteLines, noteW, noteH, noteX };
      if (self) { row.lineY = y + 14 + textH * 0.0; right = Math.max(right, f.x + 40 + tw(st.text || '', F_M) + 24); }
      y += rowH; return row;
    });
    y += 6;
    const bottomActors = steps.length > 5; const H = y + (bottomActors ? boxH + 14 : 8);
    return { actors, rows, boxW, boxH, W: right, H, y1: 20 + boxH, y2: y, bottomActors };
  }

  function draw(L, uid) {
    const mA = uid + 'ma', mO = uid + 'mo';
    const svg = s('svg', { class: 'sq-svg', viewBox: `0 0 ${L.W} ${L.H}`, width: Math.round(L.W), height: Math.round(L.H), focusable: 'false' },
      s('defs', {},
        s('marker', { id: mA, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 9, markerHeight: 9, orient: 'auto', markerUnits: 'userSpaceOnUse' }, s('path', { d: 'M0,1 L10,5 L0,9 Z', class: 'sq-head' })),
        s('marker', { id: mO, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 9, markerHeight: 9, orient: 'auto', markerUnits: 'userSpaceOnUse' }, s('path', { d: 'M1,1 L9,5 L1,9', class: 'sq-head-open', fill: 'none' }))));
    const actorBox = (a, y) => { const g1 = s('g', { class: 'sq-actor' }, s('rect', { x: a.x - L.boxW / 2, y, width: L.boxW, height: L.boxH, rx: 9 })); const t0 = y + L.boxH / 2 - (a.lines.length - 1) * 8; a.lines.forEach((l, i) => g1.append(s('text', { x: a.x, y: t0 + i * 16, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, l))); g1.append(s('title', {}, a.label)); return g1; };
    L.actors.forEach(a => svg.append(s('line', { class: 'sq-life', x1: a.x, x2: a.x, y1: 20 + L.boxH, y2: L.y2 + (L.bottomActors ? 0 : 0) })));
    L.actors.forEach(a => svg.append(actorBox(a, 20 - 12 + 12))); if (L.bottomActors) L.actors.forEach(a => svg.append(actorBox(a, L.y2)));
    const els = [];
    L.rows.forEach(r => {
      const gs = s('g', { class: 'sq-step' }), dashed = !!r.st.dashed, marker = `url(#${dashed ? mO : mA})`;
      let ly = r.lineY, tx;
      if (r.self) {
        const x = r.f.x; gs.append(s('path', { d: `M${x},${ly} h34 v20 h-34`, class: 'sq-msg' + (dashed ? ' dashed' : ''), fill: 'none', 'marker-end': marker }));
        tx = x + 44; const by = ly + 10;
        gs.append(s('circle', { cx: tx + 8, cy: by, r: 9, class: 'sq-num' }), s('text', { x: tx + 8, y: by, class: 'sq-numt', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, String(r.num)));
        r.lines.forEach((l, i) => gs.append(s('text', { x: tx + 24, y: by + i * 15, class: 'sq-text', 'dominant-baseline': 'central' }, l)));
      } else {
        const x1 = r.f.x + (r.dirR ? 2 : -2), x2 = r.t.x + (r.dirR ? -1 : 1);
        gs.append(s('line', { x1, x2, y1: ly, y2: ly, class: 'sq-msg' + (dashed ? ' dashed' : ''), 'marker-end': marker }));
        const mid = (r.f.x + r.t.x) / 2, tws = Math.max(...r.lines.map(l => tw(l, F_M))), total = 22 + tws, startX = mid - total / 2, ty = ly - 9 - (r.lines.length - 1) * 15;
        gs.append(s('circle', { cx: startX + 9, cy: ty, r: 9, class: 'sq-num' }), s('text', { x: startX + 9, y: ty, class: 'sq-numt', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, String(r.num)));
        r.lines.forEach((l, i) => gs.append(s('text', { x: startX + 22, y: ty + i * 15, class: 'sq-text', 'dominant-baseline': 'central' }, l)));
      }
      if (r.noteLines) {
        const ny = r.self ? r.y + 6 : r.y + 4; const nx = r.noteX;
        gs.append(s('rect', { x: nx, y: ny, width: r.noteW, height: r.noteH, rx: 6, class: 'sq-note' }));
        r.noteLines.forEach((l, i) => gs.append(s('text', { x: nx + 9, y: ny + 14 + i * 15, class: 'sq-notet' }, l)));
      }
      gs.append(s('title', {}, r.num + '. ' + r.f.label + ' to ' + r.t.label + ': ' + (r.st.text || '') + (r.st.note ? ' (' + r.st.note + ')' : '')));
      svg.append(gs); els.push(gs);
    });
    return { svg, els };
  }

  let uidc = 0;
  R.sequence = function (b) {
    const L = layout(b); if (!L) return h('div', { class: 'block unsupported' }, 'Empty sequence diagram');
    const cap = b.caption ? SDH.plain(b.caption) : 'Sequence diagram';
    const { svg, els } = draw(L, 'sq' + (++uidc) + '-');
    svg.style.width = '100%'; svg.style.maxWidth = Math.round(L.W) + 'px'; svg.style.minWidth = Math.min(Math.round(L.W), Math.max(Math.round(L.W * 0.62), 340)) + 'px'; svg.style.height = 'auto';
    const total = els.length; let cur = total, mode = 'all', timer = null;
    const status = h('div', { class: 'sq-status', 'aria-live': 'polite' });
    const bar = h('div', { class: 'sq-controls' });
    const bStep = ui.btn('Step through', null, { icon: 'play' }), bPrev = ui.btn('', null, { icon: 'prev', aria: 'Previous step', title: 'Previous step' }), bNext = ui.btn('Next', null, { icon: 'next', kind: 'primary', title: 'Next step' }),
      bPlay = ui.btn('Play', null, { icon: 'play' }), bAll = ui.btn('Show all', null, { icon: 'eye' });
    const stopTimer = () => { if (timer) { clearInterval(timer); timer = null; bPlay.lastChild.textContent = 'Play'; bPlay.firstChild.replaceWith(ui.icon('play', 16)); } };
    const update = () => {
      svg.classList.toggle('stepping', mode === 'step');
      els.forEach((e, i) => { e.classList.toggle('future', mode === 'step' && i >= cur); e.classList.toggle('current', mode === 'step' && i === cur - 1); });
      bar.classList.toggle('active', mode === 'step');
      bPrev.disabled = mode !== 'step' || cur <= 0; bNext.disabled = mode === 'step' && cur >= total; bPlay.disabled = mode === 'step' && cur >= total && !timer;
      if (mode === 'step') { const r = L.rows[cur - 1]; status.textContent = cur === 0 ? 'Press Next to reveal the first message (' + total + ' steps).' : 'Step ' + cur + ' of ' + total + ': ' + r.f.label + (r.self ? ' (to itself)' : ' → ' + r.t.label) + ': ' + (r.st.text || '') + (r.st.note ? '  Note: ' + r.st.note : ''); }
      else status.textContent = '';
      bStep.hidden = mode === 'step'; [bPrev, bNext, bPlay, bAll].forEach(x => { x.hidden = mode !== 'step'; });
    };
    bStep.onclick = () => { mode = 'step'; cur = 0; update(); };
    bNext.onclick = () => { stopTimer(); if (cur < total) cur++; update(); };
    bPrev.onclick = () => { stopTimer(); if (cur > 0) cur--; update(); };
    bAll.onclick = () => { stopTimer(); mode = 'all'; cur = total; update(); };
    bPlay.onclick = () => {
      if (timer) { stopTimer(); return; }
      if (cur >= total) cur = 0;
      bPlay.lastChild.textContent = 'Pause'; bPlay.firstChild.replaceWith(ui.icon('pause', 16));
      const adv = () => { if (!svg.isConnected) return stopTimer(); if (cur >= total) { stopTimer(); update(); return; } cur++; update(); if (cur >= total) stopTimer(); };
      adv(); timer = setInterval(adv, SDH.kit.prefersReducedMotion() ? 2400 : 1500);
    };
    bar.append(bStep, bPrev, bNext, bPlay, bAll, status);
    update();
    const sr = h('ol', { class: 'sr-only' }, L.rows.map(r => h('li', {}, r.f.label + ' to ' + r.t.label + ': ' + (r.st.text || '') + (r.st.note ? '. Note: ' + r.st.note : ''))));
    const fig = h('figure', { class: 'block wide sequence', role: 'group', 'aria-label': cap }, bar, h('div', { class: 'dg-scroll' }, svg), sr, b.caption ? h('figcaption', {}, SDH.inline(b.caption)) : null);
    return fig;
  };
})(window);
