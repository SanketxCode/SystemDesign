/* app.js: shell (topbar, sidebar), settings application, keyboard shortcuts, timers, boot. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui, E = SDH.engine, Store = SDH.store, util = SDH.util;

  /* ---- settings -> DOM ---- */
  SDH.applySettings = function () {
    const s = Store.state.settings, root = document.documentElement;
    const eff = s.theme === 'system' ? (g.matchMedia && g.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : s.theme;
    root.setAttribute('data-theme', eff); root.style.setProperty('--fs', s.fontScale); root.classList.toggle('reduce-motion', !!s.reduceMotion);
    try { g.localStorage.setItem(Store.PREFIX + 'theme', s.theme); } catch (e) { /* ignore */ }
    const tb = document.getElementById('theme-btn'); if (tb) { tb.textContent = ''; tb.append(ui.icon(eff === 'dark' ? 'sun' : 'moon', 18)); tb.setAttribute('aria-label', 'Switch to ' + (eff === 'dark' ? 'light' : 'dark') + ' theme'); }
  };
  if (g.matchMedia) g.matchMedia('(prefers-color-scheme: light)').addEventListener && g.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (Store.state.settings.theme === 'system') SDH.applySettings(); });

  /* ---- shell ---- */
  const NAV = [['/', 'Home', 'home'], ['/tracks', 'Tracks', 'tracks'], ['/paths', 'Study paths', 'map'], ['/practice', 'Practice', 'clock'], ['/machine', 'Machine coding', 'zap'], ['/asked', 'Asked in interviews', 'search'], ['/flashcards', 'Flashcards', 'cards'], ['/progress', 'Progress', 'chart'], ['/library', 'Library', 'book'], ['/glossary', 'Glossary', 'az'], ['/viz', 'Visualizations', 'viz'], ['/settings', 'Settings', 'gear']];
  const SECONDARY = '/library'; // first of the quieter reference links
  const inTracks = cur => !!cur && ['tracks', 'track'].includes(cur.name);
  function buildTopbar() {
    const tb = document.getElementById('topbar'); tb.textContent = '';
    const menu = h('button', { type: 'button', class: 'icon-btn menu-btn', id: 'menu-btn', 'aria-label': 'Open navigation', 'aria-controls': 'sidebar', 'aria-expanded': 'false' }, ui.icon('menu', 22));
    menu.addEventListener('click', () => toggleNav());
    const search = h('form', { class: 'topsearch', role: 'search', onSubmit: e => { e.preventDefault(); const q = e.target.q.value.trim(); location.hash = '#/search' + (q ? '?q=' + encodeURIComponent(q) : ''); } },
      ui.icon('search', 16), h('input', { id: 'global-search', name: 'q', type: 'search', placeholder: 'Search topics, terms, resources', 'aria-label': 'Search', autocomplete: 'off' }), h('kbd', {}, '/'));
    const si = search.querySelector('input');
    si.addEventListener('focus', () => SDH.search.start());
    const chips = h('a', { class: 'top-chip', href: '#/progress', id: 'chip-streak', title: 'Streak' }); const xp = h('a', { class: 'top-chip', href: '#/progress', id: 'chip-xp', title: 'Level and XP' });
    const theme = h('button', { type: 'button', class: 'icon-btn', id: 'theme-btn' }); theme.addEventListener('click', () => { const cur = document.documentElement.getAttribute('data-theme'); Store.mutate(s => { s.settings.theme = cur === 'dark' ? 'light' : 'dark'; }, { quiet: true }); SDH.applySettings(); });
    tb.append(menu, h('a', { class: 'brand', href: '#/' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, ui.icon('layers', 18)), h('span', {}, 'System Design Hub')), search, h('div', { class: 'top-right' }, chips, xp, theme));
    paintChips();
  }
  function paintChips() {
    const sv = E.streakView(), lv = E.levelInfo(Store.state.xp), a = document.getElementById('chip-streak'), b = document.getElementById('chip-xp'); if (!a) return;
    a.className = 'top-chip' + (sv.current ? ' on' : ''); a.textContent = ''; a.append(ui.icon('flame', 16), h('b', {}, sv.current), h('span', { class: 'hide-sm' }, sv.current === 1 ? ' day' : ' days'));
    b.textContent = ''; b.append(ui.icon('star', 16), h('b', {}, 'L' + lv.level), h('span', { class: 'hide-sm' }, ' ' + lv.xp + ' XP'));
  }
  function buildSidebar() {
    const sb = document.getElementById('sidebar'), idx = SDH.index(), cur = SDH.router.current, path = cur ? '/' + cur.raw.replace(/^\//, '') : '/'; sb.textContent = '';
    const due = SDH.stats.dueCount();
    const ul = h('ul', { class: 'nav' }); NAV.forEach(([href, label, icon]) => {
      const on = href === '/' ? (cur && cur.name === 'home') : cur && (cur.path === href || cur.path.startsWith(href + '/'));
      ul.append(h('li', { class: href === SECONDARY ? 'nav-gap' : NAV.findIndex(n => n[0] === href) > NAV.findIndex(n => n[0] === SECONDARY) ? 'nav-minor' : '' }, h('a', { href: '#' + href, class: on ? 'on' : '', 'aria-current': on ? 'page' : null }, ui.icon(icon, 18), h('span', {}, label), href === '/flashcards' && due ? h('b', { class: 'nav-badge' }, String(due)) : null)));
      if (href === '/tracks' && inTracks(cur)) { const sub = h('ul', { class: 'nav-sub' }); idx.tracks.forEach(tr => { const p = SDH.stats.trackProgress(tr), onT = cur && ((cur.name === 'track' && cur.params.id === tr.id) || (cur.name === 'topic' && SDH.topic(cur.params.id) && SDH.topic(cur.params.id).track === tr.id)); sub.append(h('li', {}, h('a', { href: '#/track/' + tr.id, class: onT ? 'on' : '' }, h('span', {}, tr.title), h('small', {}, p.written ? p.done + '/' + p.written : '')))); }); ul.append(h('li', {}, sub)); }
    });
    sb.append(ul, h('div', { class: 'side-foot' }, h('a', { href: '#/settings' }, 'Back up your progress')));
  }
  function toggleNav(force) {
    const open = force != null ? force : !document.body.classList.contains('nav-open'); document.body.classList.toggle('nav-open', open);
    const sc = document.getElementById('scrim'); sc.hidden = !open; document.getElementById('menu-btn').setAttribute('aria-expanded', String(open));
    if (open) { const f = document.querySelector('#sidebar a'); f && f.focus(); } else document.getElementById('menu-btn').focus();
  }

  /* ---- banner: streak at risk / corrupted storage ---- */
  let bannerDismissed = false;
  function paintBanner() {
    const slot = document.getElementById('banner-slot'); slot.textContent = ''; const sv = E.streakView();
    if (sv.atRisk && !bannerDismissed) slot.append(h('div', { class: 'banner', role: 'status' }, ui.icon('flame', 18), h('span', {}, 'Your ' + sv.current + '-day streak ends at midnight. ' + (sv.usesFreezeIfMissedToday ? 'A freeze will cover you if you miss it, but ' : '') + 'Finish a topic, a quiz or 5 flashcards to keep it.'), h('a', { class: 'btn btn-sm', href: '#/flashcards' }, 'Quick review'), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Dismiss', onClick: () => { bannerDismissed = true; paintBanner(); } }, ui.icon('close', 16))));
    else if (Store.recovered && !bannerDismissed) slot.append(h('div', { class: 'banner warn', role: 'alert' }, ui.icon('warn', 18), h('span', {}, 'Saved data could not be read and was reset. A copy was kept in local storage.'), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Dismiss', onClick: () => { bannerDismissed = true; paintBanner(); } }, ui.icon('close', 16))));
    else if (!Store.persistent && !bannerDismissed) slot.append(h('div', { class: 'banner warn', role: 'alert' }, ui.icon('warn', 18), h('span', {}, 'Your browser blocks storage here, so progress will not be saved after you close this tab.'), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Dismiss', onClick: () => { bannerDismissed = true; paintBanner(); } }, ui.icon('close', 16))));
  }

  /* ---- keyboard shortcuts ---- */
  let gPending = 0;
  function help() {
    const rows = [['/', 'Focus search'], ['g h', 'Home'], ['g t', 'Tracks'], ['g l', 'Library'], ['g p', 'Progress'], ['g f', 'Flashcards'], ['g s', 'Study paths'], ['g v', 'Visualizations'], ['j / k', 'Next / previous section (topic)'], ['b', 'Bookmark topic'], ['m', 'Mark topic complete'], ['[ / ]', 'Previous / next topic'], ['?', 'This help'], ['Esc', 'Close dialogs']];
    ui.modal({ title: 'Keyboard shortcuts', body: h('dl', { class: 'kbd-list' }, rows.map(([k, d]) => h('div', {}, h('dt', {}, k.split(' ').map(x => x === '/' && k.length > 1 ? ' / ' : h('kbd', {}, x))), h('dd', {}, d)))) });
  }
  document.addEventListener('keydown', e => {
    E.touch(); if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target.tagName || '').toLowerCase(), typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
    if (e.key === 'Escape' && document.body.classList.contains('nav-open')) { toggleNav(false); return; }
    if (typing) { if (e.key === 'Escape') e.target.blur(); return; }
    if (document.body.classList.contains('modal-open')) return;
    if (e.key === '/') { e.preventDefault(); const i = document.getElementById('search-big') || document.getElementById('global-search'); if (i) { i.focus(); i.select(); } return; }
    if (e.key === '?') { help(); return; }
    if (gPending && Date.now() - gPending < 1200) {
      gPending = 0; const m = { h: '/', t: '/tracks', l: '/library', p: '/progress', f: '/flashcards', s: '/paths', v: '/viz', g: '/glossary', o: '/settings' }[e.key]; if (m) { e.preventDefault(); location.hash = '#' + m; } return;
    }
    if (e.key === 'g') { gPending = Date.now(); return; }
    const nav = SDH.topicNav;
    if (nav) {
      if (e.key === 'j') nav.step(1); else if (e.key === 'k') nav.step(-1); else if (e.key === 'b') nav.bookmark(); else if (e.key === 'm') nav.done();
      else if (e.key === ']' || e.key === '[') { const a = document.querySelector('.prevnext .' + (e.key === ']' ? 'next' : 'prev')); a && a.click(); }
    }
  });
  ['pointerdown', 'scroll', 'touchstart', 'mousemove'].forEach(ev => g.addEventListener(ev, E.touch, { passive: true, capture: true }));

  /* ---- events ---- */
  SDH.bus.on('achievement', a => ui.toast('Achievement unlocked: ' + a.title, { kind: 'good', ms: 5000 }));
  SDH.bus.on('levelup', l => ui.toast('Level up! You are now level ' + l.level + ' (' + l.rank + ')', { kind: 'good', ms: 5000 }));
  let raf = 0; const refreshChrome = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { paintChips(); paintBanner(); buildSidebar(); }); };
  SDH.bus.on('change', refreshChrome); SDH.bus.on('sync', () => { SDH.applySettings(); refreshChrome(); }); SDH.bus.on('route', () => { buildSidebar(); paintBanner(); });

  /* ---- boot ---- */
  function boot() {
    SDH.applySettings(); E.settle(); SDH.index(); buildTopbar();
    document.getElementById('scrim').addEventListener('click', () => toggleNav(false));
    document.getElementById('sidebar').addEventListener('click', e => { if (e.target.closest('a') && document.body.classList.contains('nav-open')) toggleNav(false); });
    buildSidebar(); SDH.applySettings(); SDH.router.start();
    setInterval(() => { E.tick(); const sv = E.streakView(); if (sv.current !== Store.state.streak.current) { E.settle(); } paintChips(); if (new Date().getMinutes() % 5 === 0) paintBanner(); }, 5000);
    document.addEventListener('visibilitychange', () => { E.touch(); if (document.visibilityState === 'visible') { E.settle(); refreshChrome(); } });
    const kick = () => SDH.search.start(); if (g.requestIdleCallback) g.requestIdleCallback(kick, { timeout: 4000 }); else setTimeout(kick, 1500);
    E.checkAchievements();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window);
