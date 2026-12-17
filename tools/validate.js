#!/usr/bin/env node
// Validate content files against CONTENT_SPEC.md.  Usage: node tools/validate.js [files...]   (no args = everything)
const fs = require('fs'), path = require('path'), vm = require('vm');
const { tracks, allVizIds } = require('./curriculum');
const ROOT = path.resolve(__dirname, '..');

const topicMeta = {};
for (const t of tracks) for (const [id, title, level, importance] of t.topics) topicMeta[id] = { track: t.id, title, level, importance };

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []);
}

const MIN = {
  concept:      { words: 1600, sections: 6, visuals: 2, quiz: 5, cards: 8, iq: 3, take: 4, res: 3 },
  'case-study': { words: 3200, sections: 9, visuals: 3, quiz: 5, cards: 8, iq: 4, take: 5, res: 3 },
  'lld-problem':{ words: 2200, sections: 8, visuals: 2, quiz: 5, cards: 6, iq: 3, take: 4, res: 2 },
  cheatsheet:   { words: 1200, sections: 4, visuals: 1, quiz: 4, cards: 8, iq: 2, take: 4, res: 2 },
};
const KINDS_FOR_TRACK = { 'case-studies': 'case-study', lld: null, toolkit: 'cheatsheet' };
const NODE_KINDS = new Set('client user service gateway lb cdn cache db queue stream worker storage search dns external cron'.split(' '));
const CALLOUTS = new Set(['tip', 'warn', 'note', 'interview', 'sde2', 'analogy']);
const RES_TYPES = new Set(['article', 'video', 'book', 'paper', 'docs', 'course', 'repo', 'tool']);

function collectStrings(x, out) {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) x.forEach(v => collectStrings(v, out));
  else if (x && typeof x === 'object') Object.values(x).forEach(v => collectStrings(v, out));
  return out;
}
const words = s => (s.match(/\S+/g) || []).length;

function loadFile(file) {
  const captured = { topics: [], resources: [], glossary: [], paths: [], viz: [], reports: [], machine: [] };
  const SDH = {
    addTopic: t => captured.topics.push(t),
    addResources: r => captured.resources.push(...[].concat(r)),
    addGlossary: g => captured.glossary.push(...[].concat(g)),
    addPath: p => captured.paths.push(p),
    addMachine: m => captured.machine.push(m),
    addReports: r => captured.reports.push(...[].concat(r)),
    registerViz: (id, def) => captured.viz.push({ id, def }),
  };
  const ctx = vm.createContext({ SDH, window: {}, console });
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file, timeout: 5000 });
  return captured;
}

