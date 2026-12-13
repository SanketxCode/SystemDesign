/* DNS resolution: caches, TTL, referrals, CNAME chain, propagation, load balancing. */
SDH.registerViz('dns-resolution', {
  title: 'DNS resolution, caching and TTL',
  description: 'Resolve a hostname step by step through browser, OS and recursive resolver caches and the root, TLD and authoritative servers. Advance the clock to expire TTLs and change the record to see why propagation is slow.',
  learn: [
    'A cold lookup walks the hierarchy: the resolver asks a root server (which refers to the TLD servers), then the TLD server (which refers to the domain\'s authoritative servers), then the authoritative server gives the answer.',
    'Caches short-circuit this: browser, OS and resolver each keep answers until the TTL runs out. A second lookup is near-instant, and delegations (NS records for .com) are cached for days so the root is rarely asked.',
    '"DNS propagation" is just caches expiring. After you change a record, every cache keeps serving the old value until its remaining TTL hits zero, so lowering the TTL BEFORE a migration is the standard trick.',
    'A CNAME adds another lookup chain (often into a different TLD), and the answer is only as fresh as the shortest TTL in the chain. CDNs use short TTLs for this reason.',
    'DNS can steer traffic: the authoritative server may rotate several A records (round robin) or answer differently by the resolver\'s location (geo DNS), but clients and resolvers cache the choice for the TTL.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, select, toggle, button, stat } = kit;
      if (!document.getElementById('dn-css')) {
        const st = document.createElement('style'); st.id = 'dn-css';
        st.textContent = `.dn-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.dn-svg text{font-family:var(--font)}.dn-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.dn-note{margin:8px 0;padding:10px 12px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:4px;font-size:14px;min-height:3em}.dn-note b{color:var(--accent)}.dn-tbl{display:block;overflow-x:auto;max-width:100%;border-collapse:collapse;font-size:12px;margin:8px 0}.dn-tbl td,.dn-tbl th{padding:3px 8px;border-bottom:1px solid var(--border);text-align:left}.dn-tbl th{color:var(--muted);font-weight:500;font-size:11px;text-transform:uppercase}.dn-tbl code{font:11px var(--mono)}.dn-warn{color:var(--warn)}`;
        document.head.appendChild(st);
      }
      let ttl = 300, cnameOn = false, rtype = 'A', lb = 'single', region = 'us', clock = 0, ipVer = 1, rr = 0;
      let C, plan = null, idx = -1, lastAns = null, lastLat = 0, staleInfo = '';
      const IP = { v1: { us: '203.0.113.10', eu: '198.51.100.20', as: '192.0.2.30' }, v2: { us: '203.0.113.99', eu: '198.51.100.99', as: '192.0.2.99' } };
      const rrIps = ['203.0.113.10', '203.0.113.11', '203.0.113.12'];
      const fmt = t => t < 120 ? Math.round(t) + 's' : t < 7200 ? Math.round(t / 60) + 'min' : t < 86400 ? (t / 3600).toFixed(1).replace('.0', '') + 'h' : (t / 86400).toFixed(1).replace('.0', '') + 'd';
      const freshC = () => ({ b: {}, o: {}, r: {} });
      C = freshC();

      function qname() { return (rtype === 'A' || rtype === 'AAAA') ? 'www.example.com' : 'example.com'; }
      function ipFor(name) {
        const v = ipVer === 1 ? IP.v1 : IP.v2;
        if (lb === 'rr') { const a = rrIps[rr % 3]; return a; }
        if (lb === 'geo') return v[region];
        return v.us;
      }
      function auth(name, type) {
        if (name === 'www.example.com') {
          if (cnameOn && (type === 'A' || type === 'AAAA')) return { cname: 'edge.cdn-example.net', ttl, text: 'CNAME edge.cdn-example.net' };
          return { ttl, text: type === 'AAAA' ? '2001:db8::' + (ipVer === 1 ? '10' : '99') : ipFor(name) };
        }
        if (name === 'edge.cdn-example.net') return { ttl: 60, text: type === 'AAAA' ? '2001:db8:cd::' + (ipVer === 1 ? '10' : '99') : ipFor(name) };
        if (type === 'MX') return { ttl, text: '10 mail.example.com' };
        if (type === 'TXT') return { ttl, text: '"v=spf1 include:_spf.example.com ~all"' };
        return { ttl, text: 'ns1.dnsprovider.com' };
      }
      const zoneOf = name => name.endsWith('cdn-example.net') ? { zone: 'cdn-example.net', tld: 'net', ns: 'ns1.cdn-example.net', tldNs: 'a.gtld-servers.net (.net)' } : { zone: 'example.com', tld: 'com', ns: 'ns1.dnsprovider.com', tldNs: 'a.gtld-servers.net (.com)' };
      const valid = e => e && e.exp > clock;

      function makePlan() {
        const tmp = { b: Object.assign({}, C.b), o: Object.assign({}, C.o), r: Object.assign({}, C.r) };
        const name = qname(), type = rtype, key = name + '|' + type, steps = [], chain = []; let lat = 0;
        const W = (st, cache, k, entry) => { st.writes = st.writes || []; st.writes.push([cache, k, entry]); };
        const push = st => { steps.push(st); lat += st.lat || 0; return st; };
        const finish = (ans, from) => { // return path
          const minTtl = Math.min(...ans.chain.map(c => c.ttl));
          if (from === 'resolver') {
            const st = push({ from: 'resolver', to: 'os', lat: 6, label: 'answer', msg: 'Resolver returns the answer to the OS stub resolver (' + ans.text + '), which caches it for ' + fmt(minTtl) + '.' });
            W(st, 'o', key, { val: ans.text, exp: clock + minTtl, ttl: minTtl });
            const st2 = push({ from: 'os', to: 'browser', lat: 1, label: 'answer', msg: 'The OS hands it to the browser, which caches it for min(TTL, ~60 s) = ' + fmt(Math.min(minTtl, 60)) + ' (Chrome caps its own DNS cache).' });
            W(st2, 'b', key, { val: ans.text, exp: clock + Math.min(minTtl, 60), ttl: Math.min(minTtl, 60) });
          } else if (from === 'os') {
            const st2 = push({ from: 'os', to: 'browser', lat: 1, label: 'answer', msg: 'OS cache hit. The browser also caches it for min(TTL, ~60 s).' });
            W(st2, 'b', key, { val: ans.text, exp: clock + Math.min(ans.ttl, 60), ttl: Math.min(ans.ttl, 60) });
          }
        };
        const bh = valid(C.b[key]);
        push({ from: 'browser', to: 'browser', lat: 0, label: 'cache?', msg: bh ? 'Browser cache HIT (' + C.b[key].val + ', ' + fmt(C.b[key].exp - clock) + ' left). No network, no OS, no resolver involved.' : 'Browser DNS cache miss (nothing cached or TTL expired).', hit: bh });
        if (bh) return { steps, ans: { text: C.b[key].val }, lat, from: 'browser cache' };
        const oh = valid(C.o[key]);
        push({ from: 'browser', to: 'os', lat: 1, label: key.replace('|', ' ') + '?', msg: oh ? 'OS stub resolver (hosts file, then OS cache) HIT: ' + C.o[key].val + ', ' + fmt(C.o[key].exp - clock) + ' left.' : 'OS stub resolver: not in hosts file or OS cache.', hit: oh });
        if (oh) { finish({ text: C.o[key].val, chain: [{ ttl: C.o[key].ttl }], ttl: C.o[key].ttl }, 'os'); return { steps, ans: { text: C.o[key].val }, lat, from: 'OS cache' }; }
        push({ from: 'os', to: 'resolver', lat: 12, label: 'recursive query', msg: 'OS asks the configured recursive resolver (ISP or 8.8.8.8) with the "recursion desired" flag: please do all the work and give me the final answer.' });
        let from = 'resolver cache', coldWalks = 0;
        const resolveR = (n, t, depth) => {
          const k = n + '|' + t;
          if (valid(tmp.r[k])) { push({ from: 'resolver', to: 'resolver', lat: 0, label: 'cache hit', hit: true, msg: 'Resolver cache HIT for ' + n + ' ' + t + ' (' + tmp.r[k].val + ', ' + fmt(tmp.r[k].exp - clock) + ' left).' }); chain.push({ ttl: tmp.r[k].ttl }); return tmp.r[k].val; }
          const cn = tmp.r[n + '|CNAME'];
          if (valid(cn) && t !== 'CNAME') { push({ from: 'resolver', to: 'resolver', lat: 0, label: 'cached CNAME', hit: true, msg: 'Resolver has ' + n + ' CNAME ' + cn.val + ' cached (' + fmt(cn.exp - clock) + ' left); only the target must be resolved.' }); chain.push({ ttl: cn.ttl }); return resolveR(cn.val, t, depth + 1) + ''; }
          coldWalks++; from = 'authoritative server';
          const z = zoneOf(n);
          const nsZ = tmp.r['NS:' + z.zone], nsT = tmp.r['NS:' + z.tld];
          if (valid(nsZ)) push({ from: 'resolver', to: 'resolver', lat: 0, label: 'NS cached', hit: true, msg: 'Resolver already has the NS records for ' + z.zone + ' cached (' + fmt(nsZ.exp - clock) + ' left): skips the root AND the TLD server.' });
          else {
            if (valid(nsT)) push({ from: 'resolver', to: 'resolver', lat: 0, label: 'TLD NS cached', hit: true, msg: 'Resolver has the .' + z.tld + ' TLD servers cached (' + fmt(nsT.exp - clock) + ' left): skips the root server.' });
            else {
              const st = push({ from: 'resolver', to: 'root', lat: 25, label: n + ' ' + t + '?', msg: 'Resolver asks a ROOT server: "' + n + ' ' + t + '?". The root does not know the answer but knows who runs .' + z.tld + ': it replies with a REFERRAL (NS ' + z.tldNs + ' plus glue IP). TTL 2 days, so this is cached.' });
              tmp.r['NS:' + z.tld] = { val: z.tldNs, exp: clock + 172800, ttl: 172800 }; W(st, 'r', 'NS:' + z.tld, tmp.r['NS:' + z.tld]);
            }
            const st = push({ from: 'resolver', to: 'tld', lat: 30, label: n + ' ' + t + '?', msg: 'Resolver asks the .' + z.tld + ' TLD server. It does not hold the record either, but knows the domain\'s authoritative name servers: REFERRAL to NS ' + z.ns + '. TTL 1 day.' });
            tmp.r['NS:' + z.zone] = { val: z.ns, exp: clock + 86400, ttl: 86400 }; W(st, 'r', 'NS:' + z.zone, tmp.r['NS:' + z.zone]);
          }
          const a = auth(n, t);
          if (lb === 'rr' && !a.cname && (t === 'A')) rr++;
          const st = push({ from: 'resolver', to: 'auth', lat: 40, label: n + ' ' + t + '?', msg: 'Resolver asks the AUTHORITATIVE server ' + z.ns + '. It owns the zone, so it answers with the aa flag: ' + n + ' ' + t + ' ' + a.text + ', TTL ' + fmt(a.ttl) + (lb !== 'single' && !a.cname && t === 'A' ? (lb === 'rr' ? ' (round robin: it rotates the order of 3 A records)' : ' (geo DNS: answer chosen for the resolver in ' + { us: 'North America', eu: 'Europe', as: 'Asia' }[region] + ')') : '') + '.' });
          chain.push({ ttl: a.ttl });
          if (a.cname) { tmp.r[n + '|CNAME'] = { val: a.cname, exp: clock + a.ttl, ttl: a.ttl }; W(st, 'r', n + '|CNAME', tmp.r[n + '|CNAME']); st.msg += ' It is an alias: the resolver must now resolve ' + a.cname + ' from scratch, possibly under a different TLD.'; return resolveR(a.cname, t, depth + 1); }
          tmp.r[k] = { val: a.text, exp: clock + a.ttl, ttl: a.ttl }; W(st, 'r', k, tmp.r[k]);
          return a.text;
        };
        const text = resolveR(name, type, 0);
        const ans = { text, chain, ttl: Math.min(...chain.map(c => c.ttl)) };
        if (coldWalks === 0) from = 'resolver cache';
        finish(ans, 'resolver');
        return { steps, ans, lat, from };
      }

      const hint = h('p', { class: 'dn-hint' }, 'Press Resolve to start a lookup, step through it, then resolve again, advance the clock, or change the IP at the authoritative server.');
      const selT = select('Record type', ['A', 'AAAA', 'MX', 'TXT', 'NS'].map(x => [x, x]), v => { rtype = v; plan = null; idx = -1; render(); }, rtype);
      const tC = toggle('www is a CNAME to a CDN', v => { cnameOn = v; plan = null; idx = -1; render(); }, false);
      const selTtl = select('Record TTL', [['30', '30 s'], ['300', '5 min'], ['3600', '1 hour'], ['86400', '1 day']], v => { ttl = +v; }, String(ttl));
      const selLb = select('DNS load balancing', [['single', 'Single IP'], ['rr', 'Round robin'], ['geo', 'Geo DNS']], v => { lb = v; }, lb);
      const selR = select('Resolver located in', [['us', 'North America'], ['eu', 'Europe'], ['as', 'Asia']], v => { region = v; }, region);
      const bRes = button('Resolve', () => { plan = makePlan(); idx = 0; applyWrites(0); render(); }, { kind: 'primary' });
      const bNext = button('Next step', () => { if (plan && idx < plan.steps.length - 1) { idx++; applyWrites(idx); render(); } });
      const bAll = button('Run to end', () => { if (plan) { while (idx < plan.steps.length - 1) { idx++; applyWrites(idx); } render(); } });
      const clk = [['+30 s', 30], ['+5 min', 300], ['+1 hour', 3600], ['+1 day', 86400]].map(([l, d]) => button(l, () => { clock += d; render(); }));
      const bMig = button('Change IP at authoritative', () => {
        ipVer = ipVer === 1 ? 2 : 1; const k = qname() + '|' + rtype; const parts = [];
        [['browser', C.b], ['OS', C.o], ['resolver', C.r]].forEach(([n, c]) => { if (valid(c[k]) || (cnameOn && valid(c['edge.cdn-example.net|' + rtype]))) { const e = c[k] || c['edge.cdn-example.net|' + rtype]; parts.push(n + ' ' + fmt(e.exp - clock)); } });
        staleInfo = parts.length ? 'Record changed. Caches still serving the OLD value: ' + parts.join(', ') + ' remaining. Everyone behind them keeps the old IP until then.' : 'Record changed. No cache holds the old value, so a fresh lookup sees the new IP immediately.'; render();
      });
      const bFlush = button('Flush all caches', () => { C = freshC(); staleInfo = ''; render(); });
      const bReset = button('Reset', () => { C = freshC(); clock = 0; ipVer = 1; rr = 0; plan = null; idx = -1; staleInfo = ''; lastAns = null; lastLat = 0; render(); });
      const bRand = button('Randomize region', () => { region = ['us', 'eu', 'as'][Math.floor(Math.random() * 3)]; selR.querySelector('select').value = region; });
      const view = svg(960, 270, { class: 'dn-svg', 'aria-label': 'DNS resolution path and caches' });
      const stats = [stat('Lookup time'), stat('Answered by'), stat('Clock'), stat('Answer')];
      const note = h('div', { class: 'dn-note', 'aria-live': 'polite' }), stale = h('div', { class: 'sdh-note dn-warn' });
      const tbl = h('table', { class: 'dn-tbl' }, h('thead', {}, h('tr', {}, ['Type', 'Meaning', 'Example'].map(x => h('th', {}, x)))),
        h('tbody', {}, [['A', 'name to IPv4 address', 'www 203.0.113.10'], ['AAAA', 'name to IPv6 address', 'www 2001:db8::10'], ['CNAME', 'alias to another name (never at the zone apex)', 'www -> edge.cdn-example.net'], ['NS', 'which servers are authoritative / delegation', 'example.com -> ns1.dnsprovider.com'], ['MX', 'mail servers with priority', '10 mail.example.com'], ['TXT', 'free text: SPF, domain verification', '"v=spf1 ..."']].map(r => h('tr', {}, r.map(x => h('td', {}, h('code', {}, x)))))));
      el.append(hint, h('div', { class: 'sdh-controls' }, selT, tC, selTtl), h('div', { class: 'sdh-controls' }, selLb, selR),
        h('div', { class: 'sdh-controls' }, bRes, bNext, bAll, bMig, bFlush, bReset, bRand), h('div', { class: 'sdh-controls' }, h('span', { class: 'sdh-note' }, 'Advance the clock:'), clk),
        view, h('div', { class: 'dn-stats' }, stats), note, stale, tbl);

      function applyWrites(i) { (plan.steps[i].writes || []).forEach(([c, k, e]) => { C[c][k] = e; }); }
      const NODES = { browser: [10, 40, 160, 56, 'Browser'], os: [200, 40, 160, 56, 'OS stub resolver'], resolver: [400, 40, 190, 56, 'Recursive resolver'], root: [740, 14, 210, 44, 'Root server (.)'], tld: [740, 84, 210, 44, 'TLD server (.com / .net)'], auth: [740, 154, 210, 44, 'Authoritative (example.com)'] };
      function cacheBox(g, x, y, w, title, store) {
        const ents = Object.entries(store).filter(([, e]) => e.exp > clock);
        g.push(s('rect', { x, y, width: w, height: 22 + Math.max(1, ents.length) * 16 + 6, rx: 6, fill: 'none', stroke: 'var(--border)', 'stroke-dasharray': '4 3' }));
        g.push(s('text', { x: x + 6, y: y + 14, 'font-size': 10, fill: 'var(--muted)', 'font-weight': 700 }, title));
        if (!ents.length) g.push(s('text', { x: x + 6, y: y + 32, 'font-size': 10, fill: 'var(--muted)' }, '(empty)'));
        ents.slice(0, 9).forEach(([k, e], i) => {
          const nm = k.startsWith('NS:') ? 'NS ' + k.slice(3) : k.replace('|', ' ').replace('.example.com', '').replace('edge.cdn-example.net', 'edge.cdn');
          const v = (e.val || '').toString(), shown = (k.startsWith('NS:') ? '' : ' ' + (v.length > 16 ? v.slice(0, 15) + '..' : v)), stale = ipVer === 2 && /203\.0\.113\.(10|11|12)|198\.51\.100\.20|192\.0\.2\.30/.test(v) ;
          g.push(s('text', { x: x + 6, y: y + 34 + i * 16, 'font-size': 10, 'font-family': 'var(--mono)', fill: stale ? 'var(--warn)' : 'var(--text)' }, (nm + shown + ' ' + fmt(e.exp - clock)).slice(0, Math.floor(w / 5.8))));
        });
      }
      function render() {
        const g = [s('defs', {}, s('marker', { id: 'dn-ar', markerWidth: 8, markerHeight: 8, refX: 7, refY: 4, orient: 'auto' }, s('path', { d: 'M0,0 L8,4 L0,8 z', fill: 'var(--accent)' })))];
        const cur = plan && idx >= 0 ? plan.steps[idx] : null;
        Object.entries(NODES).forEach(([k, [x, y, w, hh, t]]) => {
          const act = cur && (cur.from === k || cur.to === k);
          g.push(s('rect', { x, y, width: w, height: hh, rx: 8, fill: 'var(--node-fill)', stroke: act ? 'var(--accent)' : 'var(--border)', 'stroke-width': act ? 3 : 1.2 }));
          g.push(s('text', { x: x + w / 2, y: y + (hh > 50 ? 25 : 20), 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--text)' }, t));
          if (k === 'root') g.push(s('text', { x: x + w / 2, y: y + 36, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, 'knows: who runs .com, .net'));
          if (k === 'tld') g.push(s('text', { x: x + w / 2, y: y + 36, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, 'knows: NS of each domain'));
          if (k === 'auth') g.push(s('text', { x: x + w / 2, y: y + 36, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, 'knows: the actual records'));
          if (k === 'browser' || k === 'os' || k === 'resolver') g.push(s('text', { x: x + w / 2, y: y + 44, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, k === 'browser' ? 'cache cap ~60 s' : k === 'os' ? 'hosts file + cache' : 'shared cache for many users'));
        });
        cacheBox(g, 10, 112, 170, 'BROWSER CACHE', C.b); cacheBox(g, 200, 112, 180, 'OS CACHE', C.o); cacheBox(g, 400, 112, 300, 'RESOLVER CACHE (answers + delegations)', C.r);
        // links
        const L = (a, b, p) => { const A = NODES[a], B = NODES[b]; g.push(s('line', { x1: A[0] + A[2] + (p ? p[0] : 0), y1: A[1] + A[3] / 2 + (p ? p[1] : 0), x2: B[0], y2: B[1] + B[3] / 2, stroke: 'var(--border)', 'stroke-width': 1.5, 'stroke-dasharray': '3 3' })); };
        L('browser', 'os'); L('os', 'resolver'); L('resolver', 'root', [0, -8]); L('resolver', 'tld'); L('resolver', 'auth', [0, 8]);
        if (cur && cur.from !== cur.to) {
          const m = { auth: 'auth', tld: 'tld', root: 'root' }, F = NODES[cur.from === 'auth' ? 'auth' : cur.from], T = NODES[cur.to === 'auth' ? 'auth' : cur.to];
          const fwd = ['os', 'resolver'].includes(cur.from) && !['browser'].includes(cur.to) || cur.from === 'browser';
          let x1, y1, x2, y2;
          const right = F[0] < T[0];
          x1 = right ? F[0] + F[2] : F[0]; y1 = F[1] + F[3] / 2 + 6; x2 = right ? T[0] : T[0] + T[2]; y2 = T[1] + T[3] / 2 + 6;
          g.push(s('line', { x1, y1, x2, y2, stroke: 'var(--accent)', 'stroke-width': 3, 'marker-end': 'url(#dn-ar)' }));
          g.push(s('text', { x: x1 + (x2 - x1) * 0.8, y: y1 + (y2 - y1) * 0.8 - 8, 'text-anchor': 'end', 'font-size': 11, 'font-weight': 700, fill: 'var(--accent)' }, cur.label));
        }
        view.replaceChildren(...g);
        const done = plan && idx === plan.steps.length - 1;
        if (cur) { note.textContent = ''; note.append(h('b', {}, 'Step ' + (idx + 1) + ' of ' + plan.steps.length + ': '), cur.msg); }
        else note.textContent = 'No lookup running. Press Resolve for ' + qname() + ' ' + rtype + (cnameOn && rtype === 'A' ? ' (follows a CNAME into the CDN zone).' : '.');
        if (done) { lastAns = plan.ans.text; lastLat = plan.lat; }
        let latShown = plan ? plan.steps.slice(0, idx + 1).reduce((a, b) => a + (b.lat || 0), 0) : lastLat;
        stats[0].set(plan ? latShown + ' ms' : '-'); stats[1].set(done ? plan.from : plan ? '...' : '-'); stats[2].set('t = ' + fmt(clock)); stats[3].set(done ? (plan.ans.text.length > 20 ? plan.ans.text.slice(0, 19) + '..' : plan.ans.text) : '-');
        stale.textContent = staleInfo;
        bNext.disabled = !plan || idx >= plan.steps.length - 1; bAll.disabled = bNext.disabled;
      }
      render();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});
