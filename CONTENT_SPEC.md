# Content Specification (the contract every author follows)

Project: **System Design Hub**, a one-stop, offline, no-backend, no-AI site to prepare a beginner for **SDE-2 system design interviews** (HLD + LLD). Progress, streaks, notes and flashcards live in browser `localStorage`.

**The product is the content.** The bar: after reading a topic, a motivated beginner can explain it on a whiteboard, name real systems that use it, state the trade-offs, and survive follow-up questions. Think "DDIA clarity + Alex Xu structure + Gaurav Sen intuition", but original prose. No filler, no marketing tone, no "in today's fast-paced world". Teach.

## 1. Files and registration

- One topic per file: `content/<track-id>/<topic-id>.js`. Topic ids/titles/tracks are FIXED in `tools/curriculum.js`. Do not invent or rename ids.
- Each file is plain browser JS (no imports/exports) calling the global `SDH.addTopic({...})` exactly once.
- Run `node tools/validate.js content/<track>/<id>.js` (or no args for everything) before finishing. Fix every error. Treat warnings as todo.
- Never edit files outside your assignment. Never edit `tools/`, `js/`, `css/`.

## 2. Topic schema

```js
SDH.addTopic({
  id: 'consistent-hashing',            // must match curriculum
  track: 'storage',                    // must match curriculum
  kind: 'concept',                     // 'concept' | 'case-study' | 'lld-problem' | 'cheatsheet'
  title: 'Consistent Hashing',         // must match curriculum
  subtitle: 'One line hook that says what problem it solves',
  level: 2,                            // 1 beginner, 2 intermediate, 3 advanced (curriculum value)
  minutes: 25,                         // honest reading+interaction time
  importance: 3,                       // 1-3: how often it is asked at SDE-2 (curriculum value)
  tags: ['sharding', 'distributed-cache'],
  prereqs: ['sharding-partitioning'],  // topic ids that should be read first (must exist)
  related: ['replication'],            // topic ids worth reading next
  summary: '2-3 sentence plain-English summary for cards and search results.',
  sections: [ { id: 'intuition', title: 'The intuition', blocks: [ ... ] }, ... ],
  takeaways: ['4-8 crisp, self-contained bullet sentences'],
  interviewQuestions: [ { q: '...', level: 'SDE-2', hint: 'one-line nudge', answer: ['bullet outline of a strong answer', '...'] } ],
  quiz: [ { q: 'Scenario-based question', options: ['A','B','C','D'], answer: 2, explain: 'Why correct, and why the tempting wrong answer fails.' } ],
  flashcards: [ { front: 'Question or term', back: 'Concise answer (1-3 sentences)' } ],
  resources: [ { title, url, type, author, why, free: true } ],   // type: article|video|book|paper|docs|course|repo|tool
  viz: ['consistent-hashing'],         // viz ids featured by this topic (from curriculum vizIds), optional
  checked: '2026-12-13',               // date the claims were last checked against sources, optional
  sources: [ { title, url, supports } ],  // pages actually opened while checking; `supports` says which claim
});
```

### Minimum quality gates (validator enforces counts)

| Kind | Words | Sections | Diagram/viz | Quiz | Flashcards | Interview Qs | Takeaways | Resources |
|---|---|---|---|---|---|---|---|---|
| concept | >= 1600 | >= 6 | >= 2 (diagram, sequence or viz) | >= 5 | >= 8 | >= 3 | >= 4 | >= 3 |
| case-study | >= 3200 | >= 9 | >= 3 incl. 1 sequence | >= 5 | >= 8 | >= 4 | >= 5 | >= 3 |
| lld-problem | >= 2200 | >= 8 | >= 2 | >= 5 | >= 6 | >= 3 | >= 4 | >= 2 |
| cheatsheet | >= 1200 | >= 4 | >= 1 | >= 4 | >= 8 | >= 2 | >= 4 | >= 2 |