function validateTopic(t, file, errs, warns) {
  const E = m => errs.push(m), W = m => warns.push(m);
  const meta = topicMeta[t.id];
  if (!meta) return E(`unknown topic id '${t.id}' (not in curriculum)`);
  if (t.track !== meta.track) E(`track '${t.track}' should be '${meta.track}'`);
  if (t.title !== meta.title) E(`title must match curriculum: '${meta.title}'`);
  if (t.level !== meta.level) E(`level must be ${meta.level}`);
  if (t.importance !== meta.importance) E(`importance must be ${meta.importance}`);
  if (path.basename(file, '.js') !== t.id) E(`file name must be ${t.id}.js`);
  if (path.basename(path.dirname(file)) !== meta.track) E(`file must live in content/${meta.track}/`);
  const kinds = ['concept', 'case-study', 'lld-problem', 'cheatsheet'];
  if (!kinds.includes(t.kind)) return E(`kind must be one of ${kinds.join('|')}`);
  const expect = meta.track === 'case-studies' ? 'case-study' : meta.track === 'toolkit' ? 'cheatsheet'
    : (meta.track === 'lld' && t.id.startsWith('lld-') && !['lld-interview-framework'].includes(t.id)) ? 'lld-problem' : null;
  if (expect && t.kind !== expect) E(`kind should be '${expect}' for this topic`);
  const min = MIN[t.kind];
  for (const f of ['subtitle', 'summary']) if (!t[f] || t[f].length < 20) E(`missing/short ${f}`);
  if (!(t.minutes >= 5 && t.minutes <= 90)) E('minutes must be 5..90');
  if (!Array.isArray(t.tags) || t.tags.length < 2) E('need >= 2 tags');
  for (const k of ['prereqs', 'related']) for (const id of (t[k] || [])) if (!topicMeta[id]) E(`${k}: unknown topic '${id}'`);
  if ((t.prereqs || []).includes(t.id)) E('topic lists itself as prereq');
  const secs = t.sections || [];
  if (secs.length < min.sections) E(`needs >= ${min.sections} sections (has ${secs.length})`);
  const secIds = new Set();
  let visuals = 0, seq = 0, hasCalc = false;
  for (const s of secs) {
    if (!s.id || !s.title || !Array.isArray(s.blocks) || !s.blocks.length) { E(`bad section ${JSON.stringify(s.id)}`); continue; }
    if (secIds.has(s.id)) E(`duplicate section id '${s.id}'`); secIds.add(s.id);
    s.blocks.forEach((b, i) => {
      const at = `section '${s.id}' block ${i} (${b && b.t})`;
      if (!b || typeof b !== 'object') return E(`${at}: not an object`);
      switch (b.t) {
        case 'p': case 'h': if (!b.text) E(`${at}: no text`); break;
        case 'list': if (!Array.isArray(b.items) || !b.items.length) E(`${at}: no items`); break;
        case 'callout': if (!CALLOUTS.has(b.kind)) E(`${at}: bad kind '${b.kind}'`); if (!b.text) E(`${at}: no text`); break;
        case 'table':
          if (!Array.isArray(b.head) || !Array.isArray(b.rows)) E(`${at}: head/rows`);
          else b.rows.forEach((r, ri) => { if (r.length !== b.head.length) E(`${at}: row ${ri} has ${r.length} cells, head has ${b.head.length}`); });
          break;
        case 'code': if (!b.code || !b.lang) E(`${at}: code/lang`); break;
        case 'steps': if (!Array.isArray(b.items) || !b.items.every(x => x.title && x.text)) E(`${at}: items need title+text`); break;
        case 'compare': if (!Array.isArray(b.items) || b.items.length < 2 || !b.items.every(x => x.name && x.pros && x.cons)) E(`${at}: >=2 items with name/pros/cons`); break;
        case 'calc': hasCalc = true; if (!Array.isArray(b.lines) || !b.lines.length || !b.lines.every(l => l.label && l.expr != null && l.result != null)) E(`${at}: lines need label/expr/result`); break;
        case 'viz': visuals++; if (!allVizIds.includes(b.id)) E(`${at}: unknown viz id '${b.id}'`); break;
        case 'diagram': {
          visuals++;
          const ids = new Set((b.nodes || []).map(n => n.id));
          if (!b.nodes || b.nodes.length < 2) E(`${at}: need >= 2 nodes`);
          if (b.nodes && b.nodes.length > 16) W(`${at}: ${b.nodes.length} nodes is crowded, split it`);
          (b.nodes || []).forEach(n => {
            if (!n.id || !n.label) E(`${at}: node needs id+label`);
            if (n.kind && !NODE_KINDS.has(n.kind)) W(`${at}: unknown node kind '${n.kind}'`);
            if (n.label && n.label.length > 28) W(`${at}: long label '${n.label}'`);
          });
          const used = new Set();
          (b.edges || []).forEach(e => { if (!ids.has(e.from) || !ids.has(e.to)) E(`${at}: edge ${e.from}->${e.to} references missing node`); used.add(e.from); used.add(e.to); });
          ids.forEach(id => { if (!used.has(id)) W(`${at}: node '${id}' has no edges`); });
          (b.groups || []).forEach(g => (g.nodes || []).forEach(id => { if (!ids.has(id)) E(`${at}: group references missing node '${id}'`); }));
          if (!['LR', 'TB'].includes(b.dir)) E(`${at}: dir must be LR or TB`);
          break; }
        case 'sequence': {
          visuals++; seq++;
          const ids = new Set((b.actors || []).map(a => a.id));
          if (ids.size < 2) E(`${at}: need >= 2 actors`);
          (b.steps || []).forEach((st, si) => { if (!ids.has(st.from) || !ids.has(st.to) || !st.text) E(`${at}: step ${si} invalid`); });
          if (!b.steps || b.steps.length < 3) E(`${at}: need >= 3 steps`);
          break; }
        default: E(`${at}: unknown block type '${b.t}'`);
      }
    });
  }
  // case study / lld structure
  const need = {
    'case-study': ['problem', 'requirements', 'estimation', 'api', 'data-model', 'high-level-design', 'scaling-bottlenecks', 'tradeoffs-alternatives', 'followups', 'sde2-bar'],
    'lld-problem': ['problem', 'requirements', 'entities', 'class-diagram', 'design-patterns-used', 'code', 'flows', 'extensibility', 'concurrency', 'followups', 'sde2-bar'],
    concept: ['intuition', 'how-it-works', 'tradeoffs', 'in-interviews'],
    cheatsheet: [],
  }[t.kind];
  need.forEach(id => { if (!secIds.has(id)) E(`missing required section id '${id}'`); });
  if (t.kind === 'case-study') { if (!hasCalc) E('case study needs a calc block'); if (!seq) E('case study needs a sequence block'); }
  if (visuals < min.visuals) E(`needs >= ${min.visuals} diagrams/sequences/viz (has ${visuals})`);
  const w = words(collectStrings(t.sections, []).join(' '));
  if (w < min.words) E(`needs >= ${min.words} words in sections (has ${w})`);
  // arrays
  if ((t.takeaways || []).length < min.take) E(`needs >= ${min.take} takeaways`);
  if ((t.interviewQuestions || []).length < min.iq) E(`needs >= ${min.iq} interviewQuestions`);
  (t.interviewQuestions || []).forEach((q, i) => { if (!q.q || !q.hint || !Array.isArray(q.answer) || q.answer.length < 3) E(`interviewQuestions[${i}] needs q, hint, answer[>=3]`); });
  if ((t.quiz || []).length < min.quiz) E(`needs >= ${min.quiz} quiz questions`);
  const idxs = new Set();
  (t.quiz || []).forEach((q, i) => {
    if (!q.q || !Array.isArray(q.options) || q.options.length !== 4) E(`quiz[${i}] needs q and exactly 4 options`);
    else if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) E(`quiz[${i}] answer must be 0..3`);
    else idxs.add(q.answer);
    if (!q.explain || q.explain.length < 40) E(`quiz[${i}] needs a real explain`);
    if (q.options && new Set(q.options).size !== q.options.length) E(`quiz[${i}] duplicate options`);
  });
  if ((t.quiz || []).length >= 5 && idxs.size < 3) W('quiz correct-answer positions are not varied enough');
  if ((t.flashcards || []).length < min.cards) E(`needs >= ${min.cards} flashcards`);
  (t.flashcards || []).forEach((c, i) => { if (!c.front || !c.back) E(`flashcards[${i}] front/back`); });
  if ((t.resources || []).length < min.res) E(`needs >= ${min.res} resources`);
  (t.resources || []).forEach((r, i) => {
    if (!r.title || !/^https?:\/\//.test(r.url || '') || !RES_TYPES.has(r.type) || !r.why) E(`resources[${i}] needs title, http(s) url, type(${[...RES_TYPES]}), why`);
  });
  if (t.sources && !/^\d{4}-\d{2}-\d{2}$/.test(t.checked || '')) E('sources need a checked: "YYYY-MM-DD" date');
  (t.sources || []).forEach((r, i) => { if (!r.title || !/^https?:\/\//.test(r.url || '') || !r.supports) E(`sources[${i}] needs title, http(s) url, supports`); });
  (t.viz || []).forEach(v => { if (!allVizIds.includes(v)) E(`viz: unknown id '${v}'`); });
  // [[links]]
  collectStrings(t, []).join('\n').replace(/\[\[([a-z0-9-]+)\]\]/g, (_, id) => { if (!topicMeta[id]) E(`broken internal link [[${id}]]`); return ''; });
  // style lint
  const text = collectStrings(t.sections, []).join(' ');
  for (const bad of ['delve', "it's important to note", 'in conclusion', 'in today\'s fast', 'game-changer', 'seamless'])
    if (text.toLowerCase().includes(bad)) W(`style: avoid "${bad}"`);
  if (/[\u{1F300}-\u{1FAFF}]/u.test(text)) W('style: no emoji');
  if (/\bTODO\b|\blorem\b|XXX/i.test(text)) E('contains TODO/lorem placeholder');
}

function validateLibrary(c, file, errs, warns) {
  const E = m => errs.push(m);
  c.resources.forEach((r, i) => {
    if (!r.id || !r.title || !/^https?:\/\//.test(r.url || '') || !RES_TYPES.has(r.type) || !r.why || !r.level || !Array.isArray(r.topics)) E(`resource[${i}] (${r.title}) needs id,title,url,type,why,level(1-3),topics[]`);
    (r.topics || []).forEach(id => { if (!topicMeta[id]) E(`resource ${r.id}: unknown topic '${id}'`); });
  });
  c.reports.forEach(r => {
    if (!r.company || !r.level || !/^https:\/\//.test(r.url || '') || !/^\d{4}-\d{2}-\d{2}$/.test(r.date || '') || !(r.questions || []).length) E(`report ${r.url} needs company, level, https url, date, questions[]`);
    (r.questions || []).forEach(q => { if (!q.q || !['HLD', 'LLD', 'Machine coding'].includes(q.round)) E(`report ${r.url}: bad question`); (q.topics || []).forEach(id => { if (!topicMeta[id]) E(`report ${r.url}: unknown topic '${id}'`); }); });
  });
  c.glossary.forEach((g, i) => { if (!g.term || !g.def || g.def.length < 30) E(`glossary[${i}] needs term + def`); });
  c.paths.forEach(p => {
    if (!p.id || !p.title || !p.days || !Array.isArray(p.plan)) return E(`path needs id,title,days,plan[]`);
    p.plan.forEach((d, i) => { if (!d.day || !d.title || !Array.isArray(d.topics)) E(`path ${p.id} day ${i}`); (d.topics || []).forEach(id => { if (!topicMeta[id]) E(`path ${p.id} day ${d.day}: unknown topic '${id}'`); }); });
  });
}

function validateMachine(c, file, errs, warns) {
  const E = m => errs.push(m), id = path.basename(file, '.js');
  if (c.machine.length !== 1) return E('must call SDH.addMachine exactly once');
  const m = c.machine[0];
  if (m.id !== id || !/^mc-[a-z0-9-]+$/.test(m.id)) E(`id must be '${id}' and start with mc-`);
  if (!m.title || !m.subtitle || ![1, 2, 3].includes(m.level) || !(m.minutes >= 45 && m.minutes <= 120)) E('needs title, subtitle, level 1-3, minutes 45-120');
  if (!topicMeta[m.topic] || !/^(lld|cs)-/.test(m.topic || '')) E(`topic '${m.topic}' must be an lld-/cs- topic id`);
  if (m.language !== 'java') E("language must be 'java'");
  const list = (k, min) => { if (!Array.isArray(m[k]) || m[k].length < min || m[k].some(x => typeof x !== 'string' || x.length < 8)) E(`${k} needs >= ${min} strings`); };
  list('rules', 3); list('requirements', 4); list('bonus', 1); list('pitfalls', 3);
  if (!Array.isArray(m.brief) || m.brief.length < 2) E('brief needs >= 2 blocks');
  const files = m.files || [], roles = files.map(f => f.role);
  if (!roles.includes('starter') || !roles.includes('tests')) E('files need at least one starter and one tests file');
  files.forEach((f, i) => { if (!/^[A-Z][A-Za-z0-9]*\.java$/.test(f.name || '') || !f.code || f.code.length < 80 || !['starter', 'tests', 'sample'].includes(f.role)) E(`files[${i}] needs name.java, role, code`); });
  if (!/javac/.test(m.run || '') || !/java /.test(m.run || '')) E('run needs javac and java commands');
  const rub = m.rubric || [], sum = rub.reduce((n, r) => n + (r.points || 0), 0);
  if (rub.length < 5 || sum !== 100) E(`rubric needs >= 5 items summing to 100 (has ${rub.length}, ${sum})`);
  rub.forEach((r, i) => { if (!r.id || !r.label || !r.full || !(r.points > 0)) E(`rubric[${i}] needs id, label, points, full`); });
  if (new Set(rub.map(r => r.id)).size !== rub.length) E('rubric ids must be unique');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(m.checked || '')) E('needs checked date');
  if (!fs.existsSync(path.join(ROOT, 'tools/mc-reference', m.id))) E(`needs a reference solution in tools/mc-reference/${m.id}/ (used by tools/check-machine.js, not shipped)`);
}

function validateViz(c, file, errs, warns) {
  const id = path.basename(file, '.js');
  if (!allVizIds.includes(id)) errs.push(`viz id '${id}' not in curriculum.allVizIds`);
  if (c.viz.length !== 1 || c.viz[0].id !== id) errs.push(`must call SDH.registerViz('${id}', ...) exactly once`);
  const d = c.viz[0] && c.viz[0].def;
  if (d && (!d.title || !d.description || typeof d.mount !== 'function')) errs.push('def needs title, description, mount(el, kit)');
  if (d && (!Array.isArray(d.learn) || d.learn.length < 2)) warns.push('def.learn[] (>=2 "what to notice" bullets) missing');
}

function main() {
  const args = process.argv.slice(2);
  const files = args.length ? args.map(f => path.resolve(f)) :
    [...walk(path.join(ROOT, 'content')), ...walk(path.join(ROOT, 'viz'))];
  let totalErr = 0, totalWarn = 0, okCount = 0;
  const seen = new Set();
  for (const f of files) {
    const rel = path.relative(ROOT, f);
    const errs = [], warns = [];
    let c;
    try { c = loadFile(f); } catch (e) { errs.push('load error: ' + e.message); }
    if (c) {
      if (rel.startsWith('viz')) validateViz(c, f, errs, warns);
      else if (rel.startsWith('content/library')) validateLibrary(c, f, errs, warns);
      else if (rel.startsWith('content/machine-coding')) validateMachine(c, f, errs, warns);
      else {
        if (c.topics.length !== 1) errs.push(`must call SDH.addTopic exactly once (called ${c.topics.length})`);
        c.topics.forEach(t => { if (seen.has(t.id)) errs.push(`duplicate topic ${t.id}`); seen.add(t.id); validateTopic(t, f, errs, warns); });
      }
    }
    totalErr += errs.length; totalWarn += warns.length;
    if (!errs.length) okCount++;
    if (errs.length || warns.length) {
      console.log(`${errs.length ? 'FAIL' : 'WARN'} ${rel}`);
      errs.forEach(m => console.log('  error: ' + m));
      warns.forEach(m => console.log('  warn:  ' + m));
    } else if (args.length) console.log(`ok   ${rel}`);
  }
  if (!args.length) {
    const have = new Set(seen), missing = Object.keys(topicMeta).filter(id => !have.has(id));
    console.log(`\nCoverage: ${have.size}/${Object.keys(topicMeta).length} topics written` + (missing.length && missing.length < 25 ? `; missing: ${missing.join(', ')}` : ''));
  }
  console.log(`${okCount}/${files.length} files pass, ${totalErr} errors, ${totalWarn} warnings`);
  process.exit(totalErr ? 1 : 0);
}
main();
