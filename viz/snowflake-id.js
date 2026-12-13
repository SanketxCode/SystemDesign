/* Snowflake ID layout, generation, clock hazards and comparison with other ID schemes. */
(function () {
  const EPOCH = 1288834974657n;                      // Twitter snowflake epoch (2010-11-04T01:42:54.657Z)
  function layout(dcB, mB, sB) { return { dcB, mB, sB, tsB: 63 - dcB - mB - sB }; }
  function pack(L, ts, dc, m, seq) { return (BigInt(ts) << BigInt(L.dcB + L.mB + L.sB)) | (BigInt(dc) << BigInt(L.mB + L.sB)) | (BigInt(m) << BigInt(L.sB)) | BigInt(seq); }
  function unpack(L, id) {
    const mask = b => (1n << BigInt(b)) - 1n;
    return { seq: Number(id & mask(L.sB)), m: Number((id >> BigInt(L.sB)) & mask(L.mB)), dc: Number((id >> BigInt(L.mB + L.sB)) & mask(L.dcB)), ts: Number(id >> BigInt(L.dcB + L.mB + L.sB)) };
  }
  const SAMPLE_START = Date.UTC(2024, 0, 1);
  SDH.registerViz('snowflake-id', {
    title: 'Snowflake IDs: bit layout, generation and hazards',
    description: 'A 64-bit ID built from timestamp, datacenter, machine and sequence. Resize the fields, generate IDs, decode them, overflow the sequence, roll the clock back, and compare with UUIDs, ULID and auto-increment.',
    learn: [
      'The timestamp occupies the high bits, so numeric order is time order (k-sorted across machines) and B-tree inserts stay append-friendly. Every bit you give to datacenter, machine or sequence is taken from the timestamp lifespan.',
      'Capacity is 2^sequence IDs per millisecond per machine. Shrink the sequence to 2 bits and burst: the generator must wait for the next millisecond, which is the throughput ceiling.',
      'Snowflake needs no coordination at runtime but trusts the clock: roll a machine\'s clock back with the naive generator and it re-issues IDs it already handed out (a DUPLICATE). Production generators refuse or wait.',
      'Compare the table: UUIDv4 needs no coordination but is random (bad index locality) and 128-bit; UUIDv7/ULID are time-sortable with no machine ids; auto-increment and ticket servers need a central point.'
    ],
    calc: { layout, pack, unpack, EPOCH },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('sfk-css')) document.head.appendChild(h('style', { id: 'sfk-css' }, `
.sfk .sfk-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.sfk svg text{fill:var(--text);font-size:10px}.sfk svg text.m{fill:var(--muted)}
.sfk .wrap{overflow-x:auto}.sfk .wrap svg{min-width:640px}
.sfk .sfk-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.sfk .sfk-dec{font:12px var(--mono);border:1px solid var(--border);border-radius:8px;background:var(--surface-2);padding:8px 12px;margin:8px 0;line-height:1.6;overflow-x:auto;white-space:pre}
.sfk .sfk-log{list-style:none;margin:6px 0;padding:0;font:11.5px var(--mono);color:var(--muted)}
.sfk .sfk-log li{padding:3px 0;border-bottom:1px dashed var(--border);overflow-wrap:anywhere}.sfk .sfk-log li.bad{color:var(--bad);font-weight:700}.sfk .sfk-log li.warn{color:var(--warn)}
.sfk table{border-collapse:collapse;width:100%;font-size:12px;min-width:640px}
.sfk th,.sfk td{border-bottom:1px solid var(--border);padding:6px 8px;text-align:left;vertical-align:top}.sfk th{color:var(--muted);font-weight:600;font-size:11px}
.sfk td.mono{font-family:var(--mono);font-size:11px;overflow-wrap:anywhere}
.sfk tr.me td{background:var(--surface-2)}
.sfk .sfk-h{margin:14px 0 4px;font-size:14px;font-weight:700}`));
      el.classList.add('sfk');
      const COL = ['var(--muted)', 'var(--accent)', 'var(--accent-2)', 'var(--good)', 'var(--warn)'];
      let dcB = 5, mB = 5, sB = 12, mode = 'naive', now = 0, dcId = 0, mId = 1, seed = 21, rnd, total = 0, dups = 0, waits = 0, seen, mach, offs, lastId = null, lastErr = '';
      const key = () => dcId + ':' + mId;
      function reset() { rnd = kit.rng(seed); now = 18000123; seen = new Set(); mach = {}; offs = {}; total = 0; dups = 0; waits = 0; lastId = null; lastErr = ''; logEl.textContent = ''; samples(); draw(); }
      const L = () => layout(dcB, mB, sB);
      function gen(logIt) {
        const l = L(), k = key(), st = mach[k] || (mach[k] = { last: -1, seq: 0 }), off = offs[k] || 0, maxSeq = (1 << sB) - 1;
        let ts = now + off;
        if (ts < st.last && mode === 'refuse') { lastErr = 'Clock moved backwards by ' + (st.last - ts) + ' ms: generator refuses to issue IDs until the clock catches up.'; if (logIt) log('REFUSED: ' + lastErr, 'warn'); return null; }
        if (ts === st.last) { st.seq++; if (st.seq > maxSeq) { waits++; now++; ts = now + off; st.seq = 0; if (logIt) log('sequence exhausted (' + (maxSeq + 1) + '/ms): waited 1 ms for the next millisecond', 'warn'); } }
        else st.seq = 0;
        st.last = ts;
        const id = pack(l, ts, dcId, mId, st.seq), dup = seen.has(id.toString()); seen.add(id.toString()); total++; if (dup) dups++;
        lastId = { id, ts, dcId, mId, seq: st.seq, dup }; lastErr = '';
        if (logIt) log(id.toString() + '  (t+' + ts + ' ms, dc ' + dcId + ', m ' + mId + ', seq ' + st.seq + ')' + (dup ? '  DUPLICATE ID ISSUED' : ''), dup ? 'bad' : '');
        return lastId;
      }
      function log(t, c) { logEl.prepend(h('li', { class: c || '' }, t)); while (logEl.children.length > 9) logEl.lastChild.remove(); }
      const logEl = h('ul', { class: 'sfk-log', 'aria-live': 'polite' });
      // ---- drawing ----
      const svg = kit.svg(720, 120, { 'aria-label': '64-bit ID layout: sign bit, timestamp, datacenter, machine, sequence' }), dyn = s('g'); svg.append(dyn);
      const dec = h('div', { class: 'sfk-dec', 'aria-live': 'polite' }), stats = { cap: kit.stat('IDs / ms / machine', '-'), fleet: kit.stat('Max fleet IDs / s', '-'), life: kit.stat('Timestamp lifespan', '-'), gen: kit.stat('Generated', 0), dup: kit.stat('Duplicates', 0), wait: kit.stat('Sequence waits', 0) };
      function draw() {
        const l = L(); dyn.textContent = '';
        const fields = [['sign', 1], ['timestamp', l.tsB], ['datacenter', l.dcB], ['machine', l.mB], ['sequence', l.sB]];
        const bits = lastId ? lastId.id.toString(2).padStart(64, '0') : ''.padStart(64, '0'), cw = 704 / 64; let pos = 0;
        dyn.append(s('text', { x: 8, y: 12, class: 'm' }, 'bit 63 (most significant)'), s('text', { x: 712, y: 12, 'text-anchor': 'end', class: 'm' }, 'bit 0'));
        fields.forEach(([nm, w], fi) => {
          if (!w) return;
          dyn.append(s('rect', { x: 8 + pos * cw, y: 20, width: w * cw - 1, height: 34, rx: 3, fill: COL[fi], opacity: .22, stroke: COL[fi], 'stroke-width': 1.5 }));
          for (let b = 0; b < w; b++) dyn.append(s('text', { x: 8 + (pos + b) * cw + cw / 2, y: 42, 'text-anchor': 'middle', style: 'font-family:var(--mono);font-size:9px' }, lastId ? bits[pos + b] : '.'));
          dyn.append(s('text', { x: 8 + pos * cw + (w * cw) / 2, y: 70, 'text-anchor': 'middle', style: 'font-weight:700;fill:' + COL[fi] }, nm), s('text', { x: 8 + pos * cw + (w * cw) / 2, y: 83, 'text-anchor': 'middle', class: 'm' }, w + ' bit' + (w > 1 ? 's' : '')));
          pos += w;
        });
        dyn.append(s('text', { x: 8, y: 108, class: 'm' }, 'ID = timestamp << ' + (l.dcB + l.mB + l.sB) + '  |  datacenter << ' + (l.mB + l.sB) + '  |  machine << ' + l.sB + '  |  sequence'));
        const msYr = 365.25 * 86400000, lifeMs = Math.pow(2, l.tsB), yrs = lifeMs / msYr;
        stats.cap.set(Math.pow(2, l.sB).toLocaleString()); stats.fleet.set(kit.fmtNum(Math.pow(2, l.dcB + l.mB) * Math.pow(2, l.sB) * 1000)); stats.life.set(yrs >= 1000 ? '>1000 yrs' : yrs.toFixed(1) + ' yrs'); stats.gen.set(total); stats.dup.set(dups); stats.wait.set(waits);
        const exp = new Date(SAMPLE_START + lifeMs); stats.life.title = 'IDs overflow around ' + (isFinite(exp.getTime()) ? exp.toISOString().slice(0, 10) : 'never');
        if (lastId) { const u = unpack(l, lastId.id);
          dec.textContent = 'ID (decimal)  ' + lastId.id.toString() + '\nID (hex)      0x' + lastId.id.toString(16) + '\ndecoded       timestamp ' + u.ts + ' ms since custom epoch  (' + new Date(SAMPLE_START + u.ts).toISOString() + ')\n              datacenter ' + u.dc + '   machine ' + u.m + '   sequence ' + u.seq + (lastId.dup ? '\nDUPLICATE: this exact ID was issued before' : '');
        } else dec.textContent = lastErr || 'Press "Generate ID" to create and decode one.';
        if (lastErr) dec.textContent += '\n' + lastErr;
        dcS.set(Math.min(dcId, Math.pow(2, l.dcB) - 1)); mS.set(Math.min(mId, Math.pow(2, l.mB) - 1));
        clk.textContent = 'virtual time t=' + now + ' ms (clock skew of selected machine: ' + (offs[key()] || 0) + ' ms)';
      }
      // sample comparison
      const b32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
      function ulid(t, r) { let s2 = ''; let x = t; for (let i = 0; i < 10; i++) { s2 = b32[x % 32] + s2; x = Math.floor(x / 32); } for (let i = 0; i < 16; i++) s2 += b32[Math.floor(r() * 32)]; return s2; }
      const hex = (r, n) => Array.from({ length: n }, () => Math.floor(r() * 16).toString(16)).join('');
      const tbody = h('tbody');
      function samples() {
        const r = kit.rng(seed + 1), t = SAMPLE_START + 1000 * 3600 * 5 + now; tbody.textContent = '';
        const rows = [
          ['Snowflake (this)', '64-bit', 'yes (k-sorted)', 'machine ids assigned once; clock must not go back', 'Great: append-friendly', pack(layout(5, 5, 12), t - SAMPLE_START, 1, 3, 7 + (now % 5)).toString()],
          ['UUIDv4', '128-bit', 'no', 'none', 'Poor: random inserts split pages', '3f2b8e1a-' + hex(r, 4) + '-4' + hex(r, 3) + '-9' + hex(r, 3) + '-' + hex(r, 12)],
          ['UUIDv7', '128-bit', 'yes (ms)', 'none', 'Good: time-ordered prefix', (t).toString(16).padStart(12, '0').replace(/^(.{8})(.{4})$/, '$1-$2') + '-7' + hex(r, 3) + '-9' + hex(r, 3) + '-' + hex(r, 12)],
          ['ULID', '128-bit (26 chars)', 'yes (ms)', 'none', 'Good; compact text', ulid(t, r)],
          ['DB auto-increment', '32/64-bit', 'yes (strict)', 'single writer or per-shard ranges; leaks volume', 'Best locality, hotspot at tail', String(184233 + total)],
          ['Ticket server (Flickr)', '64-bit', 'roughly', '1-2 central DBs (odd/even); extra hop, SPOF risk', 'Good', String(10000500 + total * 2) + ' (odd/even servers)']
        ];
        rows.forEach(r2 => tbody.append(h('tr', { class: r2[0].startsWith('Snow') ? 'me' : '' }, r2.slice(0, 5).map((c, i) => h('td', { class: i === 0 ? '' : '' }, i === 0 ? h('b', {}, c) : c)), h('td', { class: 'mono' }, r2[5]))));
      }
      // ---- controls ----
      const dcS = kit.slider('Datacenter id', { min: 0, max: 31, value: dcId, onInput: v => { dcId = Math.min(v, Math.pow(2, dcB) - 1); draw(); } }), mS = kit.slider('Machine id', { min: 0, max: 31, value: mId, onInput: v => { mId = Math.min(v, Math.pow(2, mB) - 1); draw(); } });
      const clk = h('span', { class: 'sdh-note' });
      const bitS = (label, get, set, max) => kit.slider(label, { min: 0, max, value: get(), fmt: v => v + ' bits', onInput: v => { const old = get(); set(v); const l = L(); if (l.tsB < 20) { set(old); sl[label].set(old); } dcId = Math.min(dcId, Math.pow(2, dcB) - 1); mId = Math.min(mId, Math.pow(2, mB) - 1); dcS.set(dcId); mS.set(mId); draw(); } });
      const sl = {}; sl.Datacenter = bitS('Datacenter', () => dcB, v => dcB = v, 8); sl.Machine = bitS('Machine', () => mB, v => mB = v, 12); sl.Sequence = bitS('Sequence', () => sB, v => sB = v, 16);
      const burstS = kit.slider('Burst size', { min: 2, max: 5000, value: 10, step: 1, onInput: () => { } });
      const set = f => () => { f(); draw(); samples(); };
      el.append(h('p', { class: 'sfk-ins' }, 'Set Sequence to 2 bits and click "Burst in one ms" to hit the throughput ceiling. Then press "Run rollback demo" with the naive generator, then again with "Refuse".'),
        kit.panel(sl.Datacenter, sl.Machine, sl.Sequence, kit.select('On clock rollback', [['naive', 'Naive generator'], ['refuse', 'Refuse until clock catches up']], v => { mode = v; draw(); }, mode)),
        kit.panel(dcS, mS, burstS),
        kit.panel(kit.button('Generate ID', set(() => gen(true)), { kind: 'primary' }), kit.button('Burst in one ms', set(() => { const n = burstS.get(); for (let i = 0; i < n; i++) gen(i < 6 || i > n - 3); if (n > 8) log('... ' + (n - 8) + ' more IDs generated', ''); }), { kind: 'primary' }),
          kit.button('+1 ms', set(() => { now += 1; })), kit.button('+1 s', set(() => { now += 1000; })),
          kit.button('Clock goes back 5 ms', set(() => { offs[key()] = (offs[key()] || 0) - 5; log('NTP stepped machine ' + dcId + ':' + mId + ' clock back 5 ms', 'warn'); }), { kind: 'danger' }), kit.button('Run rollback demo', set(() => { offs[key()] = 0; delete mach[key()]; for (let i = 0; i < 5; i++) { gen(true); now += 1; } offs[key()] = -5; log('NTP stepped the clock back 5 ms', 'warn'); gen(true); }), { kind: 'danger' }), kit.button('Fix clock', set(() => { offs[key()] = 0; })),
          kit.button('Reset', () => { seed = 21; reset(); }), kit.button('Randomize samples', () => { seed = 1 + Math.floor(Math.random() * 99999); reset(); })),
        clk, h('div', { class: 'wrap' }, svg), dec, h('div', { class: 'sfk-stats' }, Object.values(stats)), logEl,
        h('div', { class: 'sfk-h' }, 'Comparison with other ID schemes (sample values update as you generate)'), h('div', { class: 'wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Scheme', 'Size', 'Time-sortable', 'Coordination / caveat', 'DB index locality', 'Sample'].map(t => h('th', {}, t)))), tbody)));
      reset();
      gen(true); gen(true); draw();
    }
  });
})();
