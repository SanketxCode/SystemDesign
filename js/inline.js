/* inline.js: markdown subset -> DOM nodes. Supports **bold**, *italic*, `code`, [label](url), [[topic-id]].
   Never touches innerHTML: every piece of text goes through createTextNode. */
(function (g) {
  'use strict';
  const SDH = g.SDH;
  const RE = /`([^`\n]+)`|\[\[([a-z0-9-]+)\]\]|\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*([\s\S]+?)\*\*|(^|[^*\w])\*([^*\s][^*\n]*?)\*(?![*\w])/g;
  const SAFE_URL = /^(https?:\/\/|mailto:)/i;

  function parse(str, parent, depth) {
    str = String(str == null ? '' : str); let last = 0, m; RE.lastIndex = 0;
    const text = t => { if (t) parent.appendChild(document.createTextNode(t)); };
    const re = new RegExp(RE.source, 'g');
    while ((m = re.exec(str))) {
      text(str.slice(last, m.index));
      if (m[1] != null) { const c = document.createElement('code'); c.textContent = m[1]; parent.appendChild(c); }
      else if (m[2] != null) parent.appendChild(topicLink(m[2]));
      else if (m[3] != null) {
        if (SAFE_URL.test(m[4])) {
          const a = document.createElement('a'); a.href = m[4]; a.rel = 'noopener noreferrer'; a.target = '_blank'; a.className = 'ext';
          if (depth < 2) parse(m[3], a, depth + 1); else a.textContent = m[3];
          parent.appendChild(a);
        } else text(m[0]);
      }
      else if (m[5] != null) { const b = document.createElement('strong'); if (depth < 3) parse(m[5], b, depth + 1); else b.textContent = m[5]; parent.appendChild(b); }
      else if (m[7] != null) { text(m[6]); const i = document.createElement('em'); if (depth < 3) parse(m[7], i, depth + 1); else i.textContent = m[7]; parent.appendChild(i); }
      last = m.index + m[0].length;
    }
    text(str.slice(last));
    return parent;
  }
  function topicLink(id) {
    const t = SDH.topic ? SDH.topic(id) : null;
    if (!t) { const sp = document.createElement('span'); sp.className = 'ilink broken'; sp.title = 'Unknown topic: ' + id; sp.textContent = id; return sp; }
    const a = document.createElement('a'); a.className = 'ilink' + (t.written ? '' : ' soon'); a.href = '#/topic/' + id; a.textContent = t.title;
    if (!t.written) a.title = 'Coming soon'; return a;
  }
  /* inline(str) -> DocumentFragment; inlineTo(el, str) appends into el */
  SDH.inline = str => parse(str, document.createDocumentFragment(), 0);
  SDH.inlineTo = (el, str) => { parse(str, el, 0); return el; };
  SDH.plain = str => String(str == null ? '' : str).replace(/`([^`]+)`/g, '$1').replace(/\[\[([a-z0-9-]+)\]\]/g, (_, id) => (SDH.topic(id) || {}).title || id).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1');
})(window);
