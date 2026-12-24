# System Design Hub

**Live:** https://system-design-hub-nu.vercel.app

Offline, zero-dependency study site for system design interviews (HLD + LLD). Static files only.

## Run
1. `node tools/build.js` (bundles `content/**` and `viz/**` into `dist/`)
2. Double-click `index.html` (works from `file://`, no server, no network requests).

`node tools/validate.js` checks content against `CONTENT_SPEC.md`. `node tools/test-streak.js` runs the streak/XP/storage engine tests (fake clock and storage, 5 time zones incl. DST).

## Sync (optional)
The website version can save progress to Postgres. Set `DATABASE_URL` and `SYNC_KEY` (12+ characters) in Vercel, deploy, then enter the passcode under Settings on each device. The `file://` copy never uses the network.

## Add content
Drop a file in `content/<track>/<topic-id>.js` calling `SDH.addTopic({...})` (schema in `CONTENT_SPEC.md`), viz in `viz/<id>.js` via `SDH.registerViz`, library data via `SDH.addResources / addGlossary / addPath`. Re-run `node tools/build.js` and reload. Topics listed in `tools/curriculum.js` but not yet written render a "coming soon" page.

## Layout
- `js/core.js` registry, util, event bus, injectable clock `SDH.now()`; `js/store.js` localStorage layer; `js/engine.js` streak, XP, SRS, achievements (these three are DOM-free and unit-tested)
- `js/render/*` block renderers (diagram = layered auto-layout to SVG, sequence = step-through player, code tint, viz lazy-mount)
- `js/pages/*` one file per page; `js/router.js` hash router; `js/search.js` index; `js/app.js` shell and shortcuts
- `css/tokens.css` shared tokens (dark/light), `css/app.css` app styles

## How state is stored
Everything lives in `localStorage` under `sdh:v1:state` (one versioned JSON blob, schema in PLAN.md 2.1) plus `sdh:v1:theme` (pre-paint theme). Writes are debounced and flushed on page hide; other tabs sync through the `storage` event. If storage is blocked the app keeps state in memory and shows a warning. Corrupt data is reset and the broken blob is kept at `sdh:v1:corrupt-backup`. Settings has JSON export/import (validated) and reset. Clearing site data erases progress, so export backups.

Streak rules: local dates (never UTC); an active day needs a finished topic, a finished quiz, 5 card reviews, or the daily-goal minutes with a topic open (tab visible, 90 s idle timeout). One freeze per 7-day streak (max 2) bridges exactly one missed day.

Shortcuts: `/` search, `g h/t/l/p/f/s/v` navigate, `j/k` sections, `b` bookmark, `m` complete, `[`/`]` prev/next topic, `?` help.
