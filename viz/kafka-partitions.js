/* Kafka partitions, consumer groups, offsets, replication. Self-contained simulator. */
SDH.registerViz('kafka-partitions', {
  title: 'Kafka partitions, consumer groups and replication',
  description: 'Change partitions, consumers and replication factor and watch key routing, partition assignment, rebalances, offsets and broker failover.',
  learn: [
    'Order is guaranteed only inside one partition: same key means same partition means same order. With "partition by key" off, messages for one key spread out and the ordering check turns red.',
    'Parallelism is capped by partitions: with more consumers than partitions, the extra consumers sit idle. Adding or removing a consumer triggers a rebalance that pauses the group.',
    'Offsets are committed periodically, so after a crash the new owner resumes from the last committed offset and re-processes messages (at-least-once).',
    'Replication factor decides what survives a broker failure: RF=1 partitions go offline, RF>=2 elect a new leader from the in-sync replicas.',
    'Increasing the partition count re-maps keys (hash mod P), so a key can jump to a different partition and lose per-key ordering across the change.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, slider, button, toggle, panel, stat, log, loop, rng, hash32 } = kit;
      if (!document.getElementById('kp-css')) {
        const st = document.createElement('style'); st.id = 'kp-css';
        st.textContent = `.kp-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.kp-grp{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:8px 10px;border:1px solid var(--border);border-radius:8px;margin:6px 0;background:var(--surface-2)}.kp-grp b{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin-right:4px}.kp-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.kp-svg text{font-family:var(--font)}.kp-ord{font-size:12px;color:var(--muted);margin:4px 0;font-family:var(--mono)}.kp-ord .bad{color:var(--bad)}.kp-ord .good{color:var(--good)}`;
        document.head.appendChild(st);
      }
      const KEYS = ['A', 'B', 'C', 'D', 'E'];
      const KCOL = [kit.palette[0], kit.palette[1], kit.palette[2], kit.palette[3], kit.palette[6]];
      const NB = 3;
      let seed = 7, rand = rng(seed);
      let P = 4, C = 2, RF = 3, rate = 2, commitEvery = 4, byKey = true;
      let parts, brokers, consumers, msgSeq, tickN, pause, rr, stats, procByKey, lastMax, notes;
      const rm = kit.prefersReducedMotion();
      let playing = !rm;

      function mkPart(p) {
        const replicas = []; for (let k = 0; k < RF; k++) replicas.push((p + k) % NB);
        return { log: [], replicas, leader: replicas[0], pos: 0, committed: 0 };
      }
      function reset(newSeed) {
        if (newSeed != null) seed = newSeed;
        rand = rng(seed);
        brokers = [true, true, true];
        parts = []; for (let p = 0; p < P; p++) parts.push(mkPart(p));
        consumers = []; for (let c = 0; c < C; c++) consumers.push({ id: c, ptr: 0, done: 0 });
        msgSeq = 0; tickN = 0; pause = 0; rr = 0;
        stats = { prod: 0, cons: 0, reproc: 0, failed: 0, ooo: 0, rebal: 0 };
        procByKey = {}; lastMax = {}; KEYS.forEach(k => { procByKey[k] = []; lastMax[k] = 0; });
        lg.clear(); lg.add('Topic created: ' + P + ' partitions, RF=' + RF + ', ' + C + ' consumer(s).');
        render();
      }
      const owner = p => (C > 0 ? p % C : -1);
      function rebalance(why) {
        pause = 2; stats.rebal++;
        parts.forEach(pt => { const lost = pt.pos - pt.committed; if (lost > 0) { stats.reproc += lost; } pt.pos = pt.committed; });
        lg.add('Rebalance (' + why + '): group pauses, partitions reassigned, consumers resume from committed offsets.', 'warn');
        const idle = Math.max(0, C - P); if (idle) lg.add(idle + ' consumer(s) get no partition (consumers > partitions).', 'warn');
      }
      function partOnline(pt) { return pt.leader != null && brokers[pt.leader]; }
      function failBroker(b) {
        brokers[b] = false;
        parts.forEach((pt, i) => {
          if (pt.leader === b) {
            const nl = pt.replicas.find(r => brokers[r]);
            pt.leader = nl != null ? nl : null;
            lg.add('P' + i + ': leader on B' + (b + 1) + ' died -> ' + (nl != null ? 'B' + (nl + 1) + ' elected from ISR' : 'NO replica alive, partition OFFLINE'), nl != null ? 'warn' : 'bad');
          }
        });
        if (!parts.some(pt => pt.replicas.includes(b))) lg.add('B' + (b + 1) + ' down (hosts no replicas).');
      }
      function reviveBroker(b) {
        brokers[b] = true;
        parts.forEach((pt, i) => { if (pt.replicas.includes(b) && pt.leader == null) { pt.leader = b; lg.add('P' + i + ': B' + (b + 1) + ' back, becomes leader again.', 'good'); } });
        lg.add('B' + (b + 1) + ' restarted and caught up; rejoins ISR.', 'good');
      }
      function produce(n) {
        for (let i = 0; i < n; i++) {
          const ki = Math.floor(rand() * KEYS.length), key = KEYS[ki];
          const pi = byKey ? hash32(key) % P : (msgSeq % P);
          const pt = parts[pi]; msgSeq++;
          if (!partOnline(pt)) { stats.failed++; continue; }
          pt.log.push({ id: msgSeq, key, ki }); stats.prod++;
        }
      }
      function tick() {
        tickN++;
        produce(rate);
        if (pause > 0) { pause--; render(); return; }
        for (let c = 0; c < C; c++) {
          const mine = []; for (let p = 0; p < P; p++) if (owner(p) === c) mine.push(p);
          if (!mine.length) continue;
          for (let k = 0; k < mine.length; k++) {
            const p = mine[(consumers[c].ptr + k) % mine.length], pt = parts[p];
            if (partOnline(pt) && pt.pos < pt.log.length) {
              const m = pt.log[pt.pos++]; consumers[c].ptr = (consumers[c].ptr + k + 1) % mine.length;
              stats.cons++; consumers[c].done++;
              const seq = procByKey[m.key]; seq.push(m.id); if (seq.length > 9) seq.shift();
              if (m.id < lastMax[m.key]) stats.ooo++; else lastMax[m.key] = m.id;
              break;
            }
          }
        }
        if (tickN % commitEvery === 0) parts.forEach(pt => { pt.committed = pt.pos; });
        render();
      }

      // ---- controls ----
      const hint = h('p', { class: 'kp-hint' }, 'Drag the sliders, kill a broker or crash a consumer, then watch which partition each key lands on and who consumes it.');
      const sP = slider('Partitions', { min: 1, max: 8, value: P, onInput: v => { if (v !== P) setP(v); } });
      const sC = slider('Consumers', { min: 0, max: 8, value: C, onInput: v => { if (v !== C) { C = v; consumers = []; for (let c = 0; c < C; c++) consumers.push({ id: c, ptr: 0, done: 0 }); rebalance('consumer count -> ' + C); render(); } } });
      const sRF = slider('Replication factor', { min: 1, max: 3, value: RF, onInput: v => { if (v !== RF) { RF = v; reset(); lg.add('Topic recreated with RF=' + RF + ' (changing RF needs reassignment in real Kafka).', 'warn'); } } });
      const sRate = slider('Produce rate/tick', { min: 0, max: 5, value: rate, onInput: v => { rate = v; } });
      const sCom = slider('Commit every N ticks', { min: 1, max: 10, value: commitEvery, onInput: v => { commitEvery = v; } });
      const tKey = toggle('Partition by key', v => { byKey = v; lg.add(v ? 'Producers use key hashing: hash(key) mod P.' : 'Keys ignored: messages spread round-robin. Per-key order is lost.', v ? '' : 'warn'); }, true);
      function setP(v) {
        if (v > P) {
          const moved = KEYS.filter(k => hash32(k) % v !== hash32(k) % P).map(k => k + ':P' + (hash32(k) % P) + '->P' + (hash32(k) % v));
          for (let p = P; p < v; p++) { parts.push(mkPart(p)); }
          P = v; lg.add('Partitions increased to ' + P + '. Key mapping changed: ' + (moved.join(', ') || 'none moved') + ' (hash mod P).', 'warn'); rebalance('partition count');
        } else { P = v; reset(); lg.add('Kafka cannot shrink partitions; topic recreated with ' + P + '.', 'warn'); return; }
        render();
      }
      const bBtns = [0, 1, 2].map(b => button('Kill B' + (b + 1), () => {
        if (brokers[b]) { failBroker(b); bBtns[b].textContent = 'Restart B' + (b + 1); } else { reviveBroker(b); bBtns[b].textContent = 'Kill B' + (b + 1); }
        render();
      }, { kind: 'danger' }));
      const bCrash = button('Crash a consumer', () => {
        if (C > 0) { C--; sC.set(C); consumers.pop(); lg.add('Consumer crashed without committing: its uncommitted work will be re-processed.', 'bad'); rebalance('consumer left'); render(); }
      }, { kind: 'danger' });
      const bBurst = button('Burst x10', () => { produce(10); render(); });
      const bPlay = button(playing ? 'Pause' : 'Play', () => { playing = !playing; bPlay.textContent = playing ? 'Pause' : 'Play'; playing ? lp.start() : lp.stop(); });
      const bStep = button('Step', () => { tick(); });
      const bReset = button('Reset', () => { sP.set(4); sC.set(2); sRF.set(3); sRate.set(2); sCom.set(4); P = 4; C = 2; RF = 3; rate = 2; commitEvery = 4; bBtns.forEach((b, i) => { b.textContent = 'Kill B' + (i + 1); }); reset(7); });
      const bRand = button('Randomize', () => { reset((Math.random() * 1e6) | 0); });
      RF = 3; sRF.set(3);

      const view = svg(960, 440, { class: 'kp-svg', 'aria-label': 'Kafka topic partitions, consumers and brokers' });
      const stP = stat('Produced'), stC = stat('Consumed'), stL = stat('Total lag'), stR = stat('Re-processed'), stF = stat('Rejected'), stB = stat('Rebalances');
      const ord = h('div', { class: 'kp-ord' });
      const lg = log(6);
      el.append(hint,
        h('div', { class: 'kp-grp' }, h('b', {}, 'Topic'), sP, sRF, sRate, tKey),
        h('div', { class: 'kp-grp' }, h('b', {}, 'Consumer group'), sC, sCom, bCrash),
        h('div', { class: 'kp-grp' }, h('b', {}, 'Brokers'), bBtns, bBurst),
        h('div', { class: 'sdh-controls' }, bPlay, bStep, bReset, bRand),
        view, h('div', { class: 'kp-stats' }, stP, stC, stL, stR, stF, stB), ord, lg);

      function render() {
        if (!parts) return;
        const g = [];
        const rowH = Math.min(42, 300 / P), top = 34;
        // producers
        g.push(s('text', { x: 12, y: 20, fill: 'var(--muted)', 'font-size': 12 }, 'PRODUCER KEYS'));
        KEYS.forEach((k, i) => {
          const y = 36 + i * 30;
          g.push(s('rect', { x: 12, y, width: 118, height: 24, rx: 6, fill: 'var(--node-fill)', stroke: KCOL[i] }));
          g.push(s('text', { x: 22, y: y + 16, fill: 'var(--text)', 'font-size': 12 }, 'key ' + k + (byKey ? ' -> P' + (hash32(k) % P) : ' -> any')));
        });
        g.push(s('text', { x: 12, y: 196, fill: 'var(--muted)', 'font-size': 11 }, byKey ? 'hash(key) mod ' + P : 'round-robin'));
        // partitions
        g.push(s('text', { x: 170, y: 20, fill: 'var(--muted)', 'font-size': 12 }, 'PARTITIONS (append-only logs, newest right)'));
        const cs = Math.min(26, rowH - 6), x0 = 250, nCells = 14;
        parts.forEach((pt, p) => {
          const y = top + p * rowH, on = partOnline(pt);
          g.push(s('rect', { x: 150, y: y, width: 520, height: rowH - 4, rx: 6, fill: 'var(--surface-2)', stroke: on ? 'var(--border)' : 'var(--bad)', 'stroke-dasharray': on ? null : '4 3' }));
          g.push(s('text', { x: 158, y: y + rowH / 2 - 1, fill: 'var(--text)', 'font-size': 12, 'font-weight': 600 }, 'P' + p));
          g.push(s('text', { x: 158, y: y + rowH / 2 + 11, fill: on ? 'var(--muted)' : 'var(--bad)', 'font-size': 10 }, on ? 'lead B' + (pt.leader + 1) : 'OFFLINE'));
          const start = Math.max(0, pt.log.length - nCells);
          for (let i = start; i < pt.log.length; i++) {
            const m = pt.log[i], x = x0 + (i - start) * (cs + 2), consumed = i < pt.pos;
            g.push(s('rect', { x, y: y + (rowH - 4 - cs) / 2, width: cs, height: cs, rx: 4, fill: KCOL[m.ki], opacity: consumed ? 0.38 : 1 }));
            if (cs >= 20) g.push(s('text', { x: x + cs / 2, y: y + (rowH - 4) / 2 + 3, 'text-anchor': 'middle', 'font-size': 9, fill: 'var(--bg)', 'font-weight': 700 }, i));
          }
          if (pt.pos >= start && pt.pos <= pt.log.length) {
            const px = x0 + (pt.pos - start) * (cs + 2) - 1;
            g.push(s('path', { d: `M${px - 4},${y + rowH - 4} L${px + 4},${y + rowH - 4} L${px},${y + rowH - 9} Z`, fill: 'var(--accent)' }));
          }
          if (pt.committed >= start && pt.committed <= pt.log.length) {
            const cx = x0 + (pt.committed - start) * (cs + 2) - 1;
            g.push(s('line', { x1: cx, x2: cx, y1: y + 2, y2: y + rowH - 6, stroke: 'var(--good)', 'stroke-width': 2 }));
          }
          g.push(s('text', { x: 664, y: y + rowH / 2 + 3, 'text-anchor': 'end', fill: 'var(--muted)', 'font-size': 10 }, 'lag ' + (pt.log.length - pt.pos)));
          // links to consumer
          const o = owner(p);
          if (o >= 0 && o < 8) {
            const cy = 46 + o * 46 + 18;
            g.push(s('path', { d: `M670,${y + rowH / 2 - 2} C710,${y + rowH / 2},720,${cy},760,${cy}`, fill: 'none', stroke: pause ? 'var(--warn)' : (on ? 'var(--accent)' : 'var(--bad)'), 'stroke-width': 1.6, opacity: 0.8, 'stroke-dasharray': pause ? '4 3' : null }));
          }
        });
        g.push(s('text', { x: 250, y: top + P * rowH + 8, fill: 'var(--muted)', 'font-size': 10 }, 'blue ^ = consumer position, green | = committed offset, dim = already consumed'));
        // consumers
        g.push(s('text', { x: 760, y: 20, fill: 'var(--muted)', 'font-size': 12 }, 'CONSUMER GROUP' + (pause ? ' - REBALANCING' : '')));
        for (let c = 0; c < C; c++) {
          const y = 46 + c * 46, mine = []; for (let p = 0; p < P; p++) if (owner(p) === c) mine.push('P' + p);
          const idle = !mine.length;
          g.push(s('rect', { x: 760, y, width: 190, height: 36, rx: 8, fill: 'var(--node-fill)', stroke: idle ? 'var(--warn)' : pause ? 'var(--warn)' : 'var(--accent)', 'stroke-dasharray': idle ? '4 3' : null }));
          g.push(s('text', { x: 770, y: y + 15, fill: 'var(--text)', 'font-size': 12, 'font-weight': 600 }, 'consumer ' + (c + 1)));
          g.push(s('text', { x: 770, y: y + 29, fill: idle ? 'var(--warn)' : 'var(--muted)', 'font-size': 11 }, idle ? 'IDLE (no partition)' : mine.join(', ') + ' - ' + consumers[c].done + ' done'));
        }
        if (C === 0) g.push(s('text', { x: 770, y: 70, fill: 'var(--bad)', 'font-size': 12 }, 'no consumers: lag grows'));
        // brokers
        const by = 356;
        g.push(s('text', { x: 12, y: by - 8, fill: 'var(--muted)', 'font-size': 12 }, 'BROKERS (leader = L, follower in ISR = f)'));
        for (let b = 0; b < NB; b++) {
          const x = 12 + b * 316, up = brokers[b];
          g.push(s('rect', { x, y: by, width: 300, height: 78, rx: 8, fill: 'var(--node-fill)', stroke: up ? 'var(--good)' : 'var(--bad)', 'stroke-width': 1.5 }));
          g.push(s('text', { x: x + 10, y: by + 18, fill: up ? 'var(--text)' : 'var(--bad)', 'font-size': 13, 'font-weight': 600 }, 'Broker ' + (b + 1) + (up ? '' : '  (DOWN)')));
          let cx = x + 10, cy = by + 30;
          parts.forEach((pt, p) => {
            if (!pt.replicas.includes(b)) return;
            const isL = pt.leader === b;
            g.push(s('rect', { x: cx, y: cy, width: 34, height: 18, rx: 4, fill: isL ? 'var(--accent)' : 'none', stroke: up ? 'var(--accent)' : 'var(--bad)', opacity: up ? 1 : 0.55 }));
            g.push(s('text', { x: cx + 17, y: cy + 13, 'text-anchor': 'middle', 'font-size': 10, fill: isL ? '#fff' : 'var(--text)' }, 'P' + p + (isL ? 'L' : 'f')));
            cx += 36; if (cx > x + 270) { cx = x + 10; cy += 22; }
          });
        }
        view.replaceChildren(...g);
        const lag = parts.reduce((a, pt) => a + pt.log.length - pt.pos, 0);
        stP.set(stats.prod); stC.set(stats.cons); stL.set(lag); stR.set(stats.reproc); stF.set(stats.failed); stB.set(stats.rebal);
        const rows = KEYS.map((k, i) => {
          const sq = procByKey[k];
          let okO = true; for (let j = 1; j < sq.length; j++) if (sq[j] < sq[j - 1]) okO = false;
          return h('span', {}, 'key ' + k + ': ' + (sq.slice(-6).join(' ') || '-') + ' ', h('span', { class: okO ? 'good' : 'bad' }, okO ? 'in order' : 'OUT OF ORDER'), '   ');
        });
        ord.replaceChildren(h('div', {}, 'Processing order per key (message ids). Out-of-order events: ', h('span', { class: stats.ooo ? 'bad' : 'good' }, String(stats.ooo))), h('div', {}, rows));
      }

      const lp = loop((dt) => {
        if (!el.isConnected) { lp.stop(); return; }
        acc += dt; while (acc >= 700) { acc -= 700; tick(); }
      });
      let acc = 0;
      reset(7);
      if (playing) lp.start();
      if (rm) lg.add('Reduced motion: use Step to advance time.');
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});
