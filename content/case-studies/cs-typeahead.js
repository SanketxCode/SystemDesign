SDH.addTopic({
  id: "cs-typeahead",
  track: "case-studies",
  kind: "case-study",
  title: "Design Typeahead / Autocomplete",
  subtitle: "Return the ten best completions for a prefix in a few milliseconds, while the ranking quietly learns from billions of searches.",
  level: 2,
  minutes: 45,
  importance: 3,
  tags: ["typeahead", "autocomplete", "trie", "top-k", "prefix-index", "ranking", "stream-processing", "latency", "caching"],
  prereqs: ["caching-fundamentals", "cache-strategies", "back-of-envelope"],
  related: ["distributed-cache", "cdn", "sharding-partitioning", "consistent-hashing", "kafka-deep-dive", "stream-processing", "batch-processing", "lambda-kappa", "probabilistic-structures", "search-engines", "cache-pitfalls", "cs-search-engine"],
  summary: "Typeahead suggests completions as a user types. The winning design precomputes the top-K suggestions for every useful prefix offline, serves them with a single key lookup from a sharded in-memory store behind a CDN and aggressive client caching, and refreshes the data with a batch plus streaming pipeline built from query logs. Latency, not storage, is the constraint: the budget is under 100 ms end to end.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "You type `how to` into a search box and a dropdown instantly offers `how to tie a tie`, `how to lose weight`, `how to screenshot on mac`. Each keystroke triggers a new request; each response must arrive before the user types the next character, or the feature feels broken. We are building the service behind that dropdown for a search engine, an e-commerce site or a map app: given a prefix, return the best handful of complete queries." },
        { t: "p", text: "It is a classic because two ideas collide. The **read path** is brutally latency-sensitive and extremely high volume (every keystroke is a request). The **write path** is slow and statistical: the best suggestions come from counting billions of past searches. The senior insight is to **separate them completely**: do the expensive thinking offline and make serving a dumb, fast key-value lookup. Almost every decision follows from that split." },
        { t: "p", text: "Typeahead is also the usual first stop for the concepts of prefix structures (tries), top-K computation, and combining batch and stream processing ([[stream-processing]], [[batch-processing]], [[lambda-kappa]]). It is related to, but much smaller than, a full search engine ([[cs-search-engine]], [[search-engines]]): it completes queries rather than retrieving documents." },
        { t: "callout", kind: "interview", title: "How to open", text: "Say: 'Two very different workloads: serving prefix lookups at under 100 ms end to end, and building suggestions from query logs. I will make serving a precomputed lookup and put all the intelligence in an offline and streaming pipeline.' Then ask about freshness, personalization and scale." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "Given a prefix, return the top 10 suggested queries, ranked", "Ranking is by popularity by default, with recency and optional personalization."],
          ["Functional", "Suggestions update as new queries trend", "Freshness: a new trending query appears within minutes (not days); the stable ranking can lag by hours."],
          ["Functional", "Filter unsafe or blocked suggestions", "Offensive, legally restricted, or private (PII) queries must never be suggested."],
          ["Functional", "Language and locale aware", "Prefix `ca` suggests different completions in en-US and es-MX."],
          ["Functional", "Optional personalization", "Blend a user's recent searches with global popularity."],
          ["Non-functional", "Latency: server p99 under 10 ms; under 100 ms from sending the request (after the debounce pause) to the list appearing", "Network round trip dominates; client and CDN caching are part of the design."],
          ["Non-functional", "High availability (99.99%)", "Typeahead failure must degrade silently: the search box still works."],
          ["Non-functional", "Scale to hundreds of thousands of requests per second at peak", "Fixed in the estimation."],
          ["Non-functional", "Eventual consistency is fine", "A suggestion list that is minutes or hours stale is acceptable; wrong or unsafe is not."],
          ["Non-functional", "Relevance quality", "Measured by suggestion click-through and keystrokes saved."]
        ], caption: "Requirements. Staleness is acceptable; slowness is not." },
        { t: "h", text: "Explicitly out of scope" },
        { t: "list", ordered: false, items: [
          "**Typo correction and fuzzy matching** (`recieve` suggesting `receive`). Mentioned as an extension: edit-distance automata or a separate spell-correction service.",
          "**Search results.** We only complete the query; retrieving documents is [[cs-search-engine]].",
          "**Semantic or ML-generated suggestions** (neural query completion). A follow-up: the architecture is the same with a different candidate generator and ranker.",
          "**Mid-string matches** (`word` inside `swordfish`). We support prefix matching on whole queries, optionally on word starts.",
          "**Voice input.**"
        ] },
        { t: "h", text: "Clarifying questions to ask" },
        { t: "list", ordered: true, items: [
          "How many users and searches per day? What is the maximum latency the product team will accept?",
          "How fresh must trending queries be: seconds, minutes, or a day?",
          "Is personalization required, or is global popularity enough for version 1?",
          "Which languages and regions? Right-to-left and CJK scripts change tokenization and prefix semantics.",
          "Do we need to match from the start of the query only, or word-prefix matches (`york` -> `new york pizza`)?",
          "How do we handle blocked or sensitive queries, and who maintains the blocklist?"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **100 million daily active users**, **10 searches per user per day** (1 billion searches/day), and each search is preceded by on average **5 suggestion requests** after client-side debouncing (a typed query of about 20 characters would otherwise trigger 20). Peak is **3x** average. The corpus of unique, suggest-worthy queries (after dropping those seen fewer than a threshold of times) is **100 million**, average **25 bytes**. We assume those queries share prefixes heavily, giving about **400 million distinct prefixes** (4 per query; an assumption to validate against real data). Each stored prefix entry holds its top-10 as 4-byte ids plus overhead, about **120 bytes** in total. CDN and browser caches are assumed to answer **60%** of requests (short, popular prefixes)." },
        { t: "calc", title: "Typeahead: QPS, memory, bandwidth, pipeline", lines: [
          { label: "Searches per day", expr: "1e8 x 10", result: "1e9" },
          { label: "Suggestion requests per day (5 per search)", expr: "1e9 x 5", result: "5e9" },
          { label: "Average suggestion QPS", expr: "5e9 / 86,400", result: "~57,900 /s" },
          { label: "Peak QPS (3x)", expr: "57,900 x 3", result: "~173,600 /s (call it 175k)" },
          { label: "Origin QPS after 60% edge/browser hits", expr: "175k x 0.4", result: "~70,000 /s" },
          { label: "Response size (10 suggestions x ~30 B + overhead)", expr: "~300 B payload + ~500 B headers", result: "~0.8 KB" },
          { label: "Peak response bandwidth, before edge caching", expr: "175k x 0.8 KB", result: "140 MB/s = ~1.1 Gbps" },
          { label: "Query dictionary size", expr: "1e8 x (25 B + ~15 B overhead)", result: "~4 GB" },
          { label: "Prefix index entries", expr: "assumption: 4 per query", result: "4e8" },
          { label: "Prefix index memory", expr: "4e8 x 120 B", result: "~48 GB" },
          { label: "Total serving data", expr: "48 GB + 4 GB", result: "~52 GB (fits on one large-memory machine, but we shard for throughput and failure isolation)" },
          { label: "Redis shards at ~20 GB usable each", expr: "52 GB / 20 GB", result: "3 -> use 4 shards, each with 2 replicas (12 instances)" },
          { label: "Origin read load per shard (primary + replicas)", expr: "70,000 / 4", result: "~17,500 /s per shard (well below an assumed ~100k simple ops/s per Redis instance; benchmark it)" },
          { label: "Search events logged per second (avg)", expr: "1e9 / 86,400", result: "~11,600 /s" },
          { label: "Log volume per day (200 B per event)", expr: "1e9 x 200 B", result: "200 GB/day" },
          { label: "Log volume per year", expr: "200 GB x 365", result: "~73 TB/year of raw logs (columnar compression shrinks this several times)" }
        ], note: "The assumptions (5 requests per search, 400M prefixes, 60% edge hit, 120 B per entry) are inputs to state aloud and revisit with real traffic; the arithmetic follows from them." },
        { t: "h", text: "Design consequences" },
        { t: "list", ordered: false, items: [
          "**The data is small.** 52 GB fits in RAM on one machine. Storage is cheap; latency and request volume are the problem. So hold everything in memory and replicate for throughput and availability, not capacity.",
          "**Request volume is high, but lookups are trivial**, so the cost is network and connection handling. Caching at the browser, CDN and edge removes more than half of the requests before they reach us.",
          "**Writes are far cheaper to defer than to do inline.** 11,600 log events per second must never touch the serving path; they flow through a log pipeline and become a new snapshot on a schedule.",
          "**Short prefixes dominate traffic.** `a`, `ap`, `app` account for a disproportionate share of requests (as does the first keystroke of every search), so cache them aggressively and precompute them offline since they are the most expensive to compute online (their subtrees are huge).",
          "**Dictionary of ids, not strings, inside the index** keeps each entry near 120 B instead of several hundred.",
          "**Latency budget:** 100 ms total is roughly 30 to 60 ms of network round trip, under 10 ms on our servers, and the rest for rendering. We have almost no time for computation, which is why computation moves offline."
        ] },
        { t: "viz", id: "estimation-calculator", caption: "Adjust searches per user, the requests-per-search factor from debouncing, and the edge hit ratio to see how strongly client behaviour moves the origin QPS." }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "h", text: "Suggest endpoint" },
        { t: "code", lang: "text", code: "GET /v1/suggest?q=how%20to&limit=10&lang=en&region=US HTTP/1.1\nHost: suggest.example.com\nAccept: application/json\n\nHTTP/1.1 200 OK\nCache-Control: public, max-age=300     (non-personalized responses)\nETag: \"v20240501T0900-3f9a\"\nVary: Accept-Encoding\n\n{\n  \"query\": \"how to\",\n  \"suggestions\": [\n    { \"text\": \"how to tie a tie\" },\n    { \"text\": \"how to lose weight\" },\n    { \"text\": \"how to screenshot on mac\" }\n  ],\n  \"version\": \"20240501T0900\"\n}", caption: "Read API. Responses are tiny and, for non-personalized requests, identical for everyone, which makes them cacheable by the CDN." },
        { t: "list", ordered: false, items: [
          "**Normalisation is part of the contract.** The server lowercases, trims, collapses whitespace and applies Unicode normalisation (NFKC) to `q` before lookup; the client should send the same canonical form so that cache keys match. Maximum `q` length 100 characters; longer returns 400 or an empty list.",
          "**Empty and short prefixes.** An empty `q` returns trending queries (the client shows the user's recents itself); one-character prefixes are served from a very hot cache.",
          "**Caching headers.** Global (non-personalized) responses use `Cache-Control: public, max-age=300` plus `ETag`; the client may revalidate with `If-None-Match` and receive `304`. Personalized responses use `private`, or better, only the personalized *part* is merged on the client (see deep dive 3).",
          "**Errors and degradation.** There is no useful error for typeahead: on failure or timeout return `200` with an empty list or `204`, marked `Cache-Control: no-store` so the CDN does not cache the empty answer, and let the client keep the previous suggestions. 429 with `Retry-After` if a client exceeds its budget (for example 20 requests per second), enforced at the edge ([[rate-limiting-algorithms]]). No pagination: the list is capped at 10.",
          "**Auth.** The global suggest call needs none. A user's recents come from a separate authenticated endpoint, `GET /v1/me/recents`, answered with `Cache-Control: private`. Never merge personal data into a `public` response: the CDN would hand one user's history to another."
        ] },
        { t: "h", text: "Event ingestion (write side)" },
        { t: "code", lang: "json", code: "POST /v1/events\n{\n  \"events\": [\n    { \"type\": \"search_submitted\", \"q\": \"how to tie a tie\", \"ts\": 1714558500123, \"lang\": \"en\", \"region\": \"US\", \"session\": \"s_77\" },\n    { \"type\": \"suggestion_clicked\", \"prefix\": \"how to\", \"q\": \"how to tie a tie\", \"position\": 0, \"ts\": 1714558500456 }\n  ]\n}\n\n202 Accepted", caption: "Batched client beacons or, more commonly, search-service logs. Events go straight to a log stream; the endpoint returns 202 immediately." },
        { t: "p", text: "Use **submitted searches** and **suggestion clicks** as the signal, not raw keystroke prefixes: partial strings pollute the counts. Events are batched by the client, validated cheaply, and published to a stream ([[kafka-deep-dive]]). The endpoint is not idempotent per event; duplicates are tolerated because we aggregate statistically, but a per-session dedupe key helps bot filtering." },
        { t: "h", text: "Admin API" },
        { t: "table", head: ["Endpoint", "Purpose", "Notes"], rows: [
          ["PUT /v1/admin/blocklist/{pattern}", "Block a query or pattern from suggestions", "Propagates to serving within minutes; applied both at build time and as a runtime filter."],
          ["POST /v1/admin/boost", "Pin or boost a suggestion for a prefix (campaigns)", "Audited; expires automatically."],
          ["GET /v1/admin/versions", "List built snapshots and the one being served", "Used for rollback."],
          ["POST /v1/admin/versions/{id}:rollback", "Serve a previous snapshot", "Instant: pointer flip, no rebuild."]
        ], caption: "Operator endpoints. Rollback and blocklists are essential in production." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage choice",
      blocks: [
        { t: "p", text: "Three kinds of data with very different needs: **raw events** (huge, append-only, analytical), **aggregates** (counts per query per time bucket) and **the serving index** (small, hot, read-only between snapshots)." },
        { t: "table", head: ["Data", "Store", "Shape", "Why"], rows: [
          ["Raw search events", "Kafka then object storage (Parquet)", "(ts, query, user hash, lang, region, session)", "200 GB/day append-only; replayable for recomputation ([[kafka-deep-dive]], [[object-storage]])."],
          ["Aggregates", "Warehouse tables / key-value store", "query_counts(query, lang, region, day, count) and a rolling window store for streaming counts", "Batch jobs scan these; the stream job keeps hot counts in state ([[olap-data-warehouse]])."],
          ["Query dictionary", "Serving store", "id -> text, flags (blocked, adult), global score", "Dedupes strings; lets prefix entries hold 4-byte ids."],
          ["Prefix index (serving)", "Redis Cluster (or custom in-memory service)", "key `sug:{lang}:{prefix}` -> packed list of top-10 (id, score)", "One O(1) lookup per request; shardable by key hash ([[distributed-cache]])."],
          ["User recents", "Redis or wide-column store", "key `recent:{user_id}` -> last 20 queries with timestamps", "Personalization overlay; small per user."],
          ["Blocklist and boosts", "Relational DB + pushed to serving", "pattern, reason, expires_at", "Small, audited, strongly consistent source of truth."],
          ["Snapshot registry", "Relational DB or etcd", "version, built_at, status, checksum", "Which snapshot is live, enabling atomic swap and rollback."]
        ], caption: "Data stores by workload." },
        { t: "h", text: "Choosing the serving data structure" },
        { t: "compare", title: "Ways to answer 'top 10 completions for this prefix'", items: [
          { name: "Plain trie, compute top-K by walking the subtree", pros: ["Natural and easy to explain; compact for sharing prefixes."], cons: ["For a short prefix like `a`, the subtree contains millions of queries; scanning it per request is far over a 10 ms budget.", "A pointer-based trie of 100M strings of average length 25 can need billions of nodes and tens of GB of pointers."], useWhen: "Tiny dictionaries (a few thousand terms), or as an offline build structure." },
          { name: "Trie with the top-K list stored at every node (precomputed)", pros: ["O(L) lookup: walk L characters, read the node's list; no subtree scan.", "Updates are bottom-up; works for single-machine in-memory servers."], cons: ["Memory grows by K entries per node; the structure is a pointer graph that is awkward to shard (a request must reach the machine holding that part of the trie).", "Rebuilding or patching live is intricate."], useWhen: "A single in-memory service per language with moderate data." },
          { name: "Hash map: prefix -> precomputed top-K list (chosen)", pros: ["One key lookup, O(1) average, regardless of prefix length or subtree size.", "Every prefix is independent, so the map shards perfectly by hash of the prefix with no cross-shard traversal.", "Trivially stored in Redis, cached at the CDN keyed by the URL, or loaded in memory; snapshot is just a file.", "Builds from an offline trie or from sorted data with a simple algorithm."], cons: ["More memory than a trie (prefix strings are duplicated), mitigated by storing ids and truncating keys beyond length 20 or so.", "Updating a popular query touches every prefix of it (about 25 keys), so updates are done in batches, not per event."], useWhen: "Default for large-scale typeahead." },
          { name: "FST / finite-state transducer or Elasticsearch completion suggester", pros: ["Extremely compact; supports prefix search and weights; battle-tested in Lucene ([[search-engines]]).", "Good if you already run Elasticsearch."], cons: ["Rebuilt per segment; harder to push global real-time updates; less control over ranking blends.", "Another cluster with its own operational cost for what is a key-value lookup."], useWhen: "Smaller scale or when the search stack already provides it." },
          { name: "SQL `LIKE 'abc%'` with an index", pros: ["Zero new infrastructure."], cons: ["A B-tree range scan then sort by count per request: far too slow at 70k QPS; no precomputed ranking."], useWhen: "Prototype only." }
        ] },
        { t: "p", text: "**Decision: a precomputed hash map from `(lang, prefix)` to top-K, built offline, served from a sharded in-memory store.** The shard key is the hash of the full prefix key. Because every entry stands alone, there is no 'subtree' to keep together, and traffic skew toward short prefixes is handled by replication and edge caching rather than by shard design (the few hundred hottest keys are cached at the edge and in an in-process cache on each server)." },
        { t: "callout", kind: "tip", title: "Storing ids, not strings", text: "A prefix entry stores `[id1, id2, ... id10]` plus scores; the application resolves ids through a dictionary replicated on every serving node. This cuts memory, makes blocklist changes effective (blocking id 481 removes it everywhere), and lets you re-rank without rewriting 400M entries, because scores can live in the dictionary. For the very hottest prefixes it is fine to store the denormalised strings to avoid a second lookup." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design: naive, scaled, hardened",
      blocks: [
        { t: "h", text: "Version 1: query the database" },
        { t: "p", text: "Keep a table `queries(text, count)` with an index on `text`. For each request run `SELECT text FROM queries WHERE text LIKE 'app%' ORDER BY count DESC LIMIT 10`. It works with 10,000 queries. With 100 million, the prefix `a` matches millions of rows that must be ranked per keystroke; the database melts at a few hundred requests per second, and every keystroke from every user is a database query." },
        { t: "h", text: "Version 2: precompute and cache" },
        { t: "list", ordered: true, items: [
          "Precompute the top-K for each prefix offline into a prefix-to-list map (the data model above).",
          "Serve from a sharded in-memory store with replicas for throughput and availability.",
          "Add a **CDN and browser cache** ([[cdn]]) because suggestions for a prefix are identical for everyone and change slowly.",
          "Add **client-side debouncing** (wait 100 to 150 ms after the last keystroke) and **local caching** of previous results (a backspace to `ap` is answered from the list already fetched for `ap`).",
          "Build the snapshot offline from logs and swap it in atomically."
        ] },
        { t: "h", text: "Version 3: hardened" },
        { t: "list", ordered: true, items: [
          "A **streaming path** adds trending queries within minutes, merged over the hourly snapshot.",
          "A **filtering stage** removes blocked and sensitive queries at build time and a **runtime blocklist** catches late additions.",
          "**Personalization overlay** merged at the edge or on the client from per-user recents.",
          "**Multi-region serving** with regional index builds for language and locale.",
          "**Graceful degradation**: if serving or the CDN fails, the search box still works without suggestions.",
          "**Quality monitoring**: click-through and 'keystrokes saved' guard against ranking regressions on new snapshots."
        ] },
        { t: "diagram", dir: "LR", caption: "Typeahead architecture. The read path is a cached key lookup; the write path is an asynchronous log, aggregation and snapshot build pipeline.", nodes: [
          { id: "u", label: "Browser / app", kind: "client", sub: "debounce + local cache" },
          { id: "cdn", label: "CDN / edge cache", kind: "cdn", sub: "prefix responses, 60% hit" },
          { id: "lb", label: "Load balancer", kind: "lb" },
          { id: "api", label: "Suggest service", kind: "service", sub: "stateless; merge + filter" },
          { id: "idx", label: "Prefix index (Redis)", kind: "cache", sub: "sharded, replicated" },
          { id: "usr", label: "User recents", kind: "db", sub: "personalization" },
          { id: "log", label: "Search service logs", kind: "service" },
          { id: "k", label: "Kafka", kind: "stream", sub: "search events" },
          { id: "str", label: "Stream aggregator", kind: "worker", sub: "trending, 5-min windows" },
          { id: "bat", label: "Batch builder", kind: "worker", sub: "Spark: counts, top-K per prefix" },
          { id: "lake", label: "Object storage", kind: "storage", sub: "raw logs, snapshots" }
        ], edges: [
          { from: "u", to: "cdn", label: "GET /suggest?q=" },
          { from: "cdn", to: "lb", label: "miss" },
          { from: "lb", to: "api" },
          { from: "api", to: "idx", label: "1 key lookup" },
          { from: "api", to: "usr", label: "recents sync (private)", dashed: true },
          { from: "u", to: "log", label: "search submitted", dashed: true },
          { from: "log", to: "k", dashed: true },
          { from: "k", to: "str" },
          { from: "k", to: "lake", dashed: true },
          { from: "lake", to: "bat" },
          { from: "bat", to: "idx", label: "load snapshot (atomic swap)" },
          { from: "str", to: "idx", label: "trending overlay", dashed: true }
        ] },
        { t: "h", text: "Core flow 1: serving a keystroke" },
        { t: "sequence", caption: "A suggestion request, from the keystroke to the dropdown.", actors: [{ id: "b", label: "Browser" }, { id: "c", label: "CDN" }, { id: "s", label: "Suggest service" }, { id: "i", label: "Prefix index shard" }, { id: "u", label: "User recents" }], steps: [
          { from: "b", to: "b", text: "keystroke 'a','p','p'; debounce 120 ms; check local cache for 'app'", note: "local hit means no request at all" },
          { from: "b", to: "c", text: "GET /suggest?q=app&lang=en" },
          { from: "c", to: "b", text: "HIT: cached list (max-age 300 s)", dashed: true, note: "about 60% of requests end here" },
          { from: "c", to: "s", text: "MISS: forward" },
          { from: "s", to: "s", text: "normalise 'app', pick shard = hash(en:app)" },
          { from: "s", to: "i", text: "GET sug:en:app" },
          { from: "i", to: "s", text: "[id12, id7, id99, ...] + scores", dashed: true },
                    { from: "s", to: "s", text: "resolve ids, drop blocklisted, cut to 10" },
          { from: "s", to: "c", text: "200 JSON + Cache-Control", dashed: true },
          { from: "c", to: "b", text: "list returned", dashed: true },
          { from: "b", to: "s", text: "once per session: GET /v1/me/recents (private, not CDN cached)", dashed: true },
          { from: "s", to: "u", text: "read this user's recents", dashed: true },
          { from: "b", to: "b", text: "merge matching local recents above the global list and render" }
        ] },
        { t: "p", text: "Narration. The client already removed most requests: debouncing and a local prefix cache. The CDN removes another large share because the response for `app` is the same for everyone. On a miss, the service does one in-memory key lookup, a dictionary resolution and a runtime blocklist filter, then returns a small JSON; the client merges in the user's recents. Nothing in this path touches a database, does a scan, or ranks anything." },
        { t: "h", text: "Core flow 2: from searches to suggestions" },
        { t: "sequence", caption: "The update path: logs, aggregation, build, and atomic publish.", actors: [{ id: "s", label: "Search service" }, { id: "k", label: "Kafka" }, { id: "w", label: "Stream job" }, { id: "b", label: "Batch builder" }, { id: "i", label: "Prefix index" }], steps: [
          { from: "s", to: "k", text: "publish search_submitted events", note: "async; never blocks the search request" },
          { from: "k", to: "w", text: "consume; filter bots/PII; count per query in 5-minute windows" },
          { from: "w", to: "i", text: "write trending overlay for fast risers", dashed: true, note: "small set; merged at read time" },
          { from: "k", to: "b", text: "land raw events in object storage (hourly files)", dashed: true },
          { from: "b", to: "b", text: "aggregate with exponential decay; drop blocked and rare queries; build top-10 for each prefix of each query" },
          { from: "b", to: "i", text: "load snapshot vN into a shadow keyspace", note: "validated: size, checksum, sample quality checks" },
          { from: "b", to: "i", text: "flip pointer vN-1 -> vN atomically (rollback = flip back)", dashed: true }
        ] },
        { t: "p", text: "Narration. Two cadences. The **batch** path recomputes the stable ranking from all history (decayed) every hour or day and rebuilds the whole prefix index into a shadow keyspace; a pointer flip makes it live, and flipping back is a rollback. The **stream** path catches sudden spikes (an event happening right now) and publishes a small overlay of rising queries that the suggest service merges with the snapshot's list. This is the lambda-style split of [[lambda-kappa]] with the two views merged at read time." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: building the prefix index and the top-K",
      blocks: [
        { t: "h", text: "The offline build" },
        { t: "p", text: "Input: aggregated `(query, score)` for 100M queries. Output: for each prefix of each query, the 10 highest-scoring queries that start with it. Two practical algorithms:" },
        { t: "steps", title: "Building top-K per prefix", items: [
          { title: "Approach A: trie with bottom-up top-K merge", text: "Insert all queries into a (compressed) trie. At each leaf, the top-K list is the query itself. At an internal node, the list is the top 10 of the merged lists of its children plus the node's own terminal query. A post-order traversal fills every node in time proportional to nodes x K log K. Then emit `prefix -> list` for each node. This is simple and memory-bound; it is how you would code it in an interview." },
          { title: "Approach B: distributed map/reduce", text: "Map each (query, score) to up to L pairs `(prefix, (score, query))` for every prefix of length 1 to L. Group by prefix and keep the top 10 per group with a bounded heap in the reducer (a combiner keeps a local top 10 to cut shuffle size). This scales across a cluster in Spark with no giant in-memory trie. Shuffle volume is 100M queries x ~25 prefixes = 2.5 billion pairs, still comfortable for a batch job ([[batch-processing]])." },
          { title: "Prune the prefix set", text: "Do not store every prefix. Skip prefixes of length above about 20 characters (the user has typed nearly everything). Skip a prefix whose top-K equals that of its one-character-shorter parent (a chain of identical entries): on a miss the server trims the last character, looks up again and filters the list to the typed prefix. Or store them all if memory allows. Skip prefixes with fewer than a threshold of total searches. Pruning reduces the 400M estimate substantially in practice." },
          { title: "Tie-breaks and stability", text: "Ties on score are broken deterministically (shorter query first, then lexicographic) so that the list does not flicker between builds, which makes user experience calmer and CDN caches more effective." }
        ] },
        { t: "h", text: "What does 'top' mean? Ranking" },
        { t: "p", text: "Pure frequency over all time is a poor ranker: `weather` from three years ago still outranks a breaking news query. Combine signals into a score:" },
        { t: "table", head: ["Signal", "How it enters", "Why"], rows: [
          ["Decayed frequency", "score = sum over days of count(day) x 0.5^(age_days / half_life), half-life 7 to 30 days", "Popularity with recency; old fads fade."],
          ["Recent velocity (trending)", "Short-window rate compared with baseline; boost if the ratio is high", "Surfaces breaking events within minutes (stream path)."],
          ["Suggestion click-through", "Observed CTR of the suggestion when shown for the prefix, with smoothing", "Rewards suggestions users actually accept; fixes popular-but-unhelpful completions."],
          ["Locale and language", "Separate index per (lang, region), or a per-region score map", "`football` means different sports in different countries."],
          ["Quality filters", "Removal: blocked, adult (unless allowed), too short, PII patterns (emails, phone numbers), one-off long strings", "Safety and legal; prevents leaking private data through suggestions."],
          ["Personalization", "Blend with the user's recent and frequent queries at read time", "Strong lift for returning users; see deep dive 3."]
        ], caption: "Ranking signals. Keep the production scorer simple and explainable; change one thing at a time and measure." },
        { t: "p", text: "In an interview, offer: `score = decayed_count x quality_multiplier`, then say what you would add with data (CTR, trending, personalization) and how you would evaluate it offline (replay logs: did the query the user eventually submitted appear in the top 10 for each prefix they typed? mean reciprocal rank, keystrokes saved) and online (A/B on suggestion CTR and abandon rate)." },
        { t: "h", text: "Approximate counting at scale" },
        { t: "p", text: "Exact counts over billions of events per day are fine in a batch job (a group-by). For the **stream path**, where state must stay small and fast, use a **Count-Min Sketch** for frequency estimates plus a **heavy-hitters** structure (Space-Saving or a min-heap of candidates) to track the top queries per window without keeping every distinct query in memory ([[probabilistic-structures]]). Error is bounded and acceptable because we only care about the top. A Bloom filter at ingestion can drop one-off long-tail queries until they have been seen twice, which both saves memory and keeps rare, possibly private strings out of the index." },
        { t: "callout", kind: "warn", title: "Privacy and manipulation", text: "A query seen by one person can be that person's name, address or an email. Only index queries searched by at least k distinct users (for example 20 to 50), and count unique users rather than raw submissions so one bot cannot push a spam query to the top. Add rate limits and bot filtering at ingestion. Suggestions are a public surface that coordinated groups will try to game (search bombing); the blocklist, k-anonymity threshold and anomaly detection on velocity are the defences." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: freshness, batch plus stream, and safe publishing",
      blocks: [
        { t: "p", text: "The snapshot is perfect for stable queries and hopeless for 'what happened ten minutes ago'. Freshness requirements differ by suggestion class, so use different mechanisms." },
        { t: "compare", title: "Update strategies", items: [
          { name: "Batch rebuild only (daily/hourly)", pros: ["Simple, reproducible, cheap; full recompute fixes any bad data; easy rollback.", "Atomic snapshot gives consistent behaviour across shards."], cons: ["Stale for breaking events: a trending query appears hours late."], useWhen: "Baseline for every design; sufficient for e-commerce and enterprise search." },
          { name: "Stream updates directly into the index (per event)", pros: ["Fresh within seconds."], cons: ["Every query event touches about 25 prefix entries; at 11,600 events/s that is ~290k writes/s into the serving store, the same order as the read load and contending with it.", "Top-K maintenance per prefix needs reading and rewriting lists; hot prefixes become write hot spots; harder to keep a consistent, rollback-able state."], useWhen: "Rarely worth it at this scale." },
          { name: "Batch snapshot + small streaming overlay (chosen)", pros: ["The overlay contains only the few thousand fastest-rising queries; the service merges it at read time (look up overlay by prefix, merge into top 10).", "Serving load barely changes; the snapshot stays authoritative and rollback-able.", "Freshness in minutes where it matters."], cons: ["Two pipelines to build and monitor; merging logic and consistent ordering between the two.", "Overlay entries need their own TTL so they expire after the spike."], useWhen: "Default for search engines, social media and news." },
          { name: "Kappa: stream only, with replay for rebuilds", pros: ["One code path ([[lambda-kappa]])."], cons: ["Full-history decayed aggregation in a stream job is heavy; correctness depends on exactly-once state management ([[stream-processing]])."], useWhen: "Teams with mature streaming infrastructure." }
        ] },
        { t: "h", text: "The streaming overlay in detail" },
        { t: "list", ordered: false, items: [
          "**Windowing.** The stream job counts queries in 5-minute tumbling or 1-minute sliding windows keyed by (lang, region, query) and compares to a baseline (the same query's rate over the previous days stored in a lookup).",
          "**Trending score.** `velocity = current_rate / (baseline_rate + epsilon)`, with a minimum absolute count and a minimum number of distinct users. Queries passing thresholds enter the overlay with a TTL (for example 2 hours).",
          "**Merge at read time.** For prefix `ele`, the service fetches the snapshot's list and the overlay's matching entries (overlay stored as its own prefix map, also small) and merges by score, capping the overlay's share (for example at most 2 of 10 slots) so a spike cannot take over the list.",
          "**Delivery semantics.** At-least-once is fine; counts are statistical and the windowed job writes idempotent overlay entries keyed by query and window ([[delivery-semantics]]).",
          "**Event-time versus processing-time.** Use event time with a small allowed lateness; mobile clients batch events, so some arrive minutes late ([[stream-processing]])."
        ] },
        { t: "h", text: "Publishing a snapshot safely" },
        { t: "steps", title: "Atomic swap with validation", items: [
          { title: "Build into a shadow keyspace", text: "The batch job writes `sug:v42:{lang}:{prefix}` while production reads `sug:v41:...`. Nothing the user sees changes during the load, which can take tens of minutes." },
          { title: "Validate", text: "Checks before publishing: entry count within 5% of the previous build, no empty top lists for top-1,000 prefixes, checksum equals manifest, blocked queries absent, offline quality metric (mean reciprocal rank on yesterday's searches) not worse than the previous build by more than a threshold, p99 lookup latency on the new keyspace." },
          { title: "Flip the pointer", text: "A single key `sug:live_version = v42` in a consistent config store (or each server's config) is updated. Suggest servers read it with a short TTL and construct keys with the version; the CDN cache key includes the version or relies on a 5-minute TTL so stale responses age out." },
          { title: "Keep N previous versions", text: "Rollback is flipping the pointer back. Old keyspaces are deleted after a retention window, balancing memory cost (each version is about 52 GB) against safety. In Redis this means temporary doubling of memory during the swap, so capacity planning must include it (two versions, about 104 GB, do not fit in the 4 x 20 GB from the estimate; plan about 6 shards or larger instances); custom in-process indexes loaded from files avoid the doubling by swapping a pointer to a memory-mapped file." },
          { title: "Canary", text: "Route 1% of traffic to the new version first (version chosen by hash of user id) and compare suggestion CTR and latency before the full flip ([[deployment-strategies]])." }
        ] },
        { t: "p", text: "The blocklist is the exception to the batch cadence: a harmful suggestion must disappear in minutes, not at the next rebuild. Blocklist changes are pushed to every suggest server (config watch) and applied as a **runtime filter** on the resolved suggestions, while the next build removes them permanently. Because top-10 lists contain a few spare entries (store top-15 and show 10), filtering a blocked item still leaves a full list." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: the latency budget, caching layers, sharding and personalization",
      blocks: [
        { t: "h", text: "Where do the 100 milliseconds go?" },
        { t: "table", head: ["Stage", "Budget", "How we protect it"], rows: [
          ["Keystroke to request sent", "0 to 150 ms (debounce, deliberate)", "Debounce 100 to 150 ms; cancel in-flight requests when a new keystroke arrives; do not send for prefixes already cached."],
          ["Network round trip to nearest edge", "20 to 50 ms", "Edge servers or a CDN close to users; HTTP/2 or HTTP/3 with connection reuse and TLS session resumption to avoid handshakes ([[http-evolution]], [[tcp-udp]])."],
          ["Edge cache lookup", "1 to 2 ms", "Cache key normalised: `/suggest?q=<canonical>&lang=&region=`; strip irrelevant query parameters."],
          ["Suggest service (miss)", "2 to 5 ms", "Stateless; one Redis lookup (budget about 1 ms within a zone), dictionary lookups from local memory, filter, serialise."],
          ["Render", "5 to 10 ms", "Small payload (under 1 KB), gzip or brotli."]
        ], caption: "Latency budget for an interactive feel. Debounce time is deliberately not counted in the server's p99." },
        { t: "h", text: "Caching, layer by layer" },
        { t: "list", ordered: false, items: [
          "**Client:** an in-memory map of prefix to results for the session, so backspacing reuses the list already fetched for the shorter prefix (a longer prefix's list cannot answer a shorter one); if the previous response contained fewer than 10 results, a longer prefix can be answered locally by filtering (the matches for `appl` are a subset of those for `app` when the list was complete). Persist a few hundred most-recent entries in local storage.",
          "**CDN/edge:** global responses cache for 5 minutes (`max-age=300`) with `stale-while-revalidate`. The hit ratio is high for short prefixes (the top 10,000 prefixes may account for a large share of traffic) and low for long, rare ones; that is fine because long prefixes are cheap on the origin.",
          "**Suggest service in-process cache:** a bounded LRU of the hottest few hundred thousand prefix entries with 10 to 60 second TTL, shielding Redis from the worst skew ([[cache-eviction]]).",
          "**Redis (the index):** the data itself, replicated.",
          "**Invalidation:** none beyond TTL. Snapshot versions change the cache key or let TTLs expire; blocklist changes apply at runtime filtering in the suggest service, so a blocked suggestion can remain in an edge response for up to the TTL. For urgent removals, issue a purge for the affected prefixes ([[cache-strategies]], [[cache-pitfalls]])."
        ] },
        { t: "h", text: "Sharding the index" },
        { t: "p", text: "At 52 GB the index fits on one machine, so sharding is for throughput and fault isolation, and for the day the corpus grows 10x. The shard function is `hash(lang + ':' + prefix) mod S`, or Redis Cluster slots (CRC16 of the key). Because each entry is independent, this yields near-uniform data distribution and no cross-shard queries ([[sharding-partitioning]], [[consistent-hashing]])." },
        { t: "p", text: "**The alternative many candidates propose, sharding by the first character or by prefix range,** is a trap: letter frequency is highly skewed (many more queries start with `s` than `x`), and the most-requested keys (`a`, `s`, `the`) would pile onto few shards. Range sharding also splits unevenly as data grows, requiring rebalancing ([[resharding-hotspots]]). Hashing the full prefix key gives uniform load; the hot individual keys are tamed by caches and replicas instead." },
        { t: "p", text: "**Hot keys.** The top few hundred prefixes (`a`, `b`, ..., `th`, `how`) receive huge traffic. Handle with: edge cache, in-process cache in the suggest service, read replicas (reads spread across 3 replicas per shard), and, if needed, client-side bundling of single-character results into the app so they are never requested at all (ship them with the page)." },
        { t: "h", text: "Personalization without breaking the cache" },
        { t: "p", text: "Per-user results cannot be cached publicly, and one personalized response per user per keystroke would collapse the CDN hit ratio. The standard separation:" },
        { t: "compare", title: "Where to merge personal suggestions", items: [
          { name: "Server-side merge per request", pros: ["Client stays simple; can combine arbitrary signals."], cons: ["Responses become `private`, so the CDN cannot cache them; origin QPS rises from 70k to near 175k at peak; each request does an extra user-store lookup."], useWhen: "When personalization is the core of the product and traffic is lower." },
          { name: "Client-side merge (chosen for recents)", pros: ["Global response stays cacheable and identical for everyone; the client already holds the user's recent searches locally (or fetches them once per session) and merges the top 1 to 3 matching recents above the global list.", "No extra server latency; works offline for recents."], cons: ["Only simple signals fit on the client (recent history); heavy ML personalization does not.", "Must keep recents in sync across devices via a separate endpoint if needed."], useWhen: "Default for 'your recent searches' behaviour." },
          { name: "Edge-side merge (Edge Workers)", pros: ["Cache global at the edge and merge in an edge function using a small per-user token."], cons: ["More complexity and vendor-specific; edge data access limits."], useWhen: "When client trust or bundle size is an issue." }
        ] },
        { t: "p", text: "Heavier personalization (topics, location, past clicks) can adjust ranking server-side for logged-in users on a bypass path that is not CDN-cached; accept the higher origin load for that segment." },
        { t: "h", text: "Failure handling and graceful degradation" },
        { t: "list", ordered: false, items: [
          "**Index shard down:** replicas serve reads; if all replicas of a shard fail, the suggest service returns an empty list for those prefixes only (hash sharding means only that fraction is affected) and falls back to the in-process cache. The search box continues to work.",
          "**Suggest service slow:** a client timeout of 200 to 300 ms and cancelation of stale requests; the service enforces a 20 ms internal deadline and returns what it has ([[timeouts-load-shedding]], [[circuit-breaker-bulkhead]]).",
          "**Bad snapshot:** validation gates before the flip; rollback is a pointer flip; canary on 1% of traffic.",
          "**Region failure:** serve from another region's index; each region holds its own built snapshots for its languages.",
          "**Overload:** shed load by returning empty responses to the lowest-priority clients before affecting search itself; typeahead is a luxury feature, search is the product."
        ] }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling, failure handling and bottlenecks",
      blocks: [
        { t: "table", head: ["Scale", "What breaks first", "Fix"], rows: [
          ["10x traffic (1.75M peak QPS)", "Origin QPS even after CDN; Redis connection counts; load balancer", "More edge capacity and longer TTLs for popular prefixes; more read replicas; connection pooling; in-process caches; client debouncing tuned upward."],
          ["10x corpus (1B queries, ~500 GB index)", "Memory per shard; build time; snapshot load time", "More shards (hash of prefix scales linearly); prune prefixes and store only length <= 15 to 20; compress ids; build with distributed MapReduce and load shards in parallel; tier: hot prefixes in RAM, cold in SSD-backed store."],
          ["New languages and scripts", "Tokenisation and prefix definitions differ (CJK has no spaces; Arabic and Hebrew are right to left; accents and case folding)", "Per-language normalisation and analysers, separate indexes per language, and character-level prefixes for CJK with word-level segmentation where available."],
          ["Skewed events (World Cup final)", "A single prefix like `wor` gets enormous traffic", "Edge cache with short TTL, overlay for trending, per-key replication."],
          ["Build time exceeds the refresh interval", "Snapshots lag", "Incremental builds: recompute only prefixes whose queries changed rank; or split by language and build in parallel."],
          ["Abuse (search bombing, scraping suggestions)", "Poisoned suggestions; scraped data", "Unique-user thresholds, bot filtering, velocity anomaly detection, rate limits per IP and key, blocklist tooling."]
        ], caption: "Scale and failure matrix." },
        { t: "h", text: "Consistency choices" },
        { t: "p", text: "Typeahead is **eventually consistent by design** and nobody can tell: two users may briefly see different lists for the same prefix when a snapshot flips (different edges and shards swapping at slightly different moments), which is invisible. The only correctness requirements are safety ones (blocked terms) and no half-built state, which the atomic pointer swap provides. Contrast with systems that need read-your-writes ([[replication-lag-patterns]]); here a user's own search does not need to appear in the suggestions for hours, except for their personal recents, which the client records immediately." },
        { t: "h", text: "Multi-region" },
        { t: "p", text: "Build snapshots per region and language from the relevant slice of logs (plus a global blend for rare queries), copy them to each region, and serve locally. Regions are independent at read time. For failover, any region can serve any other region's language at higher latency from a replica of the artefacts in object storage ([[multi-region-architecture]])." },
        { t: "h", text: "Cost" },
        { t: "p", text: "The index is cheap (about 52 GB, three copies of it, so roughly 160 GB of RAM across 12 instances before swap headroom; at most low thousands of dollars a month at cloud memory prices, an assumption to confirm); the bulk of the cost is edge bandwidth and the batch pipeline compute. A longer CDN TTL and fewer requests per search (debouncing, local filtering) reduce both." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives we did not choose",
      blocks: [
        { t: "table", head: ["Alternative", "Why not chosen", "When it wins"], rows: [
          ["Compute top-K at query time from a trie", "Subtree scans for short prefixes blow the latency budget; CPU per request.", "Tiny dictionaries (a few thousand entries), local in-app autocomplete."],
          ["Trie with top-K at each node held in one service", "Pointer-heavy memory; hard to shard and to swap atomically.", "Single-machine deployments; embedded apps."],
          ["Elasticsearch completion suggester (FST)", "Less control over ranking blends and global real-time updates; another cluster.", "You already run Elasticsearch and need moderate scale and fuzzy matching."],
          ["Direct per-event updates into the serving index", "Write amplification of about 25 keys per event, contention with reads; harder rollback.", "Very small corpora with extreme freshness needs."],
          ["Range sharding by first letter", "Skewed letter frequency; hot shards.", "Never preferred over hash-of-prefix sharding."],
          ["Server-side personalization for all traffic", "Breaks CDN cacheability; origin QPS 2.5x higher.", "Products where personalization dominates relevance."],
          ["Neural/ML query completion (generative)", "Latency and cost per request; harder to filter; needs a fallback anyway.", "Conversational or long-tail queries; combine with this index as candidate source and cache."],
          ["Suggest from document titles (not queries)", "Cold start only; ignores demand.", "New sites without query logs; bootstrap before logs accumulate."]
        ], caption: "What we rejected and when it wins." },
        { t: "p", text: "The principle behind the whole design: **spend compute where it is cheap (offline, once) and spend nothing where it is expensive (per keystroke)**. Everything else is plumbing to keep the precomputed result fresh, safe and fast to reach." }
      ]
    },
    {
      id: "followups",
      title: "Interviewer follow-ups with strong answers",
      blocks: [
        { t: "h", text: "1. Why not just use a trie in memory on each server?" },
        { t: "p", text: "It is a fine answer at small scale, and the trie is how we compute the top-K offline. In production the plain trie fails on short prefixes (the subtree is huge, so you need top-K stored at every node), it is pointer-heavy (tens of GB for 100M strings), and sharding a trie by prefix range gives skewed shards. A hash map from prefix to top-K shards perfectly by hash and is a single lookup." },
        { t: "h", text: "2. How do you make new trending queries appear quickly?" },
        { t: "p", text: "A streaming job counts queries in short windows, compares with a baseline, and writes a small overlay of rising queries with a TTL. The suggest service merges the overlay with the batch top-K at read time, capping the overlay to a couple of slots. The batch snapshot stays the stable source of truth." },
        { t: "h", text: "3. How do you prevent offensive or private suggestions?" },
        { t: "p", text: "Layers: only index queries searched by at least k distinct users (privacy), a content filter and blocklist at build time, a runtime blocklist applied to resolved suggestions with a few spare entries per list, PII pattern detection, human-managed overrides, and a monitoring pipeline to find and remove new bad suggestions fast. Edge caches add up to the TTL of staleness, so provide a purge path for urgent cases." },
        { t: "h", text: "4. What if one prefix is extremely hot, like 'a'?" },
        { t: "p", text: "It is cached in the browser, the CDN and each suggest instance, and replicated on read replicas. Single characters can even ship with the client bundle. A hot key is a cache problem, not a sharding problem, which is why the shard function is a uniform hash." },
        { t: "h", text: "5. How do you handle typos?" },
        { t: "p", text: "Out of scope for the main path, but: add a spell-correction layer using edit distance over the dictionary (Levenshtein automata, or n-gram candidate generation with the query log's own corrections as training data) and fall back to it when the prefix has no or few completions. Keep it off the hot path for well-formed prefixes." },
        { t: "h", text: "6. How do you evaluate whether a new ranking is better?" },
        { t: "p", text: "Offline: replay yesterday's searches and measure mean reciprocal rank and keystrokes saved for the final query across all its prefixes. Online: A/B test at the snapshot level (canary 1 percent to 10 percent) measuring suggestion CTR, searches per session and abandonment, with guardrails on latency and safety flags." },
        { t: "h", text: "7. Can we support matching in the middle of the query (word-prefix)?" },
        { t: "p", text: "Yes: also index each query under the prefixes of each of its words, such as `york` pointing to `new york pizza`, so the build emits extra keys with a score penalty, and the serving path is unchanged. The cost is a multiplier on index size (roughly the average number of words per query), which you bound by indexing only word starts for the first few words." },
        { t: "h", text: "8. How would you support multiple languages with one codebase?" },
        { t: "p", text: "Per-language normalisation (case folding, accents, Unicode normalisation), per-language dictionaries and indexes keyed by `lang`, segmentation for languages without spaces, and locale-aware ranking. The architecture is unchanged: only the build's tokenisation and the key prefix differ." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "table", head: ["Dimension", "Merely adequate", "Strong hire"], rows: [
          ["Framing", "Starts with a trie.", "Splits the problem into a latency-critical read path and an offline/streaming write path before choosing a structure."],
          ["Estimation", "Computes QPS.", "Includes debouncing and edge hit ratio in the QPS, sizes memory (about 52 GB), and concludes data is small and latency is the constraint."],
          ["Data structure", "Trie, top-K by traversal.", "Explains why per-request traversal fails for short prefixes, precomputes top-K, picks a prefix-keyed hash map, and justifies hash sharding over first-letter sharding."],
          ["Updates", "Updates the trie on each query.", "Batch rebuild plus streaming overlay, atomic snapshot swap, validation, canary and rollback."],
          ["Ranking", "Counts.", "Decayed frequency, trending velocity, CTR, locale, and an evaluation plan with MRR and keystrokes saved."],
          ["Caching and latency", "Mentions a cache.", "Layered caching (client, CDN, in-process, Redis), debouncing, request cancelation, and an explicit latency budget."],
          ["Safety", "Not mentioned.", "k-anonymity thresholds, blocklist with runtime filtering, bot and search-bombing defences."],
          ["Personalization", "Per-user server queries.", "Keeps the global response cacheable and merges recents on the client."]
        ], caption: "Calibration for typeahead." },
        { t: "h", text: "Common red flags" },
        { t: "list", ordered: false, items: [
          "Querying a SQL database with LIKE or scanning a trie subtree on every keystroke.",
          "Updating the index synchronously on each search, so the write path hits the read path's latency.",
          "Sharding by the first letter without noticing the skew.",
          "Ignoring client behaviour (debouncing, cancelation, local caching) in the QPS and latency story.",
          "No mention of filtering unsafe suggestions or privacy of rare queries.",
          "Treating the CDN as unusable because 'results are personalized', rather than separating global and personal parts.",
          "No plan for a bad snapshot (validation, canary, rollback).",
          "Counting every keystroke prefix as a search in the logs."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second summary", text: "Precompute, do not compute. Offline Spark jobs turn decayed query counts into the top-10 completions for each prefix (filtered for safety and privacy) and load them as a prefix-to-list map into a sharded, replicated in-memory store, swapped atomically with validation and rollback. A streaming job adds a small overlay of trending queries. Requests are normalised, answered by one key lookup behind a CDN with client debouncing and local caches, and personal recents are merged on the client. Hash sharding on the full prefix spreads load; hot prefixes are handled by caches. Degrade to no suggestions, never to a broken search box." }
      ]
    }
  ],
  takeaways: [
    "Separate the problem: serving is a precomputed key lookup that must answer in a few milliseconds; ranking intelligence lives in offline batch and streaming pipelines built from query logs.",
    "Store top-K per prefix in a hash map keyed by (language, prefix) rather than walking a trie per request; short prefixes have huge subtrees and would blow the latency budget.",
    "The index is small (about 52 GB for 100M queries) but traffic is large (about 175k peak QPS), so shard by hash of the full prefix for throughput and replicate for availability; never shard by first letter.",
    "Client behaviour is part of the design: debounce 100 to 150 ms, cancel stale requests, cache prefixes locally, and serve identical global responses from a CDN for about 60% of traffic.",
    "Batch plus a small streaming overlay gives stable ranking and minutes-level trending; publish snapshots atomically with validation, canary and one-flip rollback.",
    "Rank with decayed frequency, trending velocity and click-through; evaluate offline with MRR and keystrokes saved, and online with A/B on suggestion CTR.",
    "Safety is mandatory: index only queries from at least k distinct users, filter blocked terms at build time and again at runtime, and defend against search bombing and PII leakage.",
    "Keep personalization out of the shared cache by merging the user's recent searches on the client; degrade gracefully to an empty list on any failure."
  ],
  interviewQuestions: [
    { q: "Design typeahead for a search engine with 100 million daily users.", level: "SDE-2", hint: "Split read path and write path; precompute top-K.", answer: ["Estimate ~175k peak QPS after debouncing, ~52 GB of index, 11,600 log events/s; latency budget under 100 ms end to end.", "Serving: prefix-to-top-10 map in sharded Redis behind CDN; client debounce and local cache.", "Pipeline: Kafka logs, batch builder with decayed counts, snapshot with atomic swap; streaming overlay for trending.", "Safety, personalization on the client, degradation and rollback."] },
    { q: "Why not compute top suggestions from a trie at request time?", level: "SDE-2", hint: "Think about the prefix 'a'.", answer: ["Short prefixes have enormous subtrees; scanning per request is far beyond a 10 ms server budget.", "Storing top-K at each node fixes the scan but pointer-heavy tries are memory-hungry and hard to shard.", "A prefix-keyed hash map built from a trie offline gives O(1) lookups and shards by hash.", "Memory is cheap; latency is not."] },
    { q: "How do you keep suggestions fresh without hurting serving latency?", level: "SDE-2", hint: "Batch and stream have different jobs.", answer: ["Stable ranking from a batch snapshot rebuilt hourly or daily and swapped atomically.", "A stream job detects rising queries in short windows against baseline and writes a small overlay with TTL.", "The suggest service merges the overlay into the snapshot list, capping the overlay's share.", "Per-event index updates are rejected: about 25 prefix keys per event would create write load comparable to reads."] },
    { q: "How do you shard the prefix index and why not by first letter?", level: "SDE-2", hint: "Skew and hot keys.", answer: ["Shard by hash of (lang, prefix); each entry is independent so no cross-shard queries are needed.", "Letter frequency is skewed; first-letter or range sharding creates hot shards and uneven growth.", "Hot individual prefixes are handled by edge caches, in-process caches and read replicas.", "Redis Cluster slots or consistent hashing allow adding shards with limited movement."] },
    { q: "How would you add personalization without losing CDN caching?", level: "SDE-2", hint: "Separate the global part from the personal part.", answer: ["Serve the global list identically to everyone so it is cacheable.", "Merge the user's recent matching searches on the client (or at the edge) above the global list.", "Heavier ML personalization uses a bypass path for logged-in users and accepts higher origin load.", "Measure the CTR lift against the cost."] },
    { q: "How do you prevent harmful or private queries from being suggested?", level: "SDE-2", hint: "Several layers; edge caches delay removals.", answer: ["Only index queries from at least k distinct users and drop PII patterns.", "Blocklist and content filters at build time; runtime filter on resolved suggestions with spare list entries.", "Bot and velocity anomaly detection against search bombing.", "Purge path for urgent removals because edge caches hold responses up to the TTL."] }
  ],
  quiz: [
    { q: "A simple trie serves prefix lookups by walking to the prefix node and scanning its subtree to find the 10 highest-count queries. For which requests does this break first?", options: ["Long prefixes such as 'how to tie a tie'", "Short prefixes such as 'a', because the subtree contains millions of queries", "Prefixes with uppercase letters", "Prefixes typed by logged-in users"], answer: 1, explain: "The cost of the scan is proportional to subtree size, which is largest for the shortest prefixes, which are also the most frequently requested. Precomputing top-K per prefix removes the scan." },
    { q: "You shard the prefix index by the first character of the prefix. After launch, two shards are overloaded and others idle. Why, and what is the fix?", options: ["Redis is single threaded; use Memcached", "The CDN is misconfigured", "Prefixes must be longer than two characters", "Letter frequency is highly skewed so some first characters carry far more traffic; shard by hash of the full prefix and cache hot keys"], answer: 3, explain: "Query initial letters and the hottest short prefixes are far from uniform. Hashing the full prefix spreads keys evenly; remaining hot keys are handled by caches and replicas." },
    { q: "To make trending queries appear immediately, a teammate proposes updating the prefix index on every search event. What is the strongest objection?", options: ["Each query touches about 25 prefix entries, so 11,600 events/s becomes ~290k writes/s competing with reads, and hot prefix lists become write hot spots", "Search events are too large", "Redis does not support writes", "Users do not care about freshness"], answer: 0, explain: "Write amplification across prefixes and top-K maintenance contends with the latency-critical read path. A batch snapshot plus a small streaming overlay gives freshness where it matters at a fraction of the write load." },
    { q: "Product wants every user to see personalized suggestions, so each response includes the user's id in the cache key. Origin QPS jumps and the CDN hit ratio collapses. What is the better design?", options: ["Increase the CDN TTL", "Serve global suggestions that are identical for everyone and merge the user's recent searches on the client or at the edge", "Remove debouncing so the client sends more requests", "Move the index to a relational database"], answer: 1, explain: "Per-user cache keys destroy shared caching. Splitting the shared global list from a small personal overlay keeps most of the traffic cacheable. Longer TTL does not help with unique keys, and removing debouncing makes load worse." },
    { q: "A new snapshot is built nightly and loaded straight into the live keyspace. One night a bug produces empty lists for half the prefixes. What process would have prevented user impact?", options: ["More Redis replicas", "Rebuild the snapshot twice", "Build into a shadow keyspace, validate (counts, sample checks, quality metric), canary, then flip a version pointer with instant rollback", "Disable the stream overlay"], answer: 2, explain: "Replicas copy the bad data faithfully. Shadow build, validation gates and a pointer flip keep users on the previous good version until the new one is proven." },
    { q: "Why count submitted searches and suggestion clicks rather than every keystroke prefix when building scores?", options: ["Keystrokes are too small to count", "Partial strings like 'how t' are not intentions; counting them inflates noise and pollutes ranking", "Submitted searches are cheaper to store", "Prefix counts cannot be sharded"], answer: 1, explain: "Users type many intermediate prefixes that they never submit. Using final submitted queries and accepted suggestions measures real demand." },
    { q: "With a 60% edge hit ratio and 175k peak QPS at the client, which origin load should the suggest service plan for, and what changes if the hit ratio drops to 20%?", options: ["70k QPS; it rises to 140k", "175k QPS in both cases", "105k QPS; it rises to 175k", "70k QPS; it stays the same"], answer: 0, explain: "Origin load is client load times miss ratio: 175k x 0.4 = 70k, and 175k x 0.8 = 140k at a 20% hit ratio. This is why cacheability of the response (avoiding per-user keys) matters so much." }
  ],
  flashcards: [
    { front: "Core idea of scalable typeahead?", back: "Precompute the top-K suggestions for each prefix offline and serve them with one key lookup; keep ranking, filtering and freshness in the offline and streaming pipelines." },
    { front: "Why not scan a trie subtree per request?", back: "Short prefixes like 'a' have subtrees of millions of queries; the per-request cost blows a 10 ms server budget, so top-K must be precomputed." },
    { front: "How should the prefix index be sharded?", back: "By hash of (language, prefix). Each entry is independent, so load is uniform; hot prefixes are handled by caches and replicas, not by shard design." },
    { front: "How does client behaviour reduce load?", back: "Debounce 100 to 150 ms, cancel stale requests, cache prefix results locally and filter a complete result list (fewer than 10 hits) for longer prefixes: cuts requests per search from about 20 to about 5." },
    { front: "How do you add trending queries quickly?", back: "A stream job compares short-window counts to baseline and writes a small TTL overlay merged into top-K at read time, with a cap on the overlay's slots." },
    { front: "How do you publish a new snapshot safely?", back: "Build into a shadow keyspace, validate counts and quality, canary a slice of traffic, flip a version pointer atomically; rollback is flipping back." },
    { front: "Ranking formula basics?", back: "Decayed frequency (half-life 7 to 30 days) times quality factors, plus trending velocity and click-through; evaluate with mean reciprocal rank and keystrokes saved." },
    { front: "Privacy rule for suggestions?", back: "Only suggest queries searched by at least k distinct users, strip PII patterns, filter blocked terms at build and runtime." },
    { front: "How to personalize without breaking the CDN cache?", back: "Keep the global list identical for everyone and merge the user's recent matching searches on the client or at the edge." },
    { front: "What are Count-Min Sketch and heavy hitters used for here?", back: "In the streaming path, to estimate query frequencies and track top queries per window in bounded memory instead of storing every distinct query." },
    { front: "Memory estimate for 100M queries?", back: "About 400M prefix entries at ~120 B plus a ~4 GB dictionary, roughly 52 GB: fits in RAM; shard for throughput and isolation, not capacity." }
  ],
  resources: [
    { title: "How Google autocomplete predictions work", url: "https://support.google.com/websearch/answer/7368877?hl=en", type: "docs", author: "Google", why: "What a real product feeds into its predictions (real searches, language, location, trends) and how policy violations are removed.", free: true },
    { title: "Elasticsearch suggesters", url: "https://www.elastic.co/docs/reference/elasticsearch/rest-apis/search-suggesters", type: "docs", author: "Elastic", why: "How a production search engine serves completion suggestions from an in-memory structure, a useful contrast to a custom prefix index.", free: true },
    { title: "Redis sorted sets", url: "https://redis.io/docs/latest/develop/data-types/sorted-sets/", type: "docs", author: "Redis", why: "The data type behind simple top-K serving and leaderboards; know how score ordering and ZRANGE would serve a prefix key.", free: true },
    { title: "Trie (Wikipedia)", url: "https://en.wikipedia.org/wiki/Trie", type: "article", author: "Wikipedia", why: "Beginner-friendly definition and variants (radix trees, compressed tries) and their space trade-offs.", free: true }
  ],
  viz: ["estimation-calculator"],
  checked: '2026-12-13',
  sources: [
    { title: "How Google autocomplete predictions work", url: "https://support.google.com/websearch/answer/7368877?hl=en", supports: "Predictions come from real searches with language, location and trend signals; policy-violating ones are blocked or removed" },
    { title: "Elasticsearch suggesters", url: "https://www.elastic.co/docs/reference/elasticsearch/rest-apis/search-suggesters", supports: "Completion suggester uses a heap-resident structure that is fast to query, costly to build, and supports weights" },
    { title: "Lucene suggest.document package", url: "https://lucene.apache.org/core/9_12_0/suggest/org/apache/lucene/search/suggest/document/package-summary.html", supports: "Lucene's weighted prefix completion is built on a weighted FST" },
    { title: "Redis cluster specification", url: "https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/", supports: "Keys map to 16384 hash slots by CRC16" },
    { title: "RFC 9111: HTTP Caching", url: "https://www.rfc-editor.org/rfc/rfc9111.html", supports: "public and private directives and when a shared cache may reuse responses to authorized requests" },
    { title: "RFC 5861: stale-while-revalidate", url: "https://www.rfc-editor.org/rfc/rfc5861.html", supports: "A cache may serve a stale response while revalidating in the background" },
    { title: "The count-min sketch (Cormode and Muthukrishnan)", url: "https://dsf.berkeley.edu/cs286/papers/countmin-latin2004.pdf", supports: "Bounded-error frequency estimates in small memory" }
  ]
});
