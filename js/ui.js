/* ui.js: small shared UI helpers (icons, badges, ring, toast, modal). All DOM built with text nodes, never innerHTML on content. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h, s } = SDH.kit, util = SDH.util;

  const ICONS = {
    home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
    tracks: 'M4 6h16M4 12h16M4 18h10',
    map: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
    cards: 'M7 7h13v11H7zM4 4h13v2M4 4v11h2',
    book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2V5zM4 19a2 2 0 012-2h13',
    az: 'M4 18l4-12 4 12M5.5 14h5M15 6h5l-5 6h5M15 16h5M15 20h5',
    viz: 'M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM12 12l8-4.5M12 12v9M12 12L4 7.5',
    chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
    gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-1-3-2 .3-1.4-1.4.3-2-3-1-1 2h-2l-1-2-3 1 .3 2L6 7.3 4 7l-1 3 2 1v2l-2 1 1 3 2-.3 1.4 1.4-.3 2 3 1 1-2h2l1 2 3-1-.3-2 1.4-1.4 2 .3 1-3-2-1v-2z',
    search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5',
    flame: 'M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
    trophy: 'M8 4h8v6a4 4 0 01-8 0V4zM8 6H4v1a4 4 0 004 4M16 6h4v1a4 4 0 01-4 4M12 14v4M8 20h8',
    target: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7a5 5 0 100 10 5 5 0 000-10zM12 11a1 1 0 100 2 1 1 0 000-2z',
    note: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5',
    bookmark: 'M7 3h10v18l-5-4-5 4z',
    menu: 'M4 7h16M4 12h16M4 17h16',
    close: 'M6 6l12 12M18 6L6 18',
    sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
    moon: 'M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z',
    clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2',
    right: 'M9 6l6 6-6 6', left: 'M15 6l-6 6 6 6', down: 'M6 9l6 6 6-6', up: 'M6 15l6-6 6 6',
    external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
    copy: 'M9 9h11v11H9zM5 15V4h11',
    play: 'M7 4l13 8-13 8z', pause: 'M7 4h4v16H7zM13 4h4v16h-4z', next: 'M5 4l10 8-10 8zM19 4v16', prev: 'M19 4L9 12l10 8zM5 4v16',
    reset: 'M4 4v6h6M4.5 14a8 8 0 108-9.5A8 8 0 006 10',
    download: 'M12 3v12M7 11l5 5 5-5M4 20h16', upload: 'M12 17V5M7 9l5-5 5 5M4 20h16',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
    info: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v6M12 7.5v.5',
    warn: 'M12 3l10 18H2zM12 10v5M12 17.5v.5',
    bulb: 'M9 18h6M10 21h4M12 3a6 6 0 00-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0012 3z',
    mic: 'M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4',
    crown: 'M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z',
    leaf: 'M5 19C5 10 10 5 20 4c0 10-5 15-14 15zM5 19l8-8',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
    arrow: 'M4 12h16M14 6l6 6-6 6',
    lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3',
    filter: 'M3 5h18l-7 8v6l-4-2v-4z',
    zap: 'M13 3L5 13h6l-1 8 8-10h-6z',
    layers: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5',
    help: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9.5 9.5a2.5 2.5 0 115 0c0 1.5-2.5 2-2.5 3.5M12 17v.5',
  };
  const ui = SDH.ui = {};
  ui.icon = function (name, size, cls) {
    const el = s('svg', { viewBox: '0 0 24 24', width: size || 18, height: size || 18, fill: name === 'bookmark-fill' ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false', class: 'icon' + (cls ? ' ' + cls : '') },
      s('path', { d: ICONS[name === 'bookmark-fill' ? 'bookmark' : name] || ICONS.info }));
    return el;
  };
  ui.LEVELS = { 1: 'Beginner', 2: 'Intermediate', 3: 'Advanced' };
  ui.badge = (text, cls, title) => h('span', { class: 'badge ' + (cls || ''), title }, text);
  ui.levelBadge = l => ui.badge(ui.LEVELS[l] || 'Level ' + l, 'lvl lvl-' + l);
  ui.importance = n => h('span', { class: 'imp', title: ['', 'Occasionally asked', 'Commonly asked', 'Asked constantly'][n] || '', 'aria-label': ['', 'Occasionally asked', 'Commonly asked', 'Asked constantly'][n] || '' },
    [1, 2, 3].map(i => h('i', { class: i <= n ? 'on' : '' })));
  ui.status = st => ui.badge({ done: 'Done', reading: 'In progress', todo: 'Not started' }[st] || 'Not started', 'st st-' + (st || 'todo'));
  ui.kindLabel = k => ({ concept: 'Concept', 'case-study': 'Case study', 'lld-problem': 'LLD problem', cheatsheet: 'Cheat sheet' }[k] || 'Topic');
  ui.bar = (frac, cls) => h('div', { class: 'bar ' + (cls || ''), role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(util.clamp(frac, 0, 1) * 100) },
    h('i', { style: { width: Math.round(util.clamp(frac, 0, 1) * 1000) / 10 + '%' } }));
  ui.ring = function (frac, size, centerText, sub) {
    size = size || 96; const r = size / 2 - 7, c = 2 * Math.PI * r; frac = util.clamp(frac, 0, 1);
    const el = h('div', { class: 'ring', style: { width: size + 'px', height: size + 'px' }, role: 'img', 'aria-label': (sub || 'Progress') + ': ' + Math.round(frac * 100) + '%' });
    el.append(s('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size },
      s('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', stroke: 'var(--surface-2)', 'stroke-width': 7 }),
      s('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', stroke: frac >= 1 ? 'var(--good)' : 'var(--accent)', 'stroke-width': 7, 'stroke-linecap': 'round', 'stroke-dasharray': c, 'stroke-dashoffset': c * (1 - frac), transform: `rotate(-90 ${size / 2} ${size / 2})`, class: 'ring-fg' })));
    el.append(h('div', { class: 'ring-c' }, h('b', {}, centerText != null ? centerText : Math.round(frac * 100) + '%'), sub ? h('small', {}, sub) : null));
    return el;
  };
  ui.empty = (title, text, action) => h('div', { class: 'empty' }, h('div', { class: 'empty-ico' }, ui.icon('layers', 28)), h('h3', {}, title), text ? h('p', {}, text) : null, action || null);
  ui.pageHead = (title, sub, actions) => h('header', { class: 'page-head' }, h('div', {}, h('h1', { tabindex: '-1', id: 'page-title' }, title), sub ? h('p', { class: 'lede' }, sub) : null), actions ? h('div', { class: 'page-actions' }, actions) : null);
  ui.btn = (label, onClick, opts) => { opts = opts || {}; const b = h('button', { type: 'button', class: 'btn' + (opts.kind ? ' btn-' + opts.kind : ''), title: opts.title, 'aria-label': opts.aria, onClick }, opts.icon ? ui.icon(opts.icon, 16) : null, label ? h('span', {}, label) : null); if (opts.pressed != null) b.setAttribute('aria-pressed', String(!!opts.pressed)); return b; };
  ui.linkBtn = (label, href, opts) => { opts = opts || {}; return h('a', { class: 'btn' + (opts.kind ? ' btn-' + opts.kind : ''), href }, opts.icon ? ui.icon(opts.icon, 16) : null, h('span', {}, label)); };
  ui.segmented = function (label, options, value, onChange) {
    const wrap = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label });
    const draw = () => { wrap.textContent = ''; options.forEach(([v, t]) => wrap.append(h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), class: v === value ? 'on' : '', onClick: () => { value = v; draw(); onChange(v); } }, t))); };
    draw(); return wrap;
  };
  ui.announce = msg => { const l = document.getElementById('live'); if (l) { l.textContent = ''; setTimeout(() => { l.textContent = msg; }, 30); } };

  ui.toast = function (msg, opts) {
    opts = opts || {}; const box = document.getElementById('toasts'); if (!box) return;
    const t = h('div', { class: 'toast ' + (opts.kind || ''), role: 'status' }, h('span', {}, msg));
    if (opts.action) t.append(h('button', { class: 'toast-act', type: 'button', onClick: () => { opts.action.fn(); t.remove(); } }, opts.action.label));
    box.append(t); while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, opts.ms || 3800);
  };
  SDH.bus.on('toast', o => ui.toast(o.msg, o));

  /* modal with focus trap; resolves with the clicked action's value (or undefined when dismissed) */
  ui.modal = function ({ title, body, actions, wide }) {
    return new Promise(resolve => {
      const prev = document.activeElement;
      const done = v => { document.removeEventListener('keydown', onKey, true); ov.remove(); document.body.classList.remove('modal-open'); if (prev && prev.focus) prev.focus(); resolve(v); };
      const acts = (actions || [{ label: 'Close', value: true, kind: 'primary' }]).map(a => h('button', { type: 'button', class: 'btn' + (a.kind ? ' btn-' + a.kind : ''), onClick: () => done(a.value) }, a.label));
      const box = h('div', { class: 'modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'modal-title' },
        h('h2', { id: 'modal-title' }, title), h('div', { class: 'modal-body' }, body), h('div', { class: 'modal-actions' }, acts));
      const ov = h('div', { class: 'overlay', onClick: e => { if (e.target === ov) done(undefined); } }, box);
      function onKey(e) {
        if (e.key === 'Escape') { e.stopPropagation(); done(undefined); return; }
        if (e.key !== 'Tab') return;
        const f = [...box.querySelectorAll('button,a[href],input,textarea,select,[tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.offsetParent !== null);
        if (!f.length) return; const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      document.addEventListener('keydown', onKey, true); document.body.append(ov); document.body.classList.add('modal-open');
      (box.querySelector('[autofocus]') || box.querySelector('.modal-actions .btn') || box).focus();
    });
  };
  ui.confirm = (title, text, okLabel, danger) => ui.modal({ title, body: h('p', {}, text), actions: [{ label: 'Cancel', value: false }, { label: okLabel || 'OK', value: true, kind: danger ? 'danger' : 'primary' }] }).then(v => !!v);

  /* sparkline-ish mini bars used in a few places */
  ui.relDate = function (key) { if (!key) return ''; const d = util.diffDays(util.dateKey(SDH.now()), key); return d === 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'; };
  ui.topicHref = id => '#/topic/' + id;
  ui.trackHref = id => '#/track/' + id;
})(window);
