/* Cache strategies: step-by-step data flow with failure injection. */
SDH.registerViz('cache-strategies-flow', {
  title: 'Caching strategies: step-by-step data flow',
  description: 'Step through reads and writes for cache-aside, read-through, write-through, write-back, write-around and refresh-ahead between app, cache and database. Inject failures and see staleness and data loss.',
  learn: [
    'Cache-aside keeps the app in charge and tolerates a dead cache (it falls back to the DB); read-through and write-through make the cache a hard dependency but simplify the app.',
    'Write-through pays cache + DB latency on every write for strong consistency; write-back acknowledges after the cache alone (fast) but a cache crash before the flush loses acknowledged writes. Write a value in write-back, crash the cache, and compare.',
    'Write-around and plain read-through leave the cache stale after a write until TTL or invalidation: read after write to see a stale read. Cache-aside invalidates on write; refresh-ahead hides expiry latency for hot keys.',
    'There is no free lunch: the scorecard shows each strategy trades read latency, write latency, consistency, durability and complexity.'
  ],
  mount(el, kit) {
    const { h, s } = kit;
    if (!document.getElementById('csf-css')) document.head.appendChild(h('style', { id: 'csf-css' }, `
.csf .csf-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.csf svg text{fill:var(--text);font-size:11px}.csf svg text.m{fill:var(--muted)}
.csf .wrap{overflow-x:auto}.csf .wrap svg{min-width:600px}
.csf .csf-cap{border:1px solid var(--border);border-left:4px solid var(--accent);border-radius:8px;background:var(--surface-2);padding:8px 12px;margin:8px 0;font-size:13px;min-height:4.6em}
.csf .csf-cap b{color:var(--text)}.csf .csf-cap.bad{border-left-color:var(--bad)}.csf .csf-cap.good{border-left-color:var(--good)}.csf .csf-cap.warn{border-left-color:var(--warn)}
.csf .csf-cap .sub{color:var(--muted);display:block;margin-top:3px}
.csf table{border-collapse:collapse;width:100%;font-size:12px;min-width:640px}
.csf th,.csf td{border-bottom:1px solid var(--border);padding:6px 8px;text-align:left;vertical-align:top}.csf th{color:var(--muted);font-weight:600;font-size:11px}
.csf tr.me td{background:var(--surface-2)}.csf .wrap2{overflow-x:auto}
.csf .csf-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.csf .csf-h{margin:14px 0 4px;font-size:14px;font-weight:700}`));
    el.classList.add('csf');
    const STRATS = [['aside', 'Cache-aside (lazy loading)'], ['through', 'Read-through'], ['wthrough', 'Write-through'], ['wback', 'Write-back (write-behind)'], ['around', 'Write-around'], ['ahead', 'Refresh-ahead']];
    const SCORE = {
      aside: ['Miss = 3 trips; hit fast', 'DB latency, then invalidate', 'Eventual: race window on invalidate', 'Low', 'Low-medium: app owns logic', 'General purpose default; read-heavy data'],
      through: ['Same as aside, app sees one call', 'Not defined (DB write, cache stale until TTL)', 'Eventual: stale until TTL', 'Low', 'Low app code, cache provider logic', 'Read-heavy with a cache library/proxy'],
      wthrough: ['Fast (cache always warm for written keys)', 'Slowest: cache + DB, synchronous', 'Strong (cache and DB agree)', 'Low', 'Medium: cache is a hard dependency', 'Data read right after writing; consistency matters'],
      wback: ['Fast', 'Fastest: cache only, DB flushed later', 'Weak: DB lags the cache', 'HIGH: unflushed writes lost on crash', 'High: batching, ordering, retry', 'Write-heavy, loss-tolerant (counters, metrics, sessions)'],
      around: ['Cold after writes (miss on first read)', 'DB only, cache not polluted', 'Stale if key already cached', 'Low', 'Low', 'Write once, read rarely (logs, uploads)'],
      ahead: ['Fastest on hot keys (no expiry miss)', 'DB write (+ invalidate)', 'Eventual (refresh interval)', 'Low', 'Medium: prediction of what to refresh', 'Hot, predictable keys (homepage, config)']
    };
    const SC_COLS = ['Read latency', 'Write latency', 'Consistency', 'Data-loss risk', 'Complexity', 'Best for'];
    const NODE = { app: [70, 'App'], cache: [300, 'Cache'], db: [545, 'Database'] }, NW = 105, NY = 78, NH = 52;
    const PATH = {
      'app>cache': 'M175,90 L300,90', 'cache>app': 'M300,118 L175,118', 'cache>db': 'M405,90 L545,90', 'db>cache': 'M545,118 L405,118',
      'app>db': 'M122,130 C122,232 597,232 597,130', 'db>app': 'M575,130 C575,218 150,218 150,130'
    };
    let lostNote = '', strat = 'aside', db, cache, latest, steps = [], idx = 0, running = false, acc = 0, cacheDown = false, dbDown = false, op = null, summary = null, counters, curStep = null, lastResult = null, dotT = 0;
    function reset() { db = { ver: 1 }; lostNote = ''; cache = null; latest = 1; steps = []; idx = 0; op = null; summary = null; counters = { reads: 0, writes: 0, stale: 0, loss: 0, errors: 0 }; curStep = null; lastResult = null; cap('Pick a strategy, then press "Read" or "Write v+1" and step through.', ''); draw(); }
    const S = (f, t, txt, ms, run, o) => Object.assign({ f, t, txt, ms, run }, o || {});
    function failStep(f, t, txt, why) { return S(f, t, txt, 0, () => {}, { fail: why }); }
    function buildRead() {
      const cacheUp = !cacheDown, dbUp = !dbDown, st = [], aside = strat === 'aside' || strat === 'around';
      let hit = cacheUp && cache != null && cache.age < 6;
      if (cache && cache.age >= 6 && cacheUp) { st.push(S('cache', 'cache', 'TTL expired: entry evicted', 0, () => { cache = null; }, { note: 'The entry outlived its TTL, so it is dropped and this read is a miss.' })); hit = false; }
      const ret = v => () => { op.returned = v === 'cache' ? cache.ver : v === 'db' ? db.ver : v; };
      if (!cacheUp) {
        st.push(failStep('app', 'cache', 'GET user:1', 'Cache unreachable'));
        if (aside) { if (!dbUp) st.push(failStep('app', 'db', 'SELECT user:1', 'Database unreachable too: read fails')); else st.push(S('app', 'db', 'SELECT user:1 (fallback)', 20, () => { }, { note: 'The app catches the cache error and reads the source of truth directly. Slower, but the system stays up.' }), S('db', 'app', 'v' + db.ver, 0, () => { op.returned = db.ver; })); }
        else st.push(S('app', 'app', 'Read FAILS: cache is a hard dependency', 0, () => { }, { fail: 'Cache is the only door to the data in this strategy' }));
        return st;
      }
      if (hit) {
        st.push(S('app', 'cache', 'GET user:1', 1, () => { cache.age++; }), S('cache', 'app', 'HIT v' + cache.ver, 0, ret('cache'), { note: 'Served from memory in ~1 ms.' }));
        if (strat === 'ahead' && cache.age >= 3 && dbUp) st.push(S('cache', 'db', 'async refresh (TTL almost up)', 0, () => { }, { async: true, note: 'Refresh-ahead: the cache reloads hot keys in the background before they expire, so no reader ever pays a miss.' }), S('db', 'cache', 'v' + db.ver, 0, () => { cache = { ver: db.ver, age: 0, dirty: false }; }, { async: true }));
        return st;
      }
      if (aside) {
        st.push(S('app', 'cache', 'GET user:1', 1, () => { }), S('cache', 'app', 'MISS', 0, () => { }));
        if (!dbUp) { st.push(failStep('app', 'db', 'SELECT user:1', 'Database unreachable: read fails (cache had nothing)')); return st; }
        st.push(S('app', 'db', 'SELECT user:1', 20, () => { }), S('db', 'app', 'v' + db.ver, 0, () => { op.returned = db.ver; }), S('app', 'cache', 'SET user:1 = v' + db.ver, 1, () => { cache = { ver: db.ver, age: 0, dirty: false }; }, { note: 'The APP populates the cache after reading the DB (lazy loading).' }));
      } else {
        st.push(S('app', 'cache', 'GET user:1', 1, () => { }));
        if (!dbUp) { st.push(S('cache', 'db', 'LOAD user:1', 0, () => { }, { fail: 'Cache miss and database unreachable: read fails' })); return st; }
        st.push(S('cache', 'db', 'MISS: load user:1', 20, () => { }, { note: 'The CACHE itself loads from the DB; the app only ever talks to the cache.' }), S('db', 'cache', 'v' + db.ver, 0, () => { cache = { ver: db.ver, age: 0, dirty: false }; }), S('cache', 'app', 'v' + db.ver, 0, () => { op.returned = db.ver; }));
      }
      return st;
    }
    function buildWrite() {
      const cacheUp = !cacheDown, dbUp = !dbDown, n = latest + 1, st = [];
      const dbWrite = (from, to) => dbUp ? [S(from, 'db', 'UPDATE user:1 = v' + n, 25, () => { }), S('db', from, 'ack', 0, () => { db.ver = n; latest = n; })] : [failStep(from, 'db', 'UPDATE user:1 = v' + n, 'Database unreachable: write rejected (nothing changed)')];
      if (strat === 'aside' || strat === 'ahead') {
        const w = dbWrite('app'); st.push(...w); if (!dbUp) return st;
        if (cacheUp) st.push(S('app', 'cache', 'DEL user:1 (invalidate)', 1, () => { cache = null; }, { note: 'Invalidate rather than update: the next read reloads fresh data. (Updating instead of deleting risks concurrent writers racing.)' }));
        else st.push(failStep('app', 'cache', 'DEL user:1', 'Cache down: invalidation failed. When the cache returns it may still hold the OLD value until TTL.'));
      } else if (strat === 'through' || strat === 'around') {
        st.push(...dbWrite('app')); if (dbUp) st.push(S('app', 'app', 'Cache NOT touched', 0, () => { }, { note: strat === 'around' ? 'Write-around: writes go straight to the DB so rarely-read data does not pollute the cache. If the key is cached, it is now stale.' : 'Read-through defines how reads load; here writes bypass the cache, so a cached copy is stale until TTL.' }));
      } else if (strat === 'wthrough') {
        if (!cacheUp) { st.push(failStep('app', 'cache', 'SET user:1 = v' + n, 'Cache down: write-through cannot proceed')); return st; }
        const prev = cache;
        st.push(S('app', 'cache', 'SET user:1 = v' + n, 1, () => { cache = { ver: n, age: 0, dirty: false }; }));
        if (!dbUp) { st.push(S('cache', 'db', 'WRITE user:1 = v' + n, 0, () => { cache = prev; }, { fail: 'DB write failed: the write is rejected and the cache entry rolled back, so cache and DB stay consistent' })); return st; }
        st.push(S('cache', 'db', 'sync WRITE user:1 = v' + n, 25, () => { }, { note: 'Cache writes to the DB synchronously before acknowledging: strong consistency, but you pay both latencies.' }), S('db', 'cache', 'ack', 0, () => { db.ver = n; }), S('cache', 'app', 'ack (durable)', 0, () => { latest = n; lostNote = ''; }));
      } else if (strat === 'wback') {
        if (!cacheUp) { st.push(failStep('app', 'cache', 'SET user:1 = v' + n, 'Cache down: write-back has nowhere to buffer')); return st; }
        st.push(S('app', 'cache', 'SET user:1 = v' + n + ' (dirty)', 1, () => { cache = { ver: n, age: 0, dirty: true }; latest = n; }, { note: 'The write lands in the cache only and is marked dirty.' }), S('cache', 'app', 'ack in ~1 ms', 0, () => { }, { note: 'The client is told the write succeeded, but the DB does not have it yet. Try "Crash cache node" now.' }),
          S('cache', 'db', 'later: async flush v' + n, 25, () => { }, { async: true, guard: () => cache != null && cache.dirty, skipNote: 'The cache node died before the flush: dirty data is gone.', note: 'A timer or batch fires and flushes dirty entries to the DB in the background.' }), S('db', 'cache', 'ack', 0, () => { if (dbUp) { db.ver = cache.ver; cache.dirty = false; } }, { async: true, guard: () => cache != null && cache.dirty !== undefined }));
        if (dbDown) st[2] = S('cache', 'db', 'later: flush v' + n, 0, () => { }, { async: true, fail: 'DB down: flush fails, entry stays dirty and retries; data is exposed to a cache crash meanwhile', guard: () => cache != null });
      }
      return st;
    }
    function start(kind) {
      if (idx < steps.length) runAll();
      op = { kind, returned: null, ms: 0, failed: null, before: { dbv: db.ver, latest } }; summary = null;
      steps = kind === 'read' ? buildRead() : buildWrite(); idx = 0; curStep = null; lastResult = null;
      cap(kind === 'read' ? '<b>Read user:1</b> using ' + STRATS.find(x => x[0] === strat)[1] + '. Press Step.' : '<b>Write user:1 = v' + (latest + 1) + '</b> using ' + STRATS.find(x => x[0] === strat)[1] + '. Press Step.', ''); draw();
    }
    function step() {
      if (!steps.length || idx >= steps.length) { if (op && !summary) finish(); return; }
      const st = steps[idx++]; curStep = st; dotT = 0;
      if (st.guard && !st.guard()) { st.skipped = true; cap('<b>Skipped:</b> ' + (st.skipNote || 'precondition no longer holds'), 'bad', st.note); }
      else { st.run(); if (!st.async) op.ms += st.ms; if (st.fail) { op.failed = st.fail; steps.length = idx; cap('<b>FAILED:</b> ' + st.fail, 'bad'); } else cap('<b>' + st.f + ' to ' + st.t + ':</b> ' + st.txt + (st.ms ? '  (+' + st.ms + ' ms' + (st.async ? ', async' : '') + ')' : ''), st.async ? 'warn' : '', st.note); }
      if (idx >= steps.length) finish(); draw();
    }
    function finish() {
      if (summary) return; const lines = []; let cls = 'good';
      if (op.failed) { counters.errors++; cls = 'bad'; lines.push('Operation failed: ' + op.failed); }
      else if (op.kind === 'read') { counters.reads++; lines.push('Read returned v' + op.returned + ' in ~' + op.ms + ' ms.'); if (op.returned < latest) { counters.stale++; cls = 'warn'; lines.push('STALE READ: latest acknowledged write is v' + latest + '.'); } }
      else { counters.writes++; lines.push('Write acknowledged in ~' + op.ms + ' ms (critical path).'); }
      checkLoss(lines); if (lines.some(l => /DATA LOSS/.test(l))) cls = 'bad';
      summary = lines.join(' '); lastResult = { cls, text: summary, ms: op.ms }; cap('<b>Done.</b> ' + summary, cls);
    }
    function checkLoss(lines) { if (db.ver < latest) { if (!cache || cache.ver < latest) { counters.loss++; lostNote = 'v' + latest + ' acked then LOST'; lines.push('DATA LOSS: v' + latest + ' was acknowledged to the client but exists nowhere durable (DB has v' + db.ver + ').'); latest = db.ver; } else if (cache && cache.dirty) lines.push('DB is behind: v' + latest + ' lives only in the cache (dirty) until the flush.'); } }
    function runAll() { let g = 0; while (idx < steps.length && g++ < 50) step(); }
    function crash() { const dirty = cache && cache.dirty; cache = null; counters.crashes = (counters.crashes || 0) + 1; if (dirty) { counters.loss++; lostNote = 'v' + latest + ' acked then LOST'; cap('<b>Cache node crashed.</b> It held a dirty value that was never flushed: DB still has v' + db.ver + ' but the client was told v' + latest + ' was saved. DATA LOSS.', 'bad'); latest = db.ver; } else cap('<b>Cache node crashed.</b> Cache is empty (nothing was lost; the DB is the source of truth). The next read will miss.', 'warn'); draw(); }
    const capEl = h('div', { class: 'csf-cap', 'aria-live': 'polite' });
    function cap(html, cls, sub) { capEl.className = 'csf-cap ' + (cls || ''); capEl.innerHTML = html + (sub ? '<span class="sub">' + sub + '</span>' : ''); }
    // ---- drawing ----
    const svg = kit.svg(720, 262, { 'aria-label': 'App, cache and database with the current message highlighted' }), g = s('g'), dot = s('circle', { r: 6, fill: 'var(--accent-2)', stroke: 'var(--surface)', 'stroke-width': 2, visibility: 'hidden' });
    svg.append(g, dot);
    const pathEls = {};
    function draw() {
      g.textContent = '';
      Object.entries(PATH).forEach(([k, d]) => { const [f, t] = k.split('>'); const need = (strat === 'aside' || strat === 'around') ? (k.includes('db') ? (f === 'app' || f === 'db') && (k === 'app>db' || k === 'db>app') : (f !== 'cache' || t !== 'db') && k !== 'cache>db' && k !== 'db>cache') : (k !== 'app>db' && k !== 'db>app'); const p = s('path', { d, fill: 'none', stroke: 'var(--border)', 'stroke-width': need ? 1.8 : 0.8, 'stroke-dasharray': need ? null : '2 5', opacity: need ? 1 : .5 }); pathEls[k] = p; g.append(p); });
      let activeKey = null;
      if (curStep && curStep.f !== curStep.t) { activeKey = curStep.f + '>' + curStep.t; const p = pathEls[activeKey]; if (p) { p.setAttribute('stroke', curStep.fail ? 'var(--bad)' : curStep.async ? 'var(--warn)' : 'var(--accent-2)'); p.setAttribute('stroke-width', 3); p.setAttribute('opacity', 1); p.removeAttribute('stroke-dasharray'); } }
      Object.entries(NODE).forEach(([k, [x, nm]]) => {
        const down = (k === 'cache' && cacheDown) || (k === 'db' && dbDown), act = curStep && (curStep.f === k || curStep.t === k);
        g.append(s('rect', { x, y: NY, width: NW, height: NH, rx: 10, fill: 'var(--node-fill)', stroke: down ? 'var(--bad)' : act ? 'var(--accent)' : 'var(--border)', 'stroke-width': act || down ? 3 : 1.5 }), s('text', { x: x + NW / 2, y: NY + 22, 'text-anchor': 'middle', style: 'font-weight:700;font-size:13px' }, nm), s('text', { x: x + NW / 2, y: NY + 40, 'text-anchor': 'middle', class: 'm' }, down ? 'DOWN' : k === 'app' ? 'client of both' : k === 'cache' ? '~1 ms' : '~20 ms'));
      });
      // state boxes
      const stale = cache && cache.ver < db.ver;
      g.append(s('rect', { x: NODE.cache[0], y: 14, width: NW, height: 44, rx: 8, fill: 'var(--surface)', stroke: cache ? (cache.dirty ? 'var(--warn)' : stale ? 'var(--bad)' : 'var(--good)') : 'var(--border)', 'stroke-width': 2, 'stroke-dasharray': cache ? null : '4 3' }), s('text', { x: NODE.cache[0] + NW / 2, y: 33, 'text-anchor': 'middle', style: 'font-weight:700' }, cache ? 'user:1 = v' + cache.ver : 'empty'), s('text', { x: NODE.cache[0] + NW / 2, y: 49, 'text-anchor': 'middle', class: 'm' }, cache ? (cache.dirty ? 'DIRTY (not in DB)' : stale ? 'STALE (DB has v' + db.ver + ')' : 'fresh, age ' + cache.age + '/6') : 'cache miss'));
      g.append(s('rect', { x: NODE.db[0], y: 14, width: NW, height: 44, rx: 8, fill: 'var(--surface)', stroke: db.ver < latest ? 'var(--warn)' : 'var(--border)', 'stroke-width': 2 }), s('text', { x: NODE.db[0] + NW / 2, y: 33, 'text-anchor': 'middle', style: 'font-weight:700' }, 'user:1 = v' + db.ver), s('text', { x: NODE.db[0] + NW / 2, y: 49, 'text-anchor': 'middle', class: 'm' }, 'source of truth'));
      g.append(s('rect', { x: NODE.app[0], y: 14, width: NW, height: 44, rx: 8, fill: 'var(--surface)', stroke: 'var(--border)', 'stroke-width': 2 }), s('text', { x: NODE.app[0] + NW / 2, y: 33, 'text-anchor': 'middle', style: 'font-weight:700' }, 'client believes: v' + latest), s('text', { x: NODE.app[0] + NW / 2, y: 49, 'text-anchor': 'middle', class: 'm' }, lostNote ? lostNote : op && op.returned != null ? 'last read: v' + op.returned : 'latest acked write'));
      if (curStep && curStep.txt) { const p = pathEls[activeKey]; let lx = 240, ly = 72; if (activeKey) { const pt = p.getPointAtLength(p.getTotalLength() / 2); lx = pt.x; ly = pt.y + (activeKey === 'cache>app' || activeKey === 'db>cache' ? 14 : -8); } else { lx = 360; ly = 160; }
        g.append(s('text', { x: lx, y: ly, 'text-anchor': 'middle', style: 'font-weight:700;font-size:11px;fill:' + (curStep.fail ? 'var(--bad)' : curStep.async ? 'var(--warn)' : 'var(--accent-2)') }, (curStep.skipped ? '(skipped) ' : '') + curStep.txt)); }
      g.append(s('text', { x: 8, y: 255, class: 'm' }, 'step ' + idx + ' of ' + steps.length + (steps.length ? '' : ' (press Read or Write)') + '   |   solid lines = this strategy\'s data path'));
      if (activeKey && !kit.prefersReducedMotion() && pathEls[activeKey]) { dot.setAttribute('visibility', 'visible'); placeDot(activeKey, 0); lp.start(); } else dot.setAttribute('visibility', 'hidden');
      stats.r.set(counters.reads); stats.w.set(counters.writes); stats.s.set(counters.stale); stats.l.set(counters.loss); stats.e.set(counters.errors);
      tb.querySelectorAll('tr').forEach(r => r.classList.toggle('me', r.dataset.k === strat));
    }
    function placeDot(k, u) { const p = pathEls[k]; if (!p) return; const pt = p.getPointAtLength(p.getTotalLength() * u); dot.setAttribute('cx', pt.x); dot.setAttribute('cy', pt.y); }
    const lp = kit.loop(dt => { if (!el.isConnected) { lp.stop(); return; } dotT += dt / 600; if (curStep && curStep.f !== curStep.t) placeDot(curStep.f + '>' + curStep.t, Math.min(1, dotT)); if (dotT >= 1) { lp.stop(); if (running) setTimeout(() => { if (el.isConnected && running) { if (idx < steps.length) step(); else { running = false; autoBtn.textContent = 'Auto-play'; } } }, 350); } });
    const stats = { r: kit.stat('Reads', 0), w: kit.stat('Writes', 0), s: kit.stat('Stale reads', 0), l: kit.stat('Data-loss events', 0), e: kit.stat('Failed ops', 0) };
    const tb = h('tbody'); STRATS.forEach(([k, n]) => tb.append(h('tr', { 'data-k': k }, h('td', {}, h('b', {}, n)), SCORE[k].map(c => h('td', {}, c)))));
    const autoBtn = kit.button('Auto-play', () => { running = !running; autoBtn.textContent = running ? 'Pause' : 'Auto-play'; if (running) { if (idx >= steps.length) { running = false; autoBtn.textContent = 'Auto-play'; return; } if (kit.prefersReducedMotion()) { runAll(); running = false; autoBtn.textContent = 'Auto-play'; } else step(); } });
    el.append(h('p', { class: 'csf-ins' }, 'Choose "Write-back", press "Write v+1", step once, then press "Crash cache node" to watch an acknowledged write vanish. Then try write-through with "DB down".'),
      kit.panel(kit.select('Strategy', STRATS, v => { strat = v; reset(); }, strat), kit.toggle('Cache down', v => { cacheDown = v; draw(); }, false), kit.toggle('DB down', v => { dbDown = v; draw(); }, false)),
      kit.panel(kit.button('Read user:1', () => start('read'), { kind: 'primary' }), kit.button('Write v+1', () => start('write'), { kind: 'primary' }), kit.button('Step', step), kit.button('Run to end', () => { runAll(); }), autoBtn, kit.button('Crash cache node', () => { crash(); }, { kind: 'danger' }), kit.button('Reset', reset)),
      h('div', { class: 'wrap' }, svg), capEl, h('div', { class: 'csf-stats' }, Object.values(stats)),
      h('div', { class: 'csf-h' }, 'Scorecard (selected strategy highlighted)'), h('div', { class: 'wrap2' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Strategy'), SC_COLS.map(c => h('th', {}, c)))), tb)));
    reset();
  }
});
