/* Consumer lag, backpressure, bounded queues, DLQ, autoscaling. */
SDH.registerViz('consumer-lag-backpressure', {
  title: 'Consumer lag, backpressure and queue protection',
  description: 'Producers feed a queue faster than consumers drain it. Watch lag and latency grow, then try mitigations: more consumers, autoscaling, bounded queues with drop policies, backpressure and a dead-letter queue.',
  learn: [
    'When the producer rate exceeds total consumer throughput, the queue depth (lag) grows by the difference every second, and the latency a new message experiences is roughly depth divided by throughput (Little\'s law). Nothing "fails", it just gets slower and slower.',
    'Adding consumers raises throughput only up to the partition count: extra consumers beyond the number of partitions stay idle. Autoscaling on lag reacts, but with a delay, so a spike still builds a backlog first.',
    'An unbounded queue turns overload into delay and finally into an outage when the broker runs out of memory or disk. A bounded queue forces a choice: drop newest, drop oldest, or push back on producers.',
    'Backpressure (blocking or slowing the producer) keeps data and bounds latency but moves the pain upstream; dropping keeps producers fast but loses messages. Pick based on whether data loss or latency hurts more.',
    'One poison message that always fails can block a consumer forever if it is retried in place (head-of-line blocking). A dead-letter queue after a few attempts isolates it so the rest of the stream keeps flowing.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, slider, button, select, toggle, stat, loop } = kit;
      if (!document.getElementById('cl-css')) {
        const st = document.createElement('style'); st.id = 'cl-css';
        st.textContent = `.cl-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.cl-grp{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:8px 10px;border:1px solid var(--border);border-radius:8px;margin:6px 0;background:var(--surface-2)}.cl-grp b{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin-right:4px}.cl-svg text{font-family:var(--font)}.cl-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.cl-note{margin:8px 0;padding:10px 12px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:4px;font-size:14px}`;
        document.head.appendChild(st);
      }
      const LIMIT = 5000, HN = 120;
      let prod = 40, per = 10, nCons = 3, parts = 6, policy = 'none', cap = 500, dlqOn = false, auto = false, targetLat = 5;
      let depth, dropped, dlq, blocked, pendPoison, spike, tickN, hist, crashed, cool, calm, base, rejected, lastEff, say;
      const rm = kit.prefersReducedMotion();
      let playing = !rm, acc = 0;
      function reset() {
        depth = 0; dropped = 0; dlq = 0; blocked = 0; pendPoison = 0; spike = 0; tickN = 0; hist = []; crashed = false; cool = 0; calm = 0; base = nCons; rejected = 0; lastEff = prod;
        say = 'Producers send ' + prod + ' msg/s; ' + nCons + ' consumer(s) can drain ' + Math.min(nCons, parts) * per + ' msg/s.'; render();
      }
      function tick() {
        tickN++;
        const eff = Math.max(0, Math.min(nCons, parts) - blocked);
        let capy = eff * per, used = 0;
        if (pendPoison > 0 && eff > 0) {
          if (dlqOn) { dlq++; pendPoison--; used = 3; say = 'Poison message failed 3 attempts and was moved to the DLQ. Consumers keep going.'; }
          else { blocked++; pendPoison--; say = 'Poison message: the consumer retries it forever and is stuck (head-of-line blocking). Throughput dropped by one consumer.'; }
        }
        capy = Math.max(0, capy - used);
        const processed = Math.min(depth, capy); depth -= processed;
        const offered = prod * (spike > 0 ? 3 : 1); if (spike > 0) spike--;
        let accepted = offered, lost = 0;
        if (policy === 'none') { depth += offered; if (depth > LIMIT) { lost = depth - LIMIT; depth = LIMIT; accepted = offered - lost; if (!crashed) { crashed = true; say = 'BROKER FULL: unbounded queue hit the memory/disk limit. New messages are refused (and in real life the broker may crash).'; } } else if (depth < LIMIT * 0.9) crashed = false; }
        else if (policy === 'newest') { const room = Math.max(0, cap - depth); accepted = Math.min(offered, room); lost = offered - accepted; depth += accepted; }
        else if (policy === 'oldest') { depth += offered; if (depth > cap) { lost = depth - cap; depth = cap; } }
        else { const room = Math.max(0, cap - depth); accepted = Math.min(offered, room); depth += accepted; rejected = offered - accepted; }
        dropped += lost; lastEff = accepted;
        const lat = depth / Math.max(1, capy);
        if (auto) {
          if (cool > 0) cool--;
          if (lat > targetLat && cool === 0 && nCons < Math.min(12, parts)) { nCons++; sCons.set(nCons); cool = 5; calm = 0; say = 'Autoscaler: lag latency ' + lat.toFixed(1) + 's > ' + targetLat + 's, adding a consumer (takes 5 s to become useful).'; }
          else if (depth === 0 && nCons > base) { calm++; if (calm >= 10) { nCons--; sCons.set(nCons); calm = 0; say = 'Autoscaler: queue empty for 10 s, scaling in.'; } } else calm = 0;
        }
        hist.push({ d: depth, off: offered, acc: accepted, cap: capy, proc: processed, lost }); if (hist.length > HN) hist.shift();
        render();
      }
      const hint = h('p', { class: 'cl-hint' }, 'Raise the producer rate above consumer throughput and watch lag build, then turn on mitigations one at a time. Use Inject poison message and Traffic spike to stress it.');
      const sProd = slider('Producer rate', { min: 0, max: 200, step: 5, value: prod, fmt: v => v + '/s', onInput: v => { prod = v; } });
      const sPer = slider('Per-consumer rate', { min: 1, max: 50, value: per, fmt: v => v + '/s', onInput: v => { per = v; } });
      const sCons = slider('Consumers', { min: 1, max: 12, value: nCons, onInput: v => { nCons = v; base = v; } });
      const sPart = slider('Partitions', { min: 1, max: 12, value: parts, onInput: v => { parts = v; } });
      const selP = select('When the queue is full', [['none', 'Unbounded (no limit)'], ['newest', 'Bounded: drop newest'], ['oldest', 'Bounded: drop oldest'], ['block', 'Bounded: backpressure (block producers)']], v => { policy = v; say = { none: 'Unbounded queue: depth grows until the broker limit (' + LIMIT + ') is reached.', newest: 'Bounded queue, drop newest: producers keep going, new messages are rejected once full.', oldest: 'Bounded queue, drop oldest: freshest data is kept, the stalest messages are discarded.', block: 'Backpressure: producers are throttled to what the queue accepts. No loss, producer slows down.' }[v]; render(); }, policy);
      const sCap = slider('Queue capacity', { min: 100, max: 4000, step: 100, value: cap, onInput: v => { cap = v; } });
      const tD = toggle('Dead-letter queue (3 attempts)', v => { dlqOn = v; }, false);
      const tA = toggle('Autoscale consumers on lag', v => { auto = v; base = nCons; }, false);
      const bSp = button('Traffic spike x3 (10 s)', () => { spike = 10; say = 'Traffic spike: producers triple for 10 seconds.'; });
      const bPo = button('Inject poison message', () => { pendPoison++; say = 'A poison message (always fails) is now in the queue.'; });
      const bPlay = button(playing ? 'Pause' : 'Play', () => { playing = !playing; bPlay.textContent = playing ? 'Pause' : 'Play'; acc = 0; playing ? lp.start() : lp.stop(); });
      const bStep = button('Step (1 s)', tick);
      const bReset = button('Reset', () => { prod = 40; per = 10; nCons = 3; parts = 6; policy = 'none'; cap = 500; sProd.set(40); sPer.set(10); sCons.set(3); sPart.set(6); sCap.set(500); selP.querySelector('select').value = 'none'; el.querySelectorAll('.sdh-toggle input').forEach(c => { c.checked = false; }); dlqOn = false; auto = false; reset(); });
      const bRand = button('Randomize load', () => { prod = 10 * (2 + Math.floor(Math.random() * 15)); sProd.set(prod); });
      const view = svg(960, 460, { class: 'cl-svg', 'aria-label': 'Producer, queue, consumers and history charts' });
      const stats = [stat('Lag (queue depth)'), stat('New-message latency'), stat('Throughput'), stat('Dropped / rejected'), stat('DLQ'), stat('Consumers working')];
      const note = h('div', { class: 'cl-note', 'aria-live': 'polite' });
      el.append(hint, h('div', { class: 'cl-grp' }, h('b', {}, 'Load'), sProd, bSp, bPo), h('div', { class: 'cl-grp' }, h('b', {}, 'Consumers'), sPer, sCons, sPart, tA),
        h('div', { class: 'cl-grp' }, h('b', {}, 'Protection'), selP, sCap, tD), h('div', { class: 'sdh-controls' }, bPlay, bStep, bReset, bRand), view, h('div', { class: 'cl-stats' }, stats), note);
      function chart(g, x, y, w, hh, title, series, max, extra) {
        g.push(s('text', { x, y: y - 6, 'font-size': 11, 'font-weight': 700, fill: 'var(--muted)' }, title));
        g.push(s('rect', { x, y, width: w, height: hh, rx: 4, fill: 'var(--surface-2)' }));
        [0, 0.5, 1].forEach(f => { g.push(s('line', { x1: x, x2: x + w, y1: y + hh - f * hh, y2: y + hh - f * hh, stroke: 'var(--border)', 'stroke-dasharray': '2 4' })); g.push(s('text', { x: x - 4, y: y + hh - f * hh + 3, 'text-anchor': 'end', 'font-size': 9, fill: 'var(--muted)' }, Math.round(max * f))); });
        const X = i => x + 2 + i * (w - 4) / (HN - 1), Y = v => y + hh - Math.min(1, v / max) * hh;
        series.forEach(([key, col, area]) => {
          if (!hist.length) return; const pts = hist.map((q, i) => `${X(i)},${Y(q[key])}`);
          if (area) g.push(s('polygon', { points: `${X(0)},${y + hh} ${pts.join(' ')} ${X(hist.length - 1)},${y + hh}`, fill: col, opacity: 0.3 }));
          g.push(s('polyline', { points: pts.join(' '), fill: 'none', stroke: col, 'stroke-width': 2 }));
        });
        if (extra) extra(Y, x, w);
      }
      function render() {
        if (depth == null) return;
        const g = [], eff = Math.max(0, Math.min(nCons, parts) - blocked), capy = eff * per, lat = depth / Math.max(1, capy), bound = policy === 'none' ? LIMIT : cap;
        // producer
        g.push(s('rect', { x: 12, y: 14, width: 130, height: 80, rx: 10, fill: 'var(--node-fill)', stroke: policy === 'block' && rejected > 0 ? 'var(--warn)' : 'var(--accent)', 'stroke-width': 2 }));
        g.push(s('text', { x: 77, y: 38, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--text)' }, 'Producers'));
        g.push(s('text', { x: 77, y: 58, 'text-anchor': 'middle', 'font-size': 12, fill: spike > 0 ? 'var(--warn)' : 'var(--muted)' }, 'offering ' + prod * (spike > 0 ? 3 : 1) + '/s'));
        g.push(s('text', { x: 77, y: 76, 'text-anchor': 'middle', 'font-size': 11, fill: policy === 'block' && rejected > 0 ? 'var(--warn)' : 'var(--muted)' }, policy === 'block' && rejected > 0 ? 'THROTTLED to ' + Math.round(lastEff) + '/s' : 'sending ' + Math.round(lastEff) + '/s'));
        g.push(s('line', { x1: 142, x2: 200, y1: 54, y2: 54, stroke: 'var(--accent)', 'stroke-width': 3 }));
        // queue pipe
        const qx = 200, qw = 400, fr = Math.min(1, depth / bound), full = fr > 0.9;
        g.push(s('rect', { x: qx, y: 24, width: qw, height: 60, rx: 10, fill: 'var(--surface-2)', stroke: full ? 'var(--bad)' : 'var(--border)', 'stroke-width': full ? 2.5 : 1.5 }));
        g.push(s('rect', { x: qx + 3, y: 27, width: Math.max(0, (qw - 6) * fr), height: 54, rx: 8, fill: fr > 0.7 ? 'var(--bad)' : fr > 0.3 ? 'var(--warn)' : 'var(--good)', opacity: 0.6 }));
        g.push(s('text', { x: qx + qw / 2, y: 52, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: 'var(--text)' }, 'Queue: ' + Math.round(depth) + ' / ' + bound + (policy === 'none' ? ' (broker limit)' : '')));
        g.push(s('text', { x: qx + qw / 2, y: 70, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--text)' }, crashed ? 'BROKER FULL - refusing messages' : 'new message waits ~' + (lat < 100 ? lat.toFixed(1) : Math.round(lat)) + ' s'));
        g.push(s('line', { x1: 600, x2: 650, y1: 54, y2: 54, stroke: 'var(--accent)', 'stroke-width': 3 }));
        // consumers
        g.push(s('text', { x: 650, y: 18, 'font-size': 11, fill: 'var(--muted)', 'font-weight': 700 }, 'CONSUMERS (' + Math.min(nCons, parts) + ' effective of ' + nCons + '; ' + parts + ' partitions)'));
        for (let i = 0; i < nCons; i++) {
          const idle = i >= parts, blk = !idle && i >= Math.min(nCons, parts) - blocked, x = 650 + (i % 6) * 48, y = 24 + Math.floor(i / 6) * 40;
          g.push(s('rect', { x, y, width: 42, height: 32, rx: 6, fill: 'var(--node-fill)', stroke: blk ? 'var(--bad)' : idle ? 'var(--warn)' : 'var(--good)', 'stroke-width': 2, 'stroke-dasharray': idle ? '4 3' : null }));
          g.push(s('text', { x: x + 21, y: y + 20, 'text-anchor': 'middle', 'font-size': 10, fill: blk ? 'var(--bad)' : idle ? 'var(--warn)' : 'var(--text)', 'font-weight': 700 }, blk ? 'STUCK' : idle ? 'idle' : per + '/s'));
        }
        g.push(s('rect', { x: 650, y: 106, width: 100, height: 26, rx: 6, fill: 'none', stroke: dlq ? 'var(--warn)' : 'var(--border)', 'stroke-dasharray': '4 3' }));
        g.push(s('text', { x: 700, y: 123, 'text-anchor': 'middle', 'font-size': 11, fill: dlq ? 'var(--warn)' : 'var(--muted)' }, 'DLQ: ' + dlq));
        g.push(s('text', { x: 770, y: 123, 'font-size': 11, fill: 'var(--muted)' }, 'poison pending: ' + pendPoison));
        // charts
        const mxD = Math.max(100, bound * 1.05, ...hist.map(q => q.d));
        chart(g, 40, 170, 900, 110, 'LAG: messages waiting in the queue (' + (policy === 'none' ? 'broker limit ' + LIMIT : 'capacity ' + cap) + ' dashed)', [['d', 'var(--warn)', true]], mxD, (Y, x, w) => { g.push(s('line', { x1: x, x2: x + w, y1: Y(bound), y2: Y(bound), stroke: 'var(--bad)', 'stroke-width': 1.5, 'stroke-dasharray': '6 4' })); });
        const mxR = Math.max(50, prod * 3 * 1.05, per * 12 * 1.05);
        chart(g, 40, 330, 900, 100, 'RATES per second: blue = accepted from producers, green = consumer capacity, red = dropped', [['acc', 'var(--accent)'], ['cap', 'var(--good)'], ['lost', 'var(--bad)']], mxR);
        g.push(s('text', { x: 40, y: 450, 'font-size': 10, fill: 'var(--muted)' }, 'time ->  (last ' + HN + ' s)'));
        view.replaceChildren(...g);
        stats[0].set(Math.round(depth)); stats[1].set(depth <= 0 ? '0 s' : lat < 100 ? lat.toFixed(1) + ' s' : Math.round(lat / 60) + ' min'); stats[2].set(Math.round(hist.length ? hist[hist.length - 1].proc : 0) + '/s');
        stats[3].set(Math.round(dropped) + (policy === 'block' ? ' / throttled ' + Math.round(rejected) + '/s' : '')); stats[4].set(dlq); stats[5].set(eff + ' of ' + nCons);
        note.textContent = say;
      }
      const lp = loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; while (acc >= 500) { acc -= 500; tick(); } });
      reset(); if (playing) lp.start();
      if (rm) say = 'Reduced motion: use Step (1 s) to advance time. ' + say;
      render();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});