Quiz rules: 4 options, `answer` is the 0-based index, vary the correct index across questions, wrong options must be plausible (common misconceptions), questions are scenarios or "what happens if", not trivia recall. `explain` is mandatory and teaches.

## 3. Section conventions

**Concept topics** (use these section ids in this order where they apply, add more freely):
1. `intuition` Real-world analogy + the problem this solves. Start with the pain, not the definition. Show what breaks WITHOUT this concept.
2. `how-it-works` Mechanism, step by step, with a diagram/sequence/viz. Concrete numbers and tiny worked examples (e.g. 3 nodes, 6 keys).
3. `variants` Flavors, algorithms or sub-types, usually a `compare` block or `table`.
4. `tradeoffs` What you gain, what you pay. When NOT to use it. Failure modes.
5. `real-world` How named real systems use it (Cassandra, DynamoDB, Kafka, Redis, Netflix, Uber...). Only state facts you are confident of.
6. `in-interviews` When to bring it up, how to say it in 30 seconds, what SDE-2 interviewers probe next, the follow-up traps. Use `callout` kind `interview`.
7. `pitfalls` Common beginner and SDE-2 mistakes.
8. Optional: `numbers` (capacity math), `code` (small illustrative implementation in JS or Java or Python), `going-deeper`.

**Case studies** (`cs-*`), section ids in this order:
`problem` (one paragraph: what we are building and for whom) → `requirements` (functional, non-functional, explicit out-of-scope; as a table/list) → `estimation` (a `calc` block: users, QPS, peak, storage, bandwidth, cache size; every number derived, show assumptions) → `api` (endpoints with request/response, auth, idempotency, pagination) → `data-model` (tables/keys/indexes AND why this database; sharding key) → `high-level-design` (a `diagram` with the full architecture + a `sequence` of the core flows, narrated step by step) → `deep-dive-1`, `deep-dive-2` (the 2-3 hardest sub-problems, each with options compared and a justified choice) → `scaling-bottlenecks` (what breaks at 10x/100x, hot keys, failure handling, caching, consistency choices) → `tradeoffs-alternatives` (what you did not choose and why) → `followups` (the questions interviewers ask next, with answers) → `sde2-bar` (what a "strong hire" answer includes vs. what is merely adequate). Case studies must reuse and LINK concept topics by id with the inline syntax `[[topic-id]]` (rendered as an internal link, e.g. "we use [[consistent-hashing]] to pick the shard").

**LLD problems** (`lld-*`): `problem` → `requirements` (including clarifying questions to ask) → `entities` (nouns → classes, relationships) → `class-diagram` (diagram block or code skeleton) → `design-patterns-used` (which pattern, why, where) → `code` (complete, compiling-quality reference implementation in **Java** using several `code` blocks, 150-400 lines total, thread-safety discussed) → `flows` (sequence block for the key use case) → `extensibility` (how to add X without modifying Y; open/closed) → `concurrency` (race conditions + fix) → `followups` → `sde2-bar`.

## 4. Block types (each block is an object with `t`)

Inline text (in any string field) supports a markdown subset: `**bold**`, `*italic*`, `` `code` ``, `[label](https://url)`, `[[topic-id]]` (internal link). No raw HTML. No headings inside strings.

