/* CDN request flow on a simplified world map. */
SDH.registerViz('cdn-flow', {
  title: 'CDN request flow: edge, shield and origin',
  description: 'Pick a user location and request an object. The first request misses at the nearest edge and travels to the origin; later ones are served close to the user. Tune TTL, purge, and the origin shield.',
  learn: [
    'Latency is mostly distance: a hit at a nearby edge costs a few round trips over a short path, a miss pays the long path to the origin as well. Compare each request with the "no CDN" number.',
    'Cache-Control decides everything: private and no-store bypass the edge, max-age sets how long a copy lives. A long TTL means stale content after you update the origin until you purge.',
    'An origin shield adds a middle cache near the origin, so many edges missing at once collapse into one origin fetch (higher origin offload, one extra hop on a miss).',
    'Hit ratio and origin offload are the metrics that matter: send a spread of users and watch both climb as edges warm up.'
  ],
  mount(el, kit) {
    const { h, s } = kit;
    if (!document.getElementById('cdn-css')) document.head.appendChild(h('style', { id: 'cdn-css' }, `
.cdn .cdn-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.cdn svg text{fill:var(--text);font-size:10px}.cdn svg text.m{fill:var(--muted)}
.cdn .wrap{overflow-x:auto}.cdn .wrap svg{min-width:560px;cursor:crosshair}
.cdn .cdn-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.cdn .cdn-hops{list-style:none;margin:8px 0;padding:8px 12px;border:1px solid var(--border);border-radius:8px;background:var(--surface-2);font:12px var(--mono);min-height:5em}
.cdn .cdn-hops li{padding:2px 0}.cdn .cdn-hops .tot{font-weight:700;border-top:1px dashed var(--border);margin-top:4px;padding-top:4px}
.cdn .good{color:var(--good)}.cdn .bad{color:var(--bad)}.cdn .warn{color:var(--warn)}`));
    el.classList.add('cdn');
    const LAND = [
      [[-168, 66], [-140, 70], [-95, 72], [-80, 63], [-62, 58], [-55, 48], [-70, 42], [-76, 35], [-81, 25], [-97, 26], [-105, 20], [-92, 15], [-83, 9], [-78, 8], [-90, 14], [-105, 23], [-118, 32], [-124, 40], [-124, 48], [-135, 58], [-152, 60], [-165, 60]],
      [[-78, 8], [-60, 10], [-50, 0], [-35, -6], [-40, -22], [-48, -28], [-58, -38], [-66, -46], [-70, -54], [-75, -48], [-72, -30], [-70, -18], [-81, -5]],
      [[-10, 36], [-9, 43], [-2, 48], [4, 52], [8, 56], [12, 56], [20, 60], [28, 70], [60, 70], [100, 76], [140, 72], [170, 68], [180, 65], [160, 58], [142, 50], [130, 42], [122, 32], [120, 22], [108, 20], [106, 10], [100, 3], [98, 15], [90, 22], [80, 8], [72, 20], [58, 25], [50, 30], [43, 13], [35, 28], [35, 36], [26, 38], [22, 37], [16, 40], [8, 44], [3, 42], [-6, 37]],
      [[-17, 21], [-10, 35], [10, 37], [32, 31], [44, 12], [51, 11], [40, -4], [40, -15], [33, -26], [20, -35], [14, -22], [9, -1], [8, 5], [-8, 4], [-17, 14]],
      [[114, -22], [122, -18], [136, -12], [142, -11], [153, -26], [150, -37], [140, -38], [130, -32], [115, -34]]];
    const POPS = [['Los Angeles', -118, 34], ['Sao Paulo', -47, -23], ['London', 0, 51], ['Frankfurt', 9, 50], ['Johannesburg', 28, -26], ['Mumbai', 73, 19], ['Singapore', 104, 1], ['Tokyo', 140, 36], ['Sydney', 151, -34]];
    const ORIGIN = { name: 'Origin (Virginia)', lon: -78, lat: 38 }, SHIELD = { name: 'Shield (Ohio)', lon: -83, lat: 40 };
    const CITIES = [['Paris', 2.3, 48.9], ['Delhi', 77.2, 28.6], ['Lagos', 3.4, 6.5], ['New York', -74, 40.7], ['Seoul', 127, 37.5], ['Buenos Aires', -58.4, -34.6], ['Melbourne', 145, -37.8], ['Mexico City', -99, 19.4], ['Cairo', 31.2, 30], ['Jakarta', 106.8, -6.2]];
    const P = (lon, lat) => [(lon + 180) * 2, (90 - lat) * 2];
    const km = (a, b) => { const r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lon - a.lon) * r; const x = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
    const rtt = (a, b) => 4 + km(a, b) / 70;
    const ORIGIN_MS = 80;
    let seed = 9, rnd, user, ttl = 60, cc = 'public', shield = false, now, ver, edge, shCache, st, anim = null, last = null, cityIdx = 0;
    const pops = POPS.map(([name, lon, lat]) => ({ name, lon, lat }));
    const stats = { req: kit.stat('Requests', 0), hit: kit.stat('Edge hit ratio', '-'), off: kit.stat('Origin offload', '-'), avg: kit.stat('Avg latency', '-'), base: kit.stat('Avg without CDN', '-') };
    function reset() { rnd = kit.rng(seed); now = 0; ver = 1; edge = pops.map(() => null); shCache = null; st = { n: 0, hit: 0, origin: 0, lat: 0, base: 0 }; last = null; user = { name: CITIES[cityIdx][0], lon: CITIES[cityIdx][1], lat: CITIES[cityIdx][2] }; anim = null; hops.textContent = ''; hops.append(h('li', {}, 'Press "Send request" to trace a request hop by hop.')); draw(); }
    const nearest = u => pops.reduce((b, p) => km(u, p) < km(u, b) ? p : b);
    function request(u, quiet) {
      now += 1; const pop = nearest(u), pi = pops.indexOf(pop), steps = [], path = [u, pop];
      const cacheable = cc === 'public'; let tot = 3 * rtt(u, pop), result = '';
      steps.push(['User to edge ' + pop.name, '3 x ' + Math.round(rtt(u, pop)) + ' ms (TCP + TLS + request), ' + Math.round(km(u, pop)) + ' km', tot]);
      const e = edge[pi]; let hit = false, ver0 = ver;
      if (cacheable && e && now < e.exp) { hit = true; ver0 = e.ver; tot += 5; steps.push(['Edge HIT', 'copy v' + e.ver + ' has ' + Math.round(e.exp - now) + ' s of TTL left, edge serves in ~5 ms', 5]); result = 'hit'; }
      else {
        steps.push(['Edge MISS', cacheable ? (e ? 'copy expired' : 'nothing cached') : 'Cache-Control: ' + (cc === 'private' ? 'private' : 'no-store') + ' (edge must not store it)', 0]);
        let origin = false;
        if (shield) {
          const r1 = rtt(pop, SHIELD); tot += r1; path.push(SHIELD); steps.push(['Edge to shield', '1 x ' + Math.round(r1) + ' ms, ' + Math.round(km(pop, SHIELD)) + ' km', r1]);
          if (cacheable && shCache && now < shCache.exp) { tot += 5; ver0 = shCache.ver; steps.push(['Shield HIT', 'origin is spared; shield serves v' + shCache.ver, 5]); }
          else { origin = true; const r2 = rtt(SHIELD, ORIGIN) + ORIGIN_MS; tot += r2; path.push(ORIGIN); steps.push(['Shield MISS, to origin', rtt(SHIELD, ORIGIN).toFixed(0) + ' ms RTT + ' + ORIGIN_MS + ' ms origin work', r2]); if (cacheable) shCache = { exp: now + ttl, ver }; }
        } else { origin = true; const r2 = rtt(pop, ORIGIN) + ORIGIN_MS; tot += r2; path.push(ORIGIN); steps.push(['Edge to origin', Math.round(rtt(pop, ORIGIN)) + ' ms RTT (warm connection) + ' + ORIGIN_MS + ' ms origin work, ' + Math.round(km(pop, ORIGIN)) + ' km', r2]); }
        if (origin) st.origin++;
        if (cacheable) edge[pi] = { exp: now + ttl, ver: shield && !origin ? ver0 : ver };
        if (!origin) { /* shield hit */ }
        result = 'miss';
      }
      const base = 3 * rtt(u, ORIGIN) + ORIGIN_MS;
      st.n++; if (hit) st.hit++; st.lat += tot; st.base += base;
      last = { pop, tot, base, hit, ver0, stale: ver0 < ver, steps, path };
      if (!quiet) { renderHops(); startAnim(path); }
      return last;
    }
    function renderHops() {
      hops.textContent = ''; const L = last;
      L.steps.forEach(([a, b, c]) => hops.append(h('li', { class: /HIT/.test(a) ? 'good' : /MISS/.test(a) ? 'warn' : '' }, a + ': ' + b)));
      hops.append(h('li', { class: 'tot ' + (L.stale ? 'bad' : '') }, 'Time to first byte ' + Math.round(L.tot) + ' ms  (no CDN: ' + Math.round(L.base) + ' ms, ' + (L.base / L.tot).toFixed(1) + 'x ' + (L.base >= L.tot ? 'slower' : 'faster') + ')' + (L.stale ? '  STALE: user got v' + L.ver0 + ' but origin has v' + ver + ' (purge or wait for TTL)' : '')));
    }
    // ---- drawing ----
    const W = 720, H = 360, svg = kit.svg(W, H, { 'aria-label': 'World map with CDN edge locations, origin and the current request path', tabindex: '-1' });
    const dyn = s('g'); const dot = s('circle', { r: 5, fill: 'var(--accent-2)', stroke: 'var(--surface)', 'stroke-width': 1.5, visibility: 'hidden' });
    svg.append(dyn, dot);
    svg.addEventListener('click', ev => { const r = svg.getBoundingClientRect(); const x = (ev.clientX - r.left) / r.width * W, y = (ev.clientY - r.top) / r.height * H; user = { name: 'Clicked point', lon: x / 2 - 180, lat: 90 - y / 2 }; custom = true; request(user); draw(); });
    let custom = false;
    function draw() {
      dyn.textContent = '';
      dyn.append(s('rect', { x: 0, y: 0, width: W, height: H, fill: 'var(--surface)' }));
      for (let lon = -150; lon <= 150; lon += 30) { const x = P(lon, 0)[0]; dyn.append(s('line', { x1: x, x2: x, y1: 0, y2: H, stroke: 'var(--border)', 'stroke-width': .5, opacity: .6 })); }
      for (let lat = -60; lat <= 60; lat += 30) { const y = P(0, lat)[1]; dyn.append(s('line', { x1: 0, x2: W, y1: y, y2: y, stroke: 'var(--border)', 'stroke-width': .5, opacity: .6 })); }
      LAND.forEach(poly => dyn.append(s('polygon', { points: poly.map(([a, b]) => P(a, b).join(',')).join(' '), fill: 'var(--surface-2)', stroke: 'var(--border)', 'stroke-width': 1 })));
      if (last) { const pts = last.path.map(p => P(p.lon, p.lat)); dyn.append(s('polyline', { points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: last.hit ? 'var(--good)' : 'var(--warn)', 'stroke-width': 2.5, 'stroke-dasharray': '6 4' })); }
      pops.forEach((p, i) => {
        const [x, y] = P(p.lon, p.lat), e = edge[i], fresh = e && now < e.exp, stale = fresh && e.ver < ver, isCur = last && last.pop === p;
        dyn.append(s('rect', { x: x - 6, y: y - 6, width: 12, height: 12, rx: 3, fill: fresh ? (stale ? 'var(--warn)' : 'var(--good)') : 'var(--node-fill)', stroke: isCur ? 'var(--accent)' : 'var(--muted)', 'stroke-width': isCur ? 3 : 1.2 }));
        dyn.append(s('text', { x, y: p.name === 'London' ? y - 11 : y + 18, 'text-anchor': 'middle', class: 'm' }, p.name + (fresh ? ' v' + e.ver : '')));
      });
      const [ox, oy] = P(ORIGIN.lon, ORIGIN.lat), [sx, sy] = P(SHIELD.lon, SHIELD.lat);
      if (shield) { const f = shCache && now < shCache.exp; dyn.append(s('circle', { cx: sx - 14, cy: sy - 16, r: 7, fill: f ? 'var(--good)' : 'var(--node-fill)', stroke: 'var(--accent-2)', 'stroke-width': 2 }), s('text', { x: sx - 24, y: sy - 24, 'text-anchor': 'end' }, 'Shield' + (f ? ' v' + shCache.ver : ''))); }
      dyn.append(s('polygon', { points: `${ox},${oy - 9} ${ox + 9},${oy + 7} ${ox - 9},${oy + 7}`, fill: 'var(--accent)', stroke: 'var(--surface)' }), s('text', { x: ox + 12, y: oy + 18 }, 'Origin v' + ver));
      const [ux, uy] = P(user.lon, user.lat); dyn.append(s('circle', { cx: ux, cy: uy, r: 6, fill: 'var(--accent-2)', stroke: 'var(--surface)', 'stroke-width': 2 }), s('text', { x: ux, y: uy - 10, 'text-anchor': 'middle', style: 'font-weight:700' }, 'User: ' + user.name));
      dyn.append(s('text', { x: 8, y: H - 8, class: 'm' }, 'square = edge PoP (green fresh, amber stale, empty none)  triangle = origin  click map to place a user'));
      const n = st.n; stats.req.set(n); stats.hit.set(n ? Math.round(100 * st.hit / n) + '%' : '-'); stats.off.set(n ? Math.round(100 * (1 - st.origin / n)) + '%' : '-'); stats.avg.set(n ? Math.round(st.lat / n) + ' ms' : '-'); stats.base.set(n ? Math.round(st.base / n) + ' ms' : '-');
      clock.textContent = 'Clock t=' + now + ' s   TTL ' + (cc === 'public' ? ttl + ' s' : 'n/a') ;
    }
    const lp = kit.loop((dt, t) => { if (!el.isConnected || !anim) { lp.stop(); dot.setAttribute('visibility', 'hidden'); return; } const f = Math.min(1, t / anim.dur); const segs = anim.pts.length - 1, fp = f * segs, i = Math.min(segs - 1, Math.floor(fp)), u = fp - i; const a = anim.pts[i], b = anim.pts[i + 1]; dot.setAttribute('cx', a[0] + (b[0] - a[0]) * u); dot.setAttribute('cy', a[1] + (b[1] - a[1]) * u); dot.setAttribute('visibility', 'visible'); if (f >= 1) { anim = null; lp.stop(); dot.setAttribute('visibility', 'hidden'); } });
    function startAnim(path) { if (kit.prefersReducedMotion()) return; const fwd = path.map(p => P(p.lon, p.lat)); anim = { pts: fwd.concat(fwd.slice(0, -1).reverse()), dur: 1400 }; lp.stop(); lp.start(); }
    const hops = h('ul', { class: 'cdn-hops', 'aria-live': 'polite' }), clock = h('span', { class: 'sdh-ctl' });
    const citySel = kit.select('User in', CITIES.map((c, i) => [String(i), c[0]]), v => { cityIdx = +v; user = { name: CITIES[cityIdx][0], lon: CITIES[cityIdx][1], lat: CITIES[cityIdx][2] }; draw(); }, '0');
    const act = (f) => () => { f(); draw(); };
    el.append(h('p', { class: 'cdn-ins' }, 'Press "Send request" twice for the same user: the first misses and goes to the origin, the second hits the edge. Then try "Update origin" and a long TTL.'),
      kit.panel(citySel, kit.select('Cache-Control', [['public', 'public, max-age=TTL'], ['private', 'private'], ['nostore', 'no-store']], v => { cc = v; draw(); }, cc), kit.slider('max-age', { min: 5, max: 300, step: 5, value: ttl, fmt: v => v + ' s', onInput: v => { ttl = v; draw(); } }), kit.toggle('Origin shield', v => { shield = v; shCache = null; draw(); }, false)),
      kit.panel(kit.button('Send request', () => { request(user); draw(); }, { kind: 'primary' }),
        kit.button('Send 30 from everywhere', () => { for (let i = 0; i < 30; i++) { const c = CITIES[Math.floor(rnd() * CITIES.length)]; request({ name: c[0], lon: c[1], lat: c[2] }, true); } last = null; draw(); }),
        kit.button('Update origin (new version)', () => { ver++; hops.textContent = ''; hops.append(h('li', { class: 'warn' }, 'Origin now serves v' + ver + '. Edges keep v' + (ver - 1) + ' until TTL expires or you purge.')); draw(); }),
        kit.button('Purge CDN', () => { edge = pops.map(() => null); shCache = null; hops.textContent = ''; hops.append(h('li', { class: 'good' }, 'Purged: every edge and the shield dropped their copies. Next requests refetch.')); last = null; draw(); }, { kind: 'danger' }),
        kit.button('Advance 30 s', () => { now += 30; draw(); }), kit.button('Reset', () => { seed = 9; reset(); }), kit.button('Randomize', () => { seed = 1 + Math.floor(Math.random() * 99999); reset(); }), clock),
      h('div', { class: 'wrap' }, svg), hops, h('div', { class: 'cdn-stats' }, Object.values(stats)));
    reset();
  }
});
