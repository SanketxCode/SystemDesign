#!/usr/bin/env node
// Concatenates content + viz into plain <script>-loadable bundles so the site works from file:// with no server.
//   dist/content.bundle.js  : SDH.addTopic / addResources / addGlossary / addPath calls
//   dist/viz.bundle.js      : SDH.registerViz calls
//   dist/manifest.js        : SDH.meta = { tracks, topics index (no bodies) }
const fs = require('fs'), path = require('path');
const { tracks, vizIds, allVizIds } = require('./curriculum');
const ROOT = path.resolve(__dirname, '..');
const walk = d => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []) : [];

const order = new Map(); tracks.forEach((t, ti) => t.topics.forEach(([id], i) => order.set(id, ti * 1000 + i)));
const contentFiles = walk(path.join(ROOT, 'content')).sort((a, b) => {
  const k = f => order.has(path.basename(f, '.js')) ? order.get(path.basename(f, '.js')) : 1e6;
  return k(a) - k(b) || a.localeCompare(b);
});
const vizFiles = walk(path.join(ROOT, 'viz')).sort();
const vm = require('vm');
const bundle = files => files.map(f => {
  const src = fs.readFileSync(f, 'utf8');
  try { new vm.Script(src, { filename: f }); } catch (e) { console.warn(`SKIPPED ${path.relative(ROOT, f)}: syntax error: ${e.message}`); return `/* ${path.relative(ROOT, f)} skipped: syntax error */\n`; }
  return `/* ${path.relative(ROOT, f)} */\n;(function(){ try {\n${src}\n} catch (e) { console.error('[bundle] ${path.basename(f)}:', e); } })();\n`;
}).join('\n');

fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'dist/content.bundle.js'), bundle(contentFiles));
fs.writeFileSync(path.join(ROOT, 'dist/viz.bundle.js'), bundle(vizFiles));
const written = new Set(contentFiles.map(f => path.basename(f, '.js')));
const meta = {
  built: new Date().toISOString(),
  tracks: tracks.map(t => ({ id: t.id, title: t.title, blurb: t.blurb,
    topics: t.topics.map(([id, title, level, importance]) => ({ id, title, level, importance, written: written.has(id) })) })),
  vizIds, vizBuilt: vizFiles.map(f => path.basename(f, '.js')),
};
fs.writeFileSync(path.join(ROOT, 'dist/manifest.js'), `window.SDH=window.SDH||{};SDH.meta=${JSON.stringify(meta)};\n`);
console.log(`built: ${contentFiles.length} content files, ${vizFiles.length} viz files, ${[...written].filter(id => order.has(id)).length}/${order.size} topics`);
