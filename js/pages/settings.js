/* pages/settings.js: theme, goals, backup/restore, reset, storage usage. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui, util = SDH.util, Store = SDH.store;

  SDH.pages.settings = ctx => {
    ctx.title('Settings'); const root = ctx.root;
    function draw() {
      const S = Store.state.settings, u = Store.usage(); root.textContent = '';
      root.append(ui.pageHead('Settings', 'Preferences and your data.'));
      if (!u.persistent) root.append(h('div', { class: 'notice warn' }, ui.icon('warn', 18), h('div', {}, h('strong', {}, 'Storage is blocked. '), 'Your browser is not allowing this page to save data, so progress will be lost when you close the tab. Try opening the site in a normal (non-private) window, and export a backup below.')));
      if (Store.recovered) root.append(h('div', { class: 'notice warn' }, ui.icon('warn', 18), h('div', {}, h('strong', {}, 'Saved data was unreadable and has been reset. '), 'A copy of the damaged data was kept under the key ', h('code', {}, 'sdh:v1:corrupt-backup'), ' in local storage.')));

      const num = (label, key, min, max, step, help) => { const i = h('input', { type: 'number', class: 'input num', min, max, step: step || 1, value: S[key], id: 'set-' + key }); i.addEventListener('change', () => { const v = util.clamp(Math.round(+i.value) || S[key], min, max); i.value = v; Store.mutate(s => { s.settings[key] = v; }); }); return h('label', { class: 'field' }, h('span', {}, label), i, help ? h('small', { class: 'muted' }, help) : null); };
      const fs = h('input', { type: 'range', min: 0.9, max: 1.3, step: 0.05, value: S.fontScale, id: 'set-font', 'aria-label': 'Text size' }), fsv = h('span', { class: 'muted' }, Math.round(S.fontScale * 100) + '%');
      fs.addEventListener('input', () => { fsv.textContent = Math.round(fs.value * 100) + '%'; Store.mutate(s => { s.settings.fontScale = +fs.value; }, { quiet: true }); SDH.applySettings(); });
      const chk = (label, key, help) => { const c = h('input', { type: 'checkbox', checked: !!S[key], id: 'set-' + key }); c.addEventListener('change', () => { Store.mutate(s => { s.settings[key] = c.checked; }, { quiet: true }); SDH.applySettings(); }); return h('label', { class: 'check block' }, c, h('span', {}, label, help ? h('small', { class: 'muted' }, help) : null)); };

      root.append(h('section', { class: 'card set' }, h('h2', {}, 'Appearance'),
        h('div', { class: 'field' }, h('span', {}, 'Theme'), ui.segmented('Theme', [['dark', 'Dark'], ['light', 'Light'], ['system', 'System']], S.theme, v => { Store.mutate(s => { s.settings.theme = v; }, { quiet: true }); SDH.applySettings(); })),
        h('div', { class: 'field' }, h('span', {}, 'Text size'), h('div', { class: 'row gap' }, fs, fsv)),
        chk('Reduce motion', 'reduceMotion', 'Turns off animations even if your system allows them.')));
      root.append(h('section', { class: 'card set' }, h('h2', {}, 'Learning'),
        num('Daily goal (minutes)', 'dailyGoalMinutes', 1, 600, 5, 'Time with a topic open, counted only while the tab is visible and you are active.'), num('Daily goal (XP)', 'dailyGoalXP', 5, 5000, 5, 'The goal ring fills with whichever of the two you reach first.'),
        chk('Add flashcards to my deck when I complete a topic', 'autoDeck'), chk('Hide completed topics in track lists', 'hideCompleted')));

      // sync
      const C = SDH.cloud, box = h('section', { class: 'card set' }, h('h2', {}, 'Sync'));
      if (!C.available) box.append(h('p', { class: 'muted' }, 'Sync works on the website version. This local copy keeps progress in this browser only.'));
      else if (C.on) box.append(h('p', { class: 'muted', id: 'sync-status', role: 'status' }, C.error ? 'Not synced: ' + C.error : 'Progress is synced to your database.'),
        h('div', { class: 'row gap wrap' }, ui.btn('Sync now', () => C.sync().then(() => { ui.toast(C.error || 'Synced', { kind: C.error ? 'bad' : 'good' }); }), { kind: 'primary' }),
          ui.btn('Turn off on this device', () => { C.disconnect(); draw(); })));
      else {
        const key = h('input', { type: 'password', class: 'input', placeholder: 'Sync passcode', 'aria-label': 'Sync passcode', autocomplete: 'current-password', id: 'sync-key' });
        box.append(h('p', { class: 'muted' }, 'Enter your passcode to save progress to the database and share it between your devices. Progress already on this device is combined with what is saved.'),
          h('form', { class: 'row gap wrap', onSubmit: e => { e.preventDefault(); const pass = key.value.trim(); if (!pass) return; C.connect(pass).then(() => { ui.toast(C.error || 'Sync is on', { kind: C.error ? 'bad' : 'good' }); draw(); }, err => ui.toast(err.message, { kind: 'bad' })); } }, key, h('button', { type: 'submit', class: 'btn btn-primary' }, 'Turn on sync')));
      }
      root.append(box);

      // backup
      const file = h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', id: 'import-file' }), ta = h('textarea', { class: 'notes', rows: 4, placeholder: 'Or paste backup JSON here', 'aria-label': 'Backup JSON' });
      const doImport = text => {
        const r = Store.parseImport(text); if (!r.ok) { ui.toast(r.error, { kind: 'bad' }); return; }
        ui.modal({ title: 'Replace current progress?', body: h('div', {}, h('p', {}, 'This backup contains ' + r.summary.topicsDone + ' completed topics, ' + r.summary.xp + ' XP, a best streak of ' + r.summary.streak + ' days, ' + r.summary.cards + ' flashcards and ' + r.summary.notes + ' notes.'), h('p', { class: 'muted' }, 'Your current progress on this device will be replaced. Export first if you want to keep it.'), r.problems.length ? h('p', { class: 'muted small' }, r.problems.length + ' damaged entries were skipped.') : null),
          actions: [{ label: 'Cancel', value: false }, { label: 'Replace with backup', value: true, kind: 'primary' }] }).then(ok => { if (ok) { Store.applyImport(r.state); SDH.applySettings(); ui.toast('Backup restored', { kind: 'good' }); draw(); } });
      };
      file.addEventListener('change', () => { const f = file.files[0]; if (!f) return; if (f.size > 8e6) { ui.toast('That file is too large to be a backup', { kind: 'bad' }); return; } const rd = new FileReader(); rd.onload = () => doImport(String(rd.result)); rd.onerror = () => ui.toast('Could not read the file', { kind: 'bad' }); rd.readAsText(f); });
      const pct = Math.min(100, u.bytes / u.quota * 100);
      root.append(h('section', { class: 'card set' }, h('h2', {}, 'Your data'),
        h('p', { class: 'muted' }, 'Progress, notes, flashcards and streaks are kept in this browser’s local storage. Without sync, clearing site data or using a different browser starts you from zero, so export a backup now and then.'),
        h('div', { class: 'row gap wrap' }, ui.btn('Export backup', () => { const blob = new Blob([Store.exportJSON()], { type: 'application/json' }), a = h('a', { href: URL.createObjectURL(blob), download: 'system-design-hub-backup-' + util.dateKey() + '.json' }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); ui.toast('Backup downloaded', { kind: 'good' }); }, { kind: 'primary', icon: 'download' }),
          h('label', { class: 'btn', for: 'import-file' }, ui.icon('upload', 16), h('span', {}, 'Import backup')), file),
        ta, h('div', {}, ui.btn('Import pasted JSON', () => ta.value.trim() ? doImport(ta.value) : ui.toast('Paste some JSON first'), {})),
        h('div', { class: 'usage' }, h('div', { class: 'row between small' }, h('span', {}, 'Storage used'), h('span', { class: 'muted' }, (u.bytes / 1024).toFixed(1) + ' KB of about 5 MB')), ui.bar(pct / 100, pct > 80 ? 'warn' : '')),
        h('div', { class: 'danger-zone' }, h('div', {}, h('strong', {}, 'Reset all progress'), h('p', { class: 'muted small' }, 'Deletes progress, streaks, notes, bookmarks and flashcard schedules from this browser.')),
          ui.btn('Reset...', () => ui.confirm('Reset everything?', 'This permanently deletes all progress, streaks, notes and flashcard history in this browser.' + (SDH.cloud.on ? ' Sync will be turned off so the copy in your database is kept.' : ' This cannot be undone.'), 'Delete everything', true).then(ok => { if (ok) { SDH.cloud.disconnect(); Store.reset(); SDH.applySettings(); ui.toast('All progress reset'); draw(); } }), { kind: 'danger', icon: 'trash' }))));
      root.append(h('p', { class: 'muted small' }, 'System Design Hub works offline. It uses the network only if you turn on sync. Schema version ' + Store.VERSION + '.'));
    }
    draw(); ctx.cleanup(SDH.bus.on('sync', draw));
    ctx.cleanup(SDH.bus.on('cloud', () => { const el = document.getElementById('sync-status'); if (el) el.textContent = SDH.cloud.error ? 'Not synced: ' + SDH.cloud.error : 'Progress is synced to your database.'; }));
  };
})(window);
