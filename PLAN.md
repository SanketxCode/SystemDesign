# System Design Hub: Master Plan

**Goal:** the one-stop, beginner-to-SDE-2 system design (HLD + LLD) preparation site. Content and resources first; everything else serves them.
**Hard constraints:** static site, zero backend, zero runtime dependencies, works by double-clicking `index.html` (file://), all state in `localStorage`, no AI/API at runtime. Works offline. Builds with plain `node` only.

## 1. Curriculum (see `tools/curriculum.js`, the source of truth)

| Track | Topics | Purpose |
|---|---|---|
| Start Here | 7 | Interview expectations, framework, estimation, numbers, trade-off thinking |
| Networking & APIs | 12 | TCP, DNS, HTTP/2/3, TLS, REST, gRPC, GraphQL, realtime, API design |
| Scalability Building Blocks | 13 | Scaling, LB, gateway, CDN, caching (5 topics), rate limiting, discovery, autoscaling |
| Databases & Storage | 20 | SQL/NoSQL, indexing, B-tree vs LSM, ACID/MVCC, replication, sharding, consistent hashing, search, blob, IDs, bloom, geo |
| Distributed Systems Theory | 17 | CAP/PACELC, consistency, quorums, Raft/Paxos, clocks, gossip, 2PC, saga, locks, idempotency, CRDTs |
| Async & Data Pipelines | 14 | Queues, pub/sub, Kafka, delivery semantics, outbox, CQRS, event sourcing, CDC, streams, batch |
| Reliability, Security & Ops | 13 | Nines, SLOs, retries, breakers, observability, deployments, DR, authN/Z, security |
| Architecture Patterns | 9 | Monolith vs microservices, patterns, mesh, DDD, multi-region, cloud mapping |
| Low-Level Design | 23 | OOP, SOLID, patterns, concurrency, framework + 15 classic LLD problems (Java) |
| HLD Case Studies | 33 | URL shortener to stock exchange, graded, full interview walk-throughs |
| Interview Toolkit | 6 | Trade-off cheat sheet, pattern-to-problem map, mistakes, mock playbook, final-week plan |
| **Total** | **~167 topics** | plus library below |

**Library (not topics):** curated resource library (books, papers, blogs, courses, channels, repos, tools, each tagged by level and topic), a ~150-term glossary, and day-by-day study paths (14, 30, 60, 90 day and "interview next week").

**Visualizations:** 36 interactive simulators in `viz/` (consistent hashing ring, load balancer algorithms, rate limiters, cache eviction, Raft election, quorum read/write, LSM vs B-tree, Kafka partitions, circuit breaker, 2PC/saga, TCP/TLS/DNS handshakes, estimation calculator...), embedded in topics via `{t:'viz'}`. Plus declarative `diagram` and `sequence` blocks rendered by the app, so content authors never hand-write SVG.

## 2. Architecture

```
index.html                  shell; loads css, js, dist bundles with plain <script> tags
css/tokens.css              design tokens (dark+light)       css/app.css  layout & components
js/viz-kit.js               shared viz helpers (done)
js/store.js                 localStorage layer (versioned schema, export/import JSON, safe fallbacks)
js/router.js                hash router  #/  #/track/:id  #/topic/:id  #/library  #/paths  #/flashcards  #/progress  #/search  #/glossary  #/viz  #/settings
js/render/*.js              block renderers (p, list, callout, table, code, steps, compare, calc, diagram, sequence, viz)
js/pages/*.js               home, track, topic, library, paths, flashcards, progress, search, glossary, viz-gallery, settings
tools/build.js              content+viz  ->  dist/*.bundle.js + manifest   (run after every content change)
tools/validate.js           contract enforcement
content/<track>/<id>.js     one topic per file via SDH.addTopic
content/library/*.js        SDH.addResources / addGlossary / addPath
viz/<id>.js                 SDH.registerViz(id, {title, description, learn[], mount(el, kit)})
```

### 2.1 Persistent state (all `localStorage`, key prefix `sdh:v1:`; single JSON blob + small keys, versioned, migration-ready)
- `progress.topics[id] = { status: 'todo'|'reading'|'done', completedAt, readPct, quizBest, quizAttempts, lastVisit }`
- `progress.sections[topicId][sectionId] = true` (section read ticks; auto via IntersectionObserver + manual)
- `activity[YYYY-MM-DD] = { minutes, topicsDone, quizzes, cards, xp }` (local date, not UTC)
- `streak = { current, longest, lastActiveDate, freezes, freezeUsedDates[] }`
- `flashcards[topicId:index] = { box 1..5, due: ISODate, lapses, seen }` (Leitner spaced repetition: 1d, 2d, 4d, 9d, 21d)
- `bookmarks[]`, `notes[topicId] = text`, `settings = { theme, fontScale, dailyGoalMinutes, dailyGoalXP, activePath, startedAt, reduceMotion, hideCompleted }`
- Export / import JSON backup; "reset" with confirm. Warn that clearing site data erases progress.

### 2.2 Streak and motivation rules
- A day counts as "active" when the user earns >= 1 qualifying action: finish a topic, finish a quiz, review >= 5 flashcards, or spend >= the daily goal minutes with a topic open (visible tab only, idle timeout 90 s).
- Streak = consecutive active local days. Missing a day resets to 0 unless a **freeze** is available (earn 1 freeze per 7-day streak, max 2 banked; auto-consumed to bridge exactly one missed day).
- Show: current streak, longest streak, a 26-week GitHub-style heatmap, today's goal ring, "streak at risk" nudge after 18:00 local if not yet active, weekly summary.
- XP: topic done 50, quiz (per correct) 5, perfect quiz bonus 20, card reviewed 2, daily goal hit 25. Levels: Intern → SDE-1 → SDE-2 ready → Staff-curious (thresholds sane). XP exists to give feedback, never to gate content.
- Progress views: overall %, per track %, per level %, weak topics (low quiz score), due flashcards, "continue where you left off", "recommended next" (prereqs satisfied, importance-weighted, respects active path).

### 2.3 Topic page UX
Sticky table of contents with read-progress, estimated time, level/importance badges, prereq chips (green if done), "Mark complete" (also auto when quiz passed >= 70% and 80% scrolled), bookmark, personal notes (autosave), flashcards inline + "add to my deck", quiz with instant feedback and explanations, interview-question accordion (hint, then reveal outline), resources list, prev/next in track, keyboard shortcuts (j/k, /, g h, ?), print-friendly CSS, dark/light.

### 2.4 Accessibility and quality bar for the app
Semantic HTML, keyboard-operable, visible focus, WCAG AA contrast in both themes, `prefers-reduced-motion`, responsive (phone to desktop), no layout shift. No external requests at runtime (fonts, CDNs, analytics). Lighthouse a11y >= 95.

## 3. Visualization contract
`viz/<id>.js` calls `SDH.registerViz(id, { title, description, learn:[...>=2 "what to notice"], mount(el, kit) })`. `el` is a div with class `sdh-viz`; build UI inside it with `kit` (h, s, svg, slider, button, select, toggle, stat, log, loop, rng...). Colors ONLY via CSS variables from `css/tokens.css`. Must: be keyboard operable, respect reduced motion (offer step-through instead of animation), handle reset, be deterministic by default (seeded rng) with a "randomize" option, fit 320-980 px width, never throw, never leak timers (return nothing; stop loops if `!el.isConnected`), carry an in-viz one-line instruction, and teach: a viz that merely animates without exposing a controllable cause-and-effect is rejected. Test with `tools/viz-harness.html?id=<id>`.

## 4. Phases

| Phase | Work | Output |
|---|---|---|
| 0 | Plan, spec, validator, build, kit, curriculum (this commit) | Foundation |
| 1 (wave 1) | App core; viz groups A, B, C; library (resources, glossary, paths); first content tracks as quality calibration | Working app + ~70 topics |
| 2 (wave 2) | Remaining content tracks, in parallel | All topics |
| 3 | Editorial pass: cross-link audit, accuracy review agents per track, link verification, glossary<->topic linking | Quality |
| 4 | QA: validate, build, browser test every page and viz, a11y, mobile, localStorage migration, streak edge cases (midnight, timezone, freeze) | Ship |

Calibration rule: after wave 1 lands, review samples against the quality bar and fix the spec / re-brief before launching wave 2.

## 5. Definition of done
`node tools/validate.js` clean (0 errors, warnings triaged) · `node tools/build.js` ok · every topic reachable and renderable · every viz mounts without console errors in dark+light · streak/progress verified across reloads and simulated date changes · resource URLs verified · zero runtime network requests.
