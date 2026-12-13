/* TLS 1.2 vs 1.3 vs resumption vs 0-RTT vs QUIC: round trips, certificate validation, time to first byte. */
SDH.registerViz('tls-handshake', {
  title: 'TLS handshake: round trips and time to first byte',
  description: 'Compare TLS 1.2, TLS 1.3, resumption, 0-RTT and QUIC on top of TCP. Drag the RTT slider to see what each extra round trip costs, inject certificate problems and toggle mutual TLS.',
  learn: [
    'TCP costs 1 RTT, then TLS 1.2 costs 2 more before the first HTTP byte can be requested, so time to first byte is 4 RTT. TLS 1.3 needs only 1 RTT of handshake (3 RTT total); resumption and 0-RTT trim further.',
    'TLS 1.3 sends the key share in the very first message, so the server can finish the key exchange in its first reply. The shared secret itself is never transmitted (ephemeral Diffie-Hellman), which also gives forward secrecy.',
    '0-RTT early data lets a resuming client send its request with the first flight (TTFB 2 RTT) but the data can be replayed by an attacker, so it is only safe for idempotent requests.',
    'The server certificate chain (leaf, intermediate, root in the trust store) must verify: signature, validity dates, hostname match (SAN) and revocation status. Any failure aborts the handshake with an alert before any application data.',
    'Mutual TLS adds a client certificate and signature in the same flights: more messages and CPU but no extra round trip. QUIC merges transport and crypto setup, saving the separate TCP round trip.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, slider, button, select, toggle, stat, loop } = kit;
      if (!document.getElementById('tl-css')) {
        const st = document.createElement('style'); st.id = 'tl-css';
        st.textContent = `.tl-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.tl-svg text{font-family:var(--font)}.tl-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.tl-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:8px 0}.tl-box{border:1px solid var(--border);border-radius:8px;padding:10px;background:var(--node-fill);font-size:13px;min-width:0}.tl-box h4{margin:0 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}.tl-chk{display:flex;gap:6px;margin:3px 0;font-size:12px}.tl-chk.ok b{color:var(--good)}.tl-chk.no b{color:var(--bad)}.tl-chk.sk{color:var(--muted)}.tl-chain{display:flex;flex-direction:column;gap:4px;margin-bottom:8px}.tl-cert{border:1px solid var(--border);border-radius:6px;padding:4px 8px;font-size:12px}.tl-cert.bad{border-color:var(--bad);color:var(--bad)}.tl-note{margin:6px 0;padding:8px 12px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:4px;font-size:13px}@media (max-width:700px){.tl-grid{grid-template-columns:1fr}}`;
        document.head.appendChild(st);
      }
      const VERS = [['tls12', 'TLS 1.2 (full handshake)'], ['tls12r', 'TLS 1.2 session resumption'], ['tls13', 'TLS 1.3 (full handshake)'], ['tls13r', 'TLS 1.3 resumption (PSK)'], ['tls13z', 'TLS 1.3 0-RTT early data'], ['quic', 'QUIC + TLS 1.3 (HTTP/3)'], ['quicz', 'QUIC 0-RTT resumption']];
      let ver = 'tls13', RTT = 80, mtls = false, bad = 'none', rev = 1e9, acc = 0;
      const rm = kit.prefersReducedMotion();

      function build(v) {
        const m = [], P = (t, d, l, ph, extra) => m.push(Object.assign({ t, d, l, ph }, extra));
        const quic = v.startsWith('quic'), t12 = v.startsWith('tls12'), res = v.endsWith('r') && v !== 'tls12r' || v === 'tls12r' || v === 'quicz';
        let b = 0; // base time where TLS starts
        if (!quic) { P(0, 'c', 'SYN', 'tcp'); P(0.5, 's', 'SYN-ACK', 'tcp'); P(1, 'c', 'ACK', 'tcp'); b = 1; }
        const GET = 'HTTP GET /', RESP = 'HTTP response (first byte)';
        let segs;
        if (v === 'tls12') {
          P(b, 'c', 'ClientHello (versions, ciphers, random, key_share offered later)', 'tls');
          P(b + 0.5, 's', 'ServerHello, Certificate chain, ServerKeyExchange (ECDHE share + signature), ServerHelloDone' + (mtls ? ', CertificateRequest' : ''), 'tls', { cert: true });
          P(b + 1, 'c', (mtls ? 'Certificate, ' : '') + 'ClientKeyExchange (ECDHE share), ' + (mtls ? 'CertificateVerify, ' : '') + 'ChangeCipherSpec, Finished', 'tls');
          P(b + 1.5, 's', 'ChangeCipherSpec, Finished', 'tls');
          P(b + 2, 'c', GET, 'http'); P(b + 2.5, 's', RESP, 'http'); segs = [1, 2, 1];
        } else if (v === 'tls12r') {
          P(b, 'c', 'ClientHello + session ID / ticket', 'tls');
          P(b + 0.5, 's', 'ServerHello, ChangeCipherSpec, Finished (no certificate, no key exchange)', 'tls');
          P(b + 1, 'c', 'ChangeCipherSpec, Finished + ' + GET, 'http'); P(b + 1.5, 's', RESP, 'http'); segs = [1, 1, 1];
        } else if (v === 'tls13' || v === 'tls13r') {
          const r = v === 'tls13r';
          P(b, 'c', 'ClientHello + key_share (ECDHE)' + (r ? ' + PSK ticket' : ''), 'tls');
          P(b + 0.5, 's', 'ServerHello + key_share, then ENCRYPTED: EncryptedExtensions, ' + (r ? 'Finished' : (mtls ? 'CertificateRequest, ' : '') + 'Certificate chain, CertificateVerify, Finished'), 'tls', { cert: !r });
          P(b + 1, 'c', (mtls && !r ? 'Certificate, CertificateVerify, ' : '') + 'Finished + ' + GET, 'http'); P(b + 1.5, 's', RESP, 'http'); segs = [1, 1, 1];
        } else if (v === 'tls13z') {
          P(b, 'c', 'ClientHello + key_share + PSK + early_data: ' + GET + ' (0-RTT, replayable!)', 'http');
          P(b + 0.5, 's', 'ServerHello, EncryptedExtensions, Finished + ' + RESP, 'http'); segs = [1, 0, 1];
        } else if (v === 'quic') {
          P(0, 'c', 'QUIC Initial: ClientHello + key_share (transport + crypto in one)', 'tls');
          P(0.5, 's', 'Initial/Handshake: ServerHello, ' + (mtls ? 'CertificateRequest, ' : '') + 'Certificate chain, CertificateVerify, Finished', 'tls', { cert: true });
          P(1, 'c', (mtls ? 'Certificate, CertificateVerify, ' : '') + 'Finished + HTTP/3 GET', 'http'); P(1.5, 's', RESP, 'http'); segs = [0, 1, 1];
        } else {
          P(0, 'c', 'QUIC Initial + 0-RTT: HTTP/3 GET (replayable)', 'http'); P(0.5, 's', 'Handshake done + ' + RESP, 'http'); segs = [0, 0, 1];
        }
        const last = m[m.length - 1]; const ttfb = last.t + 0.5;
        return { m, segs, ttfb, tlsStart: b, quic, t12 };
      }
      const CHAIN = [['Leaf: www.example.com', 'SAN: www.example.com, example.com; signed by Intermediate'], ['Intermediate CA: Example Issuing CA 1', 'signed by Root'], ['Root CA: Example Root (in browser/OS trust store)', 'self-signed; trusted a priori']];
      function checks() {
        const out = [
          ['Signature chain: leaf signed by intermediate, intermediate by root', bad === 'untrusted' ? 'Chain ends in a root NOT in the trust store (or self-signed)' : null, 'untrusted_root: unknown_ca'],
          ['Root is in the client trust store', bad === 'untrusted' ? 'Unknown certificate authority' : null, 'unknown_ca'],
          ['Validity dates (notBefore <= now <= notAfter)', bad === 'expired' ? 'Certificate expired yesterday' : null, 'certificate_expired'],
          ['Hostname matches a SAN entry', bad === 'hostname' ? 'Requested www.example.com but certificate is for other.example.org' : null, 'bad_certificate (hostname mismatch)'],
          ['Not revoked (OCSP stapling / CRL)', bad === 'revoked' ? 'Certificate status: REVOKED' : null, 'certificate_revoked']
        ];
        return out;
      }
      const hint = h('p', { class: 'tl-hint' }, 'Pick a protocol variant and drag RTT. Compare the bars, then replay the messages, add mutual TLS or break the certificate.');
      const selV = select('Protocol', VERS, v => { ver = v; rev = 1e9; render(); }, ver);
      const sRTT = slider('RTT', { min: 10, max: 400, step: 10, value: RTT, fmt: v => v + ' ms', onInput: v => { RTT = v; render(); } });
      const tM = toggle('Mutual TLS (client certificate)', v => { mtls = v; render(); }, false);
      const selB = select('Server certificate', [['none', 'Valid'], ['expired', 'Expired'], ['hostname', 'Hostname mismatch'], ['untrusted', 'Untrusted root'], ['revoked', 'Revoked']], v => { bad = v; render(); }, bad);
      const bRe = button('Replay', () => { rev = rm ? 99 : 0; if (!rm) lp.start(); render(); }, { kind: 'primary' });
      const bStep = button('Step', () => { rev = Math.min(99, (rev > 1e8 ? 0 : rev) + 1); render(); });
      const bAll = button('Show all', () => { rev = 1e9; render(); });
      const bReset = button('Reset', () => { ver = 'tls13'; RTT = 80; mtls = false; bad = 'none'; rev = 1e9; sRTT.set(80); selV.querySelector('select').value = 'tls13'; selB.querySelector('select').value = 'none'; el.querySelector('.sdh-toggle input').checked = false; render(); });
      const bRand = button('Randomize RTT', () => { RTT = 10 + 10 * Math.floor(Math.random() * 40); sRTT.set(RTT); render(); });
      const view = svg(960, 400, { class: 'tl-svg', 'aria-label': 'TLS handshake message sequence' });
      const bars = svg(960, 250, { class: 'tl-svg', 'aria-label': 'Time to first byte comparison' });
      const stats = [stat('Time to first byte'), stat('Round trips'), stat('Before app data'), stat('vs TLS 1.2 full')];
      const chainBox = h('div', { class: 'tl-box' }), keyBox = h('div', { class: 'tl-box' });
      const note = h('div', { class: 'tl-note', 'aria-live': 'polite' });
      el.append(hint, h('div', { class: 'sdh-controls' }, selV, sRTT), h('div', { class: 'sdh-controls' }, tM, selB), h('div', { class: 'sdh-controls' }, bRe, bStep, bAll, bReset, bRand),
        view, h('div', { class: 'tl-stats' }, stats), note, h('div', { class: 'sdh-note' }, 'Time to first byte for every variant at this RTT (TCP + TLS + HTTP):'), bars, h('div', { class: 'tl-grid' }, chainBox, keyBox));
      const failIdx = () => checks().findIndex(c => c[1]);
      const ms = r => Math.round(r * RTT) + ' ms';
      function render() {
        const B = build(ver), ck = checks(), fi = failIdx(), usesCert = B.m.some(x => x.cert);
        let msgs = B.m.slice(), aborted = false;
        if (fi >= 0 && usesCert) { const ci = msgs.findIndex(x => x.cert); msgs = msgs.slice(0, ci + 1); msgs.push({ t: msgs[ci].t + 0.5, d: 'c', l: 'ALERT: ' + ck[fi][2] + ' - handshake aborted', ph: 'bad' }); aborted = true; }
        const g = [s('defs', {}, ['tcp', 'tls', 'http', 'bad'].map(k => s('marker', { id: 'tl-ar-' + k, markerWidth: 8, markerHeight: 8, refX: 7, refY: 4, orient: 'auto' }, s('path', { d: 'M0,0 L8,4 L0,8 z', fill: { tcp: 'var(--accent-2)', tls: 'var(--accent)', http: 'var(--good)', bad: 'var(--bad)' }[k] }))))];
        const XC = 250, XS = 710, RH = 58, H = 40 + msgs.length * RH + 10; view.setAttribute('viewBox', `0 0 960 ${H}`);
        g.push(s('text', { x: XC, y: 16, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: 'var(--text)' }, 'Client'), s('text', { x: XS, y: 16, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: 'var(--text)' }, 'Server'));
        g.push(s('line', { x1: XC, x2: XC, y1: 24, y2: H - 6, stroke: 'var(--border)', 'stroke-width': 2 }), s('line', { x1: XS, x2: XS, y1: 24, y2: H - 6, stroke: 'var(--border)', 'stroke-width': 2 }));
        msgs.forEach((m, i) => {
          if (i > rev) return; const y0 = 34 + i * RH, y1 = y0 + 52, ya = y0 + 34, c2s = m.d === 'c', col = { tcp: 'var(--accent-2)', tls: 'var(--accent)', http: 'var(--good)', bad: 'var(--bad)' }[m.ph];
          g.push(s('text', { x: 8, y: y0 + 40, 'font-size': 11, 'font-family': 'var(--mono)', fill: 'var(--muted)' }, m.t.toFixed(1) + ' RTT'), s('text', { x: 8, y: y0 + 52, 'font-size': 10, fill: 'var(--muted)' }, ms(m.t)));
          g.push(s('line', { x1: c2s ? XC + 3 : XS - 3, y1: ya, x2: c2s ? XS - 6 : XC + 6, y2: y1, stroke: col, 'stroke-width': 2.2, 'marker-end': `url(#tl-ar-${m.ph})` }));
          const words = m.l, maxc = 78; const lines = []; let cur = ''; words.split(' ').forEach(w => { if ((cur + ' ' + w).length > maxc) { lines.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; }); if (cur) lines.push(cur);
          lines.slice(0, 3).forEach((ln, k) => g.push(s('text', { x: (XC + XS) / 2, y: ya - 5 - (Math.min(lines.length, 3) - 1 - k) * 11 - (c2s ? 0 : 0), 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 600, fill: col }, ln)));
        });
        view.replaceChildren(...g);
        // stats
        const base = build('tls12').ttfb;
        const tt = aborted ? null : B.ttfb;
        stats[0].set(aborted ? 'never (aborted)' : ms(tt)); stats[1].set(aborted ? '-' : tt + ' RTT'); stats[2].set(aborted ? '-' : ms(B.m.findIndex(x => x.ph === 'http') >= 0 ? B.m.find(x => x.ph === 'http').t : 0));
        stats[3].set(aborted ? '-' : tt === base ? 'baseline' : ms(base - tt) + ' faster');
        const phaseTxt = { tls12: 'TLS 1.2: ClientHello; server flight with certificate and ECDHE share; client key exchange + Finished; server Finished. Two full round trips before the client may send the request.', tls12r: 'Resumption skips certificates and key exchange: the abbreviated handshake costs 1 RTT.', tls13: 'TLS 1.3: the key share rides in the ClientHello, so the server answers with everything (including encrypted certificate and Finished) in one flight. The client sends its request with its own Finished: 1 RTT of handshake.', tls13r: 'PSK resumption in 1.3 is still 1 RTT but skips the certificate chain and signature (smaller, cheaper).', tls13z: '0-RTT: the request travels with the ClientHello using keys from the previous session. Fastest, but an attacker can replay the early data, so only idempotent requests are safe.', quic: 'QUIC runs over UDP and integrates TLS 1.3 in its handshake, so there is no separate TCP round trip: 1 RTT to first request.', quicz: 'QUIC with a resumed session can send the request in the very first packet.' };
        note.textContent = aborted ? 'Handshake aborted: the client rejected the certificate and sent the ' + ck[fi][2] + ' alert. No application data is ever sent, which is the point of certificate validation.' : phaseTxt[ver] + (mtls && B.m.some(x => x.cert) ? ' With mTLS the server also sends CertificateRequest and the client adds Certificate + CertificateVerify to its flight: more bytes and CPU, same round trips.' : '');
        // bars
        const bg = [], X0 = 230, W = 540;
        const maxR = 4.2; VERS.forEach(([k, name], i) => {
          const b = build(k), y = 20 + i * 32, sc = W / maxR, segs = b.segs, cols = ['var(--accent-2)', 'var(--accent)', 'var(--good)'];
          let x = X0; segs.forEach((r, j) => { if (r > 0) { bg.push(s('rect', { x, y, width: r * sc, height: 22, rx: 3, fill: cols[j], opacity: k === ver ? 1 : 0.55 })); if (r * sc > 40) bg.push(s('text', { x: x + 5, y: y + 15, 'font-size': 10, fill: 'var(--bg)', 'font-weight': 700 }, ['TCP', 'TLS', 'HTTP'][j] + ' ' + r)); x += r * sc; } });
          bg.push(s('text', { x: X0 - 8, y: y + 15, 'text-anchor': 'end', 'font-size': 11, 'font-weight': k === ver ? 700 : 400, fill: 'var(--text)' }, name.replace(' (full handshake)', '').replace(' (HTTP/3)', '')));
          bg.push(s('text', { x: x + 6, y: y + 15, 'font-size': 11, fill: 'var(--text)', 'font-family': 'var(--mono)' }, ms(b.ttfb) + ' (' + b.ttfb + ' RTT)'));
        });
        bars.replaceChildren(...bg);
        // chain
        chainBox.replaceChildren(h('h4', {}, 'Certificate chain validation (client side)'), h('div', { class: 'tl-chain' }, CHAIN.map((c, i) => h('div', { class: 'tl-cert' + ((fi === 2 && i === 0 && bad === 'expired') || (bad === 'hostname' && i === 0) || (bad === 'untrusted' && i === 2) || (bad === 'revoked' && i === 0) ? ' bad' : '') }, h('b', {}, c[0]), h('div', { style: { color: 'var(--muted)', fontSize: '11px' } }, c[1])))),
          ...ck.slice(1).map((c, i) => { const failed = !!c[1], skipped = fi >= 0 && !failed && ck.slice(1).findIndex(x => x[1]) < i; return h('div', { class: 'tl-chk ' + (failed ? 'no' : skipped ? 'sk' : 'ok') }, h('b', {}, failed ? 'FAIL' : skipped ? 'skip' : 'OK'), h('span', {}, c[0] + (failed ? ' - ' + c[1] : ''))); }));
        keyBox.replaceChildren(h('h4', {}, 'Key exchange (conceptual)'), h('div', {}, 'Client picks secret a and sends A = g^a. Server picks secret b and sends B = g^b (signed with its certificate key so nobody can swap it). Both compute g^(ab). That shared secret derives the session keys and is never sent on the wire.'), h('div', { style: { marginTop: '6px', color: 'var(--muted)' } }, 'Ephemeral keys mean a later server key leak cannot decrypt recorded traffic (forward secrecy). TLS 1.2 allowed static RSA key exchange without that property; TLS 1.3 removed it. Authentication comes from the certificate signature, confidentiality from the derived keys.'));
      }
      const lp = loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; if (acc > 700) { acc = 0; rev++; if (rev > 20) { rev = 1e9; lp.stop(); } render(); } });
      render();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});
