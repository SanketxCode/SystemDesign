SDH.addTopic({
  id: "cs-ad-click-aggregator",
  track: "case-studies",
  kind: "case-study",
  title: "Design an Ad Click Aggregator",
  subtitle: "Count ten billion clicks a day exactly once, in near real time, while duplicates, late events, bots and one viral ad all try to make the numbers wrong, because the numbers are invoices.",
  level: 3,
  minutes: 55,
  importance: 2,
  tags: ["stream-processing", "flink", "kafka", "exactly-once", "watermarks", "olap", "dedup", "top-k", "lambda-kappa"],
  prereqs: ["stream-processing", "kafka-deep-dive", "delivery-semantics", "idempotency-exactly-once"],
  related: ["lambda-kappa", "batch-processing", "olap-data-warehouse", "probabilistic-structures", "resharding-hotspots", "sharding-partitioning", "time-and-clocks", "event-driven-architecture", "cs-message-queue", "cs-metrics-monitoring", "cs-leaderboard", "cs-payment-system", "message-queues"],
  summary: "An ad click aggregator ingests billions of click events, removes duplicates and fraud, aggregates them into per-ad per-minute counts using event-time tumbling windows with watermarks, and serves them from an OLAP store for billing and dashboards. The design is about correctness under at-least-once delivery: idempotent dedup by click id, exactly-once effect via checkpointed streaming plus idempotent sinks, a batch reconciliation path from the raw log, and mitigation of hot-ad skew.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "An advertiser pays per click. When a user clicks an ad on a page, a browser request fires; a minute or two later the advertiser's dashboard should show 'Ad 8841: 12,407 clicks this hour', and at the end of the month the same numbers become an invoice. The **ad click aggregator** is the pipeline between those two events: it receives every click, decides which ones are real and unique, and rolls them up into counts by ad, campaign and time bucket that can be queried with sub-second latency." },
        { t: "p", text: "Two facts make it interesting. **Scale**: for a large ad network the click stream is on the order of billions of events per day, with sharp peaks. **Correctness**: counts become money, so double counting overcharges advertisers (and creates disputes), while dropping clicks undercharges the business and mis-ranks ads. Streaming systems deliver events at least once and out of order by default, so the whole design is about restoring exact answers from an inexact world. Related problems: the [[cs-metrics-monitoring]] pipeline has the same shape with softer correctness, and [[cs-leaderboard]] shares the top-K piece." },
        { t: "callout", kind: "interview", title: "Frame it on the whiteboard", text: "Start with: 'There are two products here. A **billing** product that must be exact and can lag a little, and a **dashboard** product that must be fast and can be slightly approximate. I will build a single streaming pipeline that is exact on the happy path and add a batch reconciliation job from the raw log as the source of truth for money.' That shows you understand the real constraint before drawing boxes." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Why it matters"], rows: [
          ["Functional", "Accept click events: `click_id`, `ad_id`, `campaign_id`, `impression_id`, user or device id, timestamp, country, device, placement", "Schema decides which aggregations are possible later"],
          ["Functional", "Redirect the user to the advertiser's landing page with low latency", "The click path is user-facing: it must never fail because analytics is down"],
          ["Functional", "Aggregate clicks per ad (and per campaign/country/device) per minute, and roll up to hour/day", "Core metric for billing and reporting"],
          ["Functional", "Query: clicks for ad X over a time range at minute/hour/day granularity; top-K ads in the last N minutes", "Dashboard and optimisation use cases"],
          ["Functional", "Deduplicate repeated deliveries of the same click and filter invalid (bot, fraud) clicks before billing", "Money correctness"],
          ["Functional", "Allow late events to be included, within a bounded delay", "Mobile clients batch and retry; networks reorder"],
          ["Non-functional", "Ingest 10 billion clicks/day (~116k/s average, ~580k/s peak)", "Sizing"],
          ["Non-functional", "Exactly-once **effect** on aggregates; no double count, no loss of acknowledged clicks", "Billing"],
          ["Non-functional", "Freshness: dashboard within about 2 minutes of the click (1-minute window + 30 s watermark + sink commit); billing numbers final within hours", "Different SLAs for different consumers"],
          ["Non-functional", "Query latency p99 under 500 ms for dashboards; high availability for ingestion (never lose clicks)", "UX and revenue"],
          ["Non-functional", "Fault tolerance and replay: any component can fail and be rebuilt from the durable log", "Recovery, audit"]
        ], caption: "Requirements. The functional list is short; the non-functional list is the interview." },
        { t: "h", text: "Out of scope" },
        { t: "list", ordered: false, items: [
          "Ad serving, auction and targeting (we start at the click). Impressions would flow through the same pipeline with a different event type.",
          "Detailed fraud ML models; we include a rules and scoring stage and say where models plug in.",
          "Attribution (matching clicks to downstream conversions) and invoicing mechanics ([[cs-payment-system]]).",
          "Per-user behavioural profiles and privacy compliance details (note: store minimal personal data, hash identifiers)."
        ] },
        { t: "h", text: "Clarifying questions" },
        { t: "list", ordered: false, items: [
          "What is billed and who disputes it? (Defines how strictly we need exactness and an audit trail.)",
          "What is the maximum acceptable delay for late events, and do advertisers see revisions to past counts?",
          "What dimensions must be sliceable? (Every added dimension multiplies aggregate rows.)",
          "Are click events trusted (server-side redirect) or client-reported (browser beacon)?",
          "Is it enough to show approximate top-K, or must the ranking be exact?"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **10 billion clicks/day**; peak is **5x average**; a raw click event is about **200 bytes** (ids, timestamp, geo, device, user agent hash, placement, signature); duplicates from retries are about **2%** of arrivals; dedup window **1 hour** with exact keys of **32 bytes** each (16-byte click id plus state overhead); one stream task sustains about **20,000 events/s** including dedup state lookups and windowing; aggregates are rolled up from clicks at a **20:1** ratio into rows of about **50 bytes** keyed by (ad, minute, country, device); Kafka retention for raw clicks is **3 days** at replication factor 3; the raw archive on object storage is compressed 5x." },
        { t: "calc", title: "Ad click aggregator: rates, state, storage, parallelism", lines: [
          { label: "Average clicks/s", expr: "1e10 / 86,400", result: "~115,700 /s" },
          { label: "Peak clicks/s (5x)", expr: "115.7k x 5", result: "~578,700 /s, call it 580k/s" },
          { label: "Peak ingest bandwidth", expr: "580k x 200 B", result: "~116 MB/s (~0.9 Gbps)" },
          { label: "Raw data per day", expr: "1e10 x 200 B", result: "2 TB/day" },
          { label: "Kafka, 3 days, replication 3", expr: "2 TB x 3 days x 3", result: "18 TB" },
          { label: "Raw archive per year, compressed 5x", expr: "2 TB x 365 / 5", result: "146 TB (Parquet on object storage)" },
          { label: "Distinct ids in dedup window at peak", expr: "580k/s x 3,600 s", result: "~2.08e9 ids" },
          { label: "Dedup state size", expr: "2.08e9 x 32 B", result: "~67 GB, spread over tasks (~1 GB each at 64 tasks)" },
          { label: "Stream parallelism for peak", expr: "580k / 20k per task", result: "29 tasks; provision 64 for 2x headroom and skew" },
          { label: "Kafka partitions", expr: "provision >= parallelism; choose 128", result: "~0.9 MB/s per partition (very comfortable)" },
          { label: "Aggregate rows per day", expr: "1e10 / 20", result: "5e8 rows/day" },
          { label: "Aggregate storage per day", expr: "5e8 x 50 B", result: "25 GB/day" },
          { label: "Aggregate storage, 2 years", expr: "25 GB x 730", result: "~18 TB (single copy), before OLAP compression" },
          { label: "Dashboard read load", expr: "assume 1,000 queries/s peak over pre-aggregated rows", result: "far below the write load; scan size is small" }
        ], note: "Writes dominate reads by hundreds of times: the pipeline must be sized for 580k events/s while the query layer works on 25 GB/day of aggregates. The dedup state (about 67 GB) is the largest piece of live state and drives the choice of an embedded state backend (RocksDB) with incremental checkpoints rather than keeping it in heap." },
        { t: "viz", id: "estimation-calculator", caption: "Change clicks per day and the dedup window to see how state size and parallelism respond. State grows with window length times peak rate." },
        { t: "h", text: "Design consequences" },
        { t: "list", ordered: false, items: [
          "**A buffer is mandatory.** 580k events/s with spikes means ingestion must be decoupled from processing by a partitioned log ([[kafka-deep-dive]]); a failed processor must never block the click path.",
          "**State, not throughput, is the hard part.** 67 GB of dedup keys needs partitioned, checkpointed state. A single Redis would work for the average, but peak and failover make an embedded keyed state in the stream processor (co-located with computation) simpler and exactly-once friendly.",
          "**Reduce early.** 20:1 pre-aggregation means writes to the OLAP store are 5e8/day (about 5,800/s), small enough for a batch-friendly store. Never write raw clicks one by one to the query store.",
          "**Keep raw forever (cheap).** 146 TB per year on object storage is trivial, and it makes reprocessing, audit and bug fixes possible.",
          "**The dedup window bounds duplicates we can catch.** An hour is a design parameter; longer windows catch more but cost state linearly."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "h", text: "Click ingestion (the hot path)" },
        { t: "code", lang: "text", code: `GET https://click.adnet.example/c?t=eyJhZCI6ODg0MSwiaW1wIjoiaTEyMyIsInRzIjoxNzYwMDAwMDAwfQ.9f3a...
        # t = signed token minted at impression time: {ad_id, impression_id, campaign, ts, nonce} + HMAC

HTTP/1.1 302 Found
Location: https://advertiser.example/landing?utm_source=adnet&utm_campaign=c42
Cache-Control: no-store`, caption: "A redirect-based click tracker. The user is sent to the advertiser immediately; the event is produced asynchronously. Never make the redirect wait for the analytics pipeline." },
        { t: "list", ordered: false, items: [
          "**Signed token.** The ad server mints a token at impression time containing ad id, impression id and a timestamp, signed with a server-side key. The click endpoint verifies the signature, so clients cannot fabricate clicks for arbitrary ads and the `impression_id` becomes a natural dedup key (**one billable click per impression**).",
          "**Server-side redirect versus client beacon.** A redirect is more trustworthy (the server sees the request and the user actually leaves); a JavaScript beacon (`navigator.sendBeacon`) fires without navigation and is easier to forge and to block. Use redirect for billing, beacons for secondary signals.",
          "**Idempotency.** `click_id` is derived deterministically: `hash(impression_id)` for single-click-per-impression billing, or `hash(impression_id, click_sequence)` if multiple are allowed. A retried request therefore carries the same id, which makes every downstream stage idempotent."
        ] },
        { t: "code", lang: "json", code: `// Event written to the raw-clicks topic (after validation at the tracker)
{
  "click_id": "b64(sha256(imp_i123))[0:16]",
  "impression_id": "i123",
  "ad_id": 8841, "campaign_id": 42, "advertiser_id": 7,
  "event_ts": 1760000012345,           // when the click happened (from token + server clock)
  "ingest_ts": 1760000012401,          // when we received it
  "user_hash": "u_9a31...", "ip_hash": "ip_77c1...",
  "country": "IN", "device": "mobile", "placement": "feed",
  "sig_ok": true, "tracker_id": "t-eu-12"
}` },
        { t: "h", text: "Reporting API" },
        { t: "code", lang: "text", code: `GET /v1/ads/8841/clicks?from=2026-12-13T00:00:00Z&to=2026-12-13T06:00:00Z&granularity=minute&group_by=country
Authorization: Bearer <advertiser token>

200 OK
{ "ad_id": 8841, "granularity": "minute", "watermark": "2026-12-13T05:59:00Z",
  "data": [ { "ts": "2026-12-13T00:00:00Z", "country": "IN", "clicks": 41 }, ... ],
  "next_cursor": "eyJ0IjoxNzYw..." }

GET /v1/top-ads?window=5m&k=100&scope=global            # top-K by clicks
200 OK { "window_end": "2026-12-13T05:59:00Z", "approximate": false, "ads": [ {"ad_id": 8841, "clicks": 9120}, ... ] }` , caption: "The response includes a **watermark**: data up to this time is complete as of now; later buckets may still change. Honest APIs expose their freshness." },
        { t: "list", ordered: false, items: [
          "**Pagination** by time cursor for ranges, with a hard cap on points per query; coarser granularity auto-selected for long ranges.",
          "**Auth**: advertisers can query only their own ads (row-level filter by `advertiser_id`); ingestion endpoints authenticate trackers via mTLS.",
          "**Revisions**: when a late event or reconciliation changes a closed bucket, the value changes. Expose `as_of` and a `finalized` flag on buckets, and send invoices only from finalized data."
        ] }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage",
      blocks: [
        { t: "p", text: "There are four stores, each fit to one job. Keep them separate; trying to make one serve all of them is the most common mistake." },
        { t: "table", head: ["Store", "Holds", "Technology", "Why"], rows: [
          ["Raw event log", "Every click event, 3-7 days hot", "Kafka (partitions by click_id hash)", "Durable, replayable buffer; source of truth for replay"],
          ["Raw archive", "Every click, forever, columnar", "Parquet on object storage, partitioned by date/hour", "Cheap (146 TB/yr), feeds batch reconciliation and audits; see [[object-storage]]"],
          ["Stream state", "Dedup keys (1 h), open windows, fraud counters", "Flink keyed state in RocksDB with checkpoints to object storage", "Co-located with compute; checkpointed atomically with Kafka offsets"],
          ["Aggregate store (OLAP)", "Per ad per minute per dimension counts", "ClickHouse or Pinot (upsert)", "Columnar, time-partitioned, fast group-by and top-K, high write rate of small rows"]
        ], caption: "Four stores for four access patterns." },
        { t: "h", text: "Aggregate table" },
        { t: "code", lang: "sql", code: `-- Logical schema in the OLAP store (ClickHouse-style syntax)
CREATE TABLE click_agg_1m (
  window_start   DateTime,            -- minute bucket, UTC (event time)
  ad_id          UInt64,
  campaign_id    UInt64,
  advertiser_id  UInt64,
  country        LowCardinality(String),
  device         LowCardinality(String),
  clicks         UInt64,              -- valid, deduplicated
  invalid_clicks UInt64,              -- filtered as fraud (kept for audit and refunds)
  finalized      UInt8,               -- 1 once written by batch reconciliation
  version        UInt64               -- bumped on every late-event or batch correction
) ENGINE = ReplacingMergeTree(version)
PARTITION BY toYYYYMMDD(window_start)
ORDER BY (advertiser_id, ad_id, window_start, country, device);

-- ReplacingMergeTree collapses versions only at background merges: query with FINAL (or argMax by version).
-- Build hourly/daily rollups from the collapsed rows; an insert-triggered summing view would count every version.` , caption: "The sort key matches the dominant query: one advertiser, one ad, a time range. The `version` column makes writes idempotent: re-writing the same key with the same or a higher version converges to one row." },
        { t: "h", text: "Why an OLAP store and not a row database or a key-value store" },
        { t: "compare", title: "Serving the aggregates", items: [
          { name: "Relational DB (Postgres/MySQL) with upserts", pros: ["Simple, transactional, familiar"], cons: ["Group-by scans across billions of rows for flexible dimensions are slow", "5,800 upserts/s of a hot ad row contend on the same index pages", "Retention and rollups need extra jobs"], useWhen: "Small scale or fixed queries." },
          { name: "Key-value store (Redis, DynamoDB, Cassandra) with counters", pros: ["Very fast lookups of a known (ad, minute)", "Linear write scaling"], cons: ["No ad hoc group-by across dimensions or top-K without extra structures", "Counter increments are not idempotent: a retry double counts, the bug we are trying to avoid"], useWhen: "Single fixed query pattern and approximate counts." },
          { name: "Columnar OLAP (Druid, Pinot, ClickHouse)", pros: ["Time-partitioned, compressed, vectorised group-by and top-N over billions of rows in under a second", "Streaming ingestion from Kafka with segment-level atomicity", "Built-in rollup at ingestion"], cons: ["Poor at single-row updates (use versioned inserts, Pinot upsert or segment replacement instead)", "Druid does not update single rows by key, and new rows with the same dimensions are combined at query time, so re-emitted versions would be summed; it does not fit this sink without extra work", "Operationally heavier"], useWhen: "This system: write pre-aggregated rows, query by slices. See [[olap-data-warehouse]]." }
        ] },
        { t: "h", text: "Partitioning" },
        { t: "list", ordered: false, items: [
          "**Kafka raw-clicks**: key = `click_id` (random-looking hash), so partitions are balanced regardless of ad popularity. Do not key by `ad_id` here (hot-ad skew, deep dive 3).",
          "**Stream job**: first keyed by `click_id` for dedup (uniform), then re-keyed by `(ad_id, salt)` for aggregation, then merged by `ad_id`. Two shuffles, both chosen to avoid hot keys.",
          "**OLAP**: partitioned by time (day segments); within a segment sorted by advertiser and ad. Replication factor 2-3 for query availability; deep storage in object storage for rebuild.",
          "**Retention**: 1-minute rows for 90 days, hourly rollups for 2 years, daily forever. Raw archive forever (or per legal policy)."
        ] }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "steps", title: "Evolving the design", items: [
          { title: "Version 0: increment a counter per click", text: "Click handler runs `UPDATE counts SET n=n+1 WHERE ad_id=? AND minute=?`. At 580k/s this melts the database, double counts on retry, cannot recount after a bug, and blocks the user redirect on a database write." },
          { title: "Version 1: log first, aggregate later", text: "Click handler appends the event to Kafka and redirects. A consumer reads, aggregates in memory per minute, and writes counts. Click path is now fast and durable, but the consumer is a single point of failure and its in-memory counts vanish on crash." },
          { title: "Version 2: a real stream processor", text: "Flink (or Spark Structured Streaming / Kafka Streams) provides partitioned state, event-time windows, watermarks and checkpoints. Consumer crashes are recovered from checkpoint plus Kafka offsets." },
          { title: "Version 3: dedup and fraud filter in the pipeline", text: "Before windowing, drop duplicates by click id (keyed state with TTL) and flag clicks that fail validation, producing both valid and invalid counts." },
          { title: "Version 4: OLAP sink and idempotent writes", text: "Window results are written as versioned rows to Kafka and loaded into the OLAP store, which makes the sink idempotent." },
          { title: "Version 5: batch reconciliation", text: "The raw log is archived to object storage; a nightly Spark job recomputes the day's aggregates from scratch with full dedup (reading the neighbouring days too, so a retry across midnight is counted once) and publishes final numbers that supersede streaming results ([[lambda-kappa]])." }
        ] },
        { t: "diagram", dir: "LR", caption: "Full architecture: a kappa-style streaming path for freshness plus a batch path for finality.", nodes: [
          { id: "u", label: "Users / browsers", kind: "user" },
          { id: "trk", label: "Click trackers", kind: "service", sub: "verify token, 302, produce" },
          { id: "k1", label: "Kafka: raw-clicks", kind: "stream", sub: "128 partitions, key=click_id" },
          { id: "fl", label: "Flink job", kind: "worker", sub: "filter, dedup, window, aggregate" },
          { id: "k2", label: "Kafka: aggregates", kind: "stream", sub: "versioned window results" },
          { id: "olap", label: "OLAP store", kind: "db", sub: "ClickHouse / Pinot" },
          { id: "api", label: "Query API", kind: "service", sub: "auth, cache" },
          { id: "adv", label: "Advertisers / dashboards", kind: "client" },
          { id: "arc", label: "Raw archive (Parquet)", kind: "storage", sub: "object storage" },
          { id: "bat", label: "Batch reconciliation", kind: "cron", sub: "Spark, nightly" },
          { id: "fr", label: "Fraud rules / models", kind: "service", sub: "blocklists, scores" }
        ], edges: [
          { from: "u", to: "trk", label: "click" },
          { from: "trk", to: "k1", label: "produce (acks=all)" },
          { from: "k1", to: "fl", label: "consume" },
          { from: "fr", to: "fl", label: "rules, blocklists", dashed: true },
          { from: "fl", to: "k2", label: "exactly-once sink" },
          { from: "k2", to: "olap", label: "load (idempotent)" },
          { from: "k1", to: "arc", label: "archive", dashed: true },
          { from: "arc", to: "bat", label: "read day" },
          { from: "bat", to: "olap", label: "overwrite final", dashed: true },
          { from: "adv", to: "api", label: "query" },
          { from: "api", to: "olap", label: "SQL" }
        ] },
        { t: "h", text: "Core flow 1: a click, end to end" },
        { t: "sequence", caption: "The click path is synchronous only up to Kafka; everything after is asynchronous and replayable.", actors: [{ id: "b", label: "Browser" }, { id: "t", label: "Tracker" }, { id: "k", label: "Kafka" }, { id: "f", label: "Flink" }, { id: "o", label: "OLAP" }], steps: [
          { from: "b", to: "t", text: "GET /c?t=signed-token" },
          { from: "t", to: "t", text: "Verify HMAC, check token age, derive click_id = H(impression_id)", note: "Reject forged tokens here, cheaply, before they reach the pipeline" },
          { from: "t", to: "k", text: "Produce click event (acks=all, key=click_id)", note: "Run with min.insync.replicas=2. If Kafka is slow, spill to a local disk queue rather than block the redirect; a tracker host lost before that queue drains loses those clicks" },
          { from: "t", to: "b", text: "302 to advertiser landing page", dashed: true },
          { from: "f", to: "k", text: "Consume partition (read offsets from checkpoint)" },
          { from: "f", to: "f", text: "Dedup by click_id (last hour), then fraud filter", note: "Dedup first, so client retries do not inflate invalid-click counts or per-IP rates. Keyed state in RocksDB, TTL 1 h" },
          { from: "f", to: "f", text: "Assign to 1-minute event-time window; add to partial count", note: "Watermark = max event time seen minus 30 s" },
          { from: "f", to: "k", text: "Watermark passes window end: emit (ad, window, count, version=1)", note: "Written via transactional producer tied to the checkpoint" },
          { from: "k", to: "o", text: "Ingest aggregate row (idempotent by key+version)", dashed: true }
        ] },
        { t: "h", text: "Core flow 2: late event and nightly reconciliation" },
        { t: "sequence", caption: "How the system corrects itself: allowed lateness re-fires windows; batch is the final authority.", actors: [{ id: "f", label: "Flink" }, { id: "o", label: "OLAP" }, { id: "a", label: "Raw archive" }, { id: "s", label: "Spark batch" }], steps: [
          { from: "f", to: "f", text: "Late click for window 12:03 arrives at 12:06 (within 10-minute allowed lateness)", note: "Window state is still retained, so it is updated" },
          { from: "f", to: "o", text: "Re-emit window 12:03 with version=2 (updated count)", note: "ReplacingMergeTree (read with FINAL) or Pinot upsert keeps only the highest version" },
          { from: "f", to: "f", text: "A click arrives 3 hours late: beyond lateness, send to side output 'late-clicks'", note: "Not silently dropped: counted in a metric and archived" },
          { from: "s", to: "a", text: "02:00 UTC: read yesterday's raw clicks (includes the very late ones)" },
          { from: "s", to: "s", text: "Full recompute: strict dedup by click_id over the day plus neighbouring days (retries can straddle midnight), re-run fraud rules (newest model), aggregate by minute" },
          { from: "s", to: "o", text: "Overwrite the day's partitions with finalized=true, version above any streaming value", dashed: true },
          { from: "s", to: "s", text: "Diff against streaming numbers; alert if discrepancy exceeds 0.1%", note: "A persistent diff means a bug in one of the two paths" }
        ] },
        { t: "p", text: "**Narrative.** The tracker is deliberately thin: verify, derive an id, append to Kafka, redirect. Everything else happens off the user's critical path. Flink performs the three jobs that cannot be done per event in isolation: dedup (needs memory of the past), windowing (needs grouping by time) and counting (needs state). Its output is not a mutation (`count += 1`) but a **fact about a window** (`ad 8841, 12:03-12:04, 41 clicks, version 2`), and facts can be written repeatedly without harm. That one design choice, emitting idempotent facts rather than increments, is what makes retries safe at every stage." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: exactly-once effect, dedup and idempotency",
      blocks: [
        { t: "p", text: "The headline claim 'exactly once' is a trap phrase: networks, producers and consumers all retry, so **delivery** is at least once. What we can achieve is that the **effect on the aggregates is as if each click were counted exactly once** ([[idempotency-exactly-once]], [[delivery-semantics]]). Duplicates enter at five places, and each needs a defence." },
        { t: "table", head: ["Where duplicates come from", "Why", "Defence"], rows: [
          ["User double-clicks or refreshes", "Same impression, multiple HTTP requests", "click_id derived from impression_id; first wins in dedup; rate limit per impression"],
          ["Tracker retries produce to Kafka", "Timeout after broker wrote it", "Idempotent Kafka producer (producer id + sequence) removes duplicates from its own retries within one producer session; a re-send by the application or a restarted tracker is caught by click_id ([[cs-message-queue]])"],
          ["Client or CDN retry of the HTTP request", "Network error, mobile resend", "Same click_id, caught by dedup stage"],
          ["Flink task fails and replays from checkpoint", "Reprocesses events since the last checkpoint", "Checkpointed state rolls back with offsets (consistent snapshot), so replay does not double count"],
          ["Sink write retried", "OLAP write acknowledged late", "Idempotent upsert keyed by (dimensions, window), versioned"]
        ] },
        { t: "h", text: "Dedup options" },
        { t: "compare", title: "How to detect 'seen this click id before'", items: [
          { name: "Exact keyed state inside the stream job (chosen)", pros: ["State is part of the checkpoint, so offsets and dedup memory stay consistent after failure", "Partitioned by click_id: scales linearly, no network hop per event", "Exact: no false drops"], cons: ["Large state (67 GB at peak for a one-hour window): needs RocksDB and incremental checkpoints", "Window bounded: duplicates later than one hour pass through (batch catches them)", "Flink state TTL runs on processing time, so the hour is measured on the job's clock, not event time"], useWhen: "Default for billing-critical counts." },
          { name: "External store (Redis SETNX with TTL)", pros: ["Shared across jobs; easy to inspect", "Decouples state from job restarts"], cons: ["A network round trip per event (580k/s of calls); failover of Redis loses recent keys", "Not atomic with the stream checkpoint: a replay after Flink recovery can re-check keys that were already set by the failed attempt and wrongly **drop** a click that was never counted"], useWhen: "Dedup must be shared by multiple independent consumers." },
          { name: "Bloom filter in the stream job", pros: ["Tiny memory: about 2.5 GB for 2 billion ids at 1% false positives"], cons: ["False positives discard real clicks: for billing this undercounts and cannot be repaired", "Cannot remove entries; needs rotation of filters"], useWhen: "Approximate metrics, or as a pre-filter before an exact check (a negative answer is definite, so only positives need the exact lookup). See [[probabilistic-structures]]." },
          { name: "Dedup only in batch", pros: ["Simplest; fully exact over the whole day"], cons: ["Streaming numbers are inflated by duplicates until the batch runs"], useWhen: "Dashboards tolerant of 1-3% error plus an exact nightly invoice." }
        ] },
        { t: "viz", id: "bloom-filter", caption: "A Bloom filter says 'definitely not seen' or 'maybe seen'. Insert a few ids, then query ones you did not insert and watch false positives appear as the filter fills." },
        { t: "h", text: "Exactly-once in the stream processor" },
        { t: "steps", items: [
          { title: "Consistent checkpoints", text: "Flink periodically injects barriers into the stream. When a task has seen the barrier on all inputs, it snapshots its state (dedup keys, open window counts) and its Kafka offsets together, writing to object storage. All tasks' snapshots with the same barrier form one globally consistent cut (Chandy-Lamport style). We use about 30 seconds, because transactional output only becomes visible when a checkpoint completes." },
          { title: "Recovery", text: "On failure, restart tasks from the latest completed checkpoint: restore state and rewind Kafka offsets. Events between the checkpoint and the crash are reprocessed, but because state was also rewound, reprocessing produces the same state as if the crash never happened." },
          { title: "Transactional sink", text: "Outputs to Kafka are written in a transaction that commits **only when the checkpoint completes** (two-phase commit coordinated with the checkpoint). Downstream consumers read with `read_committed`, so they never see output from an attempt that later rolled back. Set the producer `transaction.timeout.ms` above the longest checkpoint plus the longest restart, otherwise Kafka can abort the transaction first and that output is lost." },
          { title: "Idempotent downstream", text: "The OLAP load keys rows by (advertiser, ad, window, dimensions) with a version. Applying the same row twice yields one row. This second line of defence means we do not depend on the transactional machinery being perfect." }
        ] },
        { t: "callout", kind: "warn", title: "The trap in 'we use Kafka exactly-once'", text: "Kafka's exactly-once guarantees apply to read-process-write **inside Kafka**. The moment the sink is something else (OLAP store, database, an HTTP call), you need either a transaction that includes the sink, or an idempotent write. We choose idempotent writes keyed by window and version. Never use `INCREMENT` as the sink operation." },
        { t: "h", text: "Click validity and fraud filtering (high level)" },
        { t: "p", text: "Invalid traffic (bots, click farms, accidental double taps, competitor drain attacks) must not be billed; Google Ads, for example, says it does not charge for the invalid clicks it detects. The pipeline has two layers." },
        { t: "list", ordered: false, items: [
          "**Inline rules** (milliseconds, in Flink, after dedup so client retries do not inflate counts): signature and token age valid; click-to-impression delay at least 100 ms and at most a day; IP or user in a blocklist; known bot user agent; per-IP and per-device click rate above a threshold (sliding window counters in keyed state, which needs its own shuffle keyed by ip_hash or device id); geo or device mismatch with the impression. Failing events are not dropped: they flow to `invalid_clicks` counts with a reason, which supports audits and advertiser refunds.",
          "**Offline scoring** (hours, in the batch job): ML models over long windows, graph clustering of devices, cross-advertiser patterns. The nightly reconciliation re-applies the newest model and reclassifies clicks, which can lower already-published counts. Therefore invoices are generated only from finalized data (after a settlement delay) and dashboards label fresh data as provisional."
        ] }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: windows, watermarks, late events and lambda vs kappa",
      blocks: [
        { t: "h", text: "Event time versus processing time" },
        { t: "p", text: "A click at 12:03:59 on a phone with a weak signal may reach the server at 12:05:30. If we aggregate by **processing time** (when the server sees it) it lands in the wrong minute, and the answer changes depending on how busy the pipeline was. We must aggregate by **event time** (when it happened), which means events arrive out of order and we need a rule for when a window is 'done' ([[stream-processing]], [[time-and-clocks]])." },
        { t: "h", text: "Window types" },
        { t: "compare", title: "Which window for which question", items: [
          { name: "Tumbling (fixed, non-overlapping)", pros: ["Each event belongs to exactly one window: counts add up cleanly", "Minimal state, simplest correctness argument"], cons: ["Boundary effects: a burst across 12:03:59 and 12:04:01 is split"], useWhen: "Billing and per-minute counts. Our default: 1-minute tumbling." },
          { name: "Sliding (hopping) windows", pros: ["Smooth 'last 5 minutes, updated every minute' views"], cons: ["Each event lands in size/slide windows (5x state and writes for 5-minute window sliding by 1 minute)"], useWhen: "Trend and top-K over the last N minutes (derive from minute tumbles instead; see below)." },
          { name: "Session windows", pros: ["Group by activity gaps per user"], cons: ["Variable size, merges complicate state"], useWhen: "User-journey analytics, not billing." }
        ] },
        { t: "p", text: "We compute **1-minute tumbling windows** only, store them, and derive hourly, daily and 'last 5 minutes' views by summing the stored minutes in the OLAP query. That avoids running separate hopping windows and keeps a single source of numbers." },
        { t: "h", text: "Watermarks: when is a window complete?" },
        { t: "p", text: "A **watermark** is the system's claim 'no events with event time earlier than W will arrive anymore'. A common strategy is bounded out-of-orderness: `watermark = max event time seen − 30 s`. When the watermark passes the end of a window, the window fires and emits its result. Flink's default allowed lateness is zero, so late events are dropped unless you configure it or a side output. A larger delay means more complete but staler results; a smaller one is fresher but sends more events to the late path." },
        { t: "code", lang: "text", code: `Window [12:03:00, 12:04:00).  Out-of-orderness bound = 30 s.  Allowed lateness = 10 min.

Arrival order of events (event time):  12:03:10  12:03:55  12:04:05  12:03:58  12:04:40  12:03:30
max event time:                        12:03:10  12:03:55  12:04:05  12:04:05  12:04:40  12:04:40
watermark (max - 30 s):                12:02:40  12:03:25  12:03:35  12:03:35  12:04:10  12:04:10

Watermark 12:04:10 passed the window end (12:04:00) when the 5th event arrived: the window FIRES (count = 3 so far).
The 6th event (12:03:30) arrives after the fire but within 10 minutes of lateness: window state still exists,
so it updates the window and RE-FIRES with count = 4 (version 2).
After the watermark passes 12:14:00 the state is dropped; later events go to a side output.`, caption: "Out of order arrival, fire on watermark, re-fire on late data within allowed lateness." },
        { t: "h", text: "Handling lateness: a four-tier policy" },
        { t: "list", ordered: true, items: [
          "**On time** (before watermark passes window end): counted in the first emission, visible after the window closes plus the 30 s watermark delay plus up to one checkpoint interval (the transactional sink commits only then).",
          "**Late within allowed lateness** (e.g. 10 minutes): the window re-fires with a higher version; the OLAP store keeps the highest version. Cost: state kept 10 minutes longer per window, plus re-emission traffic.",
          "**Very late** (beyond allowed lateness): routed to a side output and to the archive, counted in a 'dropped-late' metric. Not billed in streaming.",
          "**Batch correction**: the nightly job includes all clicks that reached the log that day, with an extra grace (e.g. job runs at 02:00 for the previous UTC day and also re-runs the three days before it for stragglers). The batch count is the invoice number."
        ] },
        { t: "p", text: "**Idle partitions stall watermarks.** Flink takes the minimum watermark across input partitions; if one Kafka partition receives no events, its watermark does not advance and no windows fire. Configure an idleness timeout so idle partitions are excluded, accepting a small risk that events later appear on them behind the watermark (they will be treated as late)." },
        { t: "h", text: "Lambda versus kappa" },
        { t: "compare", title: "Two paths or one?", items: [
          { name: "Lambda: separate speed layer and batch layer", pros: ["Batch is simple, exact, easy to reason about and fix", "Speed layer can be approximate and fast", "Can fix bugs by recomputing history"], cons: ["Two code bases implementing the same logic that drift apart", "Query layer must merge two sources", "Double operational cost"], useWhen: "Classic setup; still common for billing because batch gives an independent check." },
          { name: "Kappa: one streaming code path, replay for reprocessing", pros: ["One logic implementation", "Reprocess by replaying the log (Kafka retention or archive) through the same job"], cons: ["Replay of a year of data is long; long retention in Kafka or a log in object storage is needed", "Exactness depends entirely on the streaming engine's guarantees"], useWhen: "Teams that trust the stream engine and want less duplicated logic ([[lambda-kappa]])." },
          { name: "Streaming primary plus batch reconciliation (chosen)", pros: ["Dashboards from the stream (fresh); money from the reconciled batch", "Batch also acts as a continuous correctness test of the stream: a diff alarm catches bugs", "Batch reuses the same business logic library (shared jar or SQL) so drift is limited"], cons: ["Still two executions of the logic", "Numbers can change after publication, so UI and contract must say 'provisional until finalized'"], useWhen: "When correctness has legal or financial weight. This is the common production answer." }
        ] },
        { t: "callout", kind: "sde2", title: "The strong sentence", text: "'The stream gives freshness, the batch gives finality, and the diff between them is my monitoring. If they disagree by more than 0.1% I treat it as an incident, because one of them is wrong.' Saying the diff is a correctness test is what distinguishes a senior answer." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: hot ads, skew, top-K and the query side",
      blocks: [
        { t: "h", text: "The hot-key problem" },
        { t: "p", text: "Aggregation groups by ad. If a Super Bowl ad receives 5% of all clicks, 5% of 580k/s is 29,000 events/s on one key, while the average ad sees almost nothing. If we partition by `ad_id`, one task (capable of 20,000 events/s) is overloaded, the whole job back-pressures, watermarks stall because that partition lags, and every other ad's results get late. This is a classic [[resharding-hotspots]] problem." },
        { t: "compare", title: "Mitigations", items: [
          { name: "Do not key the first stage by ad (chosen)", pros: ["Ingestion and dedup keyed by click_id are balanced regardless of ad popularity"], cons: ["Aggregation still needs grouping by ad at some point"], useWhen: "Always, as the first step." },
          { name: "Two-phase (local then global) aggregation", pros: ["Stage 1: each task keeps a local partial count per (ad, window) over its balanced input and emits one record per ad per window (or every few seconds). An ad at 29,000 events/s, spread over 64 tasks, reaches stage 2 as at most 64 partial rows per flush instead of 29,000 events every second. Stage 2: shuffle partial counts by ad_id and sum.", "Reduces shuffle volume 20:1 or more and removes the hot key from the network entirely"], cons: ["Two operators; partial emissions add latency up to the flush interval", "Only the second stage owns the event-time window and the version: a re-fire must emit the full window total, never a delta, so it can replace the stored row", "Not applicable to non-decomposable aggregates (distinct counts need sketches)"], useWhen: "Count, sum, min, max: all decomposable. This is the default for counting." },
          { name: "Key salting for stage 2", pros: ["For extremely hot ads, split (ad_id, window) into `(ad_id, salt in 0..S-1)`, aggregate partials, then merge S partials in a final tiny step"], cons: ["Adds a third stage; S must be tuned or adaptive"], useWhen: "When even the post-local-combine rate for one ad exceeds a task; rarely needed after local aggregation." },
          { name: "Dedicated lane for known hot ads", pros: ["Detect heavy hitters (Count-Min Sketch plus heap) and route them through a salted path automatically"], cons: ["Detection logic and routing complexity"], useWhen: "Very skewed traffic with unpredictable viral ads." }
        ] },
        { t: "p", text: "The same skew exists in the **OLAP store**: a hot ad means many rows with the same sort prefix in one segment. Because rows are pre-aggregated per minute, a hot ad produces only 1,440 rows per day per dimension combination, tiny. Skew in the query tier is solved by caching the advertiser's hot dashboard queries for 5-10 seconds in a [[caching-fundamentals]] layer: hundreds of viewers refreshing one advertiser's top-ads panel become 1 query per 10 seconds." },
        { t: "h", text: "Top-K ads" },
        { t: "compare", title: "Computing 'top 100 ads in the last 5 minutes'", items: [
          { name: "Query the OLAP store", pros: ["`SELECT ad_id, sum(clicks) ... WHERE window_start >= now-5m GROUP BY ad_id ORDER BY 2 DESC LIMIT 100` over about 5 minutes of aggregated rows; exact; no extra system"], cons: ["Scans every row in the window (a few million), so 100s of ms; costly if called constantly"], useWhen: "Default; cache the answer for a few seconds. Fine for most dashboards." },
          { name: "Streaming top-K per window", pros: ["Each task keeps a size-K min-heap per window over its keys; a final operator merges the per-task top-K lists (a correct merge for key-partitioned data, since each ad is wholly on one task after stage 2)", "Result is precomputed and cheap to serve"], cons: ["More state and an extra operator; fixed K and window decided in advance"], useWhen: "Top-K is a primary, high-QPS product surface." },
          { name: "Approximate: Count-Min Sketch plus heavy-hitters heap", pros: ["Fixed small memory regardless of the number of ads"], cons: ["Overestimates; not suitable for billing, only for ranking"], useWhen: "Millions of ads and approximate trending is acceptable ([[probabilistic-structures]])." }
        ] },
        { t: "p", text: "For a sliding 'last 5 minutes', sum the stored 1-minute windows rather than maintaining 5-minute hopping windows. For 'last 24 hours', use hourly rollups. This keeps one source of truth and one set of late-data rules." },
        { t: "h", text: "Query layer details" },
        { t: "list", ordered: false, items: [
          "**Granularity routing**: ranges up to 6 hours read 1-minute rows; up to 30 days read hourly rollups; longer read daily. This bounds scanned rows regardless of the requested span.",
          "**Merging provisional and finalized data**: the OLAP store holds rows with a `finalized` flag. Queries return the latest version for each key. Overwriting a day's partition atomically (segment swap in Druid, partition replace in ClickHouse) means readers never see half-old half-new data.",
          "**Result cache** keyed by (advertiser, query, time bucket) with TTL tied to watermark freshness; closed, finalized buckets are cached long.",
          "**Backfill**: to fix a bug, replay Kafka (3-day retention) through the corrected job to a new output, validate, and swap; for older data, rerun the batch job over the archive."
        ] }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["What breaks", "At what scale", "Mitigation"], rows: [
          ["Tracker tier", "Tens of millions of requests/s globally", "Stateless, autoscaled, multi-region behind anycast/DNS; tokens verified locally with a rotated key; local disk buffer if Kafka is unavailable"],
          ["Kafka throughput", "Partitions limited by per-partition MB/s and consumer parallelism", "Add partitions early (128 to 512); keep key=click_id so repartitioning does not break correctness (dedup uses click_id, not order)"],
          ["Dedup state size", "Window length x peak rate; 2e9 keys at 1 h", "RocksDB with incremental checkpoints; shorten the window to 15-30 min and rely on batch for the long tail; compact key (8-byte hash plus 8-byte timestamp bucket) with documented collision probability"],
          ["Checkpoint duration", "State of 100s of GB", "Incremental checkpoints, local recovery, unaligned checkpoints under back pressure; a 30-60 s interval balances recovery time and output freshness against overhead"],
          ["Hot ad", "Viral campaign", "Local pre-aggregation, salted second stage, heavy hitter detection; see deep dive 3"],
          ["Watermark stalls", "Idle or slow partitions, one slow producer region", "Idleness timeout; per-region sources; alert on watermark lag as an SLI"],
          ["OLAP write amplification", "Many small segments from per-minute loads", "Batch loads into larger segments, auto-compaction; or use streaming ingestion with segment handoff"],
          ["Query load spike", "Campaign launch, month-end invoicing", "Result cache, read replicas, precomputed rollups, per-advertiser rate limits"],
          ["Regional failure", "Region down", "Trackers in multiple regions write to local Kafka, mirrored to a central cluster; if a region is lost, the other clusters keep counting and the lost region's unmirrored seconds are the loss window (state it; use synchronous cross-AZ Kafka replication inside the region)"]
        ] },
        { t: "h", text: "10x and 100x" },
        { t: "p", text: "**10x (5.8M clicks/s peak):** the architecture is the same with more partitions and tasks. Dedup state at one hour becomes 670 GB, which forces a shorter window or a hierarchical approach (a cheap Bloom-filter pre-check followed by an exact check only on positives). Aggregate writes are still small (about 58,000 rows/s). Reduce dimensions at ingestion, because each new dimension multiplies aggregate rows. **100x:** shard the whole pipeline by advertiser or region into independent cells, each with its own Kafka, Flink and OLAP, and a thin global query layer, giving failure isolation and parallel capacity growth ([[multi-region-architecture]])." },
        { t: "h", text: "Failure handling summary" },
        { t: "list", ordered: false, items: [
          "**Flink task failure**: automatic restart from the last checkpoint, seconds to minutes. Output remains consistent due to transactional or idempotent sinks.",
          "**Kafka broker failure**: replication handles it; producers retry with idempotence.",
          "**Poison event** (malformed): parse failures route to a dead-letter topic with the raw bytes; the job never crashes on bad input ([[dead-letter-backpressure]]).",
          "**Bug in aggregation logic discovered after deployment**: stop the job, fix, replay from Kafka or the archive to a new output, compare to old, swap. Retaining raw data is what makes this possible.",
          "**OLAP unavailable**: the stream continues writing aggregates to Kafka (the `aggregates` topic acts as a buffer); the loader catches up later. Dashboards go stale but nothing is lost."
        ] },
        { t: "h", text: "What to monitor" },
        { t: "p", text: "End-to-end **freshness** (now minus the watermark), consumer lag, checkpoint duration and failures, dedup rate (a sudden jump means a retry storm or a bug upstream), invalid click ratio per source, late-event rate, stream-versus-batch diff, OLAP ingestion lag, and query p99 ([[observability]])." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why not"], rows: [
          ["Processing engine", "Flink (event-time, large keyed state, exactly-once checkpoints)", "Spark Structured Streaming micro-batches; Kafka Streams; hand-written consumers", "Spark is fine at second-level latency and shares code with batch; Kafka Streams is simpler to deploy for smaller state. Hand-written consumers must reimplement windows, watermarks and checkpoints"],
          ["Counting semantics", "Idempotent versioned window facts", "Incrementing counters in Redis or Cassandra", "Increments double count on retry, cannot be replayed safely"],
          ["Dedup", "Exact keyed state, 1 hour, plus batch", "Bloom filter only; Redis SETNX", "Bloom drops real clicks; Redis is not atomic with checkpoints"],
          ["Windowing", "1-minute tumbling, derive larger", "Hopping windows for every view", "Multiplies state and writes, creates multiple sources of truth"],
          ["Correctness path", "Stream plus nightly batch reconciliation", "Pure kappa (replay only), or pure batch", "Pure batch is too stale for dashboards; pure kappa lacks an independent check on money"],
          ["Query store", "Columnar OLAP with versioned rows", "Postgres, Cassandra, Elasticsearch", "Row stores scan slowly for ad hoc slices; Cassandra can group only by primary key columns; Elasticsearch is workable but costlier per row for numeric aggregation"],
          ["First-stage key", "click_id", "ad_id", "ad_id concentrates a viral ad on one task"],
          ["Late data", "Bounded lateness plus batch finalization", "Wait indefinitely before emitting", "Unbounded state and no freshness"]
        ] },
        { t: "p", text: "**Pre-aggregate at the edge?** Trackers could count per (ad, minute) locally and emit only counts, cutting traffic 20x. But then dedup by click id is impossible downstream, raw data for audit is lost, and a tracker crash loses its counters. Prefer to ship raw events to the log and aggregate in the stream. A compromise is local pre-aggregation of *impressions*, which are far more numerous and not billed individually." },
        { t: "p", text: "**Approximate everything?** HyperLogLog gives unique-user counts cheaply and Count-Min gives top-K cheaply, but billing requires exact click counts: reserve sketches for dashboards of unique reach and trending, and say so explicitly." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions interviewers ask",
      blocks: [
        { t: "h", text: "1. How do you guarantee a click is counted exactly once if the Flink job crashes mid-window?" },
        { t: "p", text: "Checkpoints snapshot the dedup keys, open window counts and Kafka offsets as one consistent cut. After a crash the job restores that snapshot and rewinds to the saved offsets; events processed since are processed again against rewound state, so counts and dedup memory end up identical to a crash-free run. Outputs are written with a transactional producer committed at checkpoint completion and then loaded idempotently into the OLAP store, so a partial attempt is invisible and a repeated one is harmless." },
        { t: "h", text: "2. A click arrives three days late. What happens?" },
        { t: "p", text: "It is beyond allowed lateness so streaming routes it to the late side output and archive. The nightly batch recompute for its event-time day (we re-run the previous few days) includes it, produces the corrected aggregate, and overwrites the day's partition with a higher version. For invoicing, the period is closed after a settlement delay; clicks later than that are either rejected by policy or billed as an adjustment on the next invoice. State this policy in the API contract." },
        { t: "h", text: "3. How would you change the system to support unique clickers per ad (distinct users)?" },
        { t: "p", text: "Distinct counts are not decomposable: you cannot sum per-window uniques. Use HyperLogLog sketches per (ad, window) stored in the OLAP store (Druid and ClickHouse have sketch columns); sketches **merge** across minutes and shards with a small, known error (Redis's implementation, for example, has 0.81% standard error in at most 12 KB). Use exact distinct only for small cohorts. Document that unique counts are approximate ([[probabilistic-structures]])." },
        { t: "h", text: "4. How would you detect click fraud such as a bot clicking one ad 10,000 times?" },
        { t: "p", text: "Inline: per (ip_hash, device, ad) sliding counters in keyed state with a threshold and an exponential penalty, a blocklist from threat feeds, impossible click-to-impression timings, and token reuse detection (same signed token used from many IPs). Offline: clustering and ML over longer windows, then reclassification in the nightly batch. Mark, do not delete: invalid clicks stay in the raw log with a reason code so advertisers can audit and refunds are possible." },
        { t: "h", text: "5. Why not just write each click to a database and run COUNT(*)?" },
        { t: "p", text: "At 580k writes/s the write path and indexes are enormous; each dashboard would scan billions of rows; the redirect would depend on database availability; and a retried write still duplicates unless you add a unique key, which then becomes the bottleneck. The log-plus-stream design converts a write-heavy raw problem into a small aggregate problem and keeps the raw data cheap and replayable." },
        { t: "h", text: "6. How do you make it work across regions?" },
        { t: "p", text: "Trackers in each region write to a regional Kafka for low latency and availability. Regional clusters are mirrored to a central cluster (asynchronous, adds seconds). Aggregation can be central (simple, exact dedup across regions since the same click id lands in the same partition) or two-level: regional pre-aggregation of windows followed by a global sum, which is valid because counts are decomposable. Dedup must happen where the same click can appear, so it is central unless clicks are pinned to a region by user." },
        { t: "h", text: "7. How do you test that the pipeline is correct?" },
        { t: "p", text: "Property tests on windowing logic with shuffled and duplicated inputs (output must equal that of the sorted, deduplicated input); replay a recorded day into a staging pipeline and compare to the batch result; chaos tests killing tasks at random, expecting identical outputs; a continuous production diff between stream and batch; and synthetic canary clicks with known ids injected every minute whose counts are asserted end to end." },
        { t: "h", text: "8. What changes if advertisers need real-time (sub-5-second) counts?" },
        { t: "p", text: "Shorten watermark delay and the checkpoint interval, emit window updates every second (early firing) with a provisional flag, and serve them from a low-latency store such as Redis or a streaming OLAP table with in-memory segments. Accept that early numbers are approximate and revised; keep the 1-minute finalized path for billing. The real cost is complexity in revising visible numbers; be explicit about which numbers are provisional." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "compare", title: "Adequate versus strong", items: [
          { name: "Adequate answer", pros: ["Click service, Kafka, a stream job and a database", "Aggregates per minute and mentions tumbling windows", "Says 'use Kafka exactly-once'"], cons: ["Does not distinguish delivery from effect", "No plan for duplicates beyond a slogan", "Ignores late events or says 'drop them'", "Hot ad skew not mentioned", "Counters incremented in the sink"], useWhen: "Passing; weak on correctness." },
          { name: "Strong answer", pros: ["Quantifies: 10B/day, 580k/s peak, 67 GB dedup state, 5e8 aggregate rows/day", "Click id derived from impression id, signed tokens, thin tracker that redirects without waiting on analytics", "Exact dedup in checkpointed keyed state, idempotent versioned sink rows, transactional output", "Event-time windows, bounded-out-of-orderness watermarks, allowed lateness, side output, idle-partition handling", "Streaming for freshness plus batch reconciliation for finality, with the diff as a monitor", "Skew solved by local pre-aggregation and salting; top-K via OLAP or per-window heaps", "Separates billing exactness from dashboard approximation and says where sketches are acceptable"], cons: [], useWhen: "Strong hire signal." }
        ] },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "'Kafka gives us exactly-once so we are done.'",
          "Sink operation is `count = count + 1`.",
          "Partitioning by ad_id with no mention of hot ads.",
          "Processing-time windows for billing.",
          "Bloom filter as the only dedup for billable events.",
          "Redirect blocked on database or analytics writes.",
          "No raw data retention, so bugs can never be repaired."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second pitch", text: "'Trackers verify a signed token, derive click_id from the impression, append to Kafka and redirect. Flink consumes keyed by click_id, applies fraud rules, drops duplicates using one hour of checkpointed state, then aggregates one-minute event-time tumbling windows with a 30-second watermark and 10 minutes of allowed lateness, using local pre-aggregation to survive hot ads. Window results are emitted as versioned facts through a transactional sink and loaded idempotently into a columnar OLAP store that serves dashboards and top-K. Raw clicks land in Parquet; a nightly Spark job recomputes with strict dedup and the latest fraud model, overwrites finalized partitions, and diffs against the stream as a correctness alarm. Invoices come from finalized data only.'" }
      ]
    }
  ],
  takeaways: [
    "Treat the click stream as at-least-once, and engineer an exactly-once effect: deterministic click_id, exact dedup in checkpointed state, and idempotent versioned sink rows.",
    "Emit facts about windows (ad, minute, count, version), never increments, so every retry anywhere in the pipeline is harmless.",
    "Aggregate by event time with tumbling windows, bounded out-of-orderness watermarks and bounded allowed lateness; send anything later to a side output and fix it in batch.",
    "Keep the raw log forever on cheap storage (about 146 TB per year compressed); it is what makes replay, audit, fraud reclassification and bug repair possible.",
    "Stream for freshness, batch for finality: reconcile nightly from raw, overwrite finalized partitions, and treat any stream-versus-batch diff as an incident.",
    "Avoid hot keys by keying the first stage by click_id, pre-aggregating locally and salting the ad-level shuffle.",
    "Serve from a columnar OLAP store with pre-aggregated rows sorted by advertiser, ad and time; derive hourly and sliding views from stored minutes.",
    "Reserve sketches (HyperLogLog, Count-Min) for unique reach and trending views; billable counts must be exact."
  ],
  interviewQuestions: [
    { q: "Duplicate click events arrive because of client retries and consumer restarts. How do you make sure each click is billed once?", level: "SDE-2", hint: "Deterministic ids, dedup state tied to checkpoints, idempotent sink.", answer: ["Derive click_id from the signed impression token so retries carry the same id; use an idempotent Kafka producer for broker-level duplicates.", "Dedup in the stream job with exact keyed state (TTL 1 hour) that is checkpointed with Kafka offsets, so recovery replays do not double count or wrongly drop.", "Write window results as versioned upserts keyed by ad, window and dimensions, and run a nightly batch with full-day dedup as the final authority."] },
    { q: "Explain watermarks and what you do with events that arrive after the window has closed.", level: "SDE-2", hint: "Event time, bounded out-of-orderness, allowed lateness, side output.", answer: ["A watermark asserts no earlier events will arrive; with bounded out-of-orderness it is max event time minus a delay, and windows fire when it passes their end.", "Events within allowed lateness update the retained window and re-fire a higher version; later ones go to a side output and archive.", "The nightly batch recomputes from the raw log, so very late events still make it into finalized, billable numbers."] },
    { q: "One ad accounts for 5% of all clicks and a single Flink task is saturated. What do you do?", level: "SDE-2", hint: "Don't key by ad in the first stage; combine locally.", answer: ["Key the ingest and dedup stages by click_id, so load is uniform; do local per-window partial aggregation, emitting one row per ad per window per task.", "Shuffle partial counts by ad_id; if still hot, salt the key into S sub-keys and merge the S partials in a final small stage.", "Detect heavy hitters automatically (Count-Min plus heap) and watch watermark lag to confirm."] },
    { q: "How do you reconcile streaming numbers with batch numbers and which one do you trust?", level: "SDE-3", hint: "Two paths sharing logic, diff as a monitor.", answer: ["Archive raw clicks to Parquet; nightly Spark recomputes with strict dedup, the latest fraud rules and all late data, writes finalized partitions that supersede streaming rows.", "Diff stream versus batch per ad and day; page if beyond a threshold such as 0.1%, because a persistent difference reveals a bug in one path.", "Trust batch for invoices and the stream for dashboards; mark fresh numbers as provisional in the API."] }
  ],
  quiz: [
    { q: "The OLAP sink runs `UPDATE counts SET clicks = clicks + 41` for each emitted window. The Flink job restarts and re-emits the last window. What happens?", options: ["The window is double counted because the increment is not idempotent", "Nothing; Flink's exactly-once guarantees prevent it", "The OLAP store rejects the duplicate automatically", "The count is correct because transactions roll back"], answer: 0, explain: "Flink's exactly-once covers state and Kafka transactions, not arbitrary external side effects. A re-emitted window applied as an increment adds 41 again. Writing the window as a versioned fact keyed by (ad, window, dims) makes the repeat idempotent." },
    { q: "Why is a Bloom filter alone a poor dedup mechanism for billable clicks?", options: ["It uses too much memory", "False positives would discard real, unique clicks and silently undercount", "It cannot be used with Kafka", "It only works for integers"], answer: 1, explain: "A Bloom filter has no false negatives but does have false positives: it may claim a never-seen click id was seen. For billing that means real clicks are dropped with no way to recover them. It is acceptable as a pre-filter in front of an exact check or for approximate metrics." },
    { q: "Partitioning the raw-clicks topic by ad_id causes which problem?", options: ["Duplicates cannot be detected", "A viral ad concentrates its traffic on one partition and one consumer task, stalling watermarks and back-pressuring the job", "Windows cannot be tumbling", "The signed token cannot be verified"], answer: 1, explain: "Keying by ad ties a popular ad's entire volume to one partition and task, while others idle. Keying by click_id spreads load evenly; aggregation by ad happens later after local pre-aggregation reduces the hot key's volume." },
    { q: "A 1-minute window has fired and emitted a count. An event for that window arrives 4 minutes later, allowed lateness is 10 minutes. What is the correct behaviour?", options: ["Drop it, the window is closed", "Create a new window for the current minute", "Block the pipeline until the batch job runs", "Update the retained window state and re-emit the window with a higher version"], answer: 3, explain: "Within allowed lateness the window state is still kept, so the event updates it and the window fires again with version 2; the OLAP store keeps the highest version. Dropping loses a valid click, and putting it in the current minute would misattribute it in event time." },
    { q: "Dashboards show 1.02 million clicks yesterday for an ad, but the finalized invoice number is 0.99 million. Which explanation is most plausible and acceptable?", options: ["The batch job has a bug and should be disabled", "Streaming included duplicates beyond the dedup window and clicks later reclassified as fraud; batch applies full-day dedup and the latest model", "Kafka lost 3% of events", "The OLAP store rounds numbers"], answer: 1, explain: "Streaming dedup is bounded to the window, and fraud models improve after the fact, so batch legitimately yields lower, final numbers. This is why dashboards are labelled provisional and invoices use finalized data. A persistent large gap beyond expected rates should still alert." },
    { q: "You must show distinct users who clicked each ad per day. Which approach fits the design?", options: ["Sum per-minute distinct user counts", "Count rows in the raw table in Postgres", "Store a HyperLogLog sketch per (ad, window) and merge sketches at query time", "Use a Bloom filter and count its size"], answer: 2, explain: "Distinct counts are not additive: a user active in two minutes is counted twice if you sum. HLL sketches are mergeable, so per-minute sketches can be unioned for hour or day with about 1-2% error. Exact distinct is feasible only for small groups." }
  ],
  flashcards: [
    { front: "Exactly-once effect", back: "Delivery is at least once; the aggregate result is as if each event counted once, achieved through deterministic ids, dedup, checkpointed state and idempotent writes." },
    { front: "Event time vs processing time", back: "Event time is when the click happened; processing time is when the pipeline sees it. Billing aggregates by event time, which requires watermarks for out-of-order data." },
    { front: "Watermark", back: "A claim that no events with event time earlier than W will arrive. Usually max event time seen minus an out-of-orderness bound; windows fire when it passes their end." },
    { front: "Allowed lateness", back: "How long window state is kept after firing. Events within it update the window and re-fire a higher version; later ones go to a side output." },
    { front: "Local pre-aggregation", back: "Each task counts partials per (ad, window) over its balanced input, emitting one row per key instead of one per event; removes hot-key load before the shuffle." },
    { front: "Lambda vs kappa", back: "Lambda: separate batch and speed layers. Kappa: single streaming path with replay for reprocessing. Production billing often uses streaming plus batch reconciliation." },
    { front: "Why emit window facts, not increments?", back: "A fact (ad, window, count, version) can be applied repeatedly without changing the result; an increment double counts on any retry." },
    { front: "Flink checkpoint barrier", back: "A marker flowing through the stream; when all inputs deliver it, a task snapshots state plus offsets, forming a consistent global snapshot for recovery." },
    { front: "Signed click token", back: "HMAC-signed data minted at impression time (ad id, impression id, timestamp); prevents forged clicks and gives a natural dedup key." },
    { front: "Why keep raw clicks forever?", back: "It enables replay after bugs, batch reconciliation, fraud reclassification and audits, at roughly 146 TB per year compressed." },
    { front: "Dedup window trade-off", back: "State grows with window length times peak rate (about 67 GB for 1 hour at 580k/s); longer catches more duplicates but costs more; batch handles the long tail." }
  ],
  resources: [
    { title: "The Dataflow Model (Google)", url: "https://research.google/pubs/the-dataflow-model-a-practical-approach-to-balancing-correctness-latency-and-cost-in-massive-scale-unbounded-out-of-order-data-processing/", type: "paper", author: "Akidau et al.", why: "Origin of event-time windows, watermarks, triggers and allowed lateness used in this design.", free: true },
    { title: "Apache Flink: Timely Stream Processing (event time and watermarks)", url: "https://nightlies.apache.org/flink/flink-docs-stable/docs/concepts/time/", type: "docs", author: "Apache Flink", why: "Precise definitions of watermarks, idleness and late data handling as implemented.", free: true },
    { title: "Exactly-once Semantics are Possible: Here's How Kafka Does it", url: "https://www.confluent.io/blog/exactly-once-semantics-are-possible-heres-how-apache-kafka-does-it/", type: "article", author: "Confluent", why: "What idempotent producers and transactions guarantee, and where the guarantee stops.", free: true },
    { title: "Apache Druid design", url: "https://druid.apache.org/docs/latest/design/", type: "docs", author: "Apache Druid", why: "How a real-time OLAP store ingests streams, rolls up and segments data by time.", free: true },
    { title: "Apache Pinot documentation", url: "https://docs.pinot.apache.org/", type: "docs", author: "Apache Pinot", why: "An alternative real-time OLAP store with upsert support and star-tree indexes for aggregation queries.", free: true }
  ],
  viz: ["estimation-calculator", "bloom-filter"],
  checked: "2026-12-13",
  sources: [
    { title: "Apache Flink: Windows", url: "https://nightlies.apache.org/flink/flink-docs-stable/docs/dev/datastream/operators/windows/", supports: "Tumbling, sliding and session windows; default allowed lateness of zero, late firings and side output" },
    { title: "Apache Flink: Stateful stream processing", url: "https://nightlies.apache.org/flink/flink-docs-stable/docs/concepts/stateful-stream-processing/", supports: "Checkpoint barriers, source offsets in snapshots, recovery and unaligned checkpoints" },
    { title: "Apache Flink: Kafka connector", url: "https://nightlies.apache.org/flink/flink-docs-stable/docs/connectors/datastream/kafka/", supports: "Transactions committed on checkpoint, read_committed, transaction timeout data-loss risk, idle partitions and withIdleness" },
    { title: "Apache Flink: Working with state (TTL)", url: "https://nightlies.apache.org/flink/flink-docs-stable/docs/dev/datastream/fault-tolerance/state/", supports: "State TTL supports processing time only" },
    { title: "Apache Kafka: KafkaProducer javadoc", url: "https://kafka.apache.org/43/javadoc/org/apache/kafka/clients/producer/KafkaProducer.html", supports: "Idempotent producer only deduplicates within a single session, not application re-sends" },
    { title: "ClickHouse: ReplacingMergeTree", url: "https://clickhouse.com/docs/engines/table-engines/mergetree-family/replacingmergetree", supports: "Versions collapse by sorting key only at merges; FINAL at query time" },
    { title: "Apache Druid: Data updates", url: "https://druid.apache.org/docs/latest/data-management/update/", supports: "No single-record updates by primary key; atomic replacement by time chunk" },
    { title: "Google Ads Help: About invalid clicks", url: "https://support.google.com/google-ads/answer/42995", supports: "Invalid clicks are filtered and not charged" }
  ]
});
