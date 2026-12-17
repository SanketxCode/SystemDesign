#!/usr/bin/env node
// Verifies each machine-coding problem really works, so a learner never fights a broken test:
//   1. the shipped starter + tests compile, run, and do NOT all pass (the stubs are not a solution)
//   2. the shipped tests (+ sample files) with tools/mc-reference/<id>/*.java (a full solution) compile and ALL pass
// Contract for tests: print "PASS name" / "FAIL name: reason" per case and a last line "RESULT passed=N total=M"; exit 0 only if all pass.
// Needs javac and java (17+). Pass problem ids to check only those.
const fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process'), os = require('os');
const ROOT = path.resolve(__dirname, '..'), dir = path.join(ROOT, 'content/machine-coding');
const ids = process.argv.slice(2), files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.js') && (!ids.length || ids.includes(f.slice(0, -3)))) : [];
let bad = 0;
function run(work, label, wantAll) {
  const out = path.join(work, 'out'); fs.mkdirSync(out, { recursive: true });
  const javas = fs.readdirSync(work).filter(f => f.endsWith('.java')).map(f => path.join(work, f));
  const c = cp.spawnSync('javac', ['-Xlint:none', '-d', out, ...javas], { encoding: 'utf8' });
  if (c.status !== 0) { console.log(`  FAIL ${label}: does not compile\n${c.stderr.split('\n').slice(0, 12).join('\n')}`); return false; }
  const r = cp.spawnSync('java', ['-cp', out, 'Tests'], { encoding: 'utf8', timeout: 120000 });
  const m = /RESULT passed=(\d+) total=(\d+)\s*$/.exec((r.stdout || '').trim());
  if (!m) { console.log(`  FAIL ${label}: no RESULT line\n${(r.stdout || '').slice(-400)}${(r.stderr || '').slice(-400)}`); return false; }
  const [p, t] = [+m[1], +m[2]], all = p === t && r.status === 0;
  if (t < 12) { console.log(`  FAIL ${label}: only ${t} tests, need at least 12`); return false; }
  if (wantAll && !all) { console.log(`  FAIL ${label}: ${p}/${t} pass\n${(r.stdout || '').split('\n').filter(l => /^FAIL/.test(l)).slice(0, 8).join('\n')}`); return false; }
  if (!wantAll && all) { console.log(`  FAIL ${label}: the starter already passes every test`); return false; }
  if (!wantAll && p > t / 4) { console.log(`  FAIL ${label}: starter stubs already pass ${p}/${t}, tests are too weak`); return false; }
  console.log(`  ok   ${label}: ${p}/${t} pass`); return true;
}
for (const f of files) {
  const id = f.slice(0, -3); let M; vm.runInNewContext(fs.readFileSync(path.join(dir, f), 'utf8'), { SDH: { addMachine: m => { M = m; } }, window: {} });
  console.log(id);
  const a = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-a-')), b = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-b-'));
  M.files.forEach(x => fs.writeFileSync(path.join(a, x.name), x.code));
  M.files.filter(x => x.role === 'tests' || x.role === 'sample').forEach(x => fs.writeFileSync(path.join(b, x.name), x.code));
  const refDir = path.join(ROOT, 'tools/mc-reference', id);
  fs.readdirSync(refDir).filter(x => x.endsWith('.java')).forEach(x => fs.writeFileSync(path.join(b, x), fs.readFileSync(path.join(refDir, x))));
  const s1 = run(a, 'starter fails gracefully', false), s2 = run(b, 'reference passes all', true);
  if (!(s1 && s2)) bad++;
  fs.rmSync(a, { recursive: true, force: true }); fs.rmSync(b, { recursive: true, force: true });
}
console.log(files.length ? `${files.length - bad}/${files.length} problems verified` : 'no machine-coding problems');
process.exit(bad ? 1 : 0);
