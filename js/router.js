/* router.js: hash router. Pages register as SDH.pages[name] = (ctx, root) => void | {update(ctx)}.
   ctx.cleanup(fn) registers teardown; ctx.reactive(fn) re-renders on store changes. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit;
  SDH.pages = SDH.pages || {};
  const ROUTES = [
    [/^\/?$/, 'home', []], [/^\/tracks$/, 'tracks', []], [/^\/track\/([^/]+)$/, 'track', ['id']], [/^\/topic\/([^/]+)(?:\/([^/]+))?$/, 'topic', ['id', 'section']],
    [/^\/practice(?:\/([^/]+))?$/, 'practice', ['id']], [/^\/asked$/, 'asked', []], [/^\/machine(?:\/([^/]+))?$/, 'machine', ['id']], [/^\/library$/, 'library', []], [/^\/paths(?:\/([^/]+))?$/, 'paths', ['id']], [/^\/flashcards(?:\/([^/]+))?$/, 'flashcards', ['topic']],
    [/^\/progress$/, 'progress', []], [/^\/references$/, 'references', []], [/^\/credits$/, 'credits', []], [/^\/search$/, 'search', []], [/^\/glossary(?:\/([^/]+))?$/, 'glossary', ['term']], [/^\/viz(?:\/([^/]+))?$/, 'viz', ['id']], [/^\/settings$/, 'settings', []],
  ];
  const Router = SDH.router = { current: null, last: null };

  function parse() {
    const raw = decodeURI((location.hash || '').replace(/^#/, '')) || '/'; const qi = raw.indexOf('?');
    const path = qi >= 0 ? raw.slice(0, qi) : raw, query = {};
    if (qi >= 0) raw.slice(qi + 1).split('&').forEach(p => { const [k, v] = p.split('='); if (k) query[decodeURIComponent(k)] = decodeURIComponent((v || '').replace(/\+/g, ' ')); });
    for (const [re, name, keys] of ROUTES) { const m = path.match(re); if (m) { const params = {}; keys.forEach((k, i) => { params[k] = m[i + 1] ? decodeURIComponent(m[i + 1]) : undefined; }); return { name, params, query, path, raw }; } }
    return { name: 'notfound', params: {}, query, path, raw };
  }
  Router.go = (path, replace) => { if (replace) location.replace('#' + path); else location.hash = path; };
  Router.query = (path, params) => '#' + path + '?' + Object.keys(params).filter(k => params[k] != null && params[k] !== '').map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&');

  let cleanups = [], page = null, raf = 0;
  function teardown() { cleanups.splice(0).forEach(f => { try { f(); } catch (e) { console.error(e); } }); page = null; }

  function makeCtx(r, root) {
    const ctx = { name: r.name, params: r.params, query: r.query, root, route: r,
      cleanup: f => { cleanups.push(f); },
      title: t => { document.title = (t ? t + ' | ' : '') + 'System Design Hub'; },
      reactive(fn, opts) {                                     // render fn(); re-run (rAF-debounced) when store changes
        const run = () => { const y = g.scrollY; const before = document.activeElement; fn(); if (!(opts && opts.keepScroll === false)) g.scrollTo(0, y); if (before && before.id && document.getElementById(before.id)) document.getElementById(before.id).focus({ preventScroll: true }); };
        run(); let t = 0; const sched = () => { cancelAnimationFrame(t); t = requestAnimationFrame(run); };
        const u1 = SDH.bus.on('change', sched), u2 = SDH.bus.on('sync', sched); cleanups.push(u1, u2, () => cancelAnimationFrame(t)); return run;
      } };
    return ctx;
  }

  function render() {
    const r = parse(), root = document.getElementById('main');
    const prev = Router.current;
    // same topic, different section: let the page scroll instead of re-render
    if (prev && page && page.update && prev.name === r.name && r.name === 'topic' && prev.params.id === r.params.id) { Router.current = r; page.update(makeCtx(r, root)); return; }
    teardown(); Router.last = prev; Router.current = r;
    root.textContent = ''; root.className = 'main page-' + r.name; window.scrollTo(0, 0);
    document.body.classList.remove('nav-open'); const sc = document.getElementById('scrim'); if (sc) sc.hidden = true;
    const ctx = makeCtx(r, root);
    try {
      const fn = SDH.pages[r.name] || SDH.pages.notfound;
      ctx.title('');
      const res = fn(ctx, root); page = res && typeof res === 'object' ? res : null;
    } catch (e) {
      console.error('[page ' + r.name + ']', e);
      root.textContent = ''; root.append(h('div', { class: 'empty' }, h('h2', {}, 'Something went wrong rendering this page'), h('p', {}, String(e && e.message || e)), h('a', { class: 'btn', href: '#/' }, 'Back to home')));
    }
    SDH.bus.emit('route', r);
    const t = root.querySelector('#page-title, h1'); if (t && !(r.name === 'topic' && r.params.section)) { t.setAttribute('tabindex', '-1'); t.focus({ preventScroll: true }); }
    SDH.ui.announce((document.title || '').replace(' | System Design Hub', '') || 'Page loaded');
  }
  Router.start = () => { g.addEventListener('hashchange', render); render(); };
  Router.refresh = render;

  SDH.pages.notfound = ctx => { ctx.title('Not found'); ctx.root.append(SDH.ui.empty('Page not found', 'That address does not exist.', h('a', { class: 'btn btn-primary', href: '#/' }, 'Go home'))); ctx.root.querySelector('h3').setAttribute('id', 'page-title'); };
})(window);
