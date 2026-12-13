/* Raft leader election and log replication on 5 nodes, with step-through. */
(function () {
  const TICK = 10, LAT = 30, HB = 50, N = 5, MAJ = 3;

  function makeSim(rand, randomized) {
    const sim = { t: 0, nodes: [], msgs: [], events: [], randomized, rand, cmdN: 0, partitionNote: '' };
    const timeout = () => sim.randomized ? 150 + Math.floor(sim.rand() * 150) : 200;
    sim.resetTimeout = n => { n.elapsed = 0; n.timeout = timeout(); };
    for (let i = 0; i < N; i++) { const n = { id: i, role: 'follower', term: 0, votedFor: -1, log: [], commit: 0, alive: true, group: 0, elapsed: 0, timeout: 0, hb: 0, votes: new Set(), next: [], match: [] }; sim.nodes.push(n); sim.resetTimeout(n); }
    const nm = i => 'N' + (i + 1);
    const ev = (text, kind) => sim.events.push({ t: sim.t, text, kind: kind || '' });
    const can = (a, b) => sim.nodes[a].alive && sim.nodes[b].alive && sim.nodes[a].group === sim.nodes[b].group;
    const send = (from, to, type, p) => { if (can(from, to)) sim.msgs.push({ from, to, type, p, sent: sim.t, arrive: sim.t + LAT }); };
    const last = n => n.log.length;
    const lastTerm = n => n.log.length ? n.log[n.log.length - 1].term : 0;
    const toFollower = (n, term) => { if (term > n.term) { n.term = term; n.votedFor = -1; } if (n.role !== 'follower') ev(`${nm(n.id)} steps down to follower (term ${n.term})`, 'warn'); n.role = 'follower'; };

    function startElection(n) {
      n.term++; n.role = 'candidate'; n.votedFor = n.id; n.votes = new Set([n.id]); sim.resetTimeout(n);
      ev(`${nm(n.id)} election timeout: becomes candidate for term ${n.term}, votes for itself`, 'warn');
      for (let j = 0; j < N; j++) if (j !== n.id) send(n.id, j, 'RV', { term: n.term, cand: n.id, lastIdx: last(n), lastTerm: lastTerm(n) });
    }
    function sendAppend(n, j) {
      const prev = n.next[j] - 1;
      send(n.id, j, 'AE', { term: n.term, leader: n.id, prevIdx: prev, prevTerm: prev > 0 ? n.log[prev - 1].term : 0, entries: n.log.slice(prev), commit: n.commit });
    }
    function becomeLeader(n) {
      n.role = 'leader'; n.hb = 0; n.next = Array(N).fill(last(n) + 1); n.match = Array(N).fill(0); n.match[n.id] = last(n);
      ev(`${nm(n.id)} wins election with ${n.votes.size} votes: LEADER of term ${n.term}`, 'good');
      for (let j = 0; j < N; j++) if (j !== n.id) sendAppend(n, j);
    }
    function advanceCommit(n) {
      for (let k = last(n); k > n.commit; k--) {
        if (n.log[k - 1].term !== n.term) break;
        if (n.match.filter(m => m >= k).length >= MAJ) { n.commit = k; ev(`${nm(n.id)} commits index ${k} (${n.log[k - 1].cmd}): replicated on a majority`, 'good'); break; }
      }
    }
    function handle(m) {
      const n = sim.nodes[m.to], p = m.p;
      if (m.type === 'RV') {
        if (p.term > n.term) toFollower(n, p.term);
        const upToDate = p.lastTerm > lastTerm(n) || (p.lastTerm === lastTerm(n) && p.lastIdx >= last(n));
        const grant = p.term >= n.term && (n.votedFor === -1 || n.votedFor === p.cand) && upToDate;
        if (grant) { n.votedFor = p.cand; sim.resetTimeout(n); ev(`${nm(n.id)} grants vote to ${nm(p.cand)} (term ${p.term})`); }
        else ev(`${nm(n.id)} denies vote to ${nm(p.cand)}: ` + (p.term < n.term ? 'stale term' : !upToDate ? 'candidate log is behind' : `already voted for ${nm(n.votedFor)} this term`), 'bad');
        send(n.id, m.from, 'RVR', { term: n.term, granted: grant });
      } else if (m.type === 'RVR') {
        if (p.term > n.term) return toFollower(n, p.term);
        if (n.role === 'candidate' && p.term === n.term && p.granted) { n.votes.add(m.from); if (n.votes.size >= MAJ) becomeLeader(n); }
      } else if (m.type === 'AE') {
        if (p.term < n.term) return send(n.id, m.from, 'AER', { term: n.term, ok: false, match: 0 });
        if (p.term > n.term || n.role !== 'follower') toFollower(n, p.term);
        sim.resetTimeout(n);
        const okPrev = p.prevIdx === 0 || (n.log[p.prevIdx - 1] && n.log[p.prevIdx - 1].term === p.prevTerm);
        if (!okPrev) return send(n.id, m.from, 'AER', { term: n.term, ok: false, match: 0 });
        let idx = p.prevIdx;
        for (const e of p.entries) { idx++; if (n.log[idx - 1] && n.log[idx - 1].term !== e.term) n.log.length = idx - 1; if (!n.log[idx - 1]) n.log.push({ term: e.term, cmd: e.cmd }); }
        if (p.commit > n.commit) n.commit = Math.min(p.commit, idx);
        send(n.id, m.from, 'AER', { term: n.term, ok: true, match: idx });
      } else if (m.type === 'AER') {
        if (p.term > n.term) return toFollower(n, p.term);
        if (n.role !== 'leader' || p.term !== n.term) return;
        if (p.ok) { n.match[m.from] = Math.max(n.match[m.from], p.match); n.next[m.from] = n.match[m.from] + 1; advanceCommit(n); }
        else n.next[m.from] = Math.max(1, n.next[m.from] - 1);
      }
    }
    sim.tick = () => {
      sim.t += TICK;
      const due = sim.msgs.filter(m => m.arrive <= sim.t); sim.msgs = sim.msgs.filter(m => m.arrive > sim.t);
      for (const m of due) { if (can(m.from, m.to) || (sim.nodes[m.to].alive && sim.nodes[m.from].group === sim.nodes[m.to].group)) handle(m); }
      for (const n of sim.nodes) {
        if (!n.alive) continue;
        if (n.role === 'leader') { n.hb += TICK; if (n.hb >= HB) { n.hb = 0; for (let j = 0; j < N; j++) if (j !== n.id) sendAppend(n, j); } }
        else { n.elapsed += TICK; if (n.elapsed >= n.timeout) startElection(n); }
      }
    };
    sim.leader = () => { const ls = sim.nodes.filter(n => n.alive && n.role === 'leader').sort((a, b) => b.term - a.term); return ls[0] || null; };
    sim.write = (target) => {
      const n = target == null ? sim.leader() : sim.nodes[target];
      if (!n || !n.alive) { ev(target == null ? 'Client write failed: no leader available' : `Client write failed: ${nm(target)} is down`, 'bad'); return false; }
      if (n.role !== 'leader') { const lead = sim.leader(); ev(`${nm(n.id)} is not the leader` + (lead ? `; client is redirected to ${nm(lead.id)}` : '; no leader known'), 'warn'); return false; }
      const cmd = 'x=' + (++sim.cmdN); n.log.push({ term: n.term, cmd }); n.match[n.id] = last(n);
      ev(`Client write ${cmd} appended to ${nm(n.id)}'s log (index ${last(n)}), not yet committed`);
      for (let j = 0; j < N; j++) if (j !== n.id) sendAppend(n, j);
      return true;
    };
    sim.kill = i => { const n = sim.nodes[i]; if (n.alive) { n.alive = false; sim.msgs = sim.msgs.filter(m => m.from !== i && m.to !== i); ev(`${nm(i)} CRASHED`, 'bad'); } };
    sim.revive = i => { const n = sim.nodes[i]; if (!n.alive) { n.alive = true; n.role = 'follower'; sim.resetTimeout(n); ev(`${nm(i)} restarted as follower (keeps its term and log)`, 'good'); } };
    sim.setPartition = mode => {
      const lead = sim.leader();
      sim.nodes.forEach(n => { n.group = 0; });
      if (mode === 'split') { sim.nodes[0].group = 1; sim.nodes[1].group = 1; sim.partitionNote = 'Partition: {N1,N2} | {N3,N4,N5}'; ev('NETWORK PARTITION {N1,N2} | {N3,N4,N5}', 'bad'); }
      else if (mode === 'leader' && lead) { lead.group = 1; sim.partitionNote = `Partition: leader ${nm(lead.id)} isolated`; ev(`NETWORK PARTITION isolates leader ${nm(lead.id)}`, 'bad'); }
      else { sim.partitionNote = ''; ev(mode === 'none' ? 'Partition healed' : 'No leader to isolate', mode === 'none' ? 'good' : 'warn'); }
      sim.msgs = sim.msgs.filter(m => sim.nodes[m.from].group === sim.nodes[m.to].group);
    };
    return sim;
  }

  SDH.registerViz('raft-election', {
    title: 'Raft leader election and log replication',
    description: 'Five Raft nodes with randomized election timeouts. Kill the leader, partition the network, force split votes, and watch a log entry commit once a majority has it.',
    learn: [
      'A follower that hears no heartbeat before its randomized timeout becomes a candidate, increments the term, and needs votes from a majority (3 of 5) to lead.',
      'Turn off randomized timeouts: all nodes time out together, split the vote, and retry forever. Randomness is what breaks the tie.',
      'An entry is committed only when stored on a majority. A leader cut off in a minority partition can accept writes but never commit them; the majority elects a new leader with a higher term.',
    ],
    _test: { makeSim },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('v-rf-css')) {
        document.head.appendChild(h('style', { id: 'v-rf-css' }, `
        .v-rf .logs{display:grid;gap:4px;margin:8px 0;font:11px var(--mono)}
        .v-rf .lr{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
        .v-rf .lr b{min-width:24px;color:var(--muted)} .v-rf .lr b.dead{color:var(--bad)}
        .v-rf .ce{padding:1px 5px;border:1px dashed var(--muted);border-radius:4px;color:var(--text)}
        .v-rf .ce.c{border:1px solid var(--good);background:var(--surface-2)}
        .v-rf .ce.t1{box-shadow:inset 0 -3px 0 var(--accent)} .v-rf .ce.t2{box-shadow:inset 0 -3px 0 var(--accent-2)} .v-rf .ce.t3{box-shadow:inset 0 -3px 0 var(--warn)}
        .v-rf .ce.t4{box-shadow:inset 0 -3px 0 var(--good)} .v-rf .ce.t5{box-shadow:inset 0 -3px 0 var(--bad)}
        .v-rf .cols{display:flex;flex-direction:column;gap:8px} .v-rf .cols>div:first-child{max-width:760px;margin:0 auto;width:100%}
        .v-rf .sdh-log{max-height:none}`));
      }
      el.classList.add('v-rf');
      let seed = 4, randomized = true, sim, playing = false, acc = 0, partSel = 'none', writeVia = 'leader', nodeSel = '1';
      const lg = kit.log(9);
      const init = (warm) => {
        sim = makeSim(kit.rng(seed), randomized); seen = 0; lg.clear();
        if (warm) { for (let i = 0; i < 200 && !sim.leader(); i++) { sim.tick(); } for (let i = 0; i < 6; i++) sim.tick(); flushEvents(); }
        render();
      };
      let seen = 0;
      function flushEvents() { for (; seen < (sim ? sim.events.length : 0); seen++) { const e = sim.events[seen]; lg.add(`t=${e.t}  ${e.text}`, e.kind); } }
      const tick = n => { for (let i = 0; i < n; i++) sim.tick(); flushEvents(); render(); };
      const nextEvent = () => { const before = sim.events.length; for (let i = 0; i < 300 && sim.events.length === before; i++) sim.tick(); flushEvents(); render(); };

      const bTick = kit.button('Step 10ms', () => tick(1)), bNext = kit.button('Next event', nextEvent, { kind: 'primary' });
      const bPlay = kit.button('Play', () => { playing = !playing; bPlay.textContent = playing ? 'Pause' : 'Play'; if (playing) loop.start(); else loop.stop(); });
      const loop = kit.loop(dt => { if (!el.isConnected) { loop.stop(); return; } acc += dt; while (acc >= 40) { acc -= 40; sim.tick(); } flushEvents(); render(); });
      const rndT = kit.toggle('Randomized election timeouts (150-300ms)', v => { randomized = v; sim.randomized = v; if (!v) sim.nodes.forEach(n => { n.timeout = 200; }); render(); }, true);
      const partS = kit.select('Network', [['none', 'Healthy'], ['split', 'Split {N1,N2} | {N3,N4,N5}'], ['leader', 'Isolate current leader']], v => { partSel = v; sim.setPartition(v); flushEvents(); render(); }, 'none');
      const nodeS = kit.select('Node', [1, 2, 3, 4, 5].map(i => [String(i), 'N' + i]), v => { nodeSel = v; }, '1');
      const bKillLead = kit.button('Kill leader', () => { const l = sim.leader(); if (l) sim.kill(l.id); else sim.events.push({ t: sim.t, text: 'No leader to kill', kind: 'warn' }); flushEvents(); render(); }, { kind: 'danger' });
      const bToggle = kit.button('Kill / revive node', () => { const i = +nodeSel - 1; if (sim.nodes[i].alive) sim.kill(i); else sim.revive(i); flushEvents(); render(); });
      const viaS = kit.select('Client writes via', [['leader', 'Current leader'], ...[1, 2, 3, 4, 5].map(i => [String(i), 'N' + i])], v => { writeVia = v; }, 'leader');
      const bWrite = kit.button('Client write', () => { sim.write(writeVia === 'leader' ? null : +writeVia - 1); flushEvents(); render(); });
      const bRnd = kit.button('Randomize', () => { seed = (Math.random() * 1e9) >>> 0; init(true); }), bReset = kit.button('Reset', () => { seed = 4; partSel = 'none'; partS.querySelector('select').value = 'none'; init(true); });
      const pan1 = [bTick, bNext]; if (!kit.prefersReducedMotion()) pan1.push(bPlay); pan1.push(rndT);

      const svg = kit.svg(640, 340, { 'aria-label': 'Five Raft nodes with messages' }), logsEl = h('div', { class: 'logs' }), note = h('div', { class: 'sdh-note', 'aria-live': 'polite' });
      const pos = Array.from({ length: N }, (_, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / N; return { x: 320 + 190 * Math.cos(a), y: 170 + 118 * Math.sin(a) }; });
      const roleColor = n => !n.alive ? 'var(--bad)' : n.role === 'leader' ? 'var(--good)' : n.role === 'candidate' ? 'var(--warn)' : 'var(--accent)';
      function render() {
        svg.textContent = '';
        const msgColor = { RV: 'var(--accent-2)', RVR: 'var(--good)', AE: 'var(--accent)', AER: 'var(--muted)' }, msgLetter = { RV: '?', RVR: 'v', AE: 'A', AER: 'a' };
        for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
          const cut = sim.nodes[i].group !== sim.nodes[j].group;
          svg.append(s('line', { x1: pos[i].x, y1: pos[i].y, x2: pos[j].x, y2: pos[j].y, stroke: cut ? 'var(--bad)' : 'var(--border)', 'stroke-width': 1, 'stroke-dasharray': cut ? '3 5' : null, opacity: cut ? .6 : .6 }));
        }
        sim.nodes.forEach(n => {
          const { x, y } = pos[n.id], c = roleColor(n), r = 36;
          if (n.role !== 'leader' && n.alive) {
            const f = Math.min(1, n.elapsed / n.timeout), a = f * Math.PI * 2 - Math.PI / 2, x1 = x + (r + 5) * Math.cos(a), y1 = y + (r + 5) * Math.sin(a);
            svg.append(s('circle', { cx: x, cy: y, r: r + 5, fill: 'none', stroke: 'var(--surface-2)', 'stroke-width': 4 }));
            if (f > 0.01) svg.append(s('path', { d: `M${x} ${y - r - 5}A${r + 5} ${r + 5} 0 ${f > 0.5 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`, fill: 'none', stroke: f > .8 ? 'var(--warn)' : 'var(--muted)', 'stroke-width': 4 }));
          }
          svg.append(s('circle', { cx: x, cy: y, r, fill: 'var(--node-fill)', stroke: c, 'stroke-width': n.role === 'leader' ? 4 : 2.5, 'stroke-dasharray': n.alive ? null : '4 4' }),
            s('text', { x, y: y - 8, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--text)' }, 'N' + (n.id + 1) + (n.group ? ' (B)' : '')),
            s('text', { x, y: y + 7, 'text-anchor': 'middle', 'font-size': 11, fill: c }, n.alive ? n.role : 'DOWN'),
            s('text', { x, y: y + 21, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, n.alive ? 'term ' + n.term : ''),
            s('text', { x, y: y + r + 17, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, n.alive && n.votedFor >= 0 ? 'voted N' + (n.votedFor + 1) : ''));
        });
        for (const m of sim.msgs) {
          const f = Math.min(1, (sim.t - m.sent) / (m.arrive - m.sent)), a = pos[m.from], b = pos[m.to], x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
          const col = m.type === 'RVR' && !m.p.granted ? 'var(--bad)' : msgColor[m.type];
          svg.append(s('circle', { cx: x, cy: y, r: 7, fill: col }), s('text', { x, y: y + 3.5, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: 'var(--bg)' }, msgLetter[m.type]));
        }
        svg.append(s('text', { x: 6, y: 14, 'font-size': 11, fill: 'var(--muted)' }, `t = ${sim.t}ms`), s('text', { x: 6, y: 332, 'font-size': 10, fill: 'var(--muted)' }, '? vote request   v vote reply   A append/heartbeat   a ack   ring = election timer'));
        logsEl.textContent = '';
        sim.nodes.forEach(n => logsEl.append(h('div', { class: 'lr' }, h('b', { class: n.alive ? '' : 'dead' }, 'N' + (n.id + 1)),
          n.log.length ? n.log.map((e, i) => h('span', { class: 'ce t' + Math.min(5, e.term) + (i < n.commit ? ' c' : ''), title: `index ${i + 1}, term ${e.term}, ${i < n.commit ? 'committed' : 'uncommitted'}` }, `${e.cmd}@${e.term}`)) : h('span', { style: { color: 'var(--muted)' } }, '(empty log)'),
          n.alive && n.role === 'leader' ? h('span', { style: { color: 'var(--good)' } }, ' commit=' + n.commit) : '')));
        const l = sim.leader();
        note.textContent = (l ? `Leader: N${l.id + 1} (term ${l.term}). ` : 'No leader right now. ') + (sim.partitionNote ? sim.partitionNote + '. ' : '') + (randomized ? '' : 'Timeouts are identical, expect split votes. ') + 'Solid-border log cells are committed, dashed are not; underline colour = term.';
        bKillLead.disabled = !l;
      }
      el.append(h('div', { class: 'sdh-note' }, 'Press Next event to step through Raft, then kill the leader, partition the network, or switch off randomized timeouts.'),
        kit.panel(...pan1), kit.panel(partS, bKillLead, nodeS, bToggle), kit.panel(viaS, bWrite, bRnd, bReset), note,
        h('div', { class: 'cols' }, h('div', {}, svg), h('div', {}, logsEl, lg)));
      init(true);
    },
  });
})();
