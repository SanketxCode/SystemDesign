/* render/diagram.js: declarative graph -> inline SVG with a layered (Sugiyama-lite) auto-layout.
   Pipeline: merge edges -> break cycles (DFS) -> longest-path layering -> dummy nodes for long edges -> barycenter ordering
   (group aware) -> secondary-axis placement (weighted isotonic regression, keeps order + minimum gaps) -> port spreading ->
   smooth Bezier routing -> label placement with collision avoidance -> group boxes. Pure JS, no deps. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h, s } = SDH.kit, ui = SDH.ui, util = SDH.util;
  const R = SDH.render = SDH.render || { blocks: {} };
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const F_LABEL = '600 13px ' + FONT, F_SUB = '400 11px ' + FONT, F_EDGE = '500 11px ' + FONT, F_GROUP = '600 11px ' + FONT;

  /* ---------- text measuring / wrapping ---------- */
  let cv = null; const cache = new Map();
  function tw(text, font) {
    const k = font + '|' + text; let v = cache.get(k); if (v != null) return v;
    try { cv = cv || document.createElement('canvas').getContext('2d'); cv.font = font; v = cv.measureText(text).width * 1.04; } catch (e) { v = text.length * (parseInt(font.match(/(\d+)px/)[1], 10) * 0.56); }
    cache.set(k, v); return v;
  }
  function ellipsize(text, maxW, font) { if (tw(text, font) <= maxW) return text; let t = text; while (t.length > 1 && tw(t + '…', font) > maxW) t = t.slice(0, -1); return t.trimEnd() + '…'; }
  function wrap(text, maxW, font, maxLines) {
    const words = String(text).split(/\s+/).filter(Boolean), lines = []; let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (tw(t, font) <= maxW || !cur) { cur = t; if (tw(cur, font) > maxW && !cur.includes(' ')) { /* single long word */ } } else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) { const rest = lines.slice(maxLines - 1).join(' '); lines.length = maxLines - 1; lines.push(rest); }
    return lines.map((l, i) => (i === lines.length - 1 || tw(l, font) > maxW) ? ellipsize(l, maxW, font) : l);
  }

  /* ---------- icon glyphs (24x24 stroke paths) ---------- */
  const GLYPH = {
    client: 'M4 5h16v11H4zM9 20h6M12 16v4',
    user: 'M12 4.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM5 20c0-4 3-6 7-6s7 2 7 6',
    service: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
    gateway: 'M3 12h11M10 8l4 4-4 4M19 4v16',
    lb: 'M3 12h5M8 12c4 0 4-6 8-6h5M8 12c4 0 4 6 8 6h5M18 3l3 3-3 3M18 15l3 3-3 3',
    cdn: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
    cache: 'M13 3L5 13h6l-1 8 8-10h-6z',
    db: 'M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3',
    queue: 'M3 8h5v8H3zM9.5 8h5v8h-5zM16 8h5v8h-5z',
    stream: 'M3 8c3-3 6 3 9 0s6-3 9 0M3 16c3-3 6 3 9 0s6-3 9 0',
    worker: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
    storage: 'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
    search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5',
    dns: 'M12 3v18M5 6h11l3 3-3 3H5zM19 15H8l-3 3 3 3h11',
    external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
    cron: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2',
    generic: 'M5 5h14v14H5z',
  };
  const KINDS = new Set(Object.keys(GLYPH));

  /* ---------- layout ---------- */
  function layout(spec, dir) {
    const TB = dir !== 'LR';
    const nodes = [], N = {};
    (spec.nodes || []).forEach((n, i) => { if (!n || n.id == null || N[n.id]) return; const o = { id: String(n.id), label: String(n.label != null ? n.label : n.id), sub: n.sub ? String(n.sub) : '', kind: KINDS.has(n.kind) ? n.kind : 'generic', idx: i, groups: [] }; N[o.id] = o; nodes.push(o); });
    if (!nodes.length) return null;
    // node sizes
    let maxText = 0;
    nodes.forEach(n => { n.lines = wrap(n.label, 150, F_LABEL, 2); n.subLine = n.sub ? ellipsize(n.sub, 150, F_SUB) : ''; n.tw = Math.max(...n.lines.map(l => tw(l, F_LABEL)), n.subLine ? tw(n.subLine, F_SUB) : 0); maxText = Math.max(maxText, n.tw); });
    const NW = util.clamp(Math.ceil(maxText) + 58, 132, 214);
    nodes.forEach(n => { n.w = NW; n.h = Math.max(50, 22 + n.lines.length * 16 + (n.subLine ? 15 : 0)); n.P = TB ? n.h : n.w; n.S = TB ? n.w : n.h; });

    // groups
    const groups = (spec.groups || []).map((gr, i) => ({ label: String(gr.label || ''), members: (gr.nodes || []).filter(id => N[id]), i })).filter(gr => gr.members.length);
    groups.forEach(gr => gr.members.forEach(id => N[id].groups.push(gr.i)));
    groups.forEach(gr => { gr.set = new Set(gr.members); });
    groups.forEach(gr => { gr.sub = groups.filter(o => o !== gr && o.members.length <= gr.members.length && o.members.every(m => gr.set.has(m)) && !(o.members.length === gr.members.length && o.i > gr.i)); });
    const depthOf = gr => 1 + Math.max(0, ...gr.sub.map(depthOf));
    groups.forEach(gr => { gr.pad = 12 + 9 * (depthOf(gr) - 1); });
    const maxPad = groups.length ? Math.max(...groups.map(x => x.pad)) : 0;

    // edges: merge pairs, drop duplicates, separate self loops
    const emap = new Map(), edges = [], loops = [];
    (spec.edges || []).forEach(e => {
      if (!e || !N[e.from] || !N[e.to]) return;
      if (e.from === e.to) { loops.push({ from: e.from, to: e.to, label: e.label ? String(e.label) : '', dashed: !!e.dashed }); return; }
      const k = e.from + '\u0000' + e.to, rk = e.to + '\u0000' + e.from, label = e.label ? String(e.label) : '';
      if (emap.has(rk)) { const o = emap.get(rk); o.bidir = true; if (label && label !== o.label) o.label = o.label ? o.label + ' / ' + label : label; o.dashed = o.dashed && !!e.dashed; return; }
      if (emap.has(k)) { const o = emap.get(k); if (label && !o.label) o.label = label; return; }
      const o = { from: e.from, to: e.to, label, dashed: !!e.dashed, bidir: !!e.bidir }; emap.set(k, o); edges.push(o);
    });

    // cycle breaking
    const out = {}, indeg = {}; nodes.forEach(n => { out[n.id] = []; indeg[n.id] = 0; });
    edges.forEach(e => { out[e.from].push(e); indeg[e.to]++; });
    const st = {}; const dfs = u => { st[u] = 1; out[u].forEach(e => { if (st[e.to] === 1) e.reversed = true; else if (!st[e.to]) dfs(e.to); }); st[u] = 2; };
    nodes.filter(n => !indeg[n.id]).forEach(n => { if (!st[n.id]) dfs(n.id); }); nodes.forEach(n => { if (!st[n.id]) dfs(n.id); });
    edges.forEach(e => { e.a = e.reversed ? e.to : e.from; e.b = e.reversed ? e.from : e.to; });

    // longest-path layering (Kahn)
    const dout = {}, din = {}; nodes.forEach(n => { dout[n.id] = []; din[n.id] = 0; n.layer = 0; });
    edges.forEach(e => { dout[e.a].push(e); din[e.b]++; });
    const q = nodes.filter(n => !din[n.id]), topo = [], d2 = Object.assign({}, din);
    while (q.length) { const u = q.shift(); topo.push(u); dout[u.id].forEach(e => { N[e.b].layer = Math.max(N[e.b].layer, u.layer + 1); if (!--d2[e.b]) q.push(N[e.b]); }); }
    for (let i = topo.length - 1; i >= 0; i--) { const u = topo[i]; if (!din[u.id] && dout[u.id].length) u.layer = Math.min(...dout[u.id].map(e => N[e.b].layer)) - 1; }   // pull sources next to their targets
    const minL = Math.min(...nodes.map(n => n.layer)); nodes.forEach(n => { n.layer -= minL; });

    // dummy nodes
    const layers = []; const all = nodes.slice(); let dc = 0;
    edges.forEach(e => {
      const A = N[e.a], Bn = N[e.b]; e.chain = [A];
      const common = A.groups.filter(x => Bn.groups.includes(x));
      for (let l = A.layer + 1; l < Bn.layer; l++) { const d = { id: '~' + (dc++), dummy: true, layer: l, P: 2, S: 26, groups: common, idx: 1e6 + dc }; all.push(d); e.chain.push(d); }
      e.chain.push(Bn);
    });
    all.forEach(n => { (layers[n.layer] = layers[n.layer] || []).push(n); n.up = []; n.down = []; });
    layers.forEach(l => l.sort((a, b) => a.idx - b.idx));
    const segs = layers.map(() => []);
    edges.forEach(e => { for (let i = 0; i + 1 < e.chain.length; i++) { const u = e.chain[i], v = e.chain[i + 1]; u.down.push(v); v.up.push(u); segs[u.layer].push([u, v]); } });

    // ordering
    const setPos = () => layers.forEach(l => l.forEach((n, i) => { n.pos = i; }));
    const cluster = layer => {
      if (!groups.length || layer.length < 3) return;
      const key = new Map(); layer.forEach((n, i) => { const gi = n.groups.length ? n.groups[n.groups.length - 1] : -1; n._gk = gi; });
      const sums = {}; layer.forEach((n, i) => { if (n._gk >= 0) { const a = sums[n._gk] || (sums[n._gk] = [0, 0]); a[0] += i; a[1]++; } });
      const arr = layer.map((n, i) => ({ n, k: n._gk >= 0 ? sums[n._gk][0] / sums[n._gk][1] : i, m: n._gk >= 0 ? 0 : 1, i }));
      arr.sort((x, y) => x.k - y.k || x.m - y.m || (x.n._gk - y.n._gk) || x.i - y.i); arr.forEach((x, i) => { layer[i] = x.n; });
    };
    const crossings = () => { let c = 0; for (let i = 0; i < segs.length; i++) { const S = segs[i]; for (let a = 0; a < S.length; a++) for (let b = a + 1; b < S.length; b++) { const x = S[a], y = S[b]; if ((x[0].pos - y[0].pos) * (x[1].pos - y[1].pos) < 0) c++; } } return c; };
    layers.forEach(cluster); setPos();
    let best = layers.map(l => l.slice()), bestC = crossings();
    for (let it = 0; it < 14 && bestC > 0; it++) {
      const down = it % 2 === 0;
      const order = down ? layers.map((_, i) => i).slice(1) : layers.map((_, i) => i).slice(0, -1).reverse();
      order.forEach(li => {
        const L = layers[li]; L.forEach((n, i) => { const nb = down ? n.up : n.down; n.bc = nb.length ? nb.reduce((a, x) => a + x.pos, 0) / nb.length : i; });
        const idx = new Map(L.map((n, i) => [n, i])); L.sort((a, b) => a.bc - b.bc || idx.get(a) - idx.get(b)); cluster(L); L.forEach((n, i) => { n.pos = i; });
      });
      setPos(); const c = crossings(); if (c < bestC) { bestC = c; best = layers.map(l => l.slice()); }
    }
    best.forEach((l, i) => { layers[i] = l; }); setPos();

    // secondary placement
    const GAP = TB ? 30 : 24, DGAP = 16, gset = n => n.groups.join(',');
    const gapFn = (a, b) => { if (!b) return 0; let gp = (a.dummy || b.dummy) ? DGAP : GAP; if (groups.length && gset(a) !== gset(b)) { const sd = a.groups.filter(x => !b.groups.includes(x)).concat(b.groups.filter(x => !a.groups.includes(x))); gp += sd.length ? 2 * Math.max(...sd.map(x => groups[x].pad)) * 0.7 + 10 : 0; } return gp; };
    layers.forEach(L => { const tot = L.reduce((a, n, i) => a + n.S + gapFn(n, L[i + 1]), 0); let x = -tot / 2; L.forEach((n, i) => { n.c = x + n.S / 2; x += n.S + gapFn(n, L[i + 1]); }); });
    function spread(L, useUp) {
      const n = L.length, off = []; let acc = 0; L.forEach((v, i) => { off[i] = acc; acc += v.S + gapFn(v, L[i + 1]); });
      const blocks = [];
      L.forEach((v, i) => {
        const nb = useUp ? v.up : v.down; let target, w;
        if (nb.length) { target = nb.reduce((a, x) => a + x.c, 0) / nb.length; w = 1 + (v.dummy ? 1 : 0); } else { target = v.c; w = 0.05; }
        blocks.push({ sum: (target - v.S / 2 - off[i]) * w, w, cnt: 1, start: i });
        while (blocks.length > 1) { const b = blocks[blocks.length - 1], a = blocks[blocks.length - 2]; if (a.sum / a.w > b.sum / b.w) { a.sum += b.sum; a.w += b.w; a.cnt += b.cnt; blocks.pop(); } else break; }
      });
      blocks.forEach(b => { const y = b.sum / b.w; for (let i = b.start; i < b.start + b.cnt; i++) L[i].c = y + off[i] + L[i].S / 2; });
    }
    for (let it = 0; it < 10; it++) { for (let i = 1; i < layers.length; i++) spread(layers[i], true); for (let i = layers.length - 2; i >= 0; i--) spread(layers[i], false); }
    for (let i = 1; i < layers.length; i++) spread(layers[i], true);
    let minS = Infinity; all.forEach(n => { minS = Math.min(minS, n.c - n.S / 2); });

    // primary placement
    const lblW = e => tw(e.label, F_EDGE) + 16;
    const gaps = layers.map((_, i) => {
      if (i === layers.length - 1) return 0;
      const ls = edges.filter(e => e.label && e.chain.some((c, k) => k + 1 < e.chain.length && c.layer === i));
      const base = TB ? 54 : 78; let extra = 0;
      if (ls.length) extra = TB ? 20 : Math.min(130, Math.max(...ls.map(lblW)) - 20);
      return base + Math.max(0, extra) + (groups.length ? maxPad * 1.2 : 0);
    });
    let pp = 0; layers.forEach((L, i) => { const ext = Math.max(...L.map(n => n.P)); L.forEach(n => { n.p = pp + ext / 2; }); pp += ext + gaps[i]; });

    // coordinates
    all.forEach(n => { n.cx = TB ? n.c - minS : n.p; n.cy = TB ? n.p : n.c - minS; });
    const pt = (p, sc) => TB ? { x: sc - minS, y: p } : { x: p, y: sc - minS };

    // ports
    const outE = new Map(), inE = new Map();
    edges.forEach(e => { const c = e.chain; (outE.get(c[0]) || outE.set(c[0], []).get(c[0])).push(e); const l = c[c.length - 1]; (inE.get(l) || inE.set(l, []).get(l)).push(e); });
    const spreadPorts = (map, which) => map.forEach((list, node) => {
      list.sort((x, y) => { const px = which === 'out' ? x.chain[1] : x.chain[x.chain.length - 2], py = which === 'out' ? y.chain[1] : y.chain[y.chain.length - 2]; return px.c - py.c; });
      const n = list.length, step = Math.min(20, (node.S * 0.7) / Math.max(1, n)); list.forEach((e, i) => { e[which + 'Off'] = (i - (n - 1) / 2) * step; });
    });
    spreadPorts(outE, 'out'); spreadPorts(inE, 'in');

    // routing
    edges.forEach(e => {
      const c = e.chain, P = [];
      const A = c[0], Z = c[c.length - 1];
      P.push({ p: A.p + A.P / 2, s: A.c + (e.outOff || 0) });
      for (let i = 1; i < c.length - 1; i++) P.push({ p: c[i].p, s: c[i].c });
      P.push({ p: Z.p - Z.P / 2, s: Z.c + (e.inOff || 0) });
      e.P = P; const xy = P.map(q => pt(q.p, q.s));
      let d = `M${xy[0].x.toFixed(1)},${xy[0].y.toFixed(1)}`; e.samples = [xy[0]];
      for (let i = 0; i + 1 < P.length; i++) {
        const a = P[i], b = P[i + 1], mp = (a.p + b.p) / 2;
        const c1 = pt(mp, a.s), c2 = pt(mp, b.s), p0 = xy[i], p3 = xy[i + 1];
        d += ` C${c1.x.toFixed(1)},${c1.y.toFixed(1)} ${c2.x.toFixed(1)},${c2.y.toFixed(1)} ${p3.x.toFixed(1)},${p3.y.toFixed(1)}`;
        for (let k = 1; k <= 14; k++) { const t = k / 14, u = 1 - t; e.samples.push({ x: u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p3.x, y: u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p3.y }); }
      }
      e.d = d; e.startArrow = e.bidir || !!e.reversed; e.endArrow = e.bidir || !e.reversed;
      if (e.reversed && !e.bidir) { /* arrow at chain start */ }
    });

    // node rects
    const rects = nodes.map(n => ({ n, x: n.cx - n.w / 2, y: n.cy - n.h / 2, w: n.w, h: n.h }));

    // group boxes (largest first)
    const gboxes = groups.map(gr => {
      const rs = gr.members.map(id => rects.find(r => r.n.id === id)); const x1 = Math.min(...rs.map(r => r.x)), y1 = Math.min(...rs.map(r => r.y)), x2 = Math.max(...rs.map(r => r.x + r.w)), y2 = Math.max(...rs.map(r => r.y + r.h));
      return { label: gr.label, x: x1 - gr.pad, y: y1 - gr.pad - 18, w: x2 - x1 + 2 * gr.pad, h: y2 - y1 + 2 * gr.pad + 18, i: gr.i, area: (x2 - x1) * (y2 - y1) };
    }).sort((a, b) => b.area - a.area);

    // self loops
    loops.forEach(l => { const r = rects.find(r => r.n.id === l.from); const x = r.x + r.w, y = r.y + r.h * 0.3; l.d = `M${x},${y} C${x + 34},${y - 6} ${x + 34},${y + r.h * 0.4 + 6} ${x},${y + r.h * 0.4}`; l.samples = [{ x: x + 26, y: y + r.h * 0.2 }]; l.self = true; });

    // labels with collision avoidance
    const placed = [], obstacles = rects.map(r => ({ x: r.x - 3, y: r.y - 3, w: r.w + 6, h: r.h + 6 }));
    gboxes.forEach(gb => obstacles.push({ x: gb.x, y: gb.y, w: Math.min(gb.w, tw(gb.label, F_GROUP) + 26), h: 22 }));
    const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    const place = e => {
      if (!e.label) return; const w = Math.min(tw(e.label, F_EDGE) + 14, 170), hh = 18, text = ellipsize(e.label, 156, F_EDGE);
      const S = e.samples; let tot = 0; const cum = [0]; for (let i = 1; i < S.length; i++) { tot += Math.hypot(S[i].x - S[i - 1].x, S[i].y - S[i - 1].y); cum.push(tot); }
      const at = f => { if (S.length < 2) return S[0]; const target = tot * f; let i = 1; while (i < cum.length - 1 && cum[i] < target) i++; const t = (target - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]); return { x: S[i - 1].x + (S[i].x - S[i - 1].x) * t, y: S[i - 1].y + (S[i].y - S[i - 1].y) * t }; };
      let chosen = null;
      for (const f of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82, 0.1, 0.9]) {
        const p = at(f), r = { x: p.x - w / 2, y: p.y - hh / 2, w, h: hh };
        if (!obstacles.some(o => hit(r, o)) && !placed.some(o => hit({ x: r.x - 3, y: r.y - 2, w: r.w + 6, h: r.h + 4 }, o))) { chosen = { p, r }; break; }
      }
      if (!chosen) { const p = at(0.5); chosen = { p, r: { x: p.x - w / 2, y: p.y - hh / 2, w, h: hh } }; }
      placed.push(chosen.r); e.lp = chosen.r; e.ltext = text;
    };
    edges.slice().sort((a, b) => a.chain.length - b.chain.length).forEach(place); loops.forEach(place);

    // bounds
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity; const ext = (x, y) => { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); };
    rects.forEach(r => { ext(r.x, r.y); ext(r.x + r.w, r.y + r.h); }); gboxes.forEach(b => { ext(b.x, b.y); ext(b.x + b.w, b.y + b.h); });
    edges.concat(loops).forEach(e => { e.samples.forEach(p => ext(p.x, p.y)); if (e.lp) { ext(e.lp.x, e.lp.y); ext(e.lp.x + e.lp.w, e.lp.y + e.lp.h); } });
    const M = 14; return { rects, edges, loops, gboxes, x: x1 - M, y: y1 - M, w: x2 - x1 + 2 * M, h: y2 - y1 + 2 * M, nodeW: NW, dir: TB ? 'TB' : 'LR' };
  }

  /* ---------- drawing ---------- */
  let uid = 0;
  function draw(L, id) {
    const mA = id + 'a', mH = id + 'h';
    const marker = (mid, cls) => s('marker', { id: mid, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 9, markerHeight: 9, orient: 'auto-start-reverse', markerUnits: 'userSpaceOnUse' }, s('path', { d: 'M0,1 L10,5 L0,9 L2.6,5 Z', class: cls }));
    const svg = s('svg', { class: 'dg-svg', viewBox: `${L.x.toFixed(1)} ${L.y.toFixed(1)} ${L.w.toFixed(1)} ${L.h.toFixed(1)}`, width: Math.round(L.w), height: Math.round(L.h), xmlns: 'http://www.w3.org/2000/svg', focusable: 'false' },
      s('defs', {}, marker(mA, 'dg-arrow'), marker(mH, 'dg-arrow hl')));
    L.gboxes.forEach(b => svg.append(s('g', { class: 'dg-group' }, s('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx: 14 }), s('text', { x: b.x + 12, y: b.y + 15 }, ellipsize(b.label, b.w - 24, F_GROUP)))));
    const eg = s('g', { class: 'dg-edges' }), lg = s('g', { class: 'dg-labels' }), ng = s('g', { class: 'dg-nodes' });
    const edgeEls = [];
    L.edges.concat(L.loops).forEach(e => {
      const p = s('path', { d: e.d, class: 'dg-edge' + (e.dashed ? ' dashed' : ''), fill: 'none', 'marker-end': (e.self || e.endArrow) ? `url(#${mA})` : null, 'marker-start': (!e.self && e.startArrow) ? `url(#${mA})` : null });
      eg.append(p); const rec = { e, p, lab: null }; edgeEls.push(rec);
      if (e.lp) { const gl = s('g', { class: 'dg-lab' }, s('rect', { x: e.lp.x, y: e.lp.y, width: e.lp.w, height: e.lp.h, rx: 9 }), s('text', { x: e.lp.x + e.lp.w / 2, y: e.lp.y + e.lp.h / 2, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, e.ltext)); lg.append(gl); rec.lab = gl; }
    });
    const nodeEls = {};
    L.rects.forEach(r => {
      const n = r.n, hasIcon = true, tx = r.x + 46, cyN = r.y + r.h / 2;
      const grp = s('g', { class: 'dg-node k-' + n.kind, 'data-id': n.id });
      grp.append(s('rect', { x: r.x, y: r.y, width: r.w, height: r.h, rx: 11, class: 'dg-box' }));
      grp.append(s('circle', { cx: r.x + 23, cy: cyN, r: 15, class: 'dg-ico-bg' }));
      grp.append(s('path', { d: GLYPH[n.kind], class: 'dg-glyph', transform: `translate(${r.x + 23 - 9},${cyN - 9}) scale(0.75)` }));
      const total = n.lines.length * 16 + (n.subLine ? 15 : 0); let y = cyN - total / 2 + 12;
      n.lines.forEach(l => { grp.append(s('text', { x: tx, y, class: 'dg-label' }, l)); y += 16; });
      if (n.subLine) grp.append(s('text', { x: tx, y: y - 1, class: 'dg-sub' }, n.subLine));
      grp.append(s('title', {}, n.label + (n.sub ? ' - ' + n.sub : '')));
      ng.append(grp); nodeEls[n.id] = grp;
    });
    svg.append(eg, lg, ng);
    // hover / tap highlight of a node's connections
    const clear = () => { svg.classList.remove('dim'); svg.querySelectorAll('.hl').forEach(el => { if (el.tagName === 'path' && el.classList.contains('dg-edge')) { const f = el.__m; if (f) { f.me ? el.setAttribute('marker-end', f.me) : el.removeAttribute('marker-end'); f.ms ? el.setAttribute('marker-start', f.ms) : el.removeAttribute('marker-start'); } } el.classList.remove('hl'); }); };
    const light = id0 => {
      clear(); svg.classList.add('dim'); nodeEls[id0].classList.add('hl');
      edgeEls.forEach(({ e, p, lab }) => { const ends = e.self ? [e.from] : [e.a, e.b]; if (ends.includes(id0)) { p.__m = { me: p.getAttribute('marker-end'), ms: p.getAttribute('marker-start') }; p.classList.add('hl'); if (p.__m.me) p.setAttribute('marker-end', `url(#${mH})`); if (p.__m.ms) p.setAttribute('marker-start', `url(#${mH})`); if (lab) lab.classList.add('hl'); ends.forEach(o => nodeEls[o] && nodeEls[o].classList.add('hl')); } });
    };
    Object.keys(nodeEls).forEach(k => { const el = nodeEls[k]; el.addEventListener('mouseenter', () => light(k)); el.addEventListener('mouseleave', clear); el.addEventListener('click', ev => { ev.stopPropagation(); el.classList.contains('hl') && svg.classList.contains('dim') && el.dataset.on ? (el.dataset.on = '', clear()) : (light(k), el.dataset.on = '1'); }); });
    svg.addEventListener('click', () => clear());
    return svg;
  }

  function describe(spec) {
    const lab = {}; (spec.nodes || []).forEach(n => { lab[n.id] = n.label; });
    return (spec.edges || []).map(e => `${lab[e.from] || e.from} ${e.bidir ? 'and' : 'to'} ${lab[e.to] || e.to}${e.label ? ' (' + e.label + ')' : ''}`).join('; ');
  }

  function build(spec, opts) {
    opts = opts || {};
    const dirWanted = spec.dir === 'TB' ? 'TB' : 'LR', cache2 = {};
    const get = d => cache2[d] || (cache2[d] = layout(spec, d));
    const wrap = h('div', { class: 'dg-scroll' });
    let current = null;
    const choose = () => {
      const base = get(dirWanted); if (!base) return null;
      if (dirWanted !== 'LR') return base;
      const avail = util.clamp((opts.avail || (wrap.clientWidth || g.innerWidth - 40)), 280, 980);
      if (avail >= base.w * 0.62) return base;
      const alt = get('TB'); return alt && Math.min(1, avail / alt.w) > Math.min(1, avail / base.w) * 1.2 ? alt : base;
    };
    const render = () => {
      const L = choose(); if (!L || L === current) return; current = L; wrap.textContent = '';
      const svg = draw(L, 'dg' + (++uid) + '-');
      svg.style.width = '100%'; svg.style.maxWidth = Math.round(L.w * (opts.zoom || 1)) + 'px'; svg.style.minWidth = Math.min(Math.round(L.w), Math.max(Math.round(L.w * 0.6), 340)) + 'px'; svg.style.height = 'auto';
      wrap.append(svg);
    };
    render();
    if (g.ResizeObserver) { let t; const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => { if (!wrap.isConnected) { ro.disconnect(); return; } render(); }, 120); }); ro.observe(wrap); }
    return wrap;
  }

  R.diagram = function (b) {
    const nodes = b.nodes || [];
    if (!nodes.length) return h('div', { class: 'block unsupported' }, 'Empty diagram');
    const cap = b.caption ? SDH.plain(b.caption) : 'Architecture diagram';
    const fig = h('figure', { class: 'block wide diagram', role: 'group', 'aria-label': cap });
    const inner = build(b);
    const exp = h('button', { type: 'button', class: 'dg-expand', 'aria-label': 'Open diagram larger', title: 'Open larger', onClick: () => ui.modal({ title: cap, wide: true, body: h('div', { class: 'dg-modal' }, build(b, { avail: Math.min(g.innerWidth - 80, 1300), zoom: 1.35 })) }) }, ui.icon('eye', 15));
    fig.append(h('div', { class: 'dg-frame' }, inner, exp), h('p', { class: 'sr-only' }, 'Connections: ' + describe(b)));
    if (b.caption) fig.append(h('figcaption', {}, SDH.inline(b.caption)));
    return fig;
  };
  R.diagramLayout = layout;
})(window);
