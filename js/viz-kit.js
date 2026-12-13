/* Tiny shared toolkit for visualizations. Plain browser JS, no deps. Exposes window.SDH (if absent) and SDH.kit. */
(function (g) {
  const SDH = g.SDH = g.SDH || {};
  const NS = 'http://www.w3.org/2000/svg';
  const vizRegistry = SDH.vizRegistry = SDH.vizRegistry || {};
  SDH.registerViz = SDH.registerViz || function (id, def) { vizRegistry[id] = def; };

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
    }
    append(el, kids);
    return el;
  }
  function append(el, kids) {
    for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
  function s(tag, attrs, ...kids) {           // SVG element
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) el.setAttribute(k, v);
    append(el, kids);
    return el;
  }
  function svg(w, hgt, attrs) {               // responsive svg with viewBox
    return s('svg', Object.assign({ viewBox: `0 0 ${w} ${hgt}`, width: '100%', role: 'img', style: 'display:block;max-width:100%;height:auto;font-family:var(--font)' }, attrs));
  }

  // ---- controls ----
  function slider(label, { min = 0, max = 100, step = 1, value = 50, fmt = v => v, onInput } = {}) {
    const out = h('span', { class: 'sdh-ctl-val' }, fmt(value));
    const input = h('input', { type: 'range', min, max, step, value });
    input.addEventListener('input', () => { out.textContent = fmt(+input.value); onInput && onInput(+input.value); });
    const el = h('label', { class: 'sdh-ctl' }, h('span', { class: 'sdh-ctl-label' }, label), input, out);
    el.get = () => +input.value; el.set = v => { input.value = v; out.textContent = fmt(+v); };
    return el;
  }
  function button(label, onClick, { kind = 'default', title } = {}) {
    return h('button', { class: 'sdh-btn sdh-btn-' + kind, type: 'button', title, onClick }, label);
  }
  function select(label, options, onChange, value) {
    const sel = h('select', { class: 'sdh-select' }, options.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: v === value }, t); }));
    sel.addEventListener('change', () => onChange(sel.value));
    const el = h('label', { class: 'sdh-ctl' }, h('span', { class: 'sdh-ctl-label' }, label), sel);
    el.get = () => sel.value; return el;
  }
  function toggle(label, onChange, checked = false) {
    const cb = h('input', { type: 'checkbox', checked });
    cb.addEventListener('change', () => onChange(cb.checked));
    const el = h('label', { class: 'sdh-ctl sdh-toggle' }, cb, h('span', {}, label)); el.get = () => cb.checked; return el;
  }
  function panel(...kids) { return h('div', { class: 'sdh-controls' }, kids); }
  function stat(label, value) {               // returns element with .set(v)
    const v = h('span', { class: 'sdh-stat-v' }, value == null ? '-' : value);
    const el = h('div', { class: 'sdh-stat' }, h('span', { class: 'sdh-stat-l' }, label), v); el.set = x => { v.textContent = x; }; return el;
  }
  function log(max = 6) {                      // scrolling event log, returns el with .add(text, kind)
    const el = h('ul', { class: 'sdh-log', 'aria-live': 'polite' });
    el.add = (t, kind) => { el.prepend(h('li', { class: kind || '' }, t)); while (el.children.length > max) el.lastChild.remove(); };
    el.clear = () => { el.innerHTML = ''; }; return el;
  }

  // ---- animation / timing ----
  function loop(fn) {                          // fn(dtMs, tMs); returns {start, stop, running}
    let raf = 0, last = 0, t0 = 0, running = false;
    const tick = ts => { if (!running) return; if (!last) { last = ts; t0 = ts; } fn(ts - last, ts - t0); last = ts; raf = requestAnimationFrame(tick); };
    return { start() { if (!running) { running = true; last = 0; raf = requestAnimationFrame(tick); } }, stop() { running = false; cancelAnimationFrame(raf); }, get running() { return running; } };
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function prefersReducedMotion() { return g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches; }

  // ---- deterministic randomness so demos are reproducible ----
  function rng(seed = 1) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hash32(str) { let hsh = 2166136261; for (let i = 0; i < str.length; i++) { hsh ^= str.charCodeAt(i); hsh = Math.imul(hsh, 16777619); } return hsh >>> 0; }

  const palette = ['var(--accent)', 'var(--accent-2)', 'var(--good)', 'var(--warn)', 'var(--bad)', '#4dd0e1', '#f48fb1', '#a5d6a7'];
  const fmtNum = n => n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n * 100) / 100);

  // Shared CSS for kit components (injected once). Viz-specific CSS should be scoped under its own root class.
  const css = `
  .sdh-viz{font-family:var(--font);color:var(--text);background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:14px}
  .sdh-viz *{box-sizing:border-box}
  .sdh-controls{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;margin:10px 0}
  .sdh-ctl{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--muted)}
  .sdh-ctl input[type=range]{accent-color:var(--accent);width:140px}
  .sdh-ctl-val{min-width:2.5em;color:var(--text);font-variant-numeric:tabular-nums;font-family:var(--mono);font-size:12px}
  .sdh-btn{font:inherit;font-size:13px;padding:6px 12px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);color:var(--text);cursor:pointer}
  .sdh-btn:hover{border-color:var(--accent)} .sdh-btn:focus-visible,.sdh-select:focus-visible,.sdh-ctl input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
  .sdh-btn-primary{background:var(--accent);border-color:var(--accent);color:#fff}
  .sdh-btn-danger{border-color:var(--bad);color:var(--bad)}
  .sdh-select{font:inherit;font-size:13px;background:var(--surface-2);color:var(--text);border:1px solid var(--border);border-radius:8px;padding:5px 8px}
  .sdh-stat{display:inline-flex;flex-direction:column;gap:2px;padding:6px 12px;border:1px solid var(--border);border-radius:8px;background:var(--surface-2);min-width:90px}
  .sdh-stat-l{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em} .sdh-stat-v{font-size:18px;font-weight:600;font-variant-numeric:tabular-nums}
  .sdh-log{list-style:none;margin:8px 0 0;padding:0;font:12px var(--mono);color:var(--muted);max-height:9.5em;overflow:hidden}
  .sdh-log li{padding:2px 0;border-bottom:1px dashed var(--border)} .sdh-log li.good{color:var(--good)} .sdh-log li.bad{color:var(--bad)} .sdh-log li.warn{color:var(--warn)}
  .sdh-note{font-size:13px;color:var(--muted);margin:6px 0}
  .sdh-row{display:flex;flex-wrap:wrap;gap:10px;margin:8px 0}
  @media (prefers-reduced-motion: reduce){.sdh-viz *{animation:none!important;transition:none!important}}
  `;
  if (typeof document !== 'undefined' && !document.getElementById('sdh-kit-css')) {
    const st = document.createElement('style'); st.id = 'sdh-kit-css'; st.textContent = css; document.head.appendChild(st);
  }

  SDH.kit = { h, s, svg, slider, button, select, toggle, panel, stat, log, loop, sleep, rng, hash32, palette, fmtNum, prefersReducedMotion };
})(typeof window !== 'undefined' ? window : globalThis);
