SDH.addTopic({
  id: "cs-web-crawler",
  track: "case-studies",
  kind: "case-study",
  title: "Design a Web Crawler",
  subtitle: "Fetch a billion pages a month without hammering any one site, fetching the same thing twice, or getting lost in infinite URL spaces.",
  level: 2,
  minutes: 45,
  importance: 3,
  tags: ["web-crawler", "url-frontier", "politeness", "bloom-filter", "simhash", "robots-txt", "dns", "consistent-hashing", "spider-trap"],
  prereqs: ["back-of-envelope", "message-queues", "probabilistic-structures"],
  related: ["consistent-hashing", "dns", "object-storage", "kafka-deep-dive", "sharding-partitioning", "retries-backoff-jitter", "rate-limiting-algorithms", "task-scheduling-workflows", "cs-search-engine", "cs-job-scheduler"],
  summary: "A web crawler repeatedly fetches pages, extracts links and feeds them back into a frontier. The design hinges on the URL frontier (priority queues in front, one polite queue per host behind), duplicate suppression at the URL level with a Bloom filter and at the content level with hashes and simhash, partitioning of hosts across crawler nodes by consistent hashing, protection from spider traps, and a recrawl scheduler that spends bandwidth where pages actually change.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "A web crawler is a program that starts from a set of seed URLs, downloads each page, extracts the links, and downloads those, endlessly. Search engines use crawlers to build their indexes; data teams use them to collect training data and prices; archives such as Common Crawl and the Internet Archive use them to preserve the web. We are building the crawler for a search engine: it must fetch about **a billion pages a month**, keep them fresh, and store the content for a downstream indexer." },
        { t: "p", text: "The task sounds like a loop (`while queue: fetch, parse, enqueue`) and the textbook loop works for a thousand pages. At a billion it fails in four distinct ways. You will **crash a small website** by fetching it a thousand times a second, because your queue happens to hold many URLs from one host. You will **fetch the same page endlessly** because the web is full of duplicates and cycles. You will **fall into infinite URL spaces** such as calendars that link to next month forever. And you will spend your bandwidth re-fetching pages that never change while news pages go stale. A good design answers each with a specific component, and a great answer also shows the numbers that justify it." },
        { t: "callout", kind: "interview", title: "How to open", text: "Say: 'The loop is easy; the interesting parts are politeness, deduplication, traps and freshness. I will design the URL frontier as the heart of the system: it decides what to fetch next while never overloading a host.' Then ask scale, content types and freshness requirements." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "Crawl from seed URLs and follow links to discover new pages", "HTML pages primarily; other content types are fetched but not parsed for links (images, PDFs are a configuration choice)."],
          ["Functional", "Respect robots.txt and per-site politeness", "Never exceed a host's allowed request rate. Identify ourselves with a clear user-agent and contact URL."],
          ["Functional", "Avoid duplicates: the same URL and the same content stored once", "URL-level and content-level deduplication, including near-duplicates."],
          ["Functional", "Prioritise important and fast-changing pages", "Crawl budget is finite; spend it where value is highest."],
          ["Functional", "Recrawl to keep content fresh", "News pages hourly, popular pages daily, long-tail pages monthly or less."],
          ["Functional", "Store raw content and metadata for the indexer", "Compressed; with fetch time, headers, content hash, outlinks."],
          ["Non-functional", "Scale: about 1 billion pages per month (about 400 per second sustained)", "Extensible to 10x by adding nodes."],
          ["Non-functional", "Robustness: survive bad HTML, huge files, slow servers, crashes", "Timeouts, size caps, sandboxed parsing, checkpointed state."],
          ["Non-functional", "Politeness, not speed, is the binding constraint", "Per-host rate limits determine the achievable throughput on large sites."],
          ["Non-functional", "Extensible", "New content types, link extractors, and fetch strategies (for example JavaScript rendering) plug in without redesign."]
        ], caption: "Requirements. The word 'polite' is a functional requirement here, not decoration." },
        { t: "h", text: "Explicitly out of scope" },
        { t: "list", ordered: false, items: [
          "**Indexing and ranking** the content. We deliver pages and extracted links to an indexer; the downstream pipeline is [[cs-search-engine]] and [[search-engines]].",
          "**Deep web and authenticated content.** Pages behind logins, forms and paywalls are not crawled.",
          "**Full JavaScript rendering for every page.** Rendering with a headless browser costs one to two orders of magnitude more CPU per page; we render selectively for known client-rendered sites (a follow-up).",
          "**Anti-bot arms race** (CAPTCHAs, fingerprinting). We behave as a well-mannered, identified crawler and honour blocks rather than evade them.",
          "**Legal and copyright policy**, other than honouring robots.txt and takedown requests."
        ] },
        { t: "h", text: "Clarifying questions to ask" },
        { t: "list", ordered: true, items: [
          "What is the purpose (search index, price monitoring, archive)? It sets freshness and breadth versus depth.",
          "How many pages and how often? Is it one-time or continuous?",
          "Which content types: HTML only, or PDFs, images and video too?",
          "How fresh must pages be, and do some sites need near-real-time crawling (news)?",
          "Do we need to render JavaScript? For which fraction of sites?",
          "Is it one geographic location, or distributed crawling from many regions (to be close to servers and for geo-specific content)?",
          "What should we do about sites that block us or ask us to slow down?"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **1 billion pages fetched per month** (30-day month = 2.592 million seconds), **average HTML page 100 KB** (assumption; HTML only, no images), compression of about **3x** when stored, **50 outlinks per page**, the system has **seen 10 billion distinct URLs** over its lifetime (discovered, not all fetched), **200 bytes of metadata per URL**, a fetcher node sustains **about 100 pages per second** (limited by 200 concurrent connections at roughly 1.5 to 2 seconds per fetch including DNS, connect and download), and politeness allows **1 request per second per host** by default. Crawl is a scheduled batch workload, so we use a **2x** peak factor rather than 3x." },
        { t: "calc", title: "Web crawler: throughput, storage, dedup structures, politeness", lines: [
          { label: "Pages per month", expr: "assumption", result: "1e9" },
          { label: "Average fetch rate", expr: "1e9 / 2.592e6", result: "~386 /s (call it 400 /s)" },
          { label: "Peak fetch rate (2x)", expr: "400 x 2", result: "800 /s" },
          { label: "Fetcher nodes at 100 pages/s each", expr: "800 / 100", result: "8 nodes; with 2x headroom for failures and retries: 16" },
          { label: "Download bandwidth, average", expr: "400 x 100 KB", result: "40 MB/s = 320 Mbps" },
          { label: "Download bandwidth, peak", expr: "800 x 100 KB", result: "80 MB/s = 640 Mbps" },
          { label: "Raw content per month", expr: "1e9 x 100 KB", result: "1e14 B = 100 TB" },
          { label: "Compressed content per month (3x)", expr: "100 TB / 3", result: "~33 TB" },
          { label: "Keep 12 monthly versions", expr: "33 TB x 12", result: "~400 TB (object storage, tens of dollars per TB-month)" },
          { label: "Candidate links extracted per second", expr: "400 x 50", result: "20,000 /s (5e10 per month)" },
          { label: "Seen-URL set, exact (8-byte hashes)", expr: "1e10 x 8 B", result: "80 GB" },
          { label: "Seen-URL Bloom filter at 1% false positives (~9.6 bits/key)", expr: "1e10 x 9.6 bits / 8", result: "12 GB" },
          { label: "URL metadata store", expr: "1e10 x 200 B", result: "2 TB" },
          { label: "Politeness: distinct active hosts needed to sustain 400 pages/s at 1 req/s/host", expr: "400 / 1", result: ">= 400 hosts fetched concurrently" },
          { label: "Time to crawl one 100-million-page site at 1 req/s", expr: "1e8 s / 86,400", result: "~1,157 days = 3.2 years (so large sites need a higher agreed rate or sampling)" },
          { label: "DNS lookups per second at 10% new-host rate", expr: "400 x 0.1", result: "~40 /s uncached (a cache with TTL makes the rest free)" }
        ], note: "Assumptions as stated; the headline is that raw compute and bandwidth are modest (16 fetchers, 640 Mbps), so the design effort goes to the frontier, deduplication and politeness. The 1 req/s default per host is a typical conservative default; sites state their own preference through robots.txt." },
        { t: "viz", id: "bloom-filter", caption: "Insert URLs, then test ones you never inserted. Watch false positives rise as the filter fills and see why 10 bits per key keeps them near 1%." },
        { t: "h", text: "Design consequences" },
        { t: "list", ordered: false, items: [
          "**Politeness bounds throughput per site, not per cluster.** At one request per second per host, a site with 10,000 pages takes about 2.8 hours; a site with 100 million pages takes 3 years. The crawler must interleave many hosts and decide how deep to go into each, which is a **priority and budget** problem.",
          "**You need hundreds of hosts in flight at once.** Back queues keyed by host, drained by a scheduler that spaces requests per host, are the data structure that achieves this.",
          "**20,000 candidate URLs per second** must be checked against 10 billion seen URLs. A 12 GB Bloom filter in memory (or sharded across nodes) does that in constant time; an exact structure on disk can double-check positives.",
          "**Storage is a bulk, append-only, cold workload:** object storage with compression; metadata in a partitioned key-value store.",
          "**DNS is a hidden bottleneck.** A synchronous system resolver can serialise fetches; run an asynchronous caching resolver and prefetch.",
          "**Fetch workers are cheap and replaceable;** the durable, hard state is the frontier and the seen set, both of which must be partitioned and checkpointed."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "A crawler is mostly an internal pipeline, but it has three interfaces worth specifying: how operators and other systems **submit seeds and policy**, how the **internal workers talk to the frontier**, and how **downstream consumers read crawled pages**." },
        { t: "h", text: "Control plane (operators and upstream systems)" },
        { t: "code", lang: "json", code: "POST /v1/seeds\nAuthorization: Bearer <token>\nIdempotency-Key: 11b7e2a0-3c6f-4fd8-9f21-6a4f7c2e8d10\n{\n  \"urls\": [\"https://example.com/\", \"https://news.example.org/\"],\n  \"priority\": 0.9,\n  \"max_depth\": 5,\n  \"source\": \"editorial\"\n}\n\n202 Accepted\n{ \"accepted\": 2, \"already_known\": 0 }", caption: "Seed submission. Idempotent: resubmitting the same seeds is harmless because the frontier deduplicates." },
        { t: "code", lang: "json", code: "PUT /v1/hosts/example.com/policy\n{\n  \"max_rps\": 2.0,\n  \"max_pages_per_day\": 200000,\n  \"blocked\": false,\n  \"render_js\": false,\n  \"recrawl_tier\": \"hot\"\n}\n\n200 OK\n{ \"host\": \"example.com\", \"effective_rps\": 2.0, \"robots_crawl_delay\": null, \"updated_at\": \"2024-05-01T10:15:00Z\" }", caption: "Per-host policy overrides, for example a site that agreed to a faster rate or one that asked us to stop. robots.txt always wins over an override that would violate it." },
        { t: "table", head: ["Endpoint", "Purpose", "Notes"], rows: [
          ["POST /v1/urls:submit", "Request an out-of-band crawl of specific URLs (fresh news, on-demand)", "Returns 202 with a job id; rate limited per caller ([[rate-limiting-algorithms]])."],
          ["GET /v1/crawl/stats?host=&from=&to=", "Counters per host: fetched, 4xx/5xx, bytes, robots-blocked", "Operators watch for hosts being hammered or failing."],
          ["GET /v1/pages?url=<url>", "Fetch record and pointer to stored content", "Returns metadata JSON and a presigned object-storage URL for the body."],
          ["GET /v1/pages?since=<ts>&cursor=<c>&limit=1000", "Stream of newly crawled pages for the indexer", "Cursor pagination over a time-ordered log; at-least-once, consumer dedupes by content hash ([[api-design-best-practices]])."]
        ], caption: "Control and read APIs. Errors follow the usual pattern: 400 invalid URL, 401/403 auth, 404 unknown page, 409 conflicting policy, 429 rate limited." },
        { t: "h", text: "Data plane (frontier to fetcher)" },
        { t: "code", lang: "text", code: "// gRPC between fetcher nodes and their frontier partition\nrpc Lease(LeaseRequest{ worker_id, max_urls: 100 }) returns (LeaseReply{\n  lease_id, urls: [ { url, host, depth, priority, etag, last_modified, earliest_ts } ], lease_ttl_s: 120 })\nrpc Report(ReportRequest{ lease_id, results: [ { url, status, fetch_ms, bytes, content_hash, outlinks_count, next_hint } ] })\nrpc Release(ReleaseRequest{ lease_id })", caption: "Workers lease batches rather than pop single URLs. A lease expires if the worker dies, returning the URLs to the frontier (the visibility-timeout pattern from [[message-queues]])." },
        { t: "p", text: "Leasing is the key to robustness: the frontier never loses a URL because a fetcher crashed, and fetchers are stateless. Delivery is **at-least-once**; a URL may occasionally be fetched twice after a lease expires, which is harmless because fetching and storing are idempotent ([[idempotency-exactly-once]], [[delivery-semantics]]). Internal calls are authenticated with service identity over mTLS; the external control plane uses bearer tokens and role-based access." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage choice",
      blocks: [
        { t: "table", head: ["Data", "Store", "Key and shape", "Why"], rows: [
          ["Frontier (pending URLs)", "Partitioned queues on SSD plus in-memory buffers (or Kafka topics per partition)", "Per host: FIFO of (url, depth, priority, earliest_time); index host -> next allowed time", "Billions of entries; most live on disk, a small active window in memory ([[kafka-deep-dive]], [[message-queues]])."],
          ["Seen-URL set", "In-memory Bloom filter per partition + exact store for confirmation", "Bloom: bit array; exact: hash(url) -> small record", "20k lookups/s; 12 GB Bloom for 10B URLs ([[probabilistic-structures]])."],
          ["URL metadata", "Wide-column / key-value store (Cassandra, Bigtable, DynamoDB)", "PK `host_hash`, CK `url_hash`: last_fetch, status, etag, last_modified, content_hash, simhash, next_fetch_time, change_rate, depth, fail_count. A second table `due` (PK `host_hash`, CK `next_fetch_time, url_hash`) lists what is due", "Point reads by URL, and per-host range scans of `due` ('what is due for this host'); partitioned by host so a host's state is co-located ([[nosql-types]])."],
          ["Page content", "Object storage, WARC-style compressed batches", "key `crawl/{yyyymm}/{shard}/{batch_id}.warc.gz` with offsets in metadata", "Append-only, huge, cold: cheapest durable store ([[object-storage]]). Batch many pages per object to avoid billions of tiny objects."],
          ["Content fingerprints", "Key-value store + simhash index", "content_hash -> canonical url; simhash buckets", "Near-duplicate detection."],
          ["Link graph", "Columnar files or a graph/key-value store", "(from_url_id, to_url_id, anchor_text)", "Used for ranking (PageRank-style) and importance scoring; written in bulk."],
          ["robots.txt cache", "In-memory with persistent backing", "host -> parsed rules, fetched_at, crawl_delay, sitemaps", "One fetch per host per day, consulted before every fetch."],
          ["DNS cache", "In-memory in resolver service", "host -> IPs, expiry", "Avoid resolver latency on 400 fetches per second."]
        ], caption: "Stores by role." },
        { t: "h", text: "Why partition metadata by host?" },
        { t: "p", text: "Almost every decision in a crawler is per host: politeness, robots rules, DNS, rate budget, crawl quota, even the URL frontier's back queues. Partitioning the URL metadata, the frontier and the in-memory state by **host** (`hash(host) mod P`, or consistent hashing, see deep dive 2) co-locates everything a worker needs to fetch from that host politely, and guarantees that exactly one worker is ever responsible for a host, which makes per-host rate limiting a purely local, lock-free decision. Partitioning by URL hash would scatter a host's pages across all nodes and force a distributed rate limiter ([[cs-rate-limiter]]) for each host, which is the wrong trade." },
        { t: "compare", title: "Storage for URL metadata", items: [
          { name: "Wide-column store partitioned by host (chosen)", pros: ["Scales to 10 billion rows with elastic nodes; range scans within a host partition; high write throughput from fetch results ([[b-tree-vs-lsm]]).", "Tunable consistency; eventual is fine for crawl state."], cons: ["Giant hosts create wide, hot partitions (a 100-million-page site); mitigate with a sub-partition (host, bucket) key for hosts above a threshold.", "No ad-hoc joins; analytics export to a warehouse."], useWhen: "Default for crawl state at this scale." },
          { name: "Sharded relational database", pros: ["Familiar; secondary indexes (for example on `next_fetch_time`) are easy."], cons: ["10 billion rows with continuous updates strains a relational shard manager; schema migrations on billions of rows are painful."], useWhen: "Small crawls (tens of millions of URLs)." },
          { name: "Embedded KV (RocksDB) on each crawler node", pros: ["No network hops; very fast; the node owns its hosts."], cons: ["State moves with node assignment; recovery and rebalancing require shipping files; operational tooling is yours to build."], useWhen: "Highly optimised crawlers, with replicated checkpoints in object storage." }
        ] },
        { t: "callout", kind: "note", title: "Content store is not the database", text: "Do not put page bodies in the metadata store. 33 TB per month of compressed HTML belongs in object storage as large compressed batch files, with the metadata store holding only a pointer (file, offset, length) and hashes. This mirrors the split in [[cs-pastebin]]." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design: naive, scaled, hardened",
      blocks: [
        { t: "h", text: "Version 1: the loop" },
        { t: "code", lang: "text", code: "queue = seeds\nseen = set(seeds)\nwhile queue:\n    url = queue.pop()\n    html = fetch(url)\n    store(url, html)\n    for link in extract_links(html):\n        if link not in seen:\n            seen.add(link); queue.push(link)", caption: "The textbook crawler (text pseudocode). It is correct and it will fail in the first hour at scale." },
        { t: "p", text: "What breaks: a FIFO queue returns URLs in discovery order, so after fetching a big site's home page the next 5,000 URLs are all from that host (politeness violated). `seen` holds billions of strings and does not fit in memory. One thread fetching one URL at a time spends 99% of its time waiting on the network. A crash loses the queue. A calendar page that links to `/2024/05`, `/2024/06`, ... never terminates." },
        { t: "h", text: "Version 2: components that fix each failure" },
        { t: "list", ordered: true, items: [
          "**URL frontier with politeness:** priority queues in front choose *which* URL is important; per-host back queues behind them ensure *when* a host may be hit again (deep dive 1).",
          "**Many fetchers with async I/O** (hundreds of concurrent connections per node) and a **caching DNS resolver**.",
          "**URL normalisation and a seen-URL Bloom filter** to avoid re-enqueueing known links.",
          "**Content dedup** by hash and simhash so mirrors and boilerplate duplicates are stored once (deep dive 2).",
          "**Partition by host across nodes** with consistent hashing so state and politeness are local.",
          "**Durable storage** of pages (object storage) and metadata (wide-column), and checkpointed frontier state."
        ] },
        { t: "h", text: "Version 3: harden" },
        { t: "list", ordered: true, items: [
          "**robots.txt handling** with caching and correct failure semantics.",
          "**Trap defences:** depth, length, per-host budgets, pattern detection.",
          "**Recrawl scheduler** driven by estimated change rates and importance.",
          "**Failure handling:** leases with expiry, retry with backoff, per-host circuit breakers, dead-letter handling for poison URLs ([[dead-letter-backpressure]], [[circuit-breaker-bulkhead]]).",
          "**Observability and kill switches:** per-host rate dashboards, global pause, per-host block."
        ] },
        { t: "diagram", dir: "LR", caption: "Distributed crawler. Each crawler node owns a slice of hosts (by consistent hashing); URLs discovered for hosts owned by other nodes are forwarded.", nodes: [
          { id: "seed", label: "Seeds / scheduler", kind: "cron", sub: "initial + recrawl" },
          { id: "fr", label: "URL frontier", kind: "queue", sub: "priority + per-host queues" },
          { id: "dns", label: "DNS resolver cache", kind: "dns" },
          { id: "rb", label: "robots.txt cache", kind: "cache" },
          { id: "f", label: "Fetcher workers", kind: "worker", sub: "async HTTP, rate per host" },
          { id: "web", label: "The web", kind: "external" },
          { id: "p", label: "Parser + link extractor", kind: "worker" },
          { id: "dd", label: "Content dedup", kind: "service", sub: "hash + simhash" },
          { id: "st", label: "Content store", kind: "storage", sub: "WARC in object storage" },
          { id: "meta", label: "URL metadata DB", kind: "db", sub: "partitioned by host" },
          { id: "seen", label: "Seen-URL filter", kind: "cache", sub: "Bloom + exact" },
          { id: "idx", label: "Indexer (downstream)", kind: "external" }
        ], edges: [
          { from: "seed", to: "fr", label: "enqueue" },
          { from: "fr", to: "f", label: "lease batch" },
          { from: "f", to: "dns", label: "resolve" },
          { from: "f", to: "rb", label: "allowed?" },
          { from: "f", to: "web", label: "GET (conditional)" },
          { from: "f", to: "p", label: "body" },
          { from: "p", to: "dd", label: "fingerprint" },
          { from: "dd", to: "st", label: "store if new" },
          { from: "p", to: "seen", label: "new links?" },
          { from: "seen", to: "fr", label: "enqueue unseen" },
          { from: "f", to: "meta", label: "update", dashed: true },
          { from: "st", to: "idx", dashed: true }
        ] },
        { t: "h", text: "Core flow 1: fetch one URL" },
        { t: "sequence", caption: "One fetch from lease to stored page and discovered links.", actors: [{ id: "fr", label: "Frontier" }, { id: "f", label: "Fetcher" }, { id: "d", label: "DNS / robots cache" }, { id: "w", label: "Web server" }, { id: "p", label: "Parser + dedup" }, { id: "s", label: "Content store" }], steps: [
          { from: "f", to: "fr", text: "lease(100 URLs)", note: "each URL's host is past its next-allowed time" },
          { from: "fr", to: "f", text: "batch of URLs + validators (ETag, Last-Modified)", dashed: true },
          { from: "f", to: "d", text: "resolve host; check robots rules for path" },
          { from: "d", to: "f", text: "IP + allowed (cached; refetch robots if older than 24h)", dashed: true },
          { from: "f", to: "w", text: "GET /page with If-None-Match", note: "timeout 10s; max body 5 MB; one connection per host" },
          { from: "w", to: "f", text: "200 + body (or 304 Not Modified, or 429/5xx)", dashed: true },
          { from: "f", to: "p", text: "pass body for parsing" },
          { from: "p", to: "p", text: "normalise, extract links, compute content hash + simhash; duplicate? skip store" },
          { from: "p", to: "s", text: "append to WARC batch; update metadata (hash, next_fetch)" },
          { from: "f", to: "fr", text: "report result; schedule next fetch for this host after delay", dashed: true }
        ] },
        { t: "p", text: "Narration. A fetcher leases a batch, but each URL is only handed out once its host is allowed again (back-queue timing). It consults the cached robots.txt and DNS before connecting, sends a conditional GET using the stored validators so unchanged pages cost a header exchange (304), then parses, deduplicates by content, stores, and extracts links. Because pages are batched into WARC files, a URL is reported done (and its pointer and content hash written) only **after** the batch holding it is durably in object storage; otherwise a crash loses pages the frontier believes it has, so the lease must outlast the batch flush interval. Failures are reported with the status so the frontier can back off from a struggling host. Everything on this path is local to the fetcher's host partition except the final link forwarding." },
        { t: "h", text: "Core flow 2: discovering and enqueueing links" },
        { t: "sequence", caption: "From extracted links to new frontier entries, including the cross-partition forward.", actors: [{ id: "p", label: "Parser (node A)" }, { id: "n", label: "URL normaliser" }, { id: "b", label: "Seen filter" }, { id: "fa", label: "Frontier (node A)" }, { id: "fb", label: "Frontier (node B)" }], steps: [
          { from: "p", to: "n", text: "50 raw links (relative, with fragments, tracking params)" },
          { from: "n", to: "n", text: "resolve relative, lowercase host, drop #fragment, sort/strip params, canonical path, filter by scheme and length" },
          { from: "n", to: "b", text: "which of these were never seen?" },
          { from: "b", to: "n", text: "12 not in the local pre-filter", dashed: true },
          { from: "n", to: "fa", text: "host owned by node A: enqueue locally with priority" },
          { from: "n", to: "fb", text: "host owned by node B (consistent hash): batch-forward over RPC or Kafka topic", note: "batched; seen filter lives with the owner, so the owner re-checks" },
          { from: "fb", to: "fb", text: "owner checks its own seen filter, assigns priority, adds to per-host queue", dashed: true }
        ] },
        { t: "p", text: "Narration. Normalisation turns many spellings of one page into one canonical URL before the seen check. Because the seen set is partitioned like the frontier, the safest rule is that **the owner of the host performs the authoritative seen check**; the sender may do a cheap local pre-filter. URLs for other nodes' hosts are forwarded in batches, which keeps cross-node traffic small compared with page downloads." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: the URL frontier, priority and politeness",
      blocks: [
        { t: "p", text: "The frontier answers one question millions of times: **which URL should be fetched next?** It must balance three competing goals: fetch important URLs first (priority), never hit a host faster than allowed (politeness), and keep all fetchers busy (throughput). The classic answer comes from the Mercator crawler: two tiers of queues." },
        { t: "diagram", dir: "TB", caption: "Mercator-style frontier. Front queues implement priority; back queues implement politeness, one queue per host.", nodes: [
          { id: "in", label: "New / due URLs", kind: "service" },
          { id: "pr", label: "Prioritiser", kind: "service", sub: "assigns priority 1..F" },
          { id: "f1", label: "Front queue p1 (highest)", kind: "queue" },
          { id: "f2", label: "Front queue p2", kind: "queue" },
          { id: "fn", label: "Front queue pF (lowest)", kind: "queue" },
          { id: "sel", label: "Biased selector", kind: "service", sub: "picks front queue by weight" },
          { id: "r", label: "Host router", kind: "service", sub: "host -> back queue" },
          { id: "b1", label: "Back queue: host A", kind: "queue" },
          { id: "b2", label: "Back queue: host B", kind: "queue" },
          { id: "heap", label: "Timing heap", kind: "cache", sub: "next allowed time per host" },
          { id: "out", label: "Fetcher threads", kind: "worker" }
        ], edges: [
          { from: "in", to: "pr" },
          { from: "pr", to: "f1" },
          { from: "pr", to: "f2" },
          { from: "pr", to: "fn" },
          { from: "f1", to: "sel" },
          { from: "f2", to: "sel" },
          { from: "fn", to: "sel" },
          { from: "sel", to: "r" },
          { from: "r", to: "b1" },
          { from: "r", to: "b2" },
          { from: "b1", to: "heap" },
          { from: "b2", to: "heap" },
          { from: "heap", to: "out", label: "earliest due host" }
        ] },
        { t: "steps", title: "How the frontier works", items: [
          { title: "Front queues: priority", text: "A prioritiser scores each URL (importance of the page and host, link depth, estimated change rate, freshness need) and drops it into one of F front queues (for example F = 8). A biased selector draws from high-priority queues more often (for example weights 50 percent from queue 1, 25 from queue 2, ...) but never starves the low ones." },
          { title: "Back queues: politeness", text: "Every host has exactly one back queue (a FIFO). A router maps the chosen URL to its host's queue. A back queue holds URLs for only one host at a time, so no two URLs from the same host can be in flight in parallel unless allowed." },
          { title: "Timing heap", text: "A min-heap keyed by 'earliest time this host may be fetched again' holds one entry per non-empty back queue. A fetcher thread pops the host with the smallest time; if it is in the future, the thread sleeps until then. After a fetch it re-inserts the host with `now + delay`." },
          { title: "Refilling", text: "When a back queue empties, the frontier pulls the next URLs from the front queues, and if the URL's host has no back queue, it takes over the empty one (Mercator keeps about three times as many back queues as fetcher threads so threads always find work)." },
          { title: "Disk-backed", text: "Billions of URLs do not fit in RAM. Queue heads and the heap are in memory; the bulk is on disk in append-only segment files, loaded in batches. A checkpoint of queue offsets and heap lets a restarted node resume." }
        ] },
        { t: "h", text: "How long should the delay be?" },
        { t: "table", head: ["Source", "Rule", "Notes"], rows: [
          ["robots.txt `Crawl-delay`", "Honour if present (for crawlers that support it)", "Non-standard: Google ignores it; many other crawlers honour it. We honour it."],
          ["Adaptive heuristic (Mercator)", "delay = 10 x the time the last fetch took, with a minimum (for example 1 s) and maximum", "A slow server signals load; back off proportionally. A 2-second response gives a 20-second delay."],
          ["Default", "1 request per second per host, one connection at a time", "Conservative for unknown hosts."],
          ["Server signals", "On 429 or 503 with Retry-After, obey it; otherwise exponential backoff with jitter ([[retries-backoff-jitter]])", "Ignoring these gets crawlers blocked."],
          ["Agreed rate", "Per-host override from the policy API", "Large partners may allow 10 to 50 requests per second."]
        ], caption: "Choosing a per-host delay." },
        { t: "h", text: "Priority: what is 'important'?" },
        { t: "p", text: "Priority is a score combining a few cheap signals: the **host's importance** (an authority estimate from inlink counts or a PageRank-style computation updated offline), the **page's depth** from a seed (shallower is more valuable), the **estimated change rate** (stale-but-frequently-changing pages first), and **editorial flags** (seeds, news sources). New, never-fetched URLs from important hosts rank above re-fetches of stable pages. Priority also controls a per-host **crawl budget**: after N pages per day (a function of the host's importance), further URLs from that host are demoted rather than fetched, which protects the whole system from a single enormous site, and is how you resolve the 'a 100-million-page site takes 3 years' problem: you do not try to fetch all of it at the polite rate; you fetch the most important parts." },
        { t: "callout", kind: "tip", title: "Crawl order: BFS, with a twist", text: "Breadth-first from seeds finds high-quality pages early because important pages are linked from many places and close to the root. Pure DFS dives into one site's deep tail. A good crawler is BFS-like globally (priority by depth and importance) with per-host back queues enforcing the pacing. Name this as the reason priority and politeness are separate layers." },
        { t: "h", text: "Alternative implementation: Kafka and a scheduler" },
        { t: "p", text: "A common modern variant models the frontier as partitioned Kafka topics keyed by host with a per-host token bucket in the fetcher. It is easier to operate but struggles with per-host timing (a consumer cannot easily 'skip ahead' past a host that is not yet allowed without head-of-line blocking) so teams add a delay-queue layer or hold a timing heap in memory per partition. Say that the structure (priority, then per-host, with a timing heap) is the essential idea whatever the infrastructure ([[kafka-deep-dive]], [[task-scheduling-workflows]])." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: duplicates, distribution and traps",
      blocks: [
        { t: "h", text: "URL-level deduplication" },
        { t: "p", text: "Two links to the same page often look different: `HTTP://Example.com:80/a/../b?utm_source=x#top` and `http://example.com/b`. Normalisation (canonicalisation) comes first: lowercase scheme and host, remove default ports, resolve `.` and `..`, drop fragments, remove known tracking parameters, sort query parameters, decode safe percent-escapes, apply `rel=canonical` hints when trusted. Then membership: is this canonical URL already known?" },
        { t: "compare", title: "Seen-URL structures", items: [
          { name: "Hash set in RAM", pros: ["Exact; fast."], cons: ["10 billion x 8 B = 80 GB plus overhead; hard to fit and replicate; rebuild on restart."], useWhen: "Small crawls." },
          { name: "Bloom filter (chosen as the first check)", pros: ["12 GB for 10 billion URLs at 1% false positives (9.6 bits per key); lookups are k memory probes; can be partitioned and checkpointed to disk ([[probabilistic-structures]]).", "No false negatives: anything that was added is always reported as present."], cons: ["False positives (about 1%) mean 1 in 100 genuinely new URLs is wrongly skipped, which loses a tiny fraction of pages permanently unless confirmed.", "Cannot delete or enumerate; resizing needs a rebuild (use scalable or partitioned filters)."], useWhen: "Default for 'have I seen this?' at billions of keys." },
          { name: "Bloom filter + exact store confirmation", pros: ["A Bloom 'no' is definitive, so brand-new URLs skip the store entirely; a 'yes' is verified with an exact `url_hash` lookup.", "Eliminates false-positive losses."], cons: ["Most extracted links are already known, so most are 'yes' answers that trigger a lookup: up to about 20,000 reads per second. An in-memory LRU cache of popular URL hashes (navigation links repeat constantly) absorbs most of them."], useWhen: "When losing 1% of new URLs is unacceptable (our choice). If the loss is acceptable, skip confirmation and save the reads." },
          { name: "Exact check only in the metadata DB", pros: ["Simple, always correct."], cons: ["20,000 point reads per second against 10 billion rows, most of which are 'already seen': costly and slower than a memory probe."], useWhen: "Smaller crawl rates." }
        ] },
        { t: "viz", id: "bloom-filter", caption: "Tune the number of bits and hash functions and watch the false positive rate. Note that 'maybe present' needs a second check, while 'definitely absent' is final." },
        { t: "h", text: "Content-level deduplication" },
        { t: "p", text: "Different URLs frequently serve the same content: mirrors, `www` vs bare domain, print views, session ids in paths, syndicated articles. Storing and indexing duplicates wastes space and pollutes search results." },
        { t: "list", ordered: false, items: [
          "**Exact duplicates:** compute a cryptographic or fast 128-bit hash (SHA-256, MurmurHash3 128) of the normalised body (after stripping volatile elements such as timestamps if possible). Look it up in a key-value store `content_hash -> first_url`. A hit means we already have this content: store only the new URL pointing to it.",
          "**Near duplicates:** pages that differ in ads, comments or dates but are 95% the same. Use **simhash** (Charikar): turn the page into weighted features (shingles or words), hash each to 64 bits, sum signed weights per bit position, and keep the sign of each sum as one bit. Similar documents produce fingerprints with small **Hamming distance**. The Google paper on detecting near-duplicates in web crawling (Manku, Jain, Das Sarma) reported that 64-bit fingerprints with a Hamming distance threshold of 3 worked well for a corpus of 8 billion pages.",
          "**Finding neighbours fast:** comparing a fingerprint against billions by Hamming distance is naive O(N). The trick is to split the 64 bits into blocks and keep several tables, each sorted by a different permutation of the bits, so that any pair within distance 3 must agree exactly on the leading bits of at least one table; probe each table by prefix and then verify with a full compare.",
          "**Policy:** exact duplicates are not stored twice; near-duplicates are stored but linked to a cluster, and the indexer picks the canonical representative. Do not drop near-duplicates blindly: a false cluster can hide real pages."
        ] },
        { t: "h", text: "Distributing the crawl: partition by host" },
        { t: "p", text: "A single node cannot hold 10 billion URLs of state or sustain the fetch rate, so we run P crawler partitions, each owning a set of hosts. **Assignment by consistent hashing of the host name** ([[consistent-hashing]]) means adding or removing a node moves only about 1/P of the hosts, avoids a central coordinator on the hot path, and keeps each host's politeness state in exactly one place. Use virtual nodes for balance, because hosts differ vastly in size." },
        { t: "viz", id: "consistent-hashing", caption: "Hosts are keys, crawler nodes are ring members. Remove a node and see its hosts redistribute to others; only those hosts' queues and caches need to move." },
        { t: "list", ordered: false, items: [
          "**Hot hosts:** huge sites concentrate load on one partition. Split a giant host into sub-queues (for example by path prefix) while still enforcing one shared per-host rate via a local token bucket in the owner; or let the owner delegate multiple connections up to the agreed rate.",
          "**Node failure:** the host owner's frontier segments are on durable storage (replicated block volumes or object storage checkpoints) or mirrored in Kafka. A replacement node takes over the hash range, loads the checkpoint, and leased-but-unreported URLs time out and requeue. Slight duplicate fetching during failover is acceptable.",
          "**Cross-partition link forwarding:** batch by destination, compress, send at an interval of a few seconds or when the buffer reaches a threshold; links are tiny compared with pages (a 100 KB page produces about 2 KB of URLs).",
          "**Geographic distribution:** run crawler clusters in several regions near the web servers they fetch from (lower latency, more connections per second, geo-specific content), with host ownership assigned per region and a global control plane for policy ([[multi-region-architecture]])."
        ] },
        { t: "h", text: "Spider traps and low-value spaces" },
        { t: "table", head: ["Trap", "Example", "Defence"], rows: [
          ["Infinite calendars", "`/calendar?month=2031-07` linking to next month forever", "Max depth; per-host page budget; detect URL pattern with an incrementing parameter; low priority for deep paths."],
          ["Session ids and tracking in URLs", "`/page?sid=a8f3...` generating a new URL per visit", "Strip known session and tracking params; content-hash dedup catches the rest."],
          ["Repeating path segments", "`/a/b/a/b/a/b/...` caused by relative-link bugs", "Detect repeated segments; max path length (for example 2,048 characters) and depth (for example 15)."],
          ["Faceted navigation", "Filters combinatorially explode (`?color=red&size=m&sort=price...`)", "Per-host budget; canonicalise or ignore low-value parameters; demote URLs with many parameters."],
          ["Dynamic infinite pages", "A generated page linking to ten new generated pages", "Content dedup (same template), per-host quota, and anomaly detection on the new-URL-to-new-content ratio per host."],
          ["Malicious traps", "Pages designed to slow crawlers, return huge streams, or tarpit connections", "Hard timeouts (connect, first byte, total), body size cap (for example 5 MB), connection limits, decompression bomb limits."]
        ], caption: "Defences are layered budgets, not one clever detector." },
        { t: "p", text: "The unifying defence is a **per-host crawl budget with a health metric**: track the ratio of novel content hashes to URLs fetched for each host over a window. If a host yields almost no new content for many fetched URLs, it is probably a trap (or just low value) and its budget is reduced. Humans keep a blocklist for the persistent offenders." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: robots.txt, DNS, freshness and failures",
      blocks: [
        { t: "h", text: "robots.txt" },
        { t: "p", text: "`robots.txt` is the Robots Exclusion Protocol, standardised as RFC 9309. Before fetching any URL from a host, the crawler must check the rules for its user-agent token. Operational rules:" },
        { t: "list", ordered: false, items: [
          "Fetch `https://host/robots.txt` once, cache it and reuse it for up to about 24 hours; refetch earlier on a long-lived crawl if the cache expired. A cache hit costs nothing; a miss must complete before any other fetch for that host.",
          "**Status semantics:** 2xx means parse and obey; 4xx (not found) means no restrictions (crawl allowed); 5xx or an unreachable server means assume a complete disallow for now and retry later, since the site may be misconfigured or overloaded. Do not treat a server error as permission.",
          "**Parse limits:** crawlers should process at least the first 500 KiB; ignore the rest. Match the most specific user-agent group, and apply the longest-match rule between Allow and Disallow with wildcards `*` and `$`.",
          "**Crawl-delay and Sitemap:** `Crawl-delay` is not part of the standard but widely honoured; `Sitemap:` lines point to XML lists of URLs and last-modified dates, a free source of discovery and freshness hints.",
          "**Robots is advisory, not access control:** it is a convention you honour. Sensitive content needs authentication. And `Disallow` blocks fetching, not indexing of a URL discovered through links (a search-engine concern)."
        ] },
        { t: "h", text: "DNS" },
        { t: "p", text: "A synchronous `gethostbyname` call can take tens to hundreds of milliseconds and many platform resolvers serialise requests, so naive crawlers stall on DNS. Run a dedicated **asynchronous caching resolver** service (or an in-process resolver library) with: a large cache keyed by host honouring TTLs (with a floor such as 60 seconds and a ceiling such as a day), **negative caching** for NXDOMAIN, **prefetching** of hosts that are about to reach the head of their back queue, batching and parallel upstream resolvers, and a retry policy. Resolve once per host per cache period, and pin the connection to that IP for the batch of fetches, which also keeps per-IP rate accounting honest: several hostnames on one IP (shared hosting) should share a politeness budget, so key the back queue by IP for small sites if you observe overload (this only covers hosts owned by the same node; hosts on one IP can hash to different nodes) ([[dns]])." },
        { t: "h", text: "Freshness and recrawl scheduling" },
        { t: "p", text: "The web changes at wildly different rates: a stock ticker or news homepage changes by the minute, a blog post never. If the budget is 1 billion fetches per month and you hold 10 billion known URLs, you cannot refresh everything monthly; you must choose. Model each page's change as roughly a Poisson process with rate lambda estimated from its history (for each fetch, did the content hash change?)." },
        { t: "table", head: ["Strategy", "How", "Pros and cons"], rows: [
          ["Uniform recrawl", "Revisit everything every T days", "Simple; wastes budget on static pages and starves fast-changing ones."],
          ["Proportional to change rate", "Interval = k / lambda", "Intuitive but over-invests in pages that change so fast that any snapshot is immediately stale."],
          ["Value-driven (chosen)", "Schedule by expected benefit: importance x probability the page changed since last fetch x staleness cost; cap the interval for volatile pages", "Optimises freshness of what users see; needs estimates and a priority queue by next due time."],
          ["Signals-driven", "Sitemaps lastmod, RSS/Atom feeds, push notifications (WebSub), inbound-link spikes, HTTP headers", "Cheap detection of change; not universally available or trustworthy."]
        ], caption: "Recrawl strategies." },
        { t: "steps", title: "A practical scheduler", items: [
          { title: "Estimate change rate", text: "After each conditional fetch record changed (hash differs) or unchanged. Keep an exponentially weighted estimate of the change interval per URL, with tiers by host (news hosts hourly, general hosts daily to weekly)." },
          { title: "Compute next fetch time", text: "Set `next_fetch = last_fetch + interval`, where the interval is bounded between a host-tier minimum and maximum, doubled after each unchanged fetch (back off for stable pages) and halved after each change. Add jitter so bursts do not align." },
          { title: "Feed the frontier", text: "A scheduler scans the `due` table by `next_fetch_time` (partition-local range scans per host) and enqueues due URLs with a priority equal to the value score." },
          { title: "Use conditional requests", text: "Send `If-None-Match` and `If-Modified-Since`. A 304 saves the body transfer (about 100 KB) so the cost of checking an unchanged page is a few hundred bytes of headers, which makes more frequent checking affordable ([[http-evolution]], [[rest-api-design]] on validators)." }
        ] },
        { t: "h", text: "Failure handling" },
        { t: "list", ordered: false, items: [
          "**Fetcher crash:** leased URLs expire (for example after 2 minutes) and return to the frontier. Results already reported are durable. At-least-once fetching is acceptable.",
          "**Transient errors (timeouts, 5xx):** retry with exponential backoff and jitter, up to N attempts over days, then demote; track per-host error rate and trip a **circuit breaker** that pauses the host for a while when errors spike ([[circuit-breaker-bulkhead]], [[retries-backoff-jitter]]).",
          "**Permanent errors (404, 410, NXDOMAIN, robots disallow):** mark with a long recheck interval (404s are rechecked rarely in case the page returns).",
          "**Redirects:** follow up to a small limit (for example 5), record the chain, treat the final URL as canonical, and catch redirect loops.",
          "**Poison pages:** a page that crashes the parser. Run parsing in an isolated process or with resource limits and time caps, route repeat offenders to a dead-letter queue ([[dead-letter-backpressure]]).",
          "**Frontier node loss:** reload from checkpoint, reassign hosts by consistent hashing, and tolerate a short period of duplicate fetches. Append a new URL to the durable frontier **before** marking it seen: the reverse order can leave a URL that is 'seen' but queued nowhere, and it is never crawled.",
          "**Back-pressure:** if the storage or parser stage slows, the fetchers must slow down rather than buffer unboundedly; bounded queues between stages propagate pressure to the frontier lease rate ([[timeouts-load-shedding]])."
        ] }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling, failure handling and bottlenecks",
      blocks: [
        { t: "table", head: ["Scale", "What breaks first", "Fix"], rows: [
          ["10x (10B pages/month, 4,000 fetches/s)", "Frontier throughput per partition; seen-set memory (about 120 GB Bloom); DNS", "More partitions by consistent hashing; partition Bloom filters per node; larger DNS cache and resolver pool; shard metadata store; 80 to 160 fetcher nodes."],
          ["100x", "Politeness (you need tens of thousands of hosts in flight); global bandwidth; storage (about 3 PB/month compressed)", "Regional crawler clusters; per-region host ownership; tiered storage with lifecycle to cold; stricter crawl budgets and sampling; prioritisation matters more than raw throughput."],
          ["Giant host", "One partition's back queue and metadata partition overloaded", "Sub-partition the host's metadata and queues; honour the agreed rate with several connections; budgets."],
          ["Many tiny hosts (shared IPs)", "A shared server gets hammered despite per-host politeness", "Rate-limit by IP or hosting provider as well as by host. Host partitioning cannot enforce this alone, so keep a shared limiter (or per-node budget slices) for the few heavy IPs."],
          ["Bandwidth saturation", "Fetchers and parser contend; downstream falls behind", "Compress, avoid fetching large non-HTML types, size caps, conditional GET, back-pressure."],
          ["Metadata hot partitions", "Popular hosts attract all writes", "Salted sub-partitions; batch updates; write-behind with periodic flush ([[resharding-hotspots]])."]
        ], caption: "Scale walk-through. At every level, politeness and priority, not CPU, are the first limits." },
        { t: "h", text: "Caching layers" },
        { t: "list", ordered: false, items: [
          "**DNS cache** (hours), **robots cache** (up to 24 hours), **connection pools** per host (reuse keep-alive connections to cut TLS handshakes on repeat fetches, see [[https-tls]]).",
          "**Seen filter** in memory with periodic checkpoints.",
          "**Conditional GET validators** as an application-level cache of 'what we already have'.",
          "No cache on the page body itself: the content store is the system of record."
        ] },
        { t: "h", text: "Consistency choices" },
        { t: "p", text: "The crawler is a deliberately **eventually consistent, at-least-once** system. Duplicates are cheap and detected downstream by content hash; missing a page for a day is acceptable; the cost of strong consistency (global coordination on every URL) is not. The two places that need local strictness are **per-host rate limiting** (one owner, single-threaded decision) and **lease expiry** (time-based). Both are local to a partition, which is the payoff of host partitioning." },
        { t: "h", text: "Observability and operations" },
        { t: "list", ordered: false, items: [
          "Per-host dashboards: requests per second against the allowed rate, error ratio, average fetch time; automatic back-off and alert when a host's error rate crosses a threshold.",
          "System: frontier depth per priority, age of oldest due URL (freshness lag), seen-filter fill ratio, duplicate ratio, bytes per second per node, parse failure rate ([[observability]]).",
          "Kill switches: global pause, per-host block, per-user-agent override; an abuse contact in the user-agent string and a rapid response to complaints.",
          "Compliance: honour takedown requests, document the crawler on a public page, rate-limit by default."
        ] },
        { t: "h", text: "JavaScript-heavy sites" },
        { t: "p", text: "Server-rendered HTML is cheap; client-rendered single-page apps need a browser engine. Add a **render service** (pool of headless browsers) behind a separate queue: route a URL to it only if the plain HTML is nearly empty but references large scripts, or the host is flagged `render_js`. Rendering costs on the order of seconds of CPU per page versus milliseconds for parsing, so cap the fraction of traffic that goes there and cache render results aggressively." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives we did not choose",
      blocks: [
        { t: "table", head: ["Alternative", "Why not chosen", "When it wins"], rows: [
          ["Single FIFO queue for all URLs", "No politeness or priority; one site can absorb all fetches.", "A tiny single-site crawl."],
          ["Partition URLs by URL hash instead of host", "Scatters a host across nodes, forcing a distributed rate limiter per host and duplicating robots/DNS state.", "When politeness is not a concern (crawling your own APIs)."],
          ["Exact hash set instead of Bloom filter", "80 GB or more of RAM; hard to checkpoint and partition.", "Smaller crawls; or as the confirming second stage."],
          ["Centralised coordinator assigns hosts to workers", "A bottleneck and failure point; adds latency to link forwarding.", "Smaller crawls where simplicity beats peak scale."],
          ["Full recrawl on a fixed schedule", "Wastes bandwidth on static pages; stale news.", "Archival crawls where completeness beats freshness."],
          ["Depth-first crawling", "Dives into one site's tail; poor early quality; trap-prone.", "Site-specific scraping with a known structure."],
          ["Store pages in the metadata database", "33 TB per month of blobs overwhelms the database.", "Never at this scale ([[object-storage]])."],
          ["Render everything with a headless browser", "10 to 100 times the cost per page.", "Small, JS-only target sites."],
          ["Use hosted crawling (Common Crawl data, vendors)", "Less control over freshness and coverage.", "When your product just needs a web-scale corpus and not a custom crawl."]
        ], caption: "What we rejected and when it wins." },
        { t: "p", text: "The design principle: **put state where the constraint is.** The constraint is per-host politeness, so state is partitioned by host; the constraint on dedup is memory, so a Bloom filter fronts exact checks; the constraint on freshness is budget, so recrawl is value-driven rather than uniform." }
      ]
    },
    {
      id: "followups",
      title: "Interviewer follow-ups with strong answers",
      blocks: [
        { t: "h", text: "1. How do you make sure you do not overload a website?" },
        { t: "p", text: "Per-host back queues with a timing heap enforce a minimum delay between requests to the same host (default 1 second, longer if robots Crawl-delay says so, or 10x the last response time for slow servers). One owner node per host (consistent hashing) makes this a local, race-free decision. On 429 or 503 we obey Retry-After and back off exponentially, and a circuit breaker pauses hosts with elevated error rates." },
        { t: "h", text: "2. How do you detect that you already crawled a URL, at 20,000 links per second and 10 billion known URLs?" },
        { t: "p", text: "Normalise first, then probe a partitioned in-memory Bloom filter (about 12 GB at 1% false positives). A 'no' is definitive: enqueue and mark seen. A 'yes' is usually a real duplicate but may be a false positive, so confirm against an LRU cache of hot URL hashes and then the exact metadata store. The filter saves lookups for new URLs; the cache saves them for popular ones." },
        { t: "h", text: "3. How do you detect near-duplicate pages?" },
        { t: "p", text: "Simhash: a 64-bit fingerprint where similar documents differ in few bits. Find neighbours within Hamming distance 3 using several tables sorted by different bit permutations so any near pair matches exactly on some prefix, then verify. Exact duplicates use a cryptographic content hash. Store clusters, let the indexer choose a representative." },
        { t: "h", text: "4. A crawler node dies. What happens to its hosts and queued URLs?" },
        { t: "p", text: "Leased URLs time out and requeue. The node's frontier checkpoints and metadata are durable, so the successor (found by consistent hashing) loads them and resumes. Seen-filter state is restored from the last checkpoint plus re-adding URLs from the metadata log; a short window of duplicate fetches is the price. We never need global coordination for this." },
        { t: "h", text: "5. How do you handle a site with 100 million pages?" },
        { t: "p", text: "At one request per second that is 3 years, so politeness forces prioritisation: allocate a daily budget by site importance, crawl the highest-priority URLs (shallow, well-linked, fresh), and de-prioritise deep faceted pages. Negotiate or detect a higher allowed rate for big, well-provisioned sites, and use sitemaps and feeds to find what changed instead of exploring everything." },
        { t: "h", text: "6. How do you avoid spider traps?" },
        { t: "p", text: "Layered limits: URL length and depth caps, per-host page budgets, parameter stripping and canonicalisation, repeated-segment detection, content dedup, a per-host novelty metric (new content per URL fetched) that shrinks the budget when low, hard fetch timeouts and size caps, and a blocklist maintained by operators." },
        { t: "h", text: "7. How would you keep news sites fresh within minutes?" },
        { t: "p", text: "Tier them as hot: poll homepages and section pages every few minutes with conditional GET, read RSS or Atom feeds and sitemap lastmod, subscribe to push mechanisms where available, and prioritise newly discovered links from those pages at the top of the front queues. The budget for this tier is small because the host set is small." },
        { t: "h", text: "8. What would you change to crawl 10x more?" },
        { t: "p", text: "Add partitions (the consistent-hashing assignment moves 1/P of hosts), shard the Bloom filter and metadata further, scale DNS, and run regional clusters. Politeness means more hosts must be active at once, so frontier and routing are the first things to re-examine; bandwidth and storage scale linearly. Revisit budgets: at 10x, prioritisation quality matters more than raw rate." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "table", head: ["Dimension", "Merely adequate", "Strong hire"], rows: [
          ["Framing", "Draws fetcher, parser, queue, storage.", "Identifies politeness, dedup, traps and freshness as the hard problems and designs the frontier first."],
          ["Estimation", "1B pages/month gives 400/s.", "Derives bandwidth, storage, Bloom size (12 GB), candidate link rate (20k/s), and the 100M-page-site-takes-3-years insight that makes politeness a priority problem."],
          ["Frontier", "A queue (maybe a priority queue).", "Mercator front and back queues with timing heap, adaptive delay, per-host budgets, disk-backed with checkpoints."],
          ["Dedup", "A hash set of URLs.", "URL normalisation, Bloom plus exact confirm, content hash plus simhash with Hamming-distance indexing."],
          ["Distribution", "Round-robin URLs across workers.", "Host-based partition with consistent hashing, owner-local politeness, batched cross-node forwarding, node failover by lease expiry and checkpoint."],
          ["Robots and DNS", "Mentions robots.txt.", "Correct status semantics (4xx allow, 5xx assume disallow), caching, Crawl-delay, async caching DNS with prefetch and negative caching."],
          ["Freshness", "Recrawl periodically.", "Change-rate estimation, value-driven scheduling, conditional GET, sitemaps and feeds."],
          ["Robustness", "Retries.", "Leases, backoff with jitter, circuit breakers per host, poison-page isolation, back-pressure, kill switches."]
        ], caption: "Calibration for the web crawler." },
        { t: "h", text: "Common red flags" },
        { t: "list", ordered: false, items: [
          "A single global FIFO queue with no per-host pacing.",
          "Storing the visited set as a plain in-memory set of strings for 10 billion URLs.",
          "Partitioning by URL hash and then needing a distributed rate limiter to be polite.",
          "Never normalising URLs, so trivial variants flood the frontier.",
          "No answer for infinite URL spaces and spider traps.",
          "Ignoring robots.txt semantics, or treating a 5xx on robots.txt as 'allowed'.",
          "Synchronous DNS or one-thread-per-connection fetching with no concurrency model.",
          "Uniform recrawl intervals with no use of change signals or conditional requests."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second summary", text: "A Mercator-style frontier: priority front queues feed per-host back queues driven by a timing heap, so we choose important URLs but never hit a host faster than allowed. Hosts are partitioned across crawler nodes by consistent hashing, so politeness, robots.txt, DNS and metadata are local to one owner, and discovered links are forwarded in batches. Links are normalised and checked in a Bloom filter with exact confirmation; page content is deduplicated by hash and simhash and stored compressed in object storage with metadata in a host-partitioned wide-column store. Traps are bounded by depth, length and per-host budgets. A value-driven scheduler uses change-rate estimates and conditional GETs to recrawl. Leases, backoff and circuit breakers make it robust." }
      ]
    }
  ],
  takeaways: [
    "Politeness, not CPU or bandwidth, bounds a crawler: at 1 request per second per host, hundreds of hosts must be in flight at once, and a 100-million-page site would take about 3 years, so priorities and per-host budgets decide what to fetch.",
    "The URL frontier is the heart: front queues provide priority, back queues (one per host) with a timing heap provide politeness, backed by disk with checkpoints.",
    "Partition hosts across crawler nodes by consistent hashing so rate limits, robots.txt, DNS and URL metadata are local to one owner; forward discovered links in batches.",
    "Normalise URLs, then use a Bloom filter (about 12 GB for 10 billion URLs at 1%) as a fast first check, confirming positives against an exact store.",
    "Deduplicate content with a hash for exact copies and simhash (64-bit, Hamming distance of about 3) for near-duplicates, using multiple permuted tables for fast neighbour lookup.",
    "Defend against spider traps with layered limits: URL length and depth, per-host budgets, parameter stripping, content novelty metrics and operator blocklists.",
    "Follow RFC 9309 semantics: cache robots.txt for about a day, treat 4xx as no restrictions and 5xx as temporarily disallowed; run an async caching DNS resolver with negative caching and prefetch.",
    "Keep pages fresh by estimating each page's change rate, scheduling by expected value, and using conditional GETs, sitemaps and feeds; build robustness with leases, backoff with jitter and per-host circuit breakers."
  ],
  interviewQuestions: [
    { q: "Design a web crawler that fetches a billion pages a month.", level: "SDE-2", hint: "Frontier first; politeness and dedup are the hard parts.", answer: ["Estimate ~400 pages/s, 40 MB/s, 33 TB/month compressed, 20k candidate links/s, 12 GB Bloom filter for 10B URLs.", "Mercator frontier: priority front queues, per-host back queues with timing heap; host-partitioned crawler nodes via consistent hashing.", "URL normalisation + Bloom + exact check; content hash + simhash; robots.txt and async DNS caches.", "Traps, recrawl scheduling, leases and backoff for robustness."] },
    { q: "How do you ensure the crawler is polite while still being fast?", level: "SDE-2", hint: "Per-host queues and many hosts in parallel.", answer: ["One back queue per host and a timing heap enforce minimum spacing (robots Crawl-delay, 10x last response time, default 1 s).", "Throughput comes from fetching from hundreds of hosts concurrently, not from hitting one host fast.", "Host-based partitioning makes the pacing decision local to one owner.", "Honour 429/503 Retry-After and use circuit breakers on struggling hosts."] },
    { q: "How do you deduplicate URLs and content at web scale?", level: "SDE-2", hint: "Two layers: URL and content.", answer: ["Normalise URLs; check a partitioned Bloom filter, confirm positives with an exact lookup.", "Exact content duplicates by hash; near duplicates by simhash with Hamming distance <= 3 using permuted sorted tables.", "Store duplicates as pointers to a canonical copy; let the indexer choose representatives.", "Be careful not to merge distinct pages from false clusters."] },
    { q: "Why partition crawler state by host rather than by URL hash?", level: "SDE-2", hint: "What is the unit of politeness?", answer: ["Politeness, robots.txt, DNS and crawl budgets are per host.", "Host ownership makes rate limiting a local single-owner decision with no distributed limiter.", "Consistent hashing moves only 1/P of hosts when nodes change.", "Cost: hot giant hosts need sub-partitioning; cross-node link forwarding is batched."] },
    { q: "How do you decide when to recrawl a page?", level: "SDE-2", hint: "Model change rate and value.", answer: ["Track whether content changed on each fetch; estimate change rate and adapt the interval (back off when unchanged, shrink when changed).", "Schedule by expected value: importance x probability of change x staleness cost, within host-tier bounds.", "Use conditional GET (ETag, Last-Modified), sitemap lastmod and feeds to detect change cheaply.", "Hot news hosts get minute-level polling; the long tail gets weeks."] },
    { q: "What are spider traps and how do you avoid them?", level: "SDE-2", hint: "Infinite URL spaces.", answer: ["Calendars, session ids, faceted filters, repeating path segments and dynamic infinite pages.", "Layered limits: URL length and depth, per-host page budgets, parameter stripping, repeated-segment detection.", "Novelty metric (new content hashes per URL fetched) reduces a host's budget when low.", "Timeouts and body size caps against tarpits; operator blocklists."] }
  ],
  quiz: [
    { q: "A crawler uses one global FIFO queue. After fetching the home page of a 50,000-page site, the next 3,000 queue entries are all from that site. What goes wrong?", options: ["The site receives thousands of rapid requests, violating politeness and likely getting the crawler blocked or the site overloaded", "The seen-URL filter overflows", "DNS lookups fail", "The parser runs out of memory"], answer: 0, explain: "A FIFO queue preserves discovery order, which clusters one host's links together. Per-host back queues with timing control prevent bursts to one site. The other options are unrelated consequences." },
    { q: "Why is partitioning the crawl by hash of the host name preferable to partitioning by hash of the full URL?", options: ["It balances load better across nodes", "It keeps each host's politeness state, robots.txt, DNS and metadata on one owner, making rate limiting a local decision", "It reduces the size of the Bloom filter", "It avoids the need to normalise URLs"], answer: 1, explain: "URL-hash partitioning spreads a host across all nodes, so enforcing a per-host rate needs a distributed limiter. Host partitioning co-locates everything per host; balance can actually be worse for giant hosts, which is handled by sub-partitioning." },
    { q: "robots.txt for a site returns HTTP 503 Service Unavailable. What should a compliant crawler do?", options: ["Treat everything as allowed and crawl", "Permanently blacklist the site", "Treat everything as disallowed for now and retry later", "Use the rules from the last successful fetch forever"], answer: 2, explain: "RFC 9309 says an unreachable robots.txt (server error) means assume complete disallow until it can be fetched; only 4xx (such as 404) means no restrictions. Cached rules should not be reused indefinitely." },
    { q: "A Bloom filter holds 10 billion URLs at about 1% false positives. A link is reported as 'not present'. What can you conclude?", options: ["It might still have been seen; check the exact store", "It has definitely not been added to the filter, so it is new and can be enqueued", "It is a duplicate with probability 1%", "The filter must be rebuilt"], answer: 1, explain: "Bloom filters have no false negatives: a 'not present' answer is definitive. A 'present' answer may be a false positive and is the one that needs confirmation." },
    { q: "Two pages differ only in a rotating advertisement and a timestamp. Which technique best identifies them as near-duplicates?", options: ["SHA-256 of the body", "Simhash fingerprints compared by Hamming distance", "Comparing URLs", "Checking the HTTP Server header"], answer: 1, explain: "A cryptographic hash changes completely with any byte difference, so it detects only exact duplicates. Simhash maps similar content to nearby fingerprints, so a small Hamming distance indicates near-duplication." },
    { q: "A calendar page links to the next month indefinitely. Which single control most reliably bounds the damage?", options: ["Compressing stored pages", "A larger Bloom filter", "More fetcher nodes", "A per-host crawl budget combined with depth and novelty limits, so the host stops consuming budget when it yields little new content"], answer: 3, explain: "Each calendar URL is unique, so the seen-set does not help, and more fetchers only waste more bandwidth. Budgets and novelty-based demotion bound the cost regardless of how clever the trap is." },
    { q: "You sustain 400 fetches per second with a default of 1 request per second per host. What is the minimum number of distinct hosts that must be active concurrently?", options: ["40", "About 400", "4,000", "1"], answer: 1, explain: "Throughput equals active hosts times the per-host rate: 400 pages/s at 1 req/s per host requires at least 400 hosts being fetched in parallel, which is why the frontier interleaves many hosts." }
  ],
  flashcards: [
    { front: "What are the two layers of a Mercator-style URL frontier?", back: "Front queues for priority (which URL matters most) and back queues, one per host, for politeness (when a host may be fetched again), coordinated by a timing heap." },
    { front: "Default politeness delay options?", back: "robots Crawl-delay if present; else about 10x the last response time (bounded); else 1 second per host with one connection; obey 429/503 Retry-After." },
    { front: "Why partition by host?", back: "Politeness, robots.txt, DNS and crawl budgets are per host, so one owner per host makes rate limiting local; consistent hashing moves only 1/P hosts on membership change." },
    { front: "Bloom filter size for 10 billion URLs at 1% false positives?", back: "About 9.6 bits per key: roughly 12 GB. No false negatives; confirm 'present' answers with an exact store." },
    { front: "How does simhash find near-duplicates?", back: "64-bit fingerprint from signed weighted feature hashes; similar docs have small Hamming distance (about 3). Use several tables sorted by permuted bits to find neighbours quickly." },
    { front: "robots.txt status handling (RFC 9309)?", back: "2xx: parse and obey. 4xx: no restrictions. 5xx or unreachable: assume complete disallow for now and retry. Cache for up to about 24 hours; parse at least the first 500 KiB." },
    { front: "What is a spider trap and the main defence?", back: "An infinite or huge URL space (calendars, session ids, facets). Defend with URL length and depth caps, per-host budgets, parameter stripping and a novelty metric that shrinks a host's budget." },
    { front: "Why use conditional GET when recrawling?", back: "ETag / Last-Modified validators let unchanged pages return 304 with no body, so checking is cheap and recrawl frequency can rise." },
    { front: "How are crawler leases useful?", back: "Workers lease URL batches with expiry; a crashed worker's URLs return to the frontier automatically, giving at-least-once fetching without losing work." },
    { front: "Which numbers show the crawler is not compute-bound?", back: "400 pages/s at 100 KB is 40 MB/s (about 320 Mbps) and about 8 to 16 fetcher nodes; the hard limits are per-host politeness, dedup memory and frontier design." },
    { front: "How is recrawl value-driven?", back: "Estimate each page's change rate from fetch history, schedule by importance x probability of change, back off on unchanged pages, and use sitemaps and feeds for hints." }
  ],
  resources: [
    { title: "Mercator: A Scalable, Extensible Web Crawler", url: "https://www.cs.cornell.edu/courses/cs685/2002fa/mercator.pdf", type: "paper", author: "Heydon and Najork", why: "The origin of the front and back queue frontier, the 10x last-response-time delay heuristic and disk-backed data structures.", free: true },
    { title: "RFC 9309: Robots Exclusion Protocol", url: "https://www.rfc-editor.org/rfc/rfc9309", type: "docs", author: "IETF", why: "Precise rules for matching, caching, parsing limits and what each HTTP status means for crawlers.", free: true },
    { title: "Detecting Near-Duplicates for Web Crawling", url: "https://research.google/pubs/detecting-near-duplicates-for-web-crawling/", type: "paper", author: "Manku, Jain and Das Sarma (Google)", why: "Simhash applied to 8 billion pages with the Hamming-distance lookup scheme described above.", free: true },
    { title: "Google: robots.txt introduction", url: "https://developers.google.com/search/docs/crawling-indexing/robots/intro", type: "docs", author: "Google Search Central", why: "A practical explanation of robots.txt from the crawler operator's view, including what it does and does not control.", free: true },
    { title: "Common Crawl", url: "https://commoncrawl.org/", type: "tool", author: "Common Crawl", why: "An open web-scale crawl with documentation of its crawling approach; useful for sizing intuition and as a real corpus.", free: true },
    { title: "Hello Interview: Design a Web Crawler", url: "https://www.hellointerview.com/learn/system-design/problem-breakdowns/web-crawler", type: "article", author: "Hello Interview", why: "An interview-oriented breakdown to compare against; note how it treats politeness and fault tolerance.", free: true }
  ],
  viz: ["bloom-filter", "consistent-hashing"]
});
