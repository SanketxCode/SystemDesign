# System Design Hub

Static study site for SDE-2 system design interviews (HLD + LLD). Vanilla JS, no front-end dependencies, works offline by double-clicking `index.html`. Content quality is the top priority.

Read before larger changes: `README.md` (run, layout, state), `CONTENT_SPEC.md` (content contract), `PLAN.md` (architecture, streak/XP rules).

## Commands

```sh
node tools/validate.js      # content contract; pass file paths to check only those
node tools/build.js         # content/** and viz/** -> dist/
node tools/test-streak.js   # streak, XP and storage engine tests
node tools/test-sync.js     # sync and merge tests (in-memory server)
node --env-file=.env.local tools/test-sync.js --db   # same, against the real database
```

There is no linter or UI test suite. `package.json` exists only for the API function. Check UI changes in a browser, in dark and light, at desktop and about 390px wide.

## Rules

- **Rebuild after editing `content/` or `viz/`.** The page loads `dist/`, which is committed. Never edit `dist/` by hand.
- **Keep it working from `file://`:** plain `<script>` tags, no ES modules, no `fetch` of local files, no CDN. The only network request is optional sync, which is off on `file://`.
- **A new JS file needs a `<script>` tag in `index.html`, in dependency order.** Files under `content/` and `viz/` are picked up by the build instead.
- **`js/core.js`, `js/store.js`, `js/engine.js` and `js/merge.js` stay DOM-free** so the tests can run them under node. Use `SDH.now()` for the clock and local date keys, never UTC.
- **Stored progress is real user data** (`localStorage` key `sdh:v1:state`). A schema change needs a migration, not a reset.
- **Topic ids, titles and tracks are fixed** in `tools/curriculum.js`. One topic per file: `content/<track>/<id>.js`.
- **Never invent facts, numbers or URLs in content.** Check designs for data loss and race conditions, and check arithmetic and quiz answer indexes. The validator only checks structure.
- **SVG text cannot render inline markdown.** `js/render/blocks.js` flattens diagram and sequence labels.
- **Keep the UI calm.** The owner found a dense home page off-putting. Home shows one next action, a one-line status and a plain track list; detailed stats belong on the Progress page.

## Deploy

- GitHub: `SanketxCode/SystemDesign`, branch `main`. The repo holds everything, so keep secrets and personal data out of it.
- Vercel project `system-design-hub`: https://system-design-hub-nu.vercel.app. Deploy with `vercel deploy --prod`.
- `.vercelignore` leaves `content/`, `viz/`, `tools/` and `*.md` out of the deployment, so build before deploying.
- Commit, push or deploy only when asked.

## Sync

- `localStorage` stays the working copy. `js/cloud.js` syncs it to `api/sync.js` (one row in Neon Postgres, table `sync_state`), guarded by the `SYNC_KEY` env var (12+ characters).
- The server rejects stale writes. When both sides changed, `js/merge.js` combines them, so a removal (such as a bookmark) can reappear in that case. A new field in the state needs a merge rule there.
- It is single-user. Accounts for other people would need real authentication.
- Database credentials stay in Vercel env vars and `.env.local`, never in the browser or git.