```js
{ t:'p', text:'Paragraph. Short paragraphs (2-5 sentences).' }
{ t:'h', text:'Sub-heading inside a section' }
{ t:'list', ordered:false, items:['...','...'] }
{ t:'callout', kind:'tip'|'warn'|'note'|'interview'|'sde2'|'analogy', title:'optional', text:'...' }
{ t:'table', head:['A','B'], rows:[['..','..']], caption:'optional' }
{ t:'code', lang:'java'|'js'|'python'|'sql'|'bash'|'yaml'|'json'|'text', code:'...', caption:'optional' }
{ t:'steps', title:'optional', items:[{ title:'Step', text:'What happens' }] }
{ t:'compare', title:'Option A vs B', items:[{ name:'A', pros:['..'], cons:['..'], useWhen:'..' }] }
{ t:'calc', title:'Back-of-envelope: ...', lines:[{ label:'Daily active users', expr:'100M', result:'1e8' }, ...], note:'assumptions & takeaway' }
{ t:'viz', id:'consistent-hashing', caption:'Try adding and removing a node and watch which keys move.' }
{ t:'diagram', caption:'...', dir:'LR'|'TB',
  nodes:[{ id:'c', label:'Client', kind:'client', sub:'optional second line' }, ...],
  edges:[{ from:'c', to:'lb', label:'HTTPS', dashed:false, bidir:false }, ...],
  groups:[{ label:'Region us-east', nodes:['a','b'] }] }       // groups optional
{ t:'sequence', caption:'...', actors:[{ id:'c', label:'Client' }, ...],
  steps:[{ from:'c', to:'s', text:'POST /shorten', dashed:false, note:'optional side note' }, ...] }
```

Diagram node `kind` (controls icon/color): `client user service gateway lb cdn cache db queue stream worker storage search dns external cron` (anything else renders as generic box). Keep diagrams readable: 4-14 nodes, labels under 24 chars, every node has at least one edge, edge ids must exist (validator checks). Prefer several small diagrams over one hairball.

## 5. Writing standards (what "top notch" means here)

1. **Accurate.** If you are not sure of a number, version, or claim about a real system, leave it out or hedge ("on the order of"). Never fabricate benchmarks, company stats, or paper details. Round numbers must be defensible.
2. **Beginner-first, SDE-2-deep.** Define every term on first use. Then go past the definition into the trade-offs and failure modes an SDE-2 candidate must reason about. The beginner should never feel lost; the interviewer should never feel it is shallow.
3. **Concrete.** Tiny worked examples with real numbers beat abstractions. Use the same running example within a topic.
4. **Opinionated where it helps.** Say "default to X unless Y." Interviews reward decisive, justified choices.
5. **Honest about trade-offs.** Every "use X" is paired with the cost of X.
6. **Connected.** Link related topics with `[[id]]`; case studies must link the concepts they use. Mention which famous interview problems use this concept.
7. **Interview-aware.** Include the 30-second spoken version, the follow-ups, and the trap answers.
8. **Original prose.** Do not copy text from books, courses or articles. Ideas are free, sentences are not.
9. **No AI-isms:** no "delve", "it's important to note", "in conclusion", emoji, or rhetorical filler. Use plain, direct, confident language.
10. **Resources are real.** Only list URLs you are confident exist (canonical pages: official docs, original papers, well-known engineering blog posts, famous repos, book home pages). Verify with `curl -sIL -o /dev/null -w "%{http_code}" <url>` when the shell is available; drop any that do not return 200/3xx. For books/videos with unstable URLs, link the publisher/author home page. `why` must say what to take from it in one line. Mix levels: one beginner-friendly, one deep.

## 6. Code in content

Code blocks must be correct and idiomatic. LLD reference code is Java. Short illustrative snippets in concept topics may be JS, Python or Java. No pseudo-code pretending to be real code; if pseudocode, label `lang:'text'`.

## 7. Lists of fixed things

- Tracks, topic ids, titles, levels, importance: `tools/curriculum.js`.
- Viz ids you may reference with `{t:'viz'}`: `allVizIds` in `tools/curriculum.js`. Only reference a viz where it genuinely teaches (the viz owners build them in parallel, so the id will exist).
- Theme tokens for viz authors: `css/tokens.css`.

## 8. Sources

`sources` is evidence, `resources` is further reading. A source must be a page that was opened and that states the claim: official product docs, RFCs and standards (IETF, W3C, NIST, OWASP), original papers, or a company's own engineering blog. Not interview-prep sites, content farms, reposts or memory. Set `checked` only after checking. Write facts in your own words; never copy sentences.
