/* Isolation anomalies: scripted two-transaction interleavings run against a chosen isolation level. */
(function () {
  const LEVELS = [['ru', 'Read uncommitted'], ['rc', 'Read committed'], ['rr', 'Repeatable read / snapshot'], ['ser', 'Serializable']];

  const SCENARIOS = [
    { id: 'dirty', name: 'Dirty read', story: 'T1 changes a balance and then rolls back. Did T2 see the value that never existed?', init: { x: 100 }, rows: null,
      steps: [['T1', 'write', 'x', () => 50], ['T2', 'read', 'x', null, 'a'], ['T1', 'rollback'], ['T2', 'commit']],
      check: (r) => r.vars.T2.a === 50 ? 'T2 read x=50, a value that was rolled back and never committed.' : null,
      okMsg: r => `T2 read x=${r.vars.T2.a}, only committed data.` },
    { id: 'nonrep', name: 'Non-repeatable read', story: 'T1 reads the same row twice while T2 updates it in between.', init: { x: 100 }, rows: null,
      steps: [['T1', 'read', 'x', null, 'a'], ['T2', 'write', 'x', () => 200], ['T2', 'commit'], ['T1', 'read', 'x', null, 'b'], ['T1', 'commit']],
      check: r => r.vars.T1.a !== undefined && r.vars.T1.b !== undefined && r.vars.T1.a !== r.vars.T1.b ? `T1 read x=${r.vars.T1.a} then x=${r.vars.T1.b} inside one transaction.` : null,
      okMsg: r => `T1 read x=${r.vars.T1.a} both times: a repeatable read.` },
    { id: 'phantom', name: 'Phantom read', story: 'T1 counts engineers twice while T2 inserts a new engineer in between.', init: { }, rows: ['Alice', 'Bob'],
      steps: [['T1', 'count', 'eng', null, 'a'], ['T2', 'insert', 'Carol'], ['T2', 'commit'], ['T1', 'count', 'eng', null, 'b'], ['T1', 'commit']],
      check: r => r.vars.T1.a !== undefined && r.vars.T1.b !== undefined && r.vars.T1.a !== r.vars.T1.b ? `T1 counted ${r.vars.T1.a} engineers then ${r.vars.T1.b}: a new row (phantom) appeared.` : null,
      okMsg: r => `T1 counted ${r.vars.T1.a} engineers both times.` },
    { id: 'lost', name: 'Lost update', story: 'Both transactions read a counter, add 10 and write it back. The final value should be 120.', init: { x: 100 }, rows: null,
      steps: [['T1', 'read', 'x', null, 'v'], ['T2', 'read', 'x', null, 'v'], ['T1', 'write', 'x', e => e.v + 10], ['T1', 'commit'], ['T2', 'write', 'x', e => e.v + 10], ['T2', 'commit']],
      check: r => r.committed.T1 && r.committed.T2 && r.db.x !== 120 ? `Both committed but x=${r.db.x}, not 120: one increment was silently lost.` : null,
      okMsg: r => r.committed.T1 && r.committed.T2 ? `Both committed and x=${r.db.x}.` : `One transaction was aborted (it would retry and produce 120); x=${r.db.x} so far.` },
    { id: 'skew', name: 'Write skew (on-call doctors)', story: 'Rule: at least one doctor must stay on call. Alice and Bob each check that the other is on call, then both go off call.', init: { alice: 1, bob: 1 }, rows: null,
      steps: [['T1', 'readmany', ['alice', 'bob'], null, 'n'], ['T2', 'readmany', ['alice', 'bob'], null, 'n'], ['T1', 'write', 'alice', () => 0], ['T2', 'write', 'bob', () => 0], ['T1', 'commit'], ['T2', 'commit']],
      check: r => r.committed.T1 && r.committed.T2 && r.db.alice + r.db.bob === 0 ? 'Both doctors went off call: nobody is on call. Each transaction was valid alone, but together they broke the invariant.' : null,
      okMsg: r => `Invariant holds: ${r.db.alice + r.db.bob} doctor(s) on call.` },
  ];

  // The engine: MVCC-style versions; isolation semantics decide what reads see and what aborts at commit.
  function run(sc, level, upto) {
    const db = {}; Object.keys(sc.init).forEach(k => { db[k] = [{ v: sc.init[k], ts: 0 }]; });
    const rows = (sc.rows || []).map(n => ({ n, ts: 0, by: null }));
    const tx = { T1: mk(), T2: mk() }; let ts = 0;
    function mk() { return { start: null, writes: {}, inserts: [], reads: new Set(), active: true, aborted: false, committed: false, commitTs: null, vars: {}, pred: new Set() }; }
    const committedVal = (k, atTs) => { const vs = db[k]; for (let i = vs.length - 1; i >= 0; i--) if (atTs == null || vs[i].ts <= atTs) return vs[i].v; return undefined; };
    const readKey = (t, k) => {
      if (k in t.writes) return t.writes[k];
      if (level === 'ru') { for (const o of ['T1', 'T2']) if (tx[o] !== t && tx[o].active && k in tx[o].writes) return tx[o].writes[k]; return committedVal(k); }
      if (level === 'rc') return committedVal(k);
      return committedVal(k, t.start);
    };
    const visibleRows = (t, id) => rows.filter(r => {
      if (r.ts === null) return false;                 // rolled back
      if (r.by === null || r.by === id) return true;   // initial data or own insert
      const au = tx[r.by];
      if (level === 'ru') return true;
      if (!au.committed) return false;
      return level === 'rc' ? true : au.commitTs <= t.start;
    });
    const out = [];
    const others = id => id === 'T1' ? tx.T2 : tx.T1;
    const n = upto == null ? sc.steps.length : upto;
    for (let i = 0; i < n; i++) {
      const [id, op, a, f, as] = sc.steps[i], t = tx[id]; ts++;
      const st = { id, op, i, text: '', result: '', status: 'ok' };
      if (t.start === null) t.start = ts - 1;
      if (t.aborted) { st.text = label(op, a); st.result = 'skipped (aborted)'; st.status = 'skip'; out.push(st); continue; }
      if (op === 'read') { const v = readKey(t, a); t.vars[as] = v; t.reads.add(a); st.text = `READ ${a}`; st.result = '= ' + v; }
      else if (op === 'readmany') { let c = 0; for (const k of a) { c += readKey(t, k) === 1 ? 1 : 0; t.reads.add(k); } t.vars[as] = c; st.text = 'COUNT on-call'; st.result = '= ' + c + ' on call'; }
      else if (op === 'count') { const c = visibleRows(t, id).length; t.vars[as] = c; t.pred.add(a); t.reads.add('pred:' + a); st.text = 'COUNT engineers'; st.result = '= ' + c; }
      else if (op === 'write') {
        const val = f(t.vars);
        if ((level === 'rr' || level === 'ser') && db[a].some(v => v.ts > t.start && v.committedBy && v.committedBy !== id)) { t.aborted = true; t.active = false; st.text = `WRITE ${a}=${val}`; st.result = 'ABORT: concurrent update (first committer wins)'; st.status = 'abort'; out.push(st); continue; }
        t.writes[a] = val; st.text = `WRITE ${a}=${val}`; st.result = level === 'ru' ? 'visible to others now' : 'buffered';
      }
      else if (op === 'insert') { const r = { n: a, ts, by: id }; rows.push(r); t.inserts.push(r); t.writes['pred:eng'] = 1; st.text = `INSERT ${a}`; st.result = 'row added'; }
      else if (op === 'rollback') { t.aborted = true; t.rolledBack = true; t.active = false; for (const r of t.inserts) r.ts = null; st.text = 'ROLLBACK'; st.result = 'changes discarded'; st.status = 'rb'; }
      else if (op === 'commit') {
        const o = others(id); let abortMsg = null;
        if (level === 'ser') {
          const keys = Object.keys(t.writes);
          const out_ = o.committed && o.commitTs > t.start && Object.keys(o.writes).some(k => t.reads.has(k));
          const in_ = !o.aborted && (o.start !== null) && (o.committed ? o.commitTs > t.start : true) && keys.some(k => o.reads.has(k));
          if (out_ && in_) abortMsg = 'ABORT: serialization failure (read-write dependency cycle detected)';
        }
        if (!abortMsg && (level === 'rr' || level === 'ser')) { for (const k of Object.keys(t.writes)) if (!k.startsWith('pred:') && db[k].some(v => v.ts > t.start && v.committedBy !== id)) abortMsg = 'ABORT: concurrent update (first committer wins)'; }
        if (abortMsg) { t.aborted = true; t.active = false; for (const r of t.inserts) r.ts = null; st.text = 'COMMIT'; st.result = abortMsg; st.status = 'abort'; }
        else { t.committed = true; t.active = false; t.commitTs = ts; for (const k of Object.keys(t.writes)) if (!k.startsWith('pred:')) db[k].push({ v: t.writes[k], ts, committedBy: id }); st.text = 'COMMIT'; st.result = 'committed'; st.status = 'commit'; }
      }
      out.push(st);
    }
    const finalDb = {}; Object.keys(db).forEach(k => { finalDb[k] = db[k][db[k].length - 1].v; });
    const committedRows = rows.filter(r => r.ts !== null && (r.by === null || tx[r.by].committed)).length;
    return { steps: out, db: finalDb, vars: { T1: tx.T1.vars, T2: tx.T2.vars }, committed: { T1: tx.T1.committed, T2: tx.T2.committed }, aborted: { T1: tx.T1.aborted && !tx.T1.rolledBack, T2: tx.T2.aborted && !tx.T2.rolledBack }, rows: committedRows };
  }
  function label(op, a) { return op === 'write' ? 'WRITE ' + a : op === 'readmany' ? 'COUNT on-call' : op === 'count' ? 'COUNT engineers' : op === 'insert' ? 'INSERT ' + a : op.toUpperCase() + (typeof a === 'string' ? ' ' + a : ''); }
  function outcome(sc, level) {      // 'anomaly' | 'safe' | 'abort'
    const r = run(sc, level);
    if (sc.check(r)) return 'anomaly';
    return r.aborted.T1 || r.aborted.T2 ? 'abort' : 'safe';
  }

  SDH.registerViz('isolation-anomalies', {
    title: 'Isolation levels and anomalies',
    description: 'Run classic two-transaction interleavings (dirty read, non-repeatable read, phantom, lost update, write skew) against each isolation level and see which anomalies it permits.',
    learn: [
      'Each isolation level is defined by which anomalies it still allows: read uncommitted allows dirty reads, read committed adds protection from them but not non-repeatable reads, and so on up to serializable.',
      'Snapshot / repeatable-read stops dirty, non-repeatable and phantom reads and detects lost updates, yet still allows write skew, because the two transactions write different rows.',
      'Only serializable prevents write skew (the on-call doctors example), by aborting one of the transactions: the price of safety is retries.',
    ],
    _test: { run, outcome, SCENARIOS },
    mount(el, kit) {
      const { h } = kit;
      if (!document.getElementById('v-ia-css')) {
        document.head.appendChild(h('style', { id: 'v-ia-css' }, `
        .v-ia .story{font-size:13px;margin:6px 0;color:var(--text)}
        .v-ia .tl{display:grid;gap:6px;overflow-x:auto;padding-bottom:6px;margin:8px 0}
        .v-ia .lane{display:contents}
        .v-ia .ln{font-weight:700;font-size:13px;align-self:center;padding-right:4px}
        .v-ia .cell{min-height:56px;border:1px dashed var(--border);border-radius:8px;padding:4px 6px;font:11px var(--mono);background:var(--surface);color:var(--muted);display:flex;flex-direction:column;justify-content:center;min-width:92px}
        .v-ia .cell.empty{border:none;background:transparent}
        .v-ia .cell.done{border:1px solid var(--accent);color:var(--text);background:var(--surface-2)}
        .v-ia .cell.cur{box-shadow:0 0 0 2px var(--warn)}
        .v-ia .cell.commit{border-color:var(--good)} .v-ia .cell.abort{border-color:var(--bad)} .v-ia .cell.abort .r{color:var(--bad)} .v-ia .cell.rb{border-color:var(--warn)} .v-ia .cell.skip{opacity:.5}
        .v-ia .cell .r{color:var(--accent-2);word-break:break-word} .v-ia .cell.commit .r{color:var(--good)}
        .v-ia .hd{font:11px var(--mono);color:var(--muted);text-align:center}
        .v-ia .dbbox{font:12px var(--mono);padding:6px 10px;border:1px solid var(--border);border-radius:8px;background:var(--surface-2);margin:6px 0}
        .v-ia .verdict{padding:10px 12px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);font-size:13px;margin:8px 0;line-height:1.5}
        .v-ia .verdict.bad{border-color:var(--bad)} .v-ia .verdict.good{border-color:var(--good)} .v-ia .verdict.warn{border-color:var(--warn)}
        .v-ia table{border-collapse:collapse;width:100%;font-size:12px;margin-top:8px} .v-ia th,.v-ia td{border:1px solid var(--border);padding:3px;text-align:center}
        .v-ia th{color:var(--muted);font-weight:600} .v-ia td:first-child,.v-ia th:first-child{text-align:left;padding:4px 8px}
        .v-ia td button{font:inherit;width:100%;border:0;background:transparent;cursor:pointer;padding:5px 4px;border-radius:4px;color:inherit}
        .v-ia td button:focus-visible{outline:2px solid var(--accent)}
        .v-ia td.anomaly{color:var(--bad)} .v-ia td.safe{color:var(--good)} .v-ia td.abort{color:var(--warn)}
        .v-ia td.sel button{box-shadow:inset 0 0 0 2px var(--accent)}
        .v-ia .tblwrap{overflow-x:auto}`));
      }
      el.classList.add('v-ia');
      let si = 4, level = 'rc', k = 0;     // start on write skew at read committed
      const sc = () => SCENARIOS[si], N = () => sc().steps.length;
      const scS = kit.select('Scenario', SCENARIOS.map((s, i) => [String(i), s.name]), v => { si = +v; k = 0; render(); }, String(si));
      const lvS = kit.select('Isolation level', LEVELS, v => { level = v; k = 0; render(); }, level);
      const bNext = kit.button('Next step', () => { if (k < N()) k++; render(); }, { kind: 'primary' });
      const bPrev = kit.button('Back', () => { if (k > 0) k--; render(); });
      const bAll = kit.button('Run all', () => { k = N(); render(); });
      const bRnd = kit.button('Randomize', () => { si = Math.floor(Math.random() * SCENARIOS.length); level = LEVELS[Math.floor(Math.random() * 4)][0]; scS.querySelector('select').value = String(si); lvS.querySelector('select').value = level; k = 0; render(); });
      const bReset = kit.button('Reset', () => { si = 4; level = 'rc'; k = 0; scS.querySelector('select').value = '4'; lvS.querySelector('select').value = 'rc'; render(); });
      const story = h('div', { class: 'story' }), tl = h('div', { class: 'tl' }), dbBox = h('div', { class: 'dbbox', 'aria-live': 'polite' }), verdict = h('div', { class: 'verdict', 'aria-live': 'polite' }), tblWrap = h('div', { class: 'tblwrap' });

      function render() {
        const S = sc(), r = run(S, level, k), n = N();
        story.textContent = S.story + ' (initial: ' + (S.rows ? 'engineers = ' + S.rows.join(', ') : Object.entries(S.init).map(([a, b]) => a + '=' + b).join(', ')) + ')';
        tl.style.gridTemplateColumns = `34px repeat(${n}, minmax(92px, 1fr))`;
        tl.textContent = '';
        tl.append(h('div'));
        for (let i = 0; i < n; i++) tl.append(h('div', { class: 'hd' }, 't' + (i + 1)));
        for (const id of ['T1', 'T2']) {
          tl.append(h('div', { class: 'ln', style: { color: id === 'T1' ? 'var(--accent)' : 'var(--accent-2)' } }, id));
          for (let i = 0; i < n; i++) {
            const [sid, op, a] = S.steps[i];
            if (sid !== id) { tl.append(h('div', { class: 'cell empty' })); continue; }
            const st = r.steps[i];
            if (st) tl.append(h('div', { class: `cell done ${st.status} ${i === k - 1 ? 'cur' : ''}`, title: st.text + ' ' + st.result }, h('b', {}, st.text), h('span', { class: 'r' }, st.result)));
            else tl.append(h('div', { class: 'cell' }, label(op, a)));
          }
        }
        const live = Object.entries(r.db).map(([a, b]) => a + '=' + b).join('  ') || '';
        dbBox.textContent = 'Committed database now: ' + (S.rows ? 'engineers = ' + r.rows : live) + (k < n ? '' : '   (final)');
        if (k < n) { verdict.textContent = `Step ${k} of ${n}. Press "Next step" to execute: ${label(S.steps[k][1], S.steps[k][2])} on ${S.steps[k][0]}.`; verdict.className = 'verdict'; }
        else {
          const bad = S.check(r), oc = outcome(S, level);
          if (bad) { verdict.textContent = 'ANOMALY at ' + LEVELS.find(l => l[0] === level)[1] + ': ' + bad; verdict.className = 'verdict bad'; }
          else if (oc === 'abort') { const who = r.aborted.T1 ? 'T1' : 'T2'; verdict.textContent = `PREVENTED by aborting ${who}: ${r.steps.find(s => s.status === 'abort').result}. The application retries ${who}. ` + S.okMsg(r); verdict.className = 'verdict warn'; }
          else { verdict.textContent = 'No anomaly. ' + S.okMsg(r) + (S.id === 'phantom' && level === 'rr' ? ' (Note: the strict ANSI definition of repeatable read still allows phantoms; snapshot-based engines like PostgreSQL prevent them.)' : ''); verdict.className = 'verdict good'; }
        }
        // matrix
        const head = h('tr', {}, h('th', {}, 'Anomaly \\ level'), LEVELS.map(l => h('th', {}, l[1])));
        const body = SCENARIOS.map((s, i) => h('tr', {}, h('td', {}, s.name), LEVELS.map(l => {
          const oc = outcome(s, l[0]), txt = oc === 'anomaly' ? 'allowed' : oc === 'abort' ? 'prevented (abort)' : 'prevented';
          const b = h('button', { type: 'button', 'aria-label': `${s.name} at ${l[1]}: ${txt}. Activate to replay.`, onClick: () => { si = i; level = l[0]; k = N(); scS.querySelector('select').value = String(i); lvS.querySelector('select').value = l[0]; render(); } }, txt);
          return h('td', { class: oc + (i === si && l[0] === level ? ' sel' : '') }, b);
        })));
        tblWrap.textContent = ''; tblWrap.append(h('table', {}, head, body));
        bPrev.disabled = k === 0; bNext.disabled = k >= n;
      }
      el.append(h('div', { class: 'sdh-note' }, 'Pick an anomaly and an isolation level, then step through the interleaving. Click any cell in the table to replay it.'),
        kit.panel(scS, lvS), kit.panel(bNext, bPrev, bAll, bRnd, bReset), story, tl, dbBox, verdict,
        h('div', { class: 'sdh-note' }, 'What each level really does (from running the engine above):'), tblWrap);
      render();
    },
  });
})();
