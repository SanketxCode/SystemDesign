/* render/code.js: dependency-free syntax tint + code block renderer with copy button. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui;
  const R = SDH.render = SDH.render || { blocks: {} };
  const set = s => new Set(s.split(/\s+/));
  const KW = {
    java: set('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long new package private protected public return short static super switch synchronized this throw throws try void volatile while var record sealed permits null true false'),
    js: set('async await break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof let new of return static super switch this throw try typeof var void while with yield null true false undefined interface type enum implements'),
    python: set('and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield None True False self'),
    sql: set('select from where group by order having insert into values update set delete create table index primary key foreign references join left right inner outer on as and or not null in is like limit offset union all distinct case when then else end begin commit rollback transaction isolation level unique default check desc asc exists between count sum avg min max using alter add drop'),
    bash: set('if then else elif fi for while do done case esac function in echo export cd sudo curl grep sed awk cat ls kill exit return local'),
    go: set('break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var nil true false'),
    yaml: set('true false null yes no'), json: set('true false null'), text: set(''),
  };
  const ALIAS = { javascript: 'js', ts: 'js', typescript: 'js', node: 'js', py: 'python', sh: 'bash', shell: 'bash', zsh: 'bash', yml: 'yaml', kotlin: 'java', scala: 'java', c: 'java', cpp: 'java', 'c++': 'java', csharp: 'java', cs: 'java', mysql: 'sql', postgres: 'sql', psql: 'sql', plaintext: 'text', txt: 'text', pseudo: 'text', http: 'text' };
  const COMMENT = { java: '\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*', js: '\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*', go: '\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*', python: '#[^\\n]*', bash: '#[^\\n]*', yaml: '#[^\\n]*', sql: '--[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/', json: '(?!x)x' };
  const cache = {};
  function rx(lang) {
    if (cache[lang]) return cache[lang];
    const str = lang === 'python' ? '"""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\'|"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\''
      : lang === 'js' ? '"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`'
      : '"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'';
    return (cache[lang] = new RegExp('(' + COMMENT[lang] + ')|(' + str + ')|(\\b\\d[\\d_]*(?:\\.\\d+)?(?:[eE][+-]?\\d+)?[LlFfdD]?\\b)|(@[A-Za-z_]\\w*)|([A-Za-z_$][\\w$]*)', 'g'));
  }
  function tint(code, lang, into) {
    lang = (lang || 'text').toLowerCase(); lang = ALIAS[lang] || lang;
    if (!COMMENT[lang] || code.length > 60000) { into.appendChild(document.createTextNode(code)); return into; }
    const re = rx(lang), kw = KW[lang] || KW.text, ci = lang === 'sql'; let last = 0, m;
    const put = (t, c) => { if (!t) return; if (!c) { into.appendChild(document.createTextNode(t)); return; } const sp = document.createElement('span'); sp.className = 'tk-' + c; sp.textContent = t; into.appendChild(sp); };
    re.lastIndex = 0;
    while ((m = re.exec(code))) {
      put(code.slice(last, m.index));
      const t = m[0];
      if (m[1]) put(t, 'c');
      else if (m[2]) put(t, (lang === 'json' || lang === 'yaml') && /^\s*:/.test(code.slice(m.index + t.length, m.index + t.length + 3)) ? 'key' : 's');
      else if (m[3]) put(t, 'n');
      else if (m[4]) put(t, 'a');
      else if (kw.has(ci ? t.toLowerCase() : t)) put(t, 'k');
      else if (code[m.index + t.length] === '(') put(t, 'f');
      else if (lang === 'yaml' && code[m.index + t.length] === ':') put(t, 'key');
      else if (/^[A-Z][a-z]/.test(t) && lang !== 'bash') put(t, 't');
      else put(t);
      last = m.index + t.length;
    }
    put(code.slice(last));
    return into;
  }
  R.tint = tint;

  R.blocks.code = function (b) {
    const lang = (b.lang || 'text').toLowerCase();
    const pre = h('pre', { class: 'code-pre', tabindex: '0', 'aria-label': (lang === 'text' ? 'Code' : lang + ' code') });
    const codeEl = h('code', { class: 'lang-' + lang }); tint(String(b.code == null ? '' : b.code).replace(/\n$/, ''), lang, codeEl); pre.append(codeEl);
    const copy = h('button', { type: 'button', class: 'copy-btn', 'aria-label': 'Copy code' }, ui.icon('copy', 14), h('span', {}, 'Copy'));
    copy.addEventListener('click', () => {
      const done = ok => { copy.querySelector('span').textContent = ok ? 'Copied' : 'Press Ctrl+C'; setTimeout(() => { copy.querySelector('span').textContent = 'Copy'; }, 1600); };
      const fallback = () => { const r = document.createRange(); r.selectNodeContents(codeEl); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); try { done(document.execCommand('copy')); } catch (e) { done(false); } };
      if (navigator.clipboard && navigator.clipboard.writeText && g.isSecureContext) navigator.clipboard.writeText(b.code).then(() => done(true), fallback); else fallback();
    });
    return h('figure', { class: 'block code-block wide' }, h('div', { class: 'code-head' }, h('span', { class: 'code-lang' }, lang), copy), pre, b.caption ? h('figcaption', {}, SDH.inline(b.caption)) : null);
  };
})(window);
