SDH.addTopic({
  id: "cs-url-shortener",
  track: "case-studies",
  kind: "case-study",
  title: "Design a URL Shortener",
  subtitle: "Turn a long URL into a 7-character link, then serve billions of redirects without ever losing one.",
  level: 1,
  minutes: 45,
  importance: 3,
  tags: ["url-shortener", "bitly", "key-generation", "base62", "caching", "read-heavy", "analytics"],
  prereqs: ["back-of-envelope", "caching-fundamentals", "rest-api-design"],
  related: ["id-generation", "cache-strategies", "distributed-cache", "sharding-partitioning", "consistent-hashing", "cdn", "rate-limiting-algorithms", "cs-pastebin", "cs-unique-id-generator", "cs-rate-limiter"],
  summary: "A URL shortener maps a short code such as `aZ3kP9x` to a long destination and redirects visitors in a few milliseconds. The interesting parts are generating unique codes without coordination on every write, keeping a 100:1 read-heavy workload on a cache, choosing between 301 and 302 redirects, and counting clicks without slowing the redirect path.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "We are building a service in the style of Bitly or TinyURL. A user pastes `https://example.com/products/2024/spring-collection?utm_source=newsletter&ref=abc` and receives `https://sho.rt/aZ3kP9x`. Anyone who opens the short link is redirected to the original page. Marketers use it to fit links into SMS and print, to track clicks, and to hide ugly tracking parameters." },
        { t: "p", text: "This is the most common first case study because it looks trivial (a hash map!) and hides four real engineering questions: how to mint billions of unique short codes without a central bottleneck, how to serve a 100:1 read-to-write workload at single-digit-millisecond latency, how to count clicks without putting a database write on the redirect path, and how to stop people using your domain to distribute phishing. A strong answer spends little time on the happy path and most of it on those four." },
        { t: "callout", kind: "interview", title: "How to open", text: "Say: 'Two operations: create a short link and resolve one. Resolve is about a hundred times more frequent and latency-sensitive, so I will design the read path first, make it cache-friendly, and keep analytics off it.' That one sentence shows the interviewer you have already found the shape of the problem." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "p", text: "Ask before you draw. Requirements for this problem are cheap to clarify and expensive to get wrong, because they decide the key length, the redirect status code and whether you need analytics storage at all." },
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "Create a short URL from a long URL", "Idempotent per request? Same long URL twice: same code or a new one? We choose a new code per request (per-user links need separate analytics)."],
          ["Functional", "Redirect a short URL to the original", "The hot path. Must support HTTP redirect from any browser or app."],
          ["Functional", "Optional custom alias", "`sho.rt/summer-sale`. Must be unique, validated, rejects reserved words."],
          ["Functional", "Optional expiry", "Default never; user can set a TTL or a date. Expired links return 410 Gone."],
          ["Functional", "Basic analytics", "Click count, plus breakdown by day, country and referrer, with eventual freshness (minutes)."],
          ["Functional", "Delete / disable a link", "Owner or abuse team. Must stop redirecting quickly even if cached."],
          ["Non-functional", "Availability 99.99% for redirects", "A dead short link is a dead link in a printed brochure. Creation can be less strict (99.9%)."],
          ["Non-functional", "Redirect latency p99 under 100 ms at the service, p50 under 20 ms", "Excludes the user's own network. Redirect adds a hop before the real page loads, so it must be nearly invisible."],
          ["Non-functional", "Codes are not trivially guessable", "Sequential codes let a scraper enumerate every link, including private ones. Unpredictability is a privacy property."],
          ["Non-functional", "Durability", "Never lose a mapping once the create call returns success."],
          ["Non-functional", "Scale", "Hundreds of millions of new links per month, 100:1 reads to writes (numbers fixed in the next section)."]
        ], caption: "Functional and non-functional requirements. Bold decisions are called out in the notes column." },
        { t: "h", text: "Explicitly out of scope" },
        { t: "list", ordered: false, items: [
          "A full user-facing dashboard UI, billing and team management. We design the APIs and storage that a dashboard would call.",
          "Deep link routing per device (iOS app vs Android app vs web). Mentioned as a follow-up, not designed.",
          "Link previews, QR code image generation, and A/B destination splitting.",
          "Real-time (sub-second) analytics. We accept minute-level freshness; this is the single biggest simplification and we state it out loud."
        ] },
        { t: "h", text: "Clarifying questions to ask" },
        { t: "list", ordered: true, items: [
          "How many new links per month and what is the read-to-write ratio? (Fixes QPS and storage.)",
          "How long must links live? Forever, or is expiry the default? (Fixes storage growth and whether keys can be recycled.)",
          "Are custom aliases required? (Introduces uniqueness checks against user-chosen values, not only generated ones.)",
          "Is click analytics required, and how fresh? (Decides 301 vs 302 and whether you need a stream pipeline.)",
          "Can the same long URL map to many short codes? (Deduplication costs a secondary index and breaks per-link analytics.)",
          "Do links need to be unguessable, or is a sequential id acceptable? (Decides the key generation strategy.)",
          "Do we need to defend against abuse such as phishing and malware? (Adds a scanning pipeline and a kill switch.)"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "State the assumptions first, then derive. We pick: **100 million new short URLs per month**, a **100:1 read-to-write ratio**, links kept for **5 years**, **500 bytes** per stored record (short code 7 B, long URL averaging about 200 B, user id, timestamps, flags, expiry, and storage overhead), a **3x peak factor**, and an average redirect response of **500 bytes** including headers. A month is 30 days = 2.592 million seconds." },
        { t: "calc", title: "URL shortener: QPS, storage, bandwidth, cache, key space", lines: [
          { label: "New URLs per month", expr: "assumption", result: "1e8" },
          { label: "Average write QPS", expr: "1e8 / (30 x 86,400)", result: "1e8 / 2.592e6 = ~38.6 /s (call it 40)" },
          { label: "Peak write QPS (3x)", expr: "40 x 3", result: "~120 /s" },
          { label: "Redirects per month (100:1)", expr: "1e8 x 100", result: "1e10 (10 billion)" },
          { label: "Average read QPS", expr: "1e10 / 2.592e6", result: "~3,860 /s (call it 4,000)" },
          { label: "Peak read QPS (3x)", expr: "4,000 x 3", result: "~12,000 /s" },
          { label: "Total links in 5 years", expr: "1e8 x 12 x 5", result: "6e9 (6 billion)" },
          { label: "Storage for 5 years", expr: "6e9 x 500 B", result: "3e12 B = 3 TB" },
          { label: "With 3x replication", expr: "3 TB x 3", result: "~9 TB (fits on a handful of nodes)" },
          { label: "Redirect egress bandwidth, peak", expr: "12,000 x 500 B", result: "6 MB/s = ~48 Mbps (negligible)" },
          { label: "Create ingress bandwidth, peak", expr: "120 x 500 B", result: "60 KB/s (negligible)" },
          { label: "Redirects per day", expr: "4,000 x 86,400", result: "~3.5e8 per day" },
          { label: "Cache (80/20): hot 20% of daily links", expr: "3.5e8 x 0.2 = 6.9e7 entries x ~300 B", result: "~21 GB (one big Redis node, or 2-3 smaller ones for HA)" },
          { label: "Key space, 6 base62 chars", expr: "62^6", result: "56.8e9 (56.8 billion)" },
          { label: "Key space, 7 base62 chars", expr: "62^7", result: "3.52e12 (3.5 trillion)" },
          { label: "Key space utilisation after 5 years (7 chars)", expr: "6e9 / 3.52e12", result: "~0.17%" }
        ], note: "Assumptions: 100M writes/month, 100:1 reads, 5-year retention, 500 B per record, 3x peak. The 80/20 rule here means roughly 20% of links receive 80% of traffic, so caching the most-requested fifth of a day's distinct links captures most reads. The cache row sizes 20% of daily redirects as if each were a different link, so it is a generous upper bound.The 300 B per cache entry is the short code plus long URL plus a few flags." },
        { t: "viz", id: "estimation-calculator", caption: "Plug in 100M writes per month and a 100:1 ratio and check the QPS and storage rows above. Then change retention from 5 to 10 years and see what moves (storage doubles, QPS does not)." },
        { t: "h", text: "What the numbers tell us" },
        { t: "list", ordered: false, items: [
          "**This is a small data problem.** 3 TB over five years and 4,000 average QPS fit on a modest cluster. Do not reach for exotic storage. The hard part is availability and latency, not volume.",
          "**Reads dominate by 100x**, so the redirect path is what we optimise: cache first, database as fallback. A cache hit ratio of 90% leaves about 1,200 peak database reads per second, trivial for any partitioned store. At 99% it is 120.",
          "**Writes are only 40 per second on average.** A single relational primary could handle that. We do not need a distributed write path for throughput, but we still need one for availability (no single point of failure) and for key generation without a central lock.",
          "**7 characters is enough, 6 is marginal.** 62^7 is 3.5 trillion codes against 6 billion links, 0.17% full. At that sparsity, random-looking codes are very unlikely to be guessed (a scanner would hit a valid code with probability 0.17% per try) and collisions during generation stay rare. Six characters would be 10.6% full after five years, which raises collision retries and makes enumeration attacks 60x cheaper.",
          "**Bandwidth is irrelevant.** 48 Mbps at peak. Cost is dominated by compute, cache memory and cross-region replication, not network."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "Two public endpoints matter and a few management endpoints support them. The API is REST over HTTPS ([[rest-api-design]], [[api-design-best-practices]]). Authentication uses an API key or OAuth bearer token for creation and management; redirects are anonymous by design." },
        { t: "h", text: "Create a short URL" },
        { t: "code", lang: "text", code: "POST /v1/urls\nAuthorization: Bearer <token>\nIdempotency-Key: 7c9e6679-7425-40de-944b-e07fc1f90ae7\nContent-Type: application/json\n\n{\n  \"long_url\": \"https://example.com/products/2024/spring-collection?utm_source=newsletter\",\n  \"custom_alias\": \"spring24\",          // optional\n  \"expires_at\": \"2025-06-30T00:00:00Z\"  // optional\n}", caption: "Request" },
        { t: "code", lang: "json", code: "HTTP/1.1 201 Created\nLocation: /v1/urls/spring24\n\n{\n  \"short_code\": \"spring24\",\n  \"short_url\": \"https://sho.rt/spring24\",\n  \"long_url\": \"https://example.com/products/2024/spring-collection?utm_source=newsletter\",\n  \"created_at\": \"2024-05-01T10:15:00Z\",\n  \"expires_at\": \"2025-06-30T00:00:00Z\"\n}", caption: "Response" },
        { t: "list", ordered: false, items: [
          "**Idempotency.** Clients retry on timeouts. The `Idempotency-Key` header makes a retried POST return the original 201 and the same code instead of creating a second link ([[idempotency-exactly-once]]). Store the key with the result for 24 hours, scoped to the user. Claim the key (conditional put that already records the chosen code) **before** inserting into `urls`: if the server crashes in between, the retry reads the same code and finishes the job instead of minting a second link. Custom aliases are naturally idempotent for the same user and long URL: a repeat returns 200 with the existing record.",
          "**Validation.** Only `http` and `https` schemes (reject `javascript:` and `data:`), maximum length 2,048 characters, must parse as a URL, host must not be our own domain (prevents redirect loops) and must not be on the abuse blocklist.",
          "**Errors.** 400 invalid URL or alias format, 401 missing credentials, 409 custom alias already taken, 422 URL rejected by safety policy, 429 rate limited with a `Retry-After` header. Errors use a stable machine-readable `code` field and a human `message`.",
          "**Rate limiting.** Creation is limited per API key (for example 100 per minute on the free tier) and per source IP for anonymous creation, enforced at the gateway with a token bucket ([[rate-limiting-algorithms]], [[cs-rate-limiter]]). Every response carries `X-RateLimit-Remaining`."
        ] },
        { t: "h", text: "Resolve (the hot path)" },
        { t: "code", lang: "text", code: "GET /aZ3kP9x HTTP/1.1\nHost: sho.rt\n\nHTTP/1.1 302 Found\nLocation: https://example.com/products/2024/spring-collection?utm_source=newsletter\nCache-Control: private, max-age=0\n\n(no body)", caption: "A normal redirect. Unknown code: 404 Not Found. Expired or disabled: 410 Gone. Both are cached negatively for a short time." },
        { t: "h", text: "Management and analytics" },
        { t: "table", head: ["Endpoint", "Purpose", "Notes"], rows: [
          ["GET /v1/urls?cursor=...&limit=50", "List the caller's links", "Cursor pagination keyed on `(created_at, short_code)`; never offset, because the list grows constantly. Response includes `next_cursor`."],
          ["GET /v1/urls/{code}", "Link metadata", "Owner only."],
          ["PATCH /v1/urls/{code}", "Change expiry or disable", "Invalidates the cache entry. Disabling is a soft delete."],
          ["DELETE /v1/urls/{code}", "Delete", "Marks as tombstone; the code is never reused."],
          ["GET /v1/urls/{code}/stats?from=&to=&granularity=day", "Click analytics", "Reads pre-aggregated data, never raw events. Eventually consistent, typically a few minutes behind."]
        ], caption: "Management API. All require authentication and ownership checks." },
        { t: "callout", kind: "note", title: "Why redirect is not under /v1", text: "The redirect lives at the root so the short URL is short. It is served by a different, much simpler service than the management API, which lets us scale, deploy and protect them independently. If the management API is down, redirects must keep working." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage choice",
      blocks: [
        { t: "p", text: "The core access pattern is a point lookup by short code, billions of times, and a single insert per new link. There are no joins, no range scans on the hot path, and no multi-row transactions. That is the textbook description of a key-value workload ([[nosql-types]], [[db-selection-guide]])." },
        { t: "table", head: ["Table / key", "Columns", "Access pattern"], rows: [
          ["urls  (PK: short_code)", "short_code, long_url, user_id, created_at, expires_at, status (ACTIVE, DISABLED), is_custom", "Point read on redirect; conditional insert on create (`IF NOT EXISTS`)."],
          ["user_urls  (PK: user_id, SK: created_at desc, short_code)", "user_id, created_at, short_code, long_url snippet", "List a user's links. A secondary table maintained at write time (or a global secondary index)."],
          ["idempotency  (PK: user_id + key)", "result short_code, created_at, TTL 24h", "Replay protection on POST."],
          ["click_events (stream, not a table)", "short_code, ts, country, referrer, ua_class", "Append-only events on Kafka; aggregated into `click_stats`."],
          ["click_stats  (PK: short_code, SK: day)", "short_code, day, clicks, by_country (map), by_referrer (map)", "Analytics reads; written by a stream job."]
        ], caption: "Logical schema. The urls table is the only one on the redirect path." },
        { t: "h", text: "Which database?" },
        { t: "compare", title: "Storage options for the urls table", items: [
          { name: "Sharded relational (MySQL/Postgres)", pros: ["Familiar; unique constraint gives alias uniqueness for free.", "Rich secondary indexes and transactions if requirements grow.", "3 TB is small enough to shard by hash with few shards."], cons: ["You build and operate sharding, failover and rebalancing yourself ([[sharding-partitioning]], [[resharding-hotspots]]).", "Write availability depends on each shard primary and failover time."], useWhen: "The team already runs relational at scale and wants minimum new technology." },
          { name: "Dynamo-style key-value (DynamoDB, Cassandra, Riak)", pros: ["Hash partitioning, replication and failover are built in; point reads by key are the native, cheapest operation.", "Conditional put (`IF NOT EXISTS`, or lightweight transactions in Cassandra) gives alias uniqueness per key.", "Native TTL for expiry; multi-AZ availability by default ([[quorums]])."], cons: ["No ad-hoc queries or joins; the user-link list needs its own table or index.", "Conditional writes cost more than plain writes (in Cassandra they run a Paxos round)."], useWhen: "Access is by primary key, availability is paramount and you want elastic scaling. This is our default." },
          { name: "Redis as the primary store", pros: ["Sub-millisecond reads, trivial data model."], cons: ["Memory cost for 3 TB x replicas is high; durability trade-offs (AOF/RDB) are weaker than a database.", "Persistence and cross-region replication are more fragile."], useWhen: "Never as the system of record here. Use it as the cache in front." }
        ] },
        { t: "p", text: "**Decision: a Dynamo-style key-value store, partitioned by `short_code`.** Because the code is already uniformly random-looking (we design it that way in deep-dive 1), hashing it spreads load evenly with no hot partitions from the key distribution itself. The shard key choice matters: partitioning by `user_id` would be a mistake because one enterprise customer with a viral campaign would overload a single partition, and the redirect path does not know the user anyway. Partitioning by `short_code` makes the redirect a single-partition read." },
        { t: "p", text: "The one weakness of partitioning by short code is the list-by-user query, which would touch every partition. That is why `user_urls` is a separate table keyed by `user_id`, updated in the same logical write. Dual writes can briefly disagree; we write `urls` first (the source of truth) and `user_urls` second, with a repair job to fill gaps. A link missing from a user's list for a few seconds is acceptable; a link that does not redirect is not." },
        { t: "callout", kind: "tip", title: "Consistency choice", text: "Reads of `urls` can be eventually consistent: a freshly created link is usually first opened seconds later, after replication. To be safe, the create call writes at quorum (W=2 of N=3) and the first redirect after create will find it in the cache we warm on write. A user who clicks instantly and gets a 404 is the failure to avoid; read-your-writes for the creator is solved by warming the cache." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design: naive, scaled, hardened",
      blocks: [
        { t: "h", text: "Version 1: the simplest thing that works" },
        { t: "p", text: "One web server, one relational database, a table `urls(id bigint auto_increment, long_url text)`. To create, insert and return `base62(id)`. To resolve, decode the code to an id and select. This works for the first million links. It also teaches you what will break: the single database is a single point of failure for both reads and writes, the auto-increment id leaks volume and allows enumeration, every redirect hits the disk, and click counting by `UPDATE ... SET clicks = clicks + 1` serialises on hot rows." },
        { t: "h", text: "Version 2: scale the read path" },
        { t: "list", ordered: true, items: [
          "Split the system into a **redirect service** (stateless, read-only, extremely fast) and a **management service** (create, list, edit). They share storage but nothing else.",
          "Put a **cache** ([[distributed-cache]], Redis) in front of storage using cache-aside ([[cache-strategies]]). With a 90%+ hit ratio most redirects never touch the database.",
          "Replace the single database with a **partitioned, replicated key-value store**.",
          "Generate codes with a **key generation service** that hands out ranges so that creating a link never waits on a global lock (deep-dive 1).",
          "Add a **load balancer** ([[load-balancing]]) in front of each service; optionally a **CDN** in front of the redirect service for very hot links (discussed in scaling)."
        ] },
        { t: "h", text: "Version 3: harden" },
        { t: "list", ordered: true, items: [
          "Move click counting off the request path: the redirect service emits an event to **Kafka** ([[kafka-deep-dive]]) and returns immediately; a stream job aggregates into `click_stats` (deep-dive 2).",
          "Add **abuse protection**: URL safety check on create (a reputation or Safe Browsing style lookup), rate limits per key and IP, a kill switch that disables a code and purges it from every cache.",
          "Add **multi-AZ** everything and a second region for read traffic ([[multi-region-architecture]]).",
          "Add **negative caching** for unknown codes so a scanner probing random codes cannot melt the database."
        ] },
        { t: "diagram", dir: "LR", caption: "Final architecture. Redirect and management paths are separate; analytics is asynchronous via Kafka.", nodes: [
          { id: "u", label: "Users / browsers", kind: "client" },
          { id: "cdn", label: "CDN / edge", kind: "cdn", sub: "optional, hot links" },
          { id: "lb", label: "Load balancer", kind: "lb" },
          { id: "red", label: "Redirect service", kind: "service", sub: "stateless, read path" },
          { id: "api", label: "Management API", kind: "service", sub: "create / list / edit" },
          { id: "kgs", label: "Key range allocator", kind: "service", sub: "etcd / DB counter" },
          { id: "cache", label: "Redis cache", kind: "cache", sub: "short_code -> url" },
          { id: "db", label: "URL store", kind: "db", sub: "partitioned KV, RF=3" },
          { id: "k", label: "Kafka: click events", kind: "stream" },
          { id: "agg", label: "Aggregator", kind: "worker", sub: "stream job" },
          { id: "stats", label: "Analytics store", kind: "db", sub: "click_stats" },
          { id: "scan", label: "URL safety scanner", kind: "external" }
        ], edges: [
          { from: "u", to: "cdn", label: "GET /code" },
          { from: "cdn", to: "lb" },
          { from: "lb", to: "red" },
          { from: "lb", to: "api", label: "POST /v1/urls" },
          { from: "red", to: "cache", label: "1. lookup" },
          { from: "red", to: "db", label: "2. on miss", dashed: true },
          { from: "api", to: "kgs", label: "get range" },
          { from: "api", to: "scan", label: "check URL" },
          { from: "api", to: "db", label: "conditional put" },
          { from: "api", to: "cache", label: "warm / invalidate" },
          { from: "red", to: "k", label: "click event (async)", dashed: true },
          { from: "k", to: "agg" },
          { from: "agg", to: "stats" }
        ] },
        { t: "h", text: "Core flow 1: create a link" },
        { t: "sequence", caption: "Creating a short link with a generated code.", actors: [{ id: "c", label: "Client" }, { id: "g", label: "API gateway" }, { id: "m", label: "Management API" }, { id: "s", label: "Safety scan" }, { id: "d", label: "URL store" }, { id: "r", label: "Redis" }], steps: [
          { from: "c", to: "g", text: "POST /v1/urls {long_url}", note: "authenticated, rate limited" },
          { from: "g", to: "m", text: "forward request" },
          { from: "m", to: "s", text: "is long_url malicious?", note: "fast blocklist lookup; deeper scan runs async" },
          { from: "s", to: "m", text: "ok", dashed: true },
          { from: "m", to: "m", text: "take next id from local range, permute, base62-encode", note: "no network call; range of 100k ids was leased earlier" },
          { from: "m", to: "d", text: "PUT urls[code] IF NOT EXISTS (W=quorum)" },
          { from: "d", to: "m", text: "committed", dashed: true },
          { from: "m", to: "r", text: "SET code -> long_url (warm cache)" },
          { from: "m", to: "c", text: "201 {short_url}", dashed: true }
        ] },
        { t: "p", text: "Narration. The gateway authenticates and applies the per-key limit. The management API validates the URL and consults a fast blocklist; a slower deep scan (redirect chains, content classification) runs asynchronously and can disable the link later. The code comes from a locally held id range, so creation involves no coordination call. The conditional insert is a belt-and-braces uniqueness guarantee: with ranges it should never fail, but a bug or a restored backup must not silently overwrite another link. Warming the cache means the creator's first click is a hit." },
        { t: "h", text: "Core flow 2: redirect" },
        { t: "sequence", caption: "Resolving a short link: cache hit, cache miss, and the asynchronous click event.", actors: [{ id: "b", label: "Browser" }, { id: "rs", label: "Redirect service" }, { id: "rc", label: "Redis" }, { id: "db", label: "URL store" }, { id: "kf", label: "Kafka" }], steps: [
          { from: "b", to: "rs", text: "GET /aZ3kP9x" },
          { from: "rs", to: "rc", text: "GET aZ3kP9x" },
          { from: "rc", to: "rs", text: "hit: {url, expires_at, status}", dashed: true, note: "~90%+ of requests end here" },
          { from: "rs", to: "db", text: "miss: GET urls[aZ3kP9x]", note: "single-partition read" },
          { from: "db", to: "rs", text: "record or not-found", dashed: true },
          { from: "rs", to: "rc", text: "SET with TTL (positive or short negative)" },
          { from: "rs", to: "kf", text: "emit click event", dashed: true, note: "fire and forget, bounded buffer; never blocks the response" },
          { from: "rs", to: "b", text: "302 Location: long_url", dashed: true }
        ] },
        { t: "p", text: "Narration. The redirect service checks `status` and `expires_at` on every request, including on cache hits, because the cache entry's TTL must never extend a link's life. On a miss it reads one partition, populates the cache and returns. The click event is published asynchronously through an in-memory buffer; if Kafka is unavailable the buffer drops events rather than delaying the redirect (a lost click is far cheaper than a failed redirect). Uses of [[cache-strategies]] (cache-aside) and [[cache-pitfalls]] (negative caching and stampede control) are covered in scaling." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: generating unique short codes",
      blocks: [
        { t: "p", text: "Every link needs a code that is unique, short, hard to guess, and cheap to produce at 120 writes per second with no single point of failure. Three real options exist. First the encoding: we use **base62** (`0-9a-zA-Z`), since it is URL-safe without escaping and 62^7 gives 3.5 trillion codes. Base64 adds `+` and `/` (or `-` and `_`) that complicate handling; base58 removes look-alike characters (`0OIl`) at the cost of a smaller space, a sensible choice if codes are typed by hand." },
        { t: "compare", title: "Key generation strategies", items: [
          { name: "A. Hash the long URL and take 7 characters", pros: ["Stateless: any server can compute it.", "Same long URL gives the same code, so deduplication is free.", "Looks random, so unguessable."], cons: ["Truncating a hash (MD5 or SHA-256 down to about 41 bits) creates collisions. With n keys in a space of N, the chance a new key collides is about n/N; at 6 billion in 3.5 trillion that is 0.17% per insert, so about 1 in 600 creates needs a retry, and every create needs a database check.", "Collision handling (append a salt and rehash) adds a read-before-write on every create and a race between two servers choosing the same code at once.", "Deduplication breaks per-user analytics and custom expiry: two users shortening the same URL would share one record."], useWhen: "Small systems or content-addressed designs where same input must give same output." },
          { name: "B. Counter then base62", pros: ["Zero collisions by construction: ids are unique, so codes are unique.", "Tiny, fast and simple: encode an integer.", "Short codes early on (id 1 is `1`)."], cons: ["A single counter is a bottleneck and a single point of failure; making it highly available needs consensus or sharded counters.", "Sequential ids are enumerable: `aZ3kP9x`, `aZ3kP9y` are the next two links. Scrapers can walk every link and competitors can read your growth rate.", "Fixing predictability by shuffling the output is possible (see below) but needs care."], useWhen: "Internal tools where enumeration does not matter, or when combined with range allocation and a permutation." },
          { name: "C. Pre-generated key store (KGS) or leased ranges", pros: ["Creation never computes anything risky: it takes the next key from a local pool.", "No collisions if each key is issued exactly once.", "Allocation of ranges (100,000 ids at a time) amortises coordination to about one call per hour per server at 40 writes/s.", "Combined with a permutation, codes look random."], cons: ["Needs an extra component (allocator) and care that a leased but unused range is wasted when a server crashes (acceptable: the space is 3.5 trillion).", "A key database of pre-generated random keys must track used and unused keys atomically."], useWhen: "Default for production URL shorteners." }
        ] },
        { t: "h", text: "The decision: leased counter ranges plus a bijective scramble" },
        { t: "steps", title: "How the chosen scheme works", items: [
          { title: "Coordination: lease ranges", text: "A small strongly consistent store (etcd, ZooKeeper, or a single relational row updated with `UPDATE ... SET next = next + 100000 RETURNING`) holds the global counter. Each management server leases a block of 100,000 ids. At 40 creates per second across the fleet, a block lasts a single server about 42 minutes even if it took every create, and ten servers sharing the load use one block each in roughly seven hours, so the allocator sees a few calls per hour and is never a bottleneck. See [[leader-election]] and [[service-discovery]] for the coordination store." },
          { title: "Local issue: no network on the create path", text: "Inside its block the server increments an in-memory (atomic) integer. If the server restarts, it leases a new block and the remainder of the old one is simply skipped. We waste ids, not correctness." },
          { title: "Scramble: avoid sequential codes", text: "Map the counter value x to y = (x * a + b) mod 62^7, where a is a large constant coprime to 62^7 (62^7 = 2^7 * 31^7, so any odd number not divisible by 31 works). Because it is a bijection on [0, 62^7), no two ids can collide and the output looks unrelated to the input. Adjacent ids land far apart. Note that x * a can exceed 64 bits, so compute it with a 128-bit or big-integer multiply before taking the modulus. Then base62-encode y into exactly 7 characters (left-pad). A stronger alternative is a small Feistel network over the id, which is also bijective and harder to reverse. Both are reversible by someone who knows the secret constants, so treat unguessability as obfuscation, not as authentication: truly private content needs an access check." },
          { title: "Custom aliases: different namespace rule", text: "Aliases are user-chosen, so uniqueness is checked by a conditional insert. Reserve the pattern of exactly 7 base62 characters for generated codes, and require aliases (3 to 30 characters, `-` and `_` allowed) to fall outside that pattern, so a custom alias can never collide with a future generated code. Reject reserved words (`api`, `admin`, `login`, offensive terms)." },
          { title: "Safety net: conditional insert", text: "The write still uses `IF NOT EXISTS`. If it ever fails for a generated code, treat it as a bug, alert, and take the next id. It costs almost nothing and protects against restored backups, double-leased ranges after a coordination failure, and operator mistakes." }
        ] },
        { t: "p", text: "The same ideas generalise: see [[id-generation]] and [[cs-unique-id-generator]] for Snowflake-style ids, which are another way to avoid a central counter. For a URL shortener a Snowflake id (64 bits, about 19 decimal digits, 11 base62 characters) is too long for a short link, which is why we use a compact counter space here." },
        { t: "h", text: "Collision math for option A, for completeness" },
        { t: "p", text: "The birthday bound says that among n random draws from N values the first collision is expected around sqrt(N) draws. For N = 3.5e12, sqrt(N) is about 1.9 million. So with hash-and-truncate you start seeing collisions between random pairs after only two million links, long before you reach 6 billion. At scale you must handle them on nearly every create path through a conditional insert and a retry. That is why hashing is fine as a hash function for deduplication or sharding but a poor primary source of short codes." },
        { t: "callout", kind: "sde2", title: "Say this out loud", text: "'Uniqueness by construction beats uniqueness by detection. I take a leased counter range so there are no collisions, then permute the number so codes are not sequential, and I keep a conditional insert as a safety net.' Interviewers like seeing both the mechanism and the defence in depth." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: the redirect path, 301 vs 302, and counting clicks",
      blocks: [
        { t: "h", text: "301 or 302?" },
        { t: "p", text: "HTTP defines several redirect codes ([[http-evolution]], and RFC 9110 for the semantics). The two candidates are **301 Moved Permanently**, which tells browsers and intermediaries they may cache the redirect indefinitely, and **302 Found** (or the stricter **307 Temporary Redirect**, which also preserves the request method), which means 'ask me again next time'." },
        { t: "table", head: ["Aspect", "301 Permanent", "302 / 307 Temporary"], rows: [
          ["Browser caching", "Browsers may cache and skip our server on repeat visits", "Not cached by default; every click reaches us"],
          ["Server load", "Lower for repeat visitors", "Every click is a request (still only 4,000 QPS average)"],
          ["Analytics", "Repeat clicks from the same browser are invisible to us", "Every click is counted"],
          ["Edit / expire / disable", "Cannot reliably change the destination or kill the link for cached clients", "Changes take effect immediately (subject to our own cache TTL)"],
          ["SEO", "Passes link equity to the destination", "Search engines treat the short URL as the canonical page"],
          ["Typical use", "Permanent vanity redirects", "Link shorteners with analytics, expiry or abuse takedown"]
        ], caption: "The decision depends on the product requirements, not on performance." },
        { t: "p", text: "**Decision: 302.** We promised analytics, expiry and a kill switch. A 301 breaks all three for repeat clients, and our load is small enough (4,000 QPS) that saving some repeat requests is not worth losing control. Mention the trade-off, then state that if the product were a pure permanent-redirect service with no analytics you would choose 301 and let browsers do part of the work. A middle path is `302` with `Cache-Control: private, max-age=60`, which absorbs rapid reclicks without losing more than a minute of control." },
        { t: "h", text: "Keeping the read path fast" },
        { t: "list", ordered: false, items: [
          "**Cache-aside with TTL.** Cache `short_code -> {url, expires_at, status}`. TTL is the lesser of 24 hours and the link's remaining life. Check `expires_at` on every hit. Fill the cache with `SET ... NX`, and on disable **overwrite** the entry with a DISABLED record instead of just deleting it: otherwise a miss that read the old row (or a lagging replica) just before the disable can re-cache the live link for 24 hours.",
          "**Negative caching.** Unknown codes are cached for 30 to 60 seconds. Without it, a scanner requesting random 7-character codes bypasses the cache every time and hits storage at its request rate ([[cache-pitfalls]]).",
          "**A Bloom filter of all existing codes** in the redirect service ([[probabilistic-structures]]) rejects most non-existent codes without touching cache or database. 6 billion keys at 10 bits per key is 7.5 GB, large but it can be loaded from a periodic snapshot. New codes must also be pushed into the filter as they are created (a shared filter in Redis makes this easy), or a stale snapshot will 404 brand-new links. It is optional and worth mentioning as an optimisation after negative caching.",
          "**Stampede protection.** When a hot link's cache entry expires, thousands of requests miss at once. Use request coalescing (single flight) per key in the redirect service, plus TTL jitter so entries do not expire together.",
          "**Local in-process cache** with a 5 to 10 second TTL for the very hottest keys, which removes network hops to Redis for viral links."
        ] },
        { t: "h", text: "Counting clicks without slowing the redirect" },
        { t: "p", text: "The naive implementation increments a counter in the same row as the URL on every redirect. At a viral link's 10,000 clicks per second that is a hot-row write on every redirect, serialising on a lock and turning a read-only path into a write path. Do not do this. Compare the options:" },
        { t: "compare", title: "Click counting designs", items: [
          { name: "Synchronous increment in the URL store", pros: ["Simplest; count is always current."], cons: ["Hot-key writes; turns the cheap read path into a write path; a database slowdown slows redirects.", "Cannot express breakdowns by country or referrer."], useWhen: "Prototype only." },
          { name: "Redis INCR per link, flushed periodically", pros: ["Cheap and fast; INCR is atomic.", "Good for a live total on a dashboard."], cons: ["Counters in memory can be lost on failover between flushes; no breakdown dimensions unless you create many keys."], useWhen: "A fast approximate total alongside the durable pipeline." },
          { name: "Event stream to aggregator (chosen)", pros: ["Redirect only appends to a buffer and Kafka; no coupling to analytics availability.", "Reprocessable: replay events after a bug fix.", "Supports any dimension (country, referrer, device) and windowed aggregation ([[stream-processing]])."], cons: ["Eventual consistency, counts lag by a minute or two.", "More moving parts: Kafka, a stream job, an analytics store.", "At-least-once delivery means duplicates unless the sink is idempotent ([[delivery-semantics]])."], useWhen: "Anything with real analytics requirements." }
        ] },
        { t: "p", text: "**Decision: event stream.** The redirect service writes a compact event (`short_code`, timestamp, country derived from the edge or IP lookup, referrer host, user-agent class) into a local bounded ring buffer drained by a background thread to Kafka, keyed by `short_code` so one aggregator instance sees all events for a link. The aggregator uses one-minute tumbling windows, writes `(short_code, minute, counts)` upserts, and rolls them up to hourly and daily. Writing an upsert keyed on `(short_code, window)` makes redelivery idempotent, provided a restarted aggregator recomputes the **whole** window (rewinds to its start or restores checkpointed state) rather than overwriting the row with a partial count; replay then writes the same sum. This does not remove duplicates appended by a producer retry, so enable Kafka's idempotent producer too. Raw events also land in object storage ([[object-storage]]) for ad-hoc analysis." },
        { t: "callout", kind: "warn", title: "Hot partition in the pipeline", text: "Keying Kafka by `short_code` puts one viral link's events on a single partition. If one link gets 100,000 clicks per second that partition and its aggregator become the bottleneck. Fix: pre-aggregate in the redirect service (count per link per second in memory, emit one event per second per link with a count), or add a random sub-key for known hot links and merge afterwards. Counting data tolerates approximation, so in-memory pre-aggregation is almost free." },
        { t: "h", text: "Expiry and cleanup" },
        { t: "p", text: "Expiry has three layers. **Lazy check** on every read: if `expires_at < now`, return 410 and cache that. **Store cleanup**: DynamoDB and Cassandra can delete expired rows automatically, but do not point that TTL at the whole `urls` row. A vanished row turns the 410 into a 404 and lets `IF NOT EXISTS` hand an expired custom alias to someone else. Purge bulky data if you like and keep a slim tombstone. **Never reuse codes**: a deleted or expired code stays a tombstone for a long time (we have 3.5 trillion codes, so recycling would buy nothing and could point an old printed link at a stranger's page). Cache entries are bounded by the link's remaining life, and disabling a link publishes an invalidation to Redis explicitly." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling, failure handling and bottlenecks",
      blocks: [
        { t: "h", text: "What breaks at 10x and 100x" },
        { t: "table", head: ["Scale", "What breaks first", "Fix"], rows: [
          ["10x (40k avg, 120k peak redirects/s)", "A single Redis node (about 100k ops/s) and the URL store's hot partitions", "Shard the cache with [[consistent-hashing]]; add a local in-process cache for hot keys; add read replicas; the redirect service scales horizontally behind the load balancer."],
          ["100x (400k avg, 1.2M peak)", "Redis cluster network and cross-region latency; Kafka partition for viral keys; the allocator if block size is too small", "Push the hottest links to the CDN with a short TTL; pre-aggregate clicks in the redirect service; enlarge range blocks to 1M; deploy regional redirect fleets with regional caches."],
          ["100x writes (4k creates/s)", "Allocator calls, conditional-write cost, safety scanner throughput", "Larger blocks, async deep scans, batch writes; the key-value store scales by adding partitions."]
        ], caption: "Scale walk-through. Storage is never the first problem; the redirect fan-in is." },
        { t: "h", text: "Hot keys and viral links" },
        { t: "p", text: "A link posted by a celebrity can receive tens of thousands of requests per second for a few minutes. All requests hash to one Redis shard and one storage partition. Mitigations in order of cost: an **in-process cache** in each redirect instance (5 second TTL, absorbs almost everything); **replicated hot keys** (duplicate the entry under `code#1..code#k` and pick randomly); and **CDN caching** of the 302 with a `Cache-Control: public, max-age=30` for links flagged as hot ([[cdn]]). The last one sacrifices instant kill-switch and exact click counts for those 30 seconds, an acceptable trade for a link at that scale; the CDN's own logs feed the analytics pipeline." },
        { t: "h", text: "Failure handling and graceful degradation" },
        { t: "list", ordered: false, items: [
          "**Redis down:** redirect service falls back to the URL store directly. Capacity there is sized for roughly 10x the normal miss rate, and circuit breakers ([[circuit-breaker-bulkhead]]) plus load shedding prevent a cache outage becoming a database outage. Local caches soften the impact.",
          "**URL store partition unavailable:** with replication factor 3 and quorum reads, one node loss is invisible. Losing a whole AZ still leaves quorum. A partial outage hurts only the keys in that partition, a property of hash partitioning.",
          "**Kafka down:** drop click events after the in-memory buffer fills; redirects continue. Counts will be low for the outage window. Keep a counter metric of dropped events so analytics can flag the gap.",
          "**Allocator down:** servers keep issuing from their current block; each block lasts well over an hour at expected traffic, giving operators time. Do not size blocks so small that the allocator becomes a hard dependency.",
          "**Management API down:** link creation fails; redirects are unaffected because the read path has no dependency on it. This is the payoff for splitting the services.",
          "**Bad deploy:** roll out redirect changes with canaries ([[deployment-strategies]]); redirects are the part users see failing."
        ] },
        { t: "h", text: "Caching layers" },
        { t: "p", text: "Layer them: browser (only if you use `max-age` on 302, short), CDN for hot links, in-process cache (seconds), Redis (hours), then the store. Each layer reduces the one below by a factor, and each adds an invalidation problem. The kill-switch path therefore must invalidate Redis immediately and rely on short TTLs in the layers that cannot be invalidated (CDN and local caches). Stacked TTLs add up (a 30 s CDN entry can be filled from a local cache that is up to 10 s old), so state it explicitly: 'a disabled link stops redirecting within a minute, worst case.'" },
        { t: "h", text: "Multi-region" },
        { t: "p", text: "Redirects are latency-sensitive and globally distributed, creation is not. Run redirect fleets and caches in several regions, each reading from a regional replica of the URL store. Creates are routed to a home region (or any region with cross-region replication of the conditional write, which then needs a consensus-backed store or a region prefix in the code to avoid two regions minting the same alias). A simple, robust rule: **generated codes embed no region, but each region leases from its own disjoint counter space** (for example region A takes the lower half of the counter range and region B the upper half, before the scramble; the bijection keeps the outputs disjoint too), so generated codes never collide; custom aliases are the only globally contested names and are routed to a single home region for the conditional insert. See [[multi-region-architecture]] and [[pacelc]] for why we accept replication lag on reads." },
        { t: "h", text: "Abuse and security" },
        { t: "list", ordered: false, items: [
          "**Phishing and malware:** check the destination against reputation lists at create time and re-scan periodically, because a benign page can turn malicious later. Provide a kill switch for the abuse team and an interstitial warning page for flagged links.",
          "**Open redirect abuse:** attackers use trusted short domains to launder bad URLs. Rate-limit creation, require login for bulk creation, and consider CAPTCHA for anonymous creation.",
          "**Enumeration:** scrambled 7-character codes plus rate limits per IP on 404 responses. Do not rely on obscurity for private content.",
          "**Redirect loops and self-links:** reject long URLs that point at our own domain."
        ] }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives we did not choose",
      blocks: [
        { t: "table", head: ["Alternative", "Why we did not choose it", "When it would win"], rows: [
          ["Hash the URL (MD5/SHA) and truncate", "Collisions begin around two million links (birthday bound) and require read-before-write retries; deduplication conflicts with per-user analytics.", "A content-addressed system where identical input must yield identical id."],
          ["Single auto-increment id in one SQL database", "Single point of failure for writes; sequential, enumerable codes.", "A small internal tool with low availability needs."],
          ["Snowflake-style 64-bit ids base62-encoded", "11 characters is not a short link; it also encodes timestamp and worker, leaking information.", "When you need time-ordered ids more than short ones ([[cs-unique-id-generator]])."],
          ["Random 7-character code with retry on collision", "Collision probability climbs as the space fills (0.17% at 6B links is fine, but a conditional insert plus retry is needed on the hot path).", "A simple first version; it is a legitimate answer if you handle retries."],
          ["301 permanent redirect", "Loses analytics, expiry and kill switch for repeat clients.", "A pure vanity redirect product with no tracking."],
          ["Synchronous click counter in the URL row", "Turns reads into hot writes, couples redirect availability to analytics.", "A prototype."],
          ["SQL as primary store", "We would have to build sharding and failover; the relational features are unused.", "Team expertise, or extra requirements such as complex reporting joins."],
          ["Strong consistency (consensus) for every read", "Costs latency and availability on the most latency-sensitive path.", "If a redirect to a stale destination is unacceptable, for example financial links that change often."],
          ["Deduplicate the same long URL to one code", "Needs a secondary index on long_url and breaks per-user analytics and custom expiry.", "Anonymous public shortener where analytics is not a feature."]
        ], caption: "What was rejected and the condition under which the rejected option wins." },
        { t: "p", text: "The recurring theme is to **pay complexity only where the numbers demand it.** The data is only 3 TB, the writes 40 per second: those parts stay simple. The complexity budget goes to the redirect path's latency and availability, to the safety of key generation, and to the isolation of analytics from the hot path. That is the conclusion to say aloud in the interview." }
      ]
    },
    {
      id: "followups",
      title: "Interviewer follow-ups with strong answers",
      blocks: [
        { t: "h", text: "1. How do you prevent two users from getting the same custom alias at the same time?" },
        { t: "p", text: "The store's conditional write is the arbiter: `PUT IF NOT EXISTS` on the alias key is atomic per key in a Dynamo-style store (a Paxos round in Cassandra, a conditional expression in DynamoDB). One writer wins and the other receives 409. Do a cheap read first to give fast feedback in the UI, but never rely on the read for correctness: that is a check-then-act race ([[distributed-locks]] are not needed, the atomic conditional write is enough)." },
        { t: "h", text: "2. What happens if the allocator hands the same block to two servers?" },
        { t: "p", text: "The lease operation must be atomic: a single compare-and-swap or `UPDATE ... RETURNING` on the counter, or a transaction in etcd. A double lease is a bug in the allocator, not a distributed-systems inevitability. The conditional insert on the urls table is the second line of defence: the second server's insert fails and it fetches a fresh block." },
        { t: "h", text: "3. How would you support analytics that are accurate to the second?" },
        { t: "p", text: "Reduce the batch window and add a fast path: Redis INCR counters per link and minute for a live number, flushed alongside the Kafka pipeline that remains the source of truth. State the cost: more memory, and the live counter can lose a few events in a failover. If the interviewer insists on exact real-time counts, discuss the stream job with one-second windows and exactly-once sinks, and note that for most products minutes is enough." },
        { t: "h", text: "4. A single link goes viral at 200,000 requests per second. What happens?" },
        { t: "p", text: "Walk the layers: the in-process cache absorbs nearly all of it after the first miss per instance; the Redis shard for that key sees at most one request per instance per TTL; CDN caching with a short TTL is enabled for links above a threshold, detected by the aggregator's per-minute counts; click events are pre-aggregated per second so Kafka does not see 200,000 events per second. The kill switch still works within the CDN TTL." },
        { t: "h", text: "5. How do you delete expired links and reclaim space?" },
        { t: "p", text: "Reads already return 410 lazily. A low-priority background job walks a time-bucketed secondary index (`expiry_day -> codes`), so it never scans the whole table, and shrinks each expired row to a tombstone (a blind store TTL would delete the row and free the alias). We do not recycle codes, so space reclamation is a cost matter (3 TB is small), not a key-space matter." },
        { t: "h", text: "6. How would you handle the same long URL being shortened many times?" },
        { t: "p", text: "By default, mint a new code each time: per-link analytics and expiry settings stay independent. If the product wants dedup for anonymous users, maintain a `long_url_hash -> code` index with a conditional write; handle hash collisions by comparing the full URL. State that this is a product decision with a storage and privacy cost." },
        { t: "h", text: "7. How do you migrate to a bigger key space or change the permutation?" },
        { t: "p", text: "Existing codes never change, because they are printed in the world. To grow from 7 to 8 characters, start issuing 8-character codes and keep both forms valid: lookup is by exact string, so a longer code is simply another key (an existing 8-character custom alias can now collide with a generated code; the conditional insert catches it and you take the next id). To change the permutation, bump a version and allocate from a new range; old codes keep resolving because they are stored as plain keys, not recomputed." },
        { t: "h", text: "8. How would you make redirects work if the whole primary region fails?" },
        { t: "p", text: "Redirect fleets in a second region with a replica of the URL store (asynchronous, seconds of lag) and cold-but-warming caches. DNS or anycast fail over to it. Lost: links created in the last few seconds before the failure, and they can be reconciled later. Creation resumes in the surviving region after promoting a writer. This is the RPO/RTO trade-off in [[disaster-recovery]]." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "table", head: ["Dimension", "Merely adequate", "Strong hire"], rows: [
          ["Requirements", "Lists create and redirect, picks a number for scale.", "Separates read and write paths, asks about analytics freshness, expiry, aliases and abuse, and states explicit scope cuts."],
          ["Estimation", "Computes QPS and storage.", "Derives the 3.5 trillion key space, shows 6B links is 0.17% of it, and concludes that storage is small, reads dominate and 7 chars is enough."],
          ["Key generation", "Picks hash or counter without comparison.", "Compares three schemes with collision math, picks leased ranges plus a bijective scramble, keeps a conditional insert as a safety net."],
          ["Redirect semantics", "Says 'HTTP redirect'.", "Explains 301 vs 302 against the analytics and kill-switch requirements and picks with justification."],
          ["Caching", "Adds Redis.", "Cache-aside with TTL bounded by link expiry, negative caching, single-flight, local cache for viral keys, invalidation story for the kill switch."],
          ["Analytics", "Increments a counter.", "Takes counting off the request path with an event stream, idempotent aggregation, hot-key pre-aggregation, explicit freshness."],
          ["Failure thinking", "Mentions replication.", "Walks Redis, Kafka, allocator and region failures and says what degrades and what does not."],
          ["Communication", "Draws a final diagram directly.", "Evolves naive to scaled to hardened and says what each addition fixes."]
        ], caption: "Calibration for this problem." },
        { t: "h", text: "Common red flags" },
        { t: "list", ordered: false, items: [
          "Proposing MD5 truncated to seven characters and saying 'collisions are unlikely' without the birthday bound.",
          "A single auto-increment counter described as 'scalable', or sequential codes with no thought for enumeration.",
          "Writing a click counter to the same database row on every redirect.",
          "Choosing 301 and then promising analytics and expiry.",
          "Sharding by user id for a read path that does not know the user.",
          "Forgetting the kill switch, so a cached or permanently redirected phishing link cannot be stopped.",
          "Over-engineering: a consensus-based global database for 40 writes per second, with no justification from the numbers.",
          "Never mentioning abuse. A shortener is an attractive tool for attackers, and interviewers at serious companies listen for this."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second summary", text: "Two services: a stateless read-only redirect service backed by Redis and a partitioned key-value store keyed by short code, and a management service that creates links. Codes are 7 base62 characters, from leased counter ranges scrambled by a bijection, so they are unique without coordination and not sequential. Redirects use 302 to preserve analytics and control; clicks flow through Kafka to an aggregator so the read path never writes. Negative caching, local caches and optional CDN handle viral keys; abuse is handled by scanning, rate limits and a kill switch." }
      ]
    }
  ],
  takeaways: [
    "URL shortening is a 100:1 read-heavy key-value problem: 4,000 average and 12,000 peak redirects per second and only 3 TB over five years. Spend the design effort on latency, availability and key generation, not on volume.",
    "62^7 is about 3.5 trillion codes; six billion links use 0.17% of the space, so 7 base62 characters are enough and make blind guessing impractical.",
    "Hash-and-truncate has birthday-bound collisions starting around sqrt(N), about two million links, so it needs read-before-write on every create. Prefer uniqueness by construction: leased counter ranges plus a bijective scramble, with a conditional insert as a safety net.",
    "Use 302 (or 307) when you need analytics, expiry or a kill switch; 301 lets browsers cache the redirect forever and removes your control.",
    "Keep the redirect path read-only: cache-aside with TTL bounded by link expiry, negative caching for unknown codes, single-flight on misses, and an in-process cache for viral keys.",
    "Count clicks asynchronously through a stream and aggregate idempotently by (code, window); never increment a hot row on the request path.",
    "Partition the urls table by short_code, not user_id: the redirect path knows only the code, and hashed random codes spread load evenly.",
    "Abuse is part of the design: scanning at create and re-scan later, rate limits, a kill switch that invalidates caches, and codes that are not enumerable."
  ],
  interviewQuestions: [
    { q: "Design a URL shortener that handles 100 million new links a month and 10 billion redirects a month.", level: "SDE-2", hint: "Derive QPS and key space, then separate read and write paths.", answer: ["Estimate: ~40 writes/s, ~4k reads/s average, 12k peak, 3 TB over 5 years, so reads and latency dominate, not storage.", "Key generation: leased counter ranges plus bijective scramble to base62, 7 chars (62^7 = 3.5T); conditional insert as safety net.", "Redirect path: stateless service, Redis cache-aside, partitioned KV store by short_code, 302 redirect.", "Analytics via Kafka and an idempotent aggregator, never on the hot path.", "Failure and abuse: cache fallback with breakers, kill switch with invalidation, rate limits, URL safety scan."] },
    { q: "Why not just hash the long URL with MD5 and take the first seven characters?", level: "SDE-2", hint: "Think birthday bound and what happens on collision.", answer: ["Seven base62 characters is about 41.7 bits; collisions appear around sqrt(3.5e12) = 1.9 million links.", "Every create needs a read-before-write and a retry loop; two servers can pick the same code concurrently.", "Deduplicating identical URLs breaks per-user analytics and per-link expiry.", "Counter ranges give uniqueness by construction; hashing is useful only as a hash for sharding or dedup."] },
    { q: "301 or 302, and why?", level: "SDE-2", hint: "What does each let the browser do, and what product features depend on it?", answer: ["301 is cacheable permanently, so repeat visits skip our servers and we lose analytics, expiry and takedown for those clients.", "302 or 307 hits us every click, so counts are accurate and edits and disabling take effect.", "With 4k QPS the load is small, so choose 302; consider `Cache-Control: private, max-age=60` as a compromise.", "Choose 301 only for permanent redirect products without tracking."] },
    { q: "How do you count clicks accurately without making redirects slower?", level: "SDE-2", hint: "Take the write off the request path.", answer: ["Redirect emits an event to a bounded in-memory buffer drained to Kafka; if Kafka is down, drop events, never block.", "Aggregator keyed by short_code with minute windows, upsert keyed on (code, window) so redelivery is idempotent.", "Pre-aggregate per second in the redirect service to protect Kafka and the aggregator from viral keys.", "Optional Redis INCR for a fast live total, accepting small loss on failover."] },
    { q: "One short link gets 200,000 requests per second. What breaks and what do you do?", level: "SDE-2", hint: "Trace the request through every layer and find the single-key bottleneck.", answer: ["One Redis shard and one storage partition would see all traffic for that key.", "In-process cache with a few seconds TTL absorbs nearly everything; single-flight limits misses.", "Enable CDN caching for detected hot links, accepting a short window for the kill switch.", "Pre-aggregate click events so Kafka does not see a hot partition."] },
    { q: "How would you make the service survive a regional outage?", level: "SDE-2", hint: "Separate the read and write paths and think about what can be stale.", answer: ["Redirect fleets and caches in multiple regions reading from regional replicas of the URL store.", "Disjoint counter ranges per region so generated codes never collide; custom aliases routed to a home region.", "Async replication gives seconds of RPO for new links; reads remain available.", "DNS or anycast failover; promote a writer in the surviving region."] }
  ],
  quiz: [
    { q: "You use the first 7 base62 characters of an MD5 hash of the long URL as the short code. After a few million links, creates start failing intermittently. Why?", options: ["MD5 is too slow for 40 writes per second", "Base62 cannot represent hash output", "Truncating the hash gives about 41.7 bits, and the birthday bound makes collisions likely near sqrt(3.5e12), about 2 million codes", "The database cannot index 7-character keys"], answer: 2, explain: "Collisions follow the birthday bound, which appears around the square root of the key space, long before the space is full. The other options are wrong: MD5 is fast, base62 can encode any integer, and short keys index fine. The fix is uniqueness by construction, not detection." },
    { q: "Product wants per-link click analytics and the ability to disable a phishing link within a minute. Which redirect do you choose?", options: ["301, because browsers cache it and it is faster", "302 or 307, possibly with a very short private max-age", "301 with a long max-age header", "Meta refresh in an HTML page, to avoid HTTP caching"], answer: 1, explain: "A 301 may be cached indefinitely by browsers and intermediaries, so repeat clicks never reach you and a takedown cannot reach cached clients. A 302 returns to you each time. A meta refresh adds a page load and is worse for every client." },
    { q: "Why shard the urls table by short_code rather than by user_id?", options: ["User ids are not unique", "Redirects know only the code, and uniformly distributed codes spread load; user_id sharding would route one popular customer to one partition", "Short codes are smaller than user ids so indexes are smaller", "Sharding by user_id would break custom aliases"], answer: 1, explain: "The read path has only the code, so a code-keyed shard makes redirect a single-partition read, and hashed codes avoid hot partitions. User-id partitioning concentrates a viral customer's traffic. Listing a user's links is solved with a secondary table." },
    { q: "A scanner requests millions of random nonexistent 7-character codes per minute. Redis hit ratio plummets and the database load spikes. What is the most direct fix?", options: ["Negative-cache unknown codes briefly and rate limit by IP, optionally with a Bloom filter of valid codes", "Increase the Redis TTL for existing links", "Switch to 301 redirects", "Add more database replicas only"], answer: 0, explain: "Misses for nonexistent keys never populate the cache unless you cache the absence. A short negative TTL, rate limits and a Bloom filter stop the penetration. Longer TTLs for real links do not help, and replicas just absorb the attack at higher cost." },
    { q: "Your redirect service increments a click counter in the URL row. During a viral event the redirect p99 jumps from 15 ms to 800 ms. What is the root cause and fix?", options: ["Network latency; add a CDN", "Redis eviction; add memory", "Base62 decoding is slow; precompute it", "Hot-row write contention and coupling of the read path to a write; emit events to a stream and aggregate asynchronously"], answer: 3, explain: "Thousands of concurrent updates to one row serialise on its lock, and every redirect now depends on a write succeeding. Moving counting to an async pipeline restores the read-only path. A CDN or more cache memory does not remove the write." },
    { q: "Two management servers each lease a block of 100,000 ids from the allocator. Server A crashes after using 12,000. What should happen to the other 88,000?", options: ["Reassign them to server B immediately to avoid waste", "Skip them; the key space is 3.5 trillion, so correctness is worth more than reclaiming ids", "Roll the counter back so no gaps exist", "Mark them for reuse by custom aliases"], answer: 1, explain: "Re-issuing a range risks double allocation if A had actually handed out ids that were not yet recorded. Losing 88,000 of 3.5 trillion is irrelevant. Do not roll back counters; gaps are free." },
    { q: "What is the main risk of using Cache-Control public max-age=300 on 302 redirects for all links?", options: ["Browsers will treat the redirect as permanent", "The redirect will not work over HTTPS", "Disabled or expired links keep redirecting from shared caches for up to five minutes and clicks behind the cache are not counted", "The Location header is dropped"], answer: 2, explain: "Shared caches (CDN, proxies) serve the cached redirect without reaching you, so a takedown is delayed and analytics undercounts. Use it selectively for links known to be hot and benign, with short TTLs." }
  ],
  flashcards: [
    { front: "How many codes do 6 and 7 base62 characters give?", back: "62^6 = 56.8 billion; 62^7 = 3.52 trillion. Six billion links use 0.17% of the 7-character space." },
    { front: "Why is hash-and-truncate poor for short codes?", back: "Birthday bound: collisions start near sqrt(N), about 1.9 million for N = 3.5e12, so every create needs a check and retry, and two servers can race." },
    { front: "How do leased counter ranges avoid a bottleneck?", back: "A server leases a block (for example 100,000 ids) from a strongly consistent store and issues locally with no network call, so the allocator is hit once per block." },
    { front: "How do you make sequential ids unguessable?", back: "Apply a bijection on [0, 62^7), such as multiply by a constant coprime to 62^7 modulo 62^7 or a Feistel network, then base62 encode. No collisions, no visible sequence." },
    { front: "301 vs 302 for a shortener with analytics?", back: "302 or 307: every click reaches you, so counts are accurate and edits or takedowns take effect. 301 is cached permanently by browsers." },
    { front: "Why partition the urls table by short_code?", back: "The redirect only knows the code; random-looking codes hash evenly, avoiding hot partitions. Use a secondary table for list-by-user." },
    { front: "What is negative caching and why here?", back: "Caching the fact that a code does not exist for 30 to 60 seconds so scanners probing random codes do not bypass the cache and hit the database every time." },
    { front: "How are clicks counted without slowing redirects?", back: "Async event to a buffer and Kafka, aggregated per (code, window) with idempotent upserts. Pre-aggregate in the redirect service to protect viral keys." },
    { front: "What does the conditional insert protect against?", back: "Overwriting an existing link because of an allocator bug, a restored backup, or a double-leased range. It also resolves custom alias races atomically." },
    { front: "Why do generated codes never get reused after deletion?", back: "The space is 3.5 trillion; recycling gains nothing and could point an old printed link at someone else's page." }
  ],
  resources: [
    { title: "Hello Interview: Design a URL Shortener (Bitly)", url: "https://www.hellointerview.com/learn/system-design/problem-breakdowns/bitly", type: "article", author: "Hello Interview", why: "A practitioner walkthrough; compare its key-generation and caching choices with the ones argued here.", free: true },
    { title: "RFC 9110: HTTP Semantics (redirection 3xx)", url: "https://www.rfc-editor.org/rfc/rfc9110.html", type: "docs", author: "IETF", why: "The authoritative definition of 301, 302, 307 and 308, including what may be cached and what must preserve the method.", free: true },
    { title: "System Design Primer: Pastebin / URL shortener solution", url: "https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/pastebin/README.md", type: "repo", author: "Donne Martin", why: "A beginner-friendly worked solution with estimates and a diagram; a good first read before the deeper analysis here.", free: true },
    { title: "Designing Data-Intensive Applications", url: "https://dataintensive.net/", type: "book", author: "Martin Kleppmann", why: "Chapters on partitioning, replication and stream processing underpin every decision in this design.", free: false }
  ],
  viz: ["estimation-calculator"]
});
