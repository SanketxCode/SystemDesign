/* Saga: orchestrated vs choreographed, failure injection, compensations, reader-visible inconsistency. */
SDH.registerViz('saga-flow', {
  title: 'Saga: orchestration, choreography and compensation',
  description: 'Order, payment, inventory, shipping. Inject a failure at any step and watch compensating transactions run in reverse while readers see intermediate states.',
  learn: [
    'A saga replaces one distributed ACID transaction with a sequence of local transactions. If step N fails, there is no rollback: each earlier step is undone by a compensating transaction, in reverse order.',
    'Orchestration has a central coordinator that issues commands and tracks state (easy to follow and monitor); choreography has services react to each other\'s events (loose coupling, but the flow is scattered and hard to trace).',
    'Sagas are not isolated: readers can observe intermediate states (an order that looks confirmed but will be cancelled, money charged then refunded). A semantic lock such as an explicit PENDING status tells readers the data is in flux.',
    'Messaging is at-least-once, so a compensation can be delivered twice. Without idempotency the customer is refunded twice and stock is over-counted; with an idempotency key the duplicate is ignored.',
    'Compensations are business-level undo, not database rollback: a refund is a new transaction, and some steps (sending an email) cannot truly be undone.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, select, toggle, button, loop } = kit;
      if (!document.getElementById('sg-css')) {
        const st = document.createElement('style'); st.id = 'sg-css';
        st.textContent = `.sg-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.sg-svg text{font-family:var(--font)}.sg-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.sg-chip{font-size:11px;padding:3px 8px;border-radius:12px;border:1px solid var(--border);color:var(--muted)}.sg-chip.sg-cur{background:var(--surface-2);color:var(--text);font-weight:700}.sg-chip.sg-f{border-color:var(--good)}.sg-chip.sg-x{border-color:var(--bad);color:var(--bad)}.sg-chip.sg-c{border-color:var(--warn)}.sg-note{margin:8px 0;padding:10px 12px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:4px;font-size:14px;min-height:3em}.sg-read{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:8px 0}.sg-card{border:1px solid var(--border);border-radius:8px;padding:8px 10px;background:var(--node-fill);font-size:12px;min-width:0}.sg-card h4{margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}.sg-card code{font:12px var(--mono);color:var(--text);word-break:break-word}.sg-ok{color:var(--good)}.sg-bad{color:var(--bad)}.sg-warn{color:var(--warn)}.sg-banner{padding:8px 12px;border-radius:8px;font-size:13px;margin:6px 0;border:1px solid var(--border)}@media (max-width:640px){.sg-read{grid-template-columns:1fr}}`;
        document.head.appendChild(st);
      }
      const SV = ['Order', 'Payment', 'Inventory', 'Shipping'];
      const UNDO = ['CancelOrder', 'RefundPayment', 'ReleaseStock', '(last step)'];
      const SX = [120, 360, 600, 840];
      let mode = 'orch', failAt = 4, lock = false, idem = false, dup = false, idx = 0;
      const rm = kit.prefersReducedMotion();
      let playing = false, acc = 0;

      function script() {
        const FWD = [['CreateOrder', 'OrderCreated'], ['ChargePayment', 'PaymentCharged'], ['ReserveStock', 'StockReserved'], ['CreateShipment', 'ShipmentCreated']];
        const FAIL = ['OrderRejected', 'PaymentDeclined', 'OutOfStock', 'ShippingUnavailable'];
        const COMP = [['CancelOrder', 'OrderCancelled'], ['RefundPayment', 'PaymentRefunded'], ['ReleaseStock', 'StockReleased']];
        const out = [];
        const orch = mode === 'orch';
        const fwdApply = [
          st => { st.ord = lock ? 'PENDING' : 'CONFIRMED'; },
          st => { st.pay = 'CHARGED'; st.money = 50; },
          st => { st.inv = 'RESERVED'; st.stock = 9; },
          st => { st.shp = 'SCHEDULED'; }
        ];
        const N = failAt || 5;
        let prevEv = 'POST /orders';
        for (let i = 1; i <= Math.min(N, 4); i++) {
          const failing = i === failAt, svc = i - 1;
          const msgs = orch ? [{ f: 'ORCH', t: svc, l: FWD[svc][0], k: 'cmd' }, { f: svc, t: 'ORCH', l: failing ? FAIL[svc] : 'OK', k: failing ? 'bad' : 'ok' }]
            : [{ f: i === 1 ? 'CLIENT' : 'BUS', t: svc, l: prevEv, k: 'cmd' }, { f: svc, t: 'BUS', l: failing ? FAIL[svc] : FWD[svc][1], k: failing ? 'bad' : 'ok' }];
          out.push({ tag: failing ? 'x' : 'f', title: failing ? SV[svc] + ' FAILS' : 'T' + i + ' ' + SV[svc], msgs, apply: failing ? (st => { st.failed = SV[svc]; }) : fwdApply[svc],
            note: failing ? SV[svc] + ' cannot complete (' + FAIL[svc] + '). The saga cannot roll back with a database ROLLBACK: the earlier local transactions are already committed and visible. It must run compensations in reverse order' + (i > 1 ? ', starting with ' + UNDO[svc - 1] + '.' : '. Nothing to compensate yet.')
              : 'Local transaction T' + i + ' (' + FWD[svc][0] + ') commits in the ' + SV[svc] + ' service.' + (svc === 0 ? (lock ? ' The order is saved as PENDING: a semantic lock telling readers it is not final.' : ' The order is saved as CONFIRMED immediately: readers will treat it as final.') : '') });
          prevEv = failing ? FAIL[svc] : FWD[svc][1];
        }
        if (!failAt) {
          out.push({ tag: 'f', title: 'Approve order', msgs: orch ? [{ f: 'ORCH', t: 0, l: 'ApproveOrder', k: 'cmd' }, { f: 0, t: 'ORCH', l: 'OK', k: 'ok' }] : [{ f: 'BUS', t: 0, l: 'ShipmentCreated', k: 'cmd' }, { f: 0, t: 'BUS', l: 'OrderApproved', k: 'ok' }],
            apply: st => { st.ord = 'CONFIRMED'; st.done = true; }, note: 'All four local transactions committed. The order moves from ' + (lock ? 'PENDING' : 'CONFIRMED') + ' to its final CONFIRMED state. The saga is complete.' });
        } else {
          for (let j = failAt - 2; j >= 0; j--) {
            const cmp = COMP[j];
            out.push({ tag: 'c', title: 'Undo ' + SV[j], msgs: orch ? [{ f: 'ORCH', t: j, l: cmp[0], k: 'comp' }, { f: j, t: 'ORCH', l: 'OK', k: 'ok' }] : [{ f: 'BUS', t: j, l: prevEv, k: 'comp' }, { f: j, t: 'BUS', l: cmp[1], k: 'ok' }],
              apply: j === 0 ? (st => { st.ord = 'CANCELLED'; st.done = true; }) : j === 1 ? (st => { st.pay = 'REFUNDED'; st.money -= 50; }) : (st => { st.inv = 'RELEASED'; st.stock += 1; }),
              note: 'Compensating transaction ' + cmp[0] + ' in the ' + SV[j] + ' service' + (j === 0 ? ': the order becomes CANCELLED (a status change is naturally idempotent). Saga ends in a consistent "nothing happened" state.' : j === 1 ? ': a NEW refund transaction (not a rollback): the customer statement shows a charge and then a refund.' : ': the reserved unit goes back to stock.') });
            prevEv = cmp[1];
            if (dup && j > 0) {
              out.push({ tag: 'c', title: 'Duplicate ' + cmp[0], msgs: orch ? [{ f: 'ORCH', t: j, l: cmp[0] + ' (dup)', k: 'bad' }] : [{ f: 'BUS', t: j, l: cmp[0] + ' (dup)', k: 'bad' }],
                apply: idem ? (st => { st.ignored = (st.ignored || 0) + 1; }) : (j === 1 ? (st => { st.money -= 50; st.bad = true; }) : (st => { st.stock += 1; st.bad = true; })),
                note: idem ? 'The broker redelivers the message (at-least-once). The service finds the idempotency key already processed and ignores the duplicate. State unchanged.' : 'The broker redelivers the message (at-least-once) and the service applies it AGAIN: ' + (j === 1 ? 'the customer is refunded twice (-$50 extra).' : 'stock is released twice, so the shop now thinks it has a unit it does not have.') });
            }
          }
        }
        return out;
      }
      let steps = script();
      function fold(k) {
        const st = { ord: '-', pay: '-', inv: '-', shp: '-', money: 0, stock: 10 };
        for (let i = 0; i <= k; i++) steps[i].apply(st);
        return st;
      }
      const hint = h('p', { class: 'sg-hint' }, 'Pick where the saga fails, then press Next step. Compare what each service holds and what readers see at every step.');
      const selM = select('Style', [['orch', 'Orchestrated'], ['choreo', 'Choreographed']], v => { mode = v; load(); }, mode);
      const selF = select('Inject failure at', [['0', 'No failure'], ['1', 'Step 1: Order'], ['2', 'Step 2: Payment'], ['3', 'Step 3: Inventory'], ['4', 'Step 4: Shipping']], v => { failAt = +v; load(); }, String(failAt));
      const tL = toggle('Semantic lock (PENDING status)', v => { lock = v; load(true); }, false);
      const tI = toggle('Idempotent compensations', v => { idem = v; load(true); }, false);
      const tD = toggle('Duplicate message delivery', v => { dup = v; load(true); }, false);
      const bPrev = button('Back', () => { if (idx > 0) { idx--; render(); } });
      const bNext = button('Next step', () => { if (idx < steps.length - 1) { idx++; render(); } }, { kind: 'primary' });
      const bPlay = button('Auto-play', () => { playing = !playing; bPlay.textContent = playing ? 'Pause' : 'Auto-play'; acc = 0; playing ? lp.start() : lp.stop(); });
      const bReset = button('Reset', () => { idx = 0; playing = false; bPlay.textContent = 'Auto-play'; lp.stop(); render(); });
      const bRand = button('Randomize failure', () => { failAt = 1 + Math.floor(Math.random() * 4); selF.querySelector('select').value = String(failAt); load(); });
      const view = svg(960, 330, { class: 'sg-svg', 'aria-label': 'Saga participants and messages' });
      const chips = h('div', { class: 'sg-chips' }), note = h('div', { class: 'sg-note', 'aria-live': 'polite' });
      const read = h('div', { class: 'sg-read' }), banner = h('div', { class: 'sg-banner' });
      el.append(hint, h('div', { class: 'sdh-controls' }, selM, selF), h('div', { class: 'sdh-controls' }, tL, tI, tD),
        h('div', { class: 'sdh-controls' }, bPrev, bNext, rm ? null : bPlay, bReset, bRand), view, chips, note, banner, read);
      function load(keep) { const old = idx; steps = script(); idx = keep ? Math.min(old, steps.length - 1) : 0; playing = false; bPlay.textContent = 'Auto-play'; lp.stop(); render(); }

      function render() {
        const st = fold(idx), cur = steps[idx], orch = mode === 'orch';
        const g = [s('defs', {}, ['ok', 'cmd', 'bad', 'comp'].map(k => s('marker', { id: 'sg-ar-' + k, markerWidth: 8, markerHeight: 8, refX: 7, refY: 4, orient: 'auto' }, s('path', { d: 'M0,0 L8,4 L0,8 z', fill: k === 'ok' ? 'var(--good)' : k === 'cmd' ? 'var(--accent)' : k === 'bad' ? 'var(--bad)' : 'var(--warn)' }))))];
        const COL = { ok: 'var(--good)', cmd: 'var(--accent)', bad: 'var(--bad)', comp: 'var(--warn)' };
        // hub
        if (orch) {
          g.push(s('rect', { x: 370, y: 14, width: 220, height: 56, rx: 10, fill: 'var(--node-fill)', stroke: 'var(--accent-2)', 'stroke-width': 2 }));
          g.push(s('text', { x: 480, y: 38, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: 'var(--text)' }, 'Saga orchestrator'));
          g.push(s('text', { x: 480, y: 56, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, 'knows the whole flow + state'));
        } else {
          g.push(s('rect', { x: 150, y: 80, width: 790, height: 34, rx: 8, fill: 'var(--surface-2)', stroke: 'var(--accent-2)', 'stroke-width': 2 }));
          g.push(s('text', { x: 545, y: 102, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--text)' }, 'Event bus (no central owner of the flow)'));
          g.push(s('rect', { x: 12, y: 24, width: 100, height: 32, rx: 8, fill: 'var(--node-fill)', stroke: 'var(--border)' }));
          g.push(s('text', { x: 62, y: 45, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--text)' }, 'Client'));
        }
        // services
        SV.forEach((n, i) => {
          const x = SX[i] - 95, y = 190, key = ['ord', 'pay', 'inv', 'shp'][i], v = st[key];
          const bad = v === 'CANCELLED' || v === 'REFUNDED' || v === 'RELEASED';
          const active = cur.msgs.some(m => m.t === i || m.f === i);
          g.push(s('rect', { x, y, width: 190, height: 112, rx: 10, fill: 'var(--node-fill)', stroke: active ? 'var(--accent)' : 'var(--border)', 'stroke-width': active ? 2.5 : 1.2 }));
          g.push(s('text', { x: SX[i], y: y + 22, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: 'var(--text)' }, n));
          g.push(s('text', { x: SX[i], y: y + 50, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700, fill: v === '-' ? 'var(--muted)' : bad ? 'var(--warn)' : v === 'PENDING' ? 'var(--accent-2)' : 'var(--good)' }, v === '-' ? 'no data' : v));
          g.push(s('text', { x: SX[i], y: y + 72, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, 'T' + (i + 1) + ': ' + ['CreateOrder', 'ChargePayment', 'ReserveStock', 'CreateShipment'][i]));
          g.push(s('text', { x: SX[i], y: y + 90, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, 'undo: ' + UNDO[i]));
          if (st.failed === n) g.push(s('text', { x: SX[i], y: y + 106, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: 'var(--bad)' }, 'FAILED'));
        });
        // arrows
        const hubPt = (side) => orch ? [480 + side * 14, 70] : null;
        cur.msgs.forEach((m, k) => {
          const col = COL[m.k], to = m.t, fr = m.f, off = k === 0 ? -14 : 14;
          let x1, y1, x2, y2;
          const svcTop = i => [SX[i] + (orch ? off : (m.k === 'cmd' || m.k === 'comp' ? -18 : 18)) + (orch && k === 1 ? 0 : 0), 190];
          if (orch) {
            if (fr === 'ORCH') { const p = svcTop(to); x1 = 480 + (p[0] - 480) * 0.12; y1 = 70; x2 = p[0]; y2 = 188; }
            else { const p = svcTop(fr); x1 = p[0]; y1 = 190; x2 = 480 + (p[0] - 480) * 0.12; y2 = 72; }
          } else {
            if (fr === 'CLIENT') { x1 = 62; y1 = 56; x2 = SX[0] - 60; y2 = 188; }
            else if (fr === 'BUS') { const p = svcTop(to); x1 = p[0]; y1 = 114; x2 = p[0]; y2 = 188; }
            else { const p = svcTop(fr); x1 = p[0]; y1 = 190; x2 = p[0]; y2 = 116; }
          }
          const mk = m.k === 'comp' ? 'comp' : m.k;
          g.push(s('line', { x1, y1, x2, y2, stroke: col, 'stroke-width': 2.2, 'marker-end': `url(#sg-ar-${mk})` }));
          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
          const lbl = m.l, tw = lbl.length * 6.2 + 8;
          g.push(s('rect', { x: (orch ? mx + (k === 0 ? -tw - 4 : 4) : mx + (k === 0 ? -tw - 6 : 6)), y: my - 9, width: tw, height: 16, rx: 3, fill: 'var(--surface)', opacity: 0.9 }));
          g.push(s('text', { x: (orch ? mx + (k === 0 ? -tw / 2 - 4 : tw / 2 + 4) : mx + (k === 0 ? -tw / 2 - 6 : tw / 2 + 6)), y: my + 3, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 600, fill: col }, lbl));
        });
        view.replaceChildren(...g);
        chips.replaceChildren(...steps.map((stp, i) => h('span', { class: 'sg-chip sg-' + stp.tag + (i === idx ? ' sg-cur' : ''), style: i > idx ? { opacity: 0.45 } : {} }, (i + 1) + '. ' + stp.title)));
        note.textContent = 'Step ' + (idx + 1) + ' of ' + steps.length + ' - ' + cur.note;
        note.style.borderColor = cur.tag === 'x' ? 'var(--bad)' : cur.tag === 'c' ? 'var(--warn)' : 'var(--good)';
        // reader view
        const finished = !!st.done, ordShown = st.ord === '-' ? 'no such order (404)' : st.ord;
        const mixed = !finished && st.ord !== '-';
        const stmt = st.money > 0 ? '-$' + st.money + '.00 (charged)' : st.money === 0 ? (st.pay === 'REFUNDED' ? '-$50.00 then +$50.00 (refunded)' : 'no charge') : '+$' + (-st.money) + '.00 NET (double refund!)';
        read.replaceChildren(
          h('div', { class: 'sg-card' }, h('h4', {}, 'Reader 1: GET /orders/42'), h('code', { class: st.ord === 'CONFIRMED' && !finished ? 'sg-warn' : '' }, '{ status: "' + ordShown + '" }'), st.ord === 'CONFIRMED' && !finished ? h('div', { class: 'sg-warn' }, 'Looks final, but the saga is still running and may cancel it.') : st.ord === 'PENDING' ? h('div', { class: 'sg-ok' }, 'PENDING tells the reader: do not rely on this yet.') : null),
          h('div', { class: 'sg-card' }, h('h4', {}, 'Reader 2: customer bank statement'), h('code', { class: st.bad ? 'sg-bad' : st.pay === 'CHARGED' && !finished ? 'sg-warn' : '' }, stmt), st.pay === 'CHARGED' && failAt && !finished ? h('div', { class: 'sg-warn' }, 'Customer is charged for an order that is about to be cancelled.') : null),
          h('div', { class: 'sg-card' }, h('h4', {}, 'Reader 3: storefront stock'), h('code', { class: st.stock > 10 || (finished && st.stock !== (failAt ? 10 : 9)) ? 'sg-bad' : '' }, 'units available: ' + st.stock), st.stock > 10 ? h('div', { class: 'sg-bad' }, 'Over-counted: the shop can oversell.') : null));
        let msg, cls;
        if (st.bad) { msg = 'ANOMALY: a duplicate compensation was applied twice. Idempotency keys would have prevented this.'; cls = 'var(--bad)'; }
        else if (finished) { msg = failAt ? 'Saga finished: consistent end state (order cancelled, money and stock restored). Eventual consistency reached.' : 'Saga finished: all four steps committed.'; cls = 'var(--good)'; }
        else if (mixed) { msg = 'Inconsistent window: some services have committed, others have not, and readers can see it. A saga trades isolation for availability.'; cls = 'var(--warn)'; }
        else { msg = 'Saga not started.'; cls = 'var(--border)'; }
        banner.textContent = msg; banner.style.borderColor = cls; banner.style.color = st.bad ? 'var(--bad)' : 'var(--text)';
        if (st.ignored) banner.textContent += ' (' + st.ignored + ' duplicate(s) ignored by idempotency key.)';
        bPrev.disabled = idx === 0; bNext.disabled = idx >= steps.length - 1;
      }
      const lp = loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; if (acc > 1800) { acc = 0; if (idx < steps.length - 1) { idx++; render(); } else { playing = false; bPlay.textContent = 'Auto-play'; lp.stop(); } } });
      render();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});
