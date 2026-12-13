/* Deployment strategies: recreate, rolling, blue-green, canary, shadow. */
SDH.registerViz('deployment-strategies-viz', {
  title: 'Deployment strategies and blast radius',
  description: 'A fleet of 10 instances serving 100 requests per tick. Deploy v2 with a chosen strategy, optionally a bad build, and compare downtime, user-visible errors, rollback speed and cost.',
  learn: [
    'Recreate is simplest but takes the whole service down while old instances stop and new ones start. Rolling replaces a few instances at a time, keeping capacity, but a bad build is exposed to a growing share of traffic and rollback is another rolling pass.',
    'Blue-green runs a full second fleet and flips the router: zero downtime and instant rollback (flip back) at the price of double capacity while both exist.',
    'Canary sends a small traffic percentage to v2 first. With error-rate based auto-rollback a bad build is caught after only a few percent of users saw it: the blast radius is the canary share, not the whole fleet. Without auto-rollback it gets promoted anyway.',
    'Shadow traffic mirrors real requests to v2 and throws the responses away: users see nothing, so a bad build costs zero user errors, but it only tests read-like behavior and needs extra capacity (and care with side effects).',
    'Compare the stats row after each run: user errors (blast radius), downtime ticks, time to rollback and peak instances (cost).'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, slider, button, select, toggle, stat, loop } = kit;
      if (!document.getElementById('ds-css')) {
        const st = document.createElement('style'); st.id = 'ds-css';
        st.textContent = `.ds-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.ds-svg text{font-family:var(--font)}.ds-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.ds-note{margin:8px 0;padding:10px 12px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:4px;font-size:14px;min-height:3em}`;
        document.head.appendChild(st);
      }
      const STRATS = [['recreate', 'Recreate'], ['rolling', 'Rolling update (2 at a time)'], ['bluegreen', 'Blue-green'], ['canary', 'Canary'], ['shadow', 'Shadow traffic']];
      let strat = 'rolling', bad = true, badRate = 70, canP = 10, autoRB = true, seed = 1;
      let F, phase, tickN, hist, st, say, router, stage, bake, errStreak, keep, wantV2, batch, share, deployed, rbTick, shadowErr, shadowN;
      const rm = kit.prefersReducedMotion();
      let playing = false, acc = 0;
      const REQ = 100;

      function fresh() {
        F = []; for (let i = 0; i < 20; i++) F.push({ v: i < 10 ? 1 : 0, st: i < 10 ? 'up' : 'off', t: 0, role: i < 10 ? 'live' : 'idle', flag: 0, load: 0, err: 0 });
        phase = 'idle'; tickN = 0; hist = []; router = 'blue'; stage = 0; bake = 0; errStreak = 0; keep = 0; wantV2 = 0; batch = 2; share = 0; deployed = false; rbTick = null; shadowErr = 0; shadowN = 0;
        st = { err: 0, total: 0, down: 0, peak: 10, doneAt: null, rbAt: null, caught: null };
        say = 'Fleet of 10 instances running v1. Choose a strategy and press Deploy v2.';
      }
      const main = () => F.slice(0, 10);
      function reconcile() {
        const m = main(); let infl = m.filter(x => x.flag).length;
        const c2 = m.filter(x => x.v === 2 || x.flag === 2).length;
        if (c2 < wantV2) { m.filter(x => x.v === 1 && x.st === 'up' && !x.flag).slice(0, Math.max(0, batch - infl)).forEach(x => { x.st = 'draining'; x.t = 1; x.flag = 2; }); }
        else if (c2 > wantV2) { m.filter(x => x.v === 2 && x.st === 'up' && !x.flag).slice(0, Math.max(0, batch - infl)).forEach(x => { x.st = 'draining'; x.t = 1; x.flag = 1; }); }
      }
      function timers() {
        F.forEach((x, i) => {
          if (x.st === 'draining') { if (--x.t <= 0) { if (x.flag) { x.v = x.flag; x.st = 'starting'; x.t = 2; } else { x.st = 'off'; x.v = 0; } } }
          else if (x.st === 'starting') { if (--x.t <= 0) { x.st = 'up'; x.flag = 0; } }
        });
      }
      const all2up = () => main().every(x => x.v === 2 && x.st === 'up');
      const all1up = () => main().every(x => x.v === 1 && x.st === 'up' && !x.flag);
      function routeLoads() {
        F.forEach(x => { x.load = 0; });
        const live = router === 'blue' ? F.slice(0, 10) : F.slice(10, 20);
        const up = live.filter(x => x.st === 'up' && x.v && (x.role === 'live' || router === 'green'));
        if (strat === 'canary' && (phase === 'rollback' || phase === 'rolledback')) { const u1 = up.filter(x => x.v === 1); if (u1.length) { u1.forEach(x => { x.load = REQ / u1.length; }); return true; } }
        if (!up.length) return false;
        if (strat === 'canary' && phase !== 'idle' && share > 0) {
          const u2 = up.filter(x => x.v === 2), u1 = up.filter(x => x.v === 1);
          if (u2.length && u1.length) { u2.forEach(x => { x.load = REQ * share / 100 / u2.length; }); u1.forEach(x => { x.load = REQ * (100 - share) / 100 / u1.length; }); return true; }
        }
        up.forEach(x => { x.load = REQ / up.length; });
        return true;
      }
      function tick() {
        tickN++;
        timers();
        // strategy controller
        if (phase === 'deploying' || phase === 'rollback') {
          if (strat === 'recreate' || strat === 'rolling') {
            reconcile();
            if (phase === 'deploying' && all2up()) { phase = 'done'; st.doneAt = tickN; say = 'Rollout complete: all 10 instances run v2.' + (bad ? ' It is a BAD build, so every user now sees errors until you roll back.' : ''); }
            if (phase === 'rollback' && all1up()) { phase = 'rolledback'; st.rbAt = tickN - rbTick; say = 'Rollback finished in ' + st.rbAt + ' ticks: all instances back on v1.'; }
          } else if (strat === 'canary') {
            reconcile();
            const m = main(), c = m.filter(x => x.v === 2 && x.st === 'up');
            if (phase === 'deploying') {
              if (c.length >= wantV2 && wantV2 > 0) {
                bake++;
                const e = badLoad(); if (autoRB && e.req > 0 && e.err / e.req > 0.05) errStreak++; else errStreak = 0;
                if (autoRB && errStreak >= 2) { phase = 'rollback'; rbTick = tickN; share = 0; wantV2 = 0; batch = 10; st.caught = tickN - st.startTick; say = 'AUTO-ROLLBACK: canary error rate ' + Math.round(e.err / e.req * 100) + '% exceeded the 5% threshold. Traffic returned to v1 immediately; only ' + st.err.toFixed(0) + ' requests failed in total.'; }
                else if (bake >= 4) { stage++; bake = 0; errStreak = 0; if (stage === 1) { wantV2 = 5; share = 50; batch = 5; say = 'Canary healthy so far: widen to 50% of traffic.'; } else if (stage === 2) { wantV2 = 10; share = 100; batch = 3; say = 'Promote to 100%: roll the remaining instances.'; } }
              }
              if (all2up()) { phase = 'done'; st.doneAt = tickN; say = 'Canary promoted to 100%.' + (bad ? ' The bad build went all the way because auto-rollback was off.' : ''); }
            } else if (all1up()) { phase = 'rolledback'; st.rbAt = tickN - rbTick; say = 'Canary instances replaced back by v1. Rollback took effect on traffic in 0 ticks (weights), fleet restored in ' + st.rbAt + '.'; }
          } else if (strat === 'bluegreen') {
            const gr = F.slice(10, 20);
            if (phase === 'deploying') {
              if (router === 'blue' && gr.every(x => x.st === 'up')) { router = 'green'; keep = 0; say = 'Green fleet healthy: router flips 100% of traffic to green in one step. Blue stays on standby for instant rollback.'; if (!st.doneAt) st.doneAt = tickN; }
              else if (router === 'green') { keep++; if (keep >= 6) { F.slice(0, 10).forEach(x => { x.st = 'off'; x.v = 0; x.role = 'idle'; }); phase = 'done'; say = 'Blue fleet decommissioned. Cost back to 10 instances, but instant rollback is no longer possible.' + (bad ? ' (The bad build is live.)' : ''); } }
            } else if (phase === 'rollback') {
              if (router === 'green') { router = 'blue'; st.rbAt = 0; F.slice(10, 20).forEach(x => { x.st = 'off'; x.v = 0; }); phase = 'rolledback'; say = 'Router flipped back to blue: rollback took 0 ticks (instant).'; }
            }
          } else if (strat === 'shadow') {
            const sh = F.slice(10, 13);
            if (phase === 'deploying' && sh.every(x => x.st === 'up')) {
              bake++; shadowN += REQ; shadowErr += REQ * (bad ? badRate / 100 : 0);
              if (bake >= 6) { phase = 'done'; sh.forEach(x => { x.st = 'off'; x.v = 0; }); st.doneAt = tickN; const rate = shadowErr / shadowN; say = rate > 0.05 ? 'Shadow test caught the problem: v2 failed ' + Math.round(rate * 100) + '% of mirrored requests while users saw ZERO errors. Do not promote.' : 'Shadow v2 matched v1 on mirrored traffic: safe to promote with a rolling or canary rollout.'; }
            }
          }
        }
        // traffic
        const ok = routeLoads(); let err = 0, down = false;
        if (!ok) { err = REQ; down = true; st.down++; }
        else F.forEach(x => { if (x.load && x.v === 2) err += x.load * (bad ? badRate / 100 : 0); });
        st.err += err; st.total += REQ; hist.push({ e: err, d: down }); if (hist.length > 70) hist.shift();
        const run = F.filter(x => x.st !== 'off').length; st.peak = Math.max(st.peak, run);
        if (!ok && phase !== 'idle' && !say.startsWith('DOWNTIME')) { /* keep message */ }
        render();
      }
      function badLoad() { let req = 0, err = 0; F.forEach(x => { if (x.v === 2 && x.load && F.indexOf(x) < 10) { req += x.load; err += x.load * (bad ? badRate / 100 : 0); } }); return { req, err }; }
      function deploy() {
        if (phase !== 'idle') { say = 'Press Reset first to start a fresh run.'; render(); return; }
        st.startTick = tickN; phase = 'deploying'; stage = 0; bake = 0;
        if (strat === 'recreate') { wantV2 = 10; batch = 10; say = 'Recreate: stop ALL v1 instances, then start v2. The service is down in between.'; }
        else if (strat === 'rolling') { wantV2 = 10; batch = 2; say = 'Rolling: replace 2 instances at a time; capacity stays at 80%+.'; }
        else if (strat === 'canary') { wantV2 = Math.max(1, Math.round(canP / 10)); batch = wantV2; share = canP; say = 'Canary: ' + wantV2 + ' instance(s) get v2 and ' + canP + '% of traffic.'; }
        else if (strat === 'bluegreen') { F.slice(10, 20).forEach(x => { x.v = 2; x.st = 'starting'; x.t = 3; x.role = 'live'; }); say = 'Blue-green: start a full green fleet with v2 next to blue (double capacity) while blue keeps serving.'; }
        else { F.slice(10, 13).forEach(x => { x.v = 2; x.st = 'starting'; x.t = 2; x.role = 'shadow'; }); say = 'Shadow: v2 gets a mirrored copy of live traffic; its responses are discarded.'; }
        render();
      }
      function rollback() {
        if (phase !== 'deploying' && phase !== 'done') { say = 'Nothing to roll back right now.'; render(); return; }
        phase = 'rollback'; rbTick = tickN;
        if (strat === 'recreate') { wantV2 = 0; batch = 10; say = 'Rollback of Recreate: stop everything and start v1 again, causing a second outage.'; }
        else if (strat === 'rolling') { wantV2 = 0; batch = 2; say = 'Rollback of Rolling: another rolling pass back to v1, 2 at a time. Meanwhile bad instances keep serving.'; }
        else if (strat === 'canary') { share = 0; wantV2 = 0; batch = 10; say = 'Rollback of Canary: route 100% to v1 right away and replace the canary instances.'; }
        else if (strat === 'bluegreen') {
          if (router === 'blue' && F.slice(0, 10).every(x => x.st === 'off')) { /* blue gone */ }
          if (F.slice(0, 10).every(x => x.st === 'off')) { F.slice(0, 10).forEach(x => { x.v = 1; x.st = 'starting'; x.t = 3; x.role = 'live'; }); router = 'blue'; phase = 'rolledback'; st.rbAt = 3; say = 'Blue fleet was already decommissioned: rollback means rebuilding v1 (3 ticks of outage).'; }
          else say = 'Blue is still on standby: flipping the router back.';
        } else { F.slice(10, 13).forEach(x => { x.st = 'off'; x.v = 0; }); phase = 'rolledback'; say = 'Shadow torn down. Users were never affected.'; }
        render();
      }

      const hint = h('p', { class: 'ds-hint' }, 'Pick a strategy, decide whether v2 is a bad build, press Deploy v2 and watch the fleet. Try Rollback mid-way, then Reset and compare strategies.');
      const selS = select('Strategy', STRATS, v => { strat = v; fresh(); render(); }, strat);
      const tB = toggle('v2 is a bad build', v => { bad = v; render(); }, true);
      const sBr = slider('Bad build error rate', { min: 10, max: 100, step: 10, value: badRate, fmt: v => v + '%', onInput: v => { badRate = v; } });
      const sCan = slider('Canary traffic', { min: 10, max: 50, step: 10, value: canP, fmt: v => v + '%', onInput: v => { canP = v; } });
      const tA = toggle('Auto-rollback on error rate > 5%', v => { autoRB = v; }, true);
      const bDep = button('Deploy v2', deploy, { kind: 'primary' });
      const bRb = button('Rollback', rollback, { kind: 'danger' });
      const bPlay = button('Play', () => { playing = !playing; bPlay.textContent = playing ? 'Pause' : 'Play'; acc = 0; playing ? lp.start() : lp.stop(); });
      const bStep = button('Step', tick);
      const bReset = button('Reset', () => { fresh(); playing = false; bPlay.textContent = 'Play'; lp.stop(); render(); });
      const bRand = button('Randomize error rate', () => { badRate = 20 + 10 * Math.floor(Math.random() * 8); sBr.set(badRate); });
      const view = svg(960, 420, { class: 'ds-svg', 'aria-label': 'Fleet of instances, router and error history' });
      const stats = [stat('User errors'), stat('Requests failed'), stat('Downtime ticks'), stat('Rollback time'), stat('Peak instances'), stat('Tick')];
      const note = h('div', { class: 'ds-note', 'aria-live': 'polite' });
      el.append(hint, h('div', { class: 'sdh-controls' }, selS, tB, sBr), h('div', { class: 'sdh-controls' }, sCan, tA), h('div', { class: 'sdh-controls' }, bDep, bRb, bPlay, bStep, bReset, bRand), view, h('div', { class: 'ds-stats' }, stats), note);
      const SCOL = { up: 'var(--good)', starting: 'var(--warn)', draining: 'var(--muted)', off: 'var(--border)' };
      function tile(g, x, i, y, label) {
        const f = F[i], w = 84, hh = 74, on = f.st !== 'off';
        g.push(s('rect', { x, y, width: w, height: hh, rx: 8, fill: 'var(--node-fill)', stroke: SCOL[f.st], 'stroke-width': f.st === 'up' ? 2 : 1.5, 'stroke-dasharray': on ? null : '4 3', opacity: on ? 1 : 0.5 }));
        if (!on) { g.push(s('text', { x: x + w / 2, y: y + 42, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, 'off')); return; }
        const isBad = f.v === 2 && bad, col = f.v === 2 ? (isBad ? 'var(--bad)' : 'var(--accent-2)') : 'var(--accent)';
        g.push(s('rect', { x: x + 8, y: y + 8, width: 34, height: 22, rx: 5, fill: col }));
        g.push(s('text', { x: x + 25, y: y + 24, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--bg)' }, 'v' + f.v));
        g.push(s('text', { x: x + 48, y: y + 24, 'font-size': 10, fill: SCOL[f.st] }, f.st === 'draining' ? 'stopping' : f.st));
        g.push(s('rect', { x: x + 8, y: y + 40, width: w - 16, height: 6, rx: 3, fill: 'var(--surface-2)' }));
        if (f.load) g.push(s('rect', { x: x + 8, y: y + 40, width: Math.min(1, f.load / 25) * (w - 16), height: 6, rx: 3, fill: isBad ? 'var(--bad)' : 'var(--good)' }));
        g.push(s('text', { x: x + 8, y: y + 62, 'font-size': 10, fill: 'var(--muted)' }, f.role === 'shadow' ? 'mirror ' + Math.round(REQ / 3) : f.load ? Math.round(f.load) + ' req' : 'no traffic'));
      }
      function render() {
        const g = [];
        g.push(s('rect', { x: 330, y: 8, width: 300, height: 50, rx: 10, fill: 'var(--node-fill)', stroke: 'var(--accent-2)', 'stroke-width': 2 }));
        g.push(s('text', { x: 480, y: 28, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--text)' }, 'Load balancer / router: ' + REQ + ' req/tick'));
        const routing = strat === 'canary' && phase !== 'idle' && share ? share + '% to v2, ' + (100 - share) + '% to v1' : strat === 'bluegreen' ? 'active: ' + router.toUpperCase() : strat === 'shadow' && phase === 'deploying' ? '100% live + mirrored copy to v2' : phase === 'idle' ? 'all traffic to v1' : 'even split across healthy instances';
        g.push(s('text', { x: 480, y: 46, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, routing));
        g.push(s('text', { x: 12, y: 84, 'font-size': 11, fill: 'var(--muted)', 'font-weight': 700 }, strat === 'bluegreen' ? 'BLUE FLEET (current)' : 'FLEET'));
        for (let i = 0; i < 10; i++) tile(g, 12 + i * 94, i, 92);
        const usesExtra = strat === 'bluegreen' || strat === 'shadow';
        if (usesExtra) {
          g.push(s('text', { x: 12, y: 186, 'font-size': 11, fill: 'var(--muted)', 'font-weight': 700 }, strat === 'bluegreen' ? 'GREEN FLEET (v2)' : 'SHADOW POOL (receives mirrored traffic, responses dropped)'));
          for (let i = 0; i < (strat === 'bluegreen' ? 10 : 3); i++) tile(g, 12 + i * 94, 10 + i, 194);
        }
        // chart
        const cy = 290, ch = 90, cw = 936;
        g.push(s('text', { x: 12, y: cy - 6, 'font-size': 11, fill: 'var(--muted)', 'font-weight': 700 }, 'USER-VISIBLE FAILURES PER TICK (orange = errors from the bad build, red = total outage)'));
        g.push(s('rect', { x: 12, y: cy, width: cw, height: ch, rx: 4, fill: 'var(--surface-2)' }));
        hist.forEach((q, i) => { const hgt = Math.min(1, q.e / REQ) * (ch - 4); g.push(s('rect', { x: 14 + i * 13.2, y: cy + ch - 2 - hgt, width: 11, height: Math.max(q.e > 0 ? 2 : 0, hgt), fill: q.d ? 'var(--bad)' : 'var(--warn)' })); });
        g.push(s('text', { x: 14, y: cy + ch + 14, 'font-size': 10, fill: 'var(--muted)' }, '0%'));
        g.push(s('text', { x: 14, y: cy + 11, 'font-size': 10, fill: 'var(--muted)' }, '100% of requests'));
        g.push(s('text', { x: 480, y: 412, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, 'phase: ' + phase));
        view.replaceChildren(...g);
        stats[0].set(Math.round(st.err)); stats[1].set(st.total ? (st.err / st.total * 100).toFixed(1) + '%' : '0%'); stats[2].set(st.down); stats[3].set(st.rbAt == null ? '-' : st.rbAt === 0 ? 'instant' : st.rbAt + ' ticks'); stats[4].set(st.peak); stats[5].set(tickN);
        note.textContent = say + (phase === 'idle' ? '' : ''); bRb.disabled = !(phase === 'deploying' || phase === 'done');
      }
      const lp = loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; while (acc >= 800) { acc -= 800; tick(); } });
      fresh(); render();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});
