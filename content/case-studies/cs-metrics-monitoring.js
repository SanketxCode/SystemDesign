SDH.addTopic({
  id: "cs-metrics-monitoring",
  track: "case-studies",
  kind: "case-study",
  title: "Design Metrics & Monitoring",
  subtitle: "Collect 5 million samples a second from 100,000 machines, store them at about a byte and a half each, answer dashboard queries in a second, and page the right human without paging them fifty times.",
  level: 3,
  minutes: 55,
  importance: 2,
  tags: ["metrics", "prometheus", "time-series", "tsdb", "alerting", "cardinality", "downsampling", "observability"],
  prereqs: ["time-series-dbs", "observability", "kafka-deep-dive", "slo-sla-sli"],
  related: ["message-queues", "stream-processing", "sharding-partitioning", "replication", "object-storage", "b-tree-vs-lsm", "probabilistic-structures", "failure-detection", "cs-message-queue", "cs-ad-click-aggregator", "capacity-planning", "gossip-protocol", "service-discovery"],
  summary: "A metrics system collects numeric samples from every machine and service, stores them in a time-series database tuned for append-heavy writes and label-based queries, and evaluates alert rules against them. The design hinges on pull versus push collection, a Kafka buffer for ingestion, Gorilla-style compression, label cardinality control, tiered retention with downsampling, and an alerting pipeline that deduplicates and routes.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "At 3 a.m. the checkout latency doubles. The on-call engineer needs to know within a minute: which service, which region, since when, and what changed. A **metrics and monitoring system** answers that. Every host, container and service emits numeric measurements (CPU, request count, p99 latency, queue depth). The system collects them, stores them cheaply for months, lets humans graph and slice them, and automatically **pages** someone when a rule such as 'error rate above 2% for 5 minutes' fires." },
        { t: "p", text: "We are building the platform that Prometheus, Datadog, Cortex/Mimir, Thanos, VictoriaMetrics, M3 and Google's Monarch are. The users are internal engineers (dashboards, ad hoc exploration) and automated consumers (alert rules, autoscalers). Logs and traces are separate pillars ([[observability]]); this design is for **metrics**: small numeric samples identified by a name and key-value labels." },
        { t: "callout", kind: "analogy", title: "A hospital monitor", text: "A bedside monitor samples heart rate every second, shows a live trace, keeps the last hour in detail and only trend summaries beyond a day, and alarms when a rule breaks. It must not itself fail silently: a dead monitor looks exactly like a healthy flat line. Keep that last point in mind; it shapes the alerting design." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Why it matters"], rows: [
          ["Functional", "Ingest metrics from hosts, containers and services: counters, gauges, histograms, each with name plus labels (`http_requests_total{service=\"cart\",code=\"500\"}`)", "The data model drives storage and query design"],
          ["Functional", "Query with a label-aware language: filter by label, aggregate across series, rates over windows, percentiles from histograms", "Slicing by label is the whole value of metrics"],
          ["Functional", "Dashboards: panels refreshing every 10-60 s over ranges from 1 hour to 1 year", "Dominant read workload"],
          ["Functional", "Alert rules evaluated continuously, with duration (`for 5m`), grouping, deduplication, silencing, routing to Slack, email, pager", "The reason most people pay for this system"],
          ["Functional", "Retention tiers: full resolution for 15 days, 5-minute rollups for 1 year, 1-hour rollups for 2 years", "Cost control"],
          ["Non-functional", "Scale: 100,000 targets, 50 million active series, 5 million samples/s", "Storage and ingest sizing"],
          ["Non-functional", "Ingest-to-queryable freshness under 15 s; dashboard query p95 under 2 s for typical panels", "Alert latency is bounded by this"],
          ["Non-functional", "Availability higher than the systems being monitored; alert path 99.99%; tolerate loss of an AZ", "You need monitoring most when everything else is failing"],
          ["Non-functional", "Durability is soft: losing a few seconds of samples in a crash is acceptable, losing hours is not", "Allows WAL-and-replicate instead of consensus per sample"]
        ], caption: "Requirements for a multi-tenant metrics platform." },
        { t: "h", text: "Out of scope" },
        { t: "list", ordered: false, items: [
          "Log storage and full-text search; distributed tracing (mention how exemplars link metrics to traces).",
          "Application performance monitoring agents with profiling; synthetic probes (they just produce metrics).",
          "Anomaly detection and ML-based alerting (note as an extension).",
          "Billing and per-tenant chargeback beyond quotas."
        ] },
        { t: "h", text: "Clarifying questions" },
        { t: "list", ordered: false, items: [
          "How many active series, and how high is label cardinality allowed to go? (The number that actually sizes the cluster is series count, not host count.)",
          "Pull or push? Are targets inside our network, short-lived batch jobs, or customer environments behind NAT?",
          "Resolution: 10 s, 1 s or 1 minute? Retention at each resolution?",
          "Are alerts in the critical path for revenue (needs 99.99%) or advisory?",
          "Single tenant or multi-tenant with isolation and quotas?"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **100,000 targets** (hosts plus containers) each exposing about **500 active series**; scrape or push interval **10 s**; a sample is a `(series id, timestamp, float64 value)`, **16 bytes raw**; after Gorilla-style compression we plan for **1.5 bytes per sample** (the Gorilla paper reports about 1.37 bytes averaged over production data; we round up); an in-memory active series costs about **3 KB** including labels, index entry and the open chunk (a planning figure; measure your own); raw tier retention **15 days**, replicated **2x**; rollup tiers store min, max, sum and count, about **8 bytes per rolled-up point**; 5 million series per ingester shard." },
        { t: "calc", title: "Metrics platform: ingest, storage tiers, shards, queries", lines: [
          { label: "Active series", expr: "1e5 targets x 500 series", result: "5e7 = 50 million series" },
          { label: "Samples per second", expr: "5e7 series / 10 s", result: "5e6 = 5 million samples/s (steady, not bursty: scrape is periodic)" },
          { label: "Raw ingest if sent uncompressed", expr: "5e6 x 16 B", result: "80 MB/s of values alone" },
          { label: "Wire bandwidth with labels interned and compression", expr: "5e6 x ~30 B", result: "~150 MB/s = 1.2 Gbps into the cluster" },
          { label: "Samples per day", expr: "5e6 x 86,400", result: "4.32e11 samples/day" },
          { label: "Uncompressed per day", expr: "4.32e11 x 16 B", result: "6.9 TB/day" },
          { label: "Compressed per day (1.5 B/sample)", expr: "4.32e11 x 1.5 B", result: "648 GB/day" },
          { label: "Raw tier, 15 days, one copy", expr: "648 GB x 15", result: "9.72 TB" },
          { label: "Raw tier with replication 2", expr: "9.72 TB x 2", result: "19.4 TB (fits on a modest cluster)" },
          { label: "5-minute rollup points per day", expr: "5e7 series x 288 points", result: "1.44e10 points/day" },
          { label: "5-minute tier, 1 year", expr: "1.44e10 x 8 B x 365", result: "~42 TB" },
          { label: "1-hour tier, 2 years", expr: "5e7 x 24 x 8 B x 730", result: "~7 TB" },
          { label: "Ingester shards", expr: "5e7 series / 5e6 series per shard", result: "10 shards, x2 replicas = 20 ingesters" },
          { label: "Memory per ingester", expr: "5e6 series x 3 KB", result: "15 GB for the active head (plus page cache)" },
          { label: "Alert rule evaluations", expr: "20,000 rules / 30 s interval", result: "~667 evaluations/s" },
          { label: "Dashboard reads", expr: "500 queries/s x 1,000 series x 360 samples (1 h at 10 s)", result: "1.8e8 samples scanned/s at peak" },
          { label: "Cardinality blow-up example", expr: "100 existing series x 1e6 user_id values", result: "1e8 new series: triples the active series count from one label" }
        ], note: "Two numbers matter and they are not host count: **active series** (memory, index and shard count) and **samples/s** (CPU and network). Storage is modest because compression is extreme (about 10x). The last line is the operational lesson: one careless high-cardinality label costs more than all your hosts." },
        { t: "viz", id: "estimation-calculator", caption: "Vary series count and scrape interval to see which drives memory (series) and which drives write rate (interval)." },
        { t: "h", text: "Design consequences" },
        { t: "list", ordered: false, items: [
          "**Shard by series, replicate 2x**: 10 shards of 5M series fit in ~15 GB RAM each; the head must be in memory for fast recent queries and fast appends.",
          "**Ingest is smooth and append-only**, so a write-ahead log plus in-memory chunks plus periodic immutable blocks (LSM-like, [[b-tree-vs-lsm]]) fits better than a B-tree.",
          "**Compression is the cost lever.** Raw 6.9 TB/day becomes 648 GB/day, and we should spend effort on timestamps and values, not on general-purpose codecs.",
          "**Reads are scan-heavy but narrow in time**: most panels read the last 1-6 hours, so the recent data should be local and hot while old data sits in [[object-storage]].",
          "**Downsample** because a year of raw 10 s data is 648 GB x 365, about 237 TB (473 TB replicated), roughly 5.6x the 5-minute tier (42 TB) and every long query over it is slower; nobody needs 10 s resolution for last March.",
          "**Cardinality is a first-class limit**, enforced per tenant at ingestion."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "Four surfaces: how data enters, how it is queried, how rules are defined, and how alerts leave." },
        { t: "h", text: "Ingestion" },
        { t: "code", lang: "text", code: `# 1) Pull: agent/collector scrapes an HTTP endpoint on each target
GET http://10.2.3.4:9100/metrics
# HELP http_requests_total Total requests.
# TYPE http_requests_total counter
http_requests_total{service="cart",code="200"} 1027
http_requests_total{service="cart",code="500"} 3
# TYPE request_latency_seconds histogram
request_latency_seconds_bucket{le="0.1"} 940
request_latency_seconds_bucket{le="0.5"} 1010
request_latency_seconds_bucket{le="+Inf"} 1030
request_latency_seconds_sum 142.7
request_latency_seconds_count 1030`, caption: "The text exposition format: one line per series, current cumulative value. The collector attaches the timestamp at scrape time and extra labels (instance, job, region)." },
        { t: "code", lang: "json", code: `// 2) Push: remote write / ingestion API, batched and compressed (protobuf + snappy)
POST /api/v1/push        X-Tenant-ID: acme
{
  "timeseries": [
    { "labels": {"__name__":"http_requests_total","service":"cart","code":"500","instance":"i-9f2"},
      "samples": [ {"t": 1760000010000, "v": 3}, {"t": 1760000020000, "v": 4} ] }
  ]
}
// 200 OK on accept; 429 + Retry-After if the tenant is over its rate or series limit;
// 400 on out-of-order beyond the window or invalid labels (not retryable)` },
        { t: "h", text: "Query" },
        { t: "code", lang: "text", code: `GET /api/v1/query_range?query=sum by (service) (rate(http_requests_total{code=~"5.."}[5m]))
                        &start=1760000000&end=1760003600&step=30
-> { "status":"success",
     "data": { "resultType":"matrix",
               "result":[ {"metric":{"service":"cart"}, "values":[[1760000000,"0.12"],[1760000030,"0.15"], ...]} ] } }

GET /api/v1/series?match[]=up{job="api"}          # series discovery
GET /api/v1/label/service/values                  # autocomplete for dashboards`, caption: "A PromQL-style query: select series by label matchers, apply a range function (rate over 5 minutes), aggregate across a label. The server evaluates at each step between start and end." },
        { t: "list", ordered: false, items: [
          "**Pagination is by time range and step**, not by offset; the server caps points per series (about 11,000 is a common cap) and rejects queries that would exceed it, forcing a larger step.",
          "**Query limits**: max series per query, max samples scanned, a timeout, per-tenant concurrency. Without them one engineer's unbounded regex query takes down the read path.",
          "**Idempotency**: pushes are idempotent by `(series, timestamp)`; a retried batch rewrites the same samples, which the ingester ignores as duplicates."
        ] },
        { t: "h", text: "Rules and alerts" },
        { t: "code", lang: "yaml", code: `groups:
- name: checkout
  interval: 30s
  rules:
  - alert: HighErrorRate
    expr: sum(rate(http_requests_total{service="checkout",code=~"5.."}[5m]))
          / sum(rate(http_requests_total{service="checkout"}[5m])) > 0.02
    for: 5m                      # must hold for 5 minutes before firing
    labels: { severity: page, team: payments }
    annotations: { summary: "Checkout error rate above 2%", runbook: "https://wiki/runbooks/checkout-5xx" }` , caption: "Rules are config in version control, loaded by the rule evaluator. Labels drive routing; annotations carry human context." },
        { t: "code", lang: "json", code: `// Alert delivery to the alert manager (internal API)
POST /api/v2/alerts
[{ "labels": {"alertname":"HighErrorRate","service":"checkout","severity":"page","team":"payments"},
   "annotations": {"summary":"..."}, "startsAt":"2026-12-13T03:02:00Z", "endsAt":"2026-12-13T03:12:00Z", "generatorURL":"..." }]
// The sender re-posts every evaluation interval; endsAt makes alerts self-expire if the evaluator dies.` }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage",
      blocks: [
        { t: "p", text: "A **series** is identified by its full label set (the metric name is the label `__name__`). Data points are `(timestamp, float64)`. Four metric types: **counter** (monotonic, query with `rate`), **gauge** (up and down), **histogram** (bucket counters, enables percentiles aggregated across instances), **summary** (client-side quantiles, cannot be aggregated across instances, avoid)." },
        { t: "h", text: "Why a purpose-built TSDB" },
        { t: "compare", title: "Where to store 5M samples/s", items: [
          { name: "General relational DB (Postgres, MySQL)", pros: ["Familiar; SQL"], cons: ["One row per sample is 16+ bytes of data plus tens of bytes of row and index overhead: tens of times larger than compressed TSDB chunks", "B-tree random writes do not sustain millions of inserts/s", "Label-filtered scans are slow"], useWhen: "Small scale (a few thousand series), or when the metrics are business data you already store (TimescaleDB narrows the gap with hypertables and columnar compression)." },
          { name: "Wide-column / LSM store (Cassandra, HBase, Bigtable)", pros: ["Writes scale horizontally and are append-friendly", "Row key `(series id, hour)` with a wide row of samples works (OpenTSDB, KairosDB)"], cons: ["Generic compression is weak versus delta-of-delta and XOR", "Index of labels to series needs a separate system", "Compaction write amplification and operational weight"], useWhen: "You already run it and need scale-out writes without new components." },
          { name: "Purpose-built TSDB (Prometheus TSDB, Gorilla, VictoriaMetrics, M3DB, Mimir)", pros: ["Specialised chunk compression: about 1.4 B/sample", "Inverted index from labels to series built in", "Time-partitioned immutable blocks make retention and downsampling cheap"], cons: ["Operating a specialised system; limited support for ad hoc joins"], useWhen: "This system. The workload is append-only, time-ordered, and queried by label and time range." }
        ] },
        { t: "h", text: "Inside one TSDB shard" },
        { t: "steps", items: [
          { title: "Write-ahead log (WAL)", text: "Every incoming batch is appended to a WAL on local SSD first so a restart can rebuild the in-memory head. A few seconds of loss on crash is acceptable (we also have a replica), so the WAL is flushed periodically, not per write." },
          { title: "Head block (in memory)", text: "Each active series has an open chunk of about 120 samples, encoded as it arrives. The head also holds the inverted index for recent series. This is the 15 GB per shard." },
          { title: "Persisted blocks", text: "Every two hours the head is cut into an immutable **block**: chunk files, an index file, and a metadata file, all time-bounded. Blocks are later compacted into larger ones (2h to 6h to 24h) and uploaded to object storage." },
          { title: "Retention and downsampling", text: "Deleting data older than retention is deleting whole blocks. A compactor produces 5-minute and 1-hour rollups from raw blocks into separate tiers." }
        ] },
        { t: "h", text: "Compression: the Gorilla scheme" },
        { t: "p", text: "Facebook's Gorilla paper observed that metric data has two regularities, and exploited each." },
        { t: "list", ordered: false, items: [
          "**Timestamps: delta-of-delta.** Samples arrive every 10 s, so timestamps are `t, t+10, t+20...`: the first difference is 10 each time and the **difference of differences is 0**. Zero is stored as a single bit. In production the paper reports about 96% of timestamps compress to a single bit.",
          "**Values: XOR with the previous value.** Consecutive floats are usually close; the XOR of their 64-bit representations has many leading and trailing zero bits. Store only the meaningful middle bits, with a control bit saying 'same window as last time' to save more. Identical values (a flat gauge) cost one bit.",
          "Result: 16 bytes per sample become about 1.37 bytes on average in the paper, so our planning figure of 1.5 B is realistic. Counters that change irregularly compress worse than stable gauges."
        ] },
        { t: "code", lang: "text", code: `timestamps:  1760000010  1760000020  1760000030  1760000041  1760000050
delta:                10          10          11           9
delta-of-delta:        -         0 (1 bit)   +1 (small)   -2 (small)   -> a few bits each

values: 71.20  71.20  71.25  71.31
xor:    -      0 (1 bit)  meaningful bits only (few)   ...`, caption: "Why 16 bytes shrink to about 1.5." },
        { t: "h", text: "The label index" },
        { t: "p", text: "A query such as `http_requests_total{service=\"cart\",code=~\"5..\"}` must find matching series without scanning all 50 million. The index is an **inverted index** ([[search-engines]]): for each `label=value` pair, a sorted **postings list** of series ids. `service=\"cart\"` AND `code=\"500\"` is an intersection of two sorted lists, a merge join, fast even for millions of ids. Regex matchers expand to the set of matching label values first, then union their lists. Cardinality directly sizes this index: 50M series means 50M ids in many lists, which is why label explosions hurt memory and query time before they hurt disk." },
        { t: "viz", id: "bloom-filter", caption: "Some time-series engines, M3DB for one, keep a Bloom filter per file set to skip files that cannot contain a series: a cheap membership test before touching disk. Prometheus-style blocks instead rely on each block's time range and index." },
        { t: "h", text: "Partitioning" },
        { t: "p", text: "Primary partition: **hash of the series label set** (a stable series fingerprint). In our Kafka-fed design it picks the partition, and each partition is consumed by 2 ingesters in different AZs. Direct-write designs instead place series on an ingester ring with [[consistent-hashing]] and replication factor 3. Because a series always lands on the same shard, its samples stay contiguous and compress well. Secondary partition: **time**, in 2-hour blocks. A tenant's data is thus spread over all shards, so queries fan out; the alternative of sharding by tenant would create hot tenants and could not use all shards for one big tenant. Shard by tenant plus series hash with per-tenant shard-size limits (Mimir's shuffle sharding) isolates noisy tenants without losing parallelism." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "steps", title: "Evolving the design", items: [
          { title: "Version 0: one Prometheus", text: "A single server scrapes targets, stores to local disk, evaluates rules, and serves queries. It handles perhaps a few million series, but is one machine: no HA, no long retention, no global view." },
          { title: "Version 1: HA pairs and per-region scrapers", text: "Run two identical scrapers per cluster for redundancy (they hold the same data independently); dedupe on read by an HA label. Still local storage, so retention is limited by disk and the global view needs federation." },
          { title: "Version 2: separate ingestion from storage", text: "Collectors forward samples (remote write) into a durable **Kafka** buffer. Ingesters consume partitions and write the TSDB. Now a TSDB restart or spike does not drop data, and several consumers (TSDB, stream alerting, anomaly detection) can share the stream ([[cs-message-queue]])." },
          { title: "Version 3: object storage and a stateless query tier", text: "Ingesters ship blocks to S3-like storage; a **store gateway** serves historical blocks with index caching; a **querier** merges recent data from ingesters with history from the gateway; a **query frontend** splits and caches. Storage and compute scale independently (the Thanos, Mimir, Cortex family)." },
          { title: "Version 4: compactor, ruler, alert manager", text: "A compactor merges blocks and downsamples. A **ruler** evaluates alert and recording rules by querying the system itself. The **alert manager** deduplicates, groups, silences and routes notifications." }
        ] },
        { t: "diagram", dir: "LR", caption: "Full architecture of a Mimir/Thanos-style metrics platform.", nodes: [
          { id: "t", label: "Targets / exporters", kind: "client", sub: "/metrics endpoints" },
          { id: "col", label: "Collectors / agents", kind: "worker", sub: "scrape, relabel, batch" },
          { id: "dist", label: "Distributors", kind: "gateway", sub: "auth, limits, hash to shard" },
          { id: "k", label: "Kafka buffer", kind: "stream", sub: "partitioned by series" },
          { id: "ing", label: "Ingesters", kind: "db", sub: "WAL + head + 2h blocks" },
          { id: "os", label: "Object storage", kind: "storage", sub: "blocks, rollups" },
          { id: "cmp", label: "Compactor", kind: "worker", sub: "merge, downsample, retain" },
          { id: "q", label: "Query frontend + queriers", kind: "service", sub: "split, cache, merge" },
          { id: "rul", label: "Ruler", kind: "cron", sub: "alert + recording rules" },
          { id: "am", label: "Alert manager", kind: "service", sub: "dedup, group, route" },
          { id: "dash", label: "Dashboards / API users", kind: "user" },
          { id: "pg", label: "Pager / Slack / email", kind: "external" }
        ], edges: [
          { from: "t", to: "col", label: "scrape (pull)" },
          { from: "col", to: "dist", label: "remote write" },
          { from: "dist", to: "k", label: "by series hash" },
          { from: "k", to: "ing", label: "consume" },
          { from: "ing", to: "os", label: "upload blocks", dashed: true },
          { from: "cmp", to: "os", label: "compact, rollup", dashed: true, bidir: true },
          { from: "dash", to: "q", label: "PromQL" },
          { from: "q", to: "ing", label: "recent" },
          { from: "q", to: "os", label: "history" },
          { from: "rul", to: "q", label: "evaluate rules" },
          { from: "rul", to: "am", label: "firing alerts" },
          { from: "am", to: "pg", label: "notify" }
        ] },
        { t: "h", text: "Core flow 1: sample from target to queryable" },
        { t: "sequence", caption: "Write path with a Kafka buffer between collectors and the TSDB.", actors: [{ id: "tg", label: "Target" }, { id: "co", label: "Collector" }, { id: "di", label: "Distributor" }, { id: "kf", label: "Kafka" }, { id: "in", label: "Ingester" }], steps: [
          { from: "co", to: "tg", text: "GET /metrics every 10 s", note: "Collector discovers targets from service discovery (Kubernetes, Consul, cloud tags)" },
          { from: "tg", to: "co", text: "Text exposition, ~500 series", dashed: true },
          { from: "co", to: "co", text: "Attach timestamp, relabel, drop unwanted series, batch and snappy-compress", note: "A failed scrape records up=0, which is itself an alertable sample" },
          { from: "co", to: "di", text: "Remote write (batch of ~2,000 samples)" },
          { from: "di", to: "di", text: "Authenticate tenant, check series limit and rate, validate labels", note: "Over limit: 429 and drop; protects the cluster from cardinality bombs" },
          { from: "di", to: "kf", text: "Produce to partition = hash(series) mod N (acks=all)", note: "Collectors retry with backoff; Kafka absorbs ingester downtime" },
          { from: "in", to: "kf", text: "Consume partition, append to WAL", note: "Offset committed after WAL write (at-least-once; duplicates ignored by series/timestamp)" },
          { from: "in", to: "in", text: "Append to head chunk; samples queryable immediately" }
        ] },
        { t: "h", text: "Core flow 2: alert evaluation and notification" },
        { t: "sequence", caption: "From rule evaluation to a single page.", actors: [{ id: "r", label: "Ruler" }, { id: "q", label: "Querier" }, { id: "a", label: "Alert manager" }, { id: "p", label: "Pager" }], steps: [
          { from: "r", to: "q", text: "Evaluate expr for HighErrorRate (every 30 s)", note: "Instant query at 'now - small delay' so ingestion lag does not cause false data gaps" },
          { from: "q", to: "r", text: "Vector of series where condition holds", dashed: true },
          { from: "r", to: "r", text: "Track per-alert state: pending, then firing after 5 minutes of continuous truth" },
          { from: "r", to: "a", text: "POST alert (firing) every evaluation, with endsAt = now + 4x interval" },
          { from: "a", to: "a", text: "Dedup by label set, group by (alertname, team), wait group_wait 30 s, apply inhibit and silence rules" },
          { from: "a", to: "p", text: "One grouped notification to the on-call route" },
          { from: "a", to: "p", text: "Repeat every repeat_interval (4 h) while firing; send 'resolved' when alerts stop", dashed: true }
        ] },
        { t: "p", text: "**Narrative.** Collectors do the pulling inside each failure domain, so a regional network issue only blinds that region, not the platform. Distributors are stateless and horizontally scalable; they are the enforcement point for tenant limits. Kafka decouples collection from storage: this is the same decoupling argument as in [[message-queues]], here applied so that an ingester restart (which replays its WAL and consumes from the committed offset) never makes collectors lose samples. Queries merge two sources: recent data from ingesters and everything older from object storage via the store gateway, deduplicating overlapping samples from the replicas." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: collection (pull vs push) and ingestion",
      blocks: [
        { t: "p", text: "The first architectural fork is who initiates the transfer. It looks like a detail, and it determines your failure detection, security model and scalability." },
        { t: "compare", title: "Pull (Prometheus) vs push (StatsD, Datadog agent, OpenTelemetry)", items: [
          { name: "Pull: collector scrapes targets", pros: ["Scrape failure is detected by the collector, so `up == 0` is a free health signal for every target", "The collector controls the rate: a misbehaving target cannot flood us", "Targets are stateless HTTP endpoints; easy to test by curl", "Central control of scrape interval and relabeling"], cons: ["Needs service discovery and network reachability to every target (firewalls, NAT, multi-cloud)", "Short-lived jobs (batch, Lambda) may die before the next scrape", "Collector is a scaling point: 100,000 targets at 10 s is 10,000 scrapes/s, so shard collectors by target hash"], useWhen: "Internal fleets with discovery, where health signal matters (default for infrastructure metrics)." },
          { name: "Push: targets send to an endpoint", pros: ["Works for short-lived jobs, edge devices and customers' networks behind NAT", "No discovery needed; firewall-friendly (outbound only)", "Targets control cadence; can send event-time precision"], cons: ["A silent target is indistinguishable from a healthy one without separate heartbeats", "Needs authentication and rate limiting at the front door; a runaway client can DoS ingestion", "Backpressure is harder: clients must buffer and retry sanely"], useWhen: "Serverless, batch, mobile, SaaS agents across untrusted networks." }
        ] },
        { t: "p", text: "**Decision: hybrid.** Agents on every host pull from local exporters on `localhost` (cheap, reliable, discovery is trivial), then **push** batches upstream to regional collectors. Short-lived jobs push to a gateway that holds the last value for scrapers (the Prometheus Pushgateway pattern). It never expires pushed series on its own, so they must be deleted explicitly, and it loses per-instance health; use it sparingly." },
        { t: "h", text: "Why a Kafka buffer between collectors and TSDB" },
        { t: "list", ordered: false, items: [
          "**Burst absorption.** After a 10-minute ingester outage, the backlog is 10 minutes of 5M samples/s, 3 billion samples. Replaying that from Kafka is a catch-up job; without the buffer it is permanent data loss or a thundering herd of collector retries.",
          "**Multiple consumers.** The TSDB, a streaming alert evaluator for sub-5-second paging ([[stream-processing]]), an anomaly detector and a cold archive all read the same stream.",
          "**Rebalancing and upgrades** without dropping data: restart an ingester, it resumes from its offset after rebuilding from WAL.",
          "**Cost**: another system to run, plus 1-2 seconds of latency. Prometheus-style single-binary setups skip it; at 5M samples/s it pays for itself. Some architectures (Mimir's classic mode; Mimir 3.0 added a Kafka-based mode and now prefers it) instead make the distributor write directly to ingesters with replication factor 3 and a quorum of 2, which removes Kafka's latency and dependency but makes ingester outages visible to writers. Name this as an acceptable alternative."
        ] },
        { t: "h", text: "Partitioning ingestion: by series, not by target" },
        { t: "p", text: "Partition key = hash(series fingerprint). This puts every sample of a series on one partition and so one ingester, which is mandatory for chunk compression and for per-series ordering. Partitioning by target would break on a very large target: an exporter with, say, 400,000 series (kube-state-metrics in a big cluster) would put all of them on one hot shard. The cost is that a single scrape's 500 samples are scattered across many partitions, so distributors split batches by shard: fan-out of 1 to about 10 per scrape, cheap compared to a hot shard." },
        { t: "h", text: "Out-of-order, duplicates and clock skew" },
        { t: "list", ordered: false, items: [
          "**Duplicates** (collector retried a batch, or two HA scrapers both wrote): ingesters drop a sample whose `(series, timestamp)` already exists with the same value. Two HA scrapers have slightly different timestamps, so we dedupe at query time using a replica label, or elect one active replica per cluster in the distributor (Cortex 'HA tracker').",
          "**Out-of-order**: Gorilla-style compression needs monotonic timestamps within a chunk. Historically ingesters rejected out-of-order samples; modern designs accept a small out-of-order window (a few minutes) by buffering in a separate head. State your choice and the cost: windowed OOO support needs extra memory.",
          "**Timestamps**: the collector stamps at scrape time (one trusted clock per collector) rather than trusting target clocks ([[time-and-clocks]]). Pushed samples with timestamps far in the future or past are rejected."
        ] },
        { t: "h", text: "Staleness" },
        { t: "p", text: "When a series disappears (pod killed), a naive query would keep returning its last value for the default lookback (5 minutes). Collectors write an explicit **staleness marker** when a series vanishes from a scrape, so queries and alerts stop treating it as alive. This is also why you want alerts such as `absent(up{job=\"api\"})` ('this metric no longer exists'): missing data is a failure mode, not just emptiness." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: storage tiers, downsampling and the query engine",
      blocks: [
        { t: "h", text: "Retention tiers" },
        { t: "table", head: ["Tier", "Resolution", "Retention", "Where", "Size (from estimate)"], rows: [
          ["Hot", "10 s raw", "6 hours", "Ingester memory and local SSD", "~15 GB RAM x 10 shards, 2x replicated"],
          ["Warm", "10 s raw", "15 days", "Blocks on object storage with local index cache", "9.7 TB (19.4 TB until the compactor removes replica duplicates)"],
          ["Cool", "5 min rollups", "1 year", "Object storage", "~42 TB"],
          ["Cold", "1 hour rollups", "2 years", "Object storage (cheaper class)", "~7 TB"]
        ], caption: "Each tier trades resolution for retention, and each rollup tier is roughly 6-12x smaller per unit of time than the one above it." },
        { t: "p", text: "**Downsampling math.** Going from 10 s to 5 minutes combines 30 raw samples into 1 point, a 30x reduction in point count; because each point carries four aggregates (min, max, sum, count), which we assume compress to about 8 bytes together, the net saving is about 5.6x per series per day versus raw (288 points x 8 B = 2.3 KB versus 8,640 samples x 1.5 B = 13 KB). One year of the 5-minute tier (42 TB) therefore costs about what 65 days of raw would. A **counter** downsamples by keeping the last value and the reset count (so `rate` still works); a **gauge** by min, max, sum and count (so avg = sum/count is exact); a **histogram** by summing bucket counters." },
        { t: "p", text: "The query layer selects the tier automatically from the range and step: a 30-day graph at 1-hour step reads the 1-hour tier; a 1-hour graph at 10 s step reads raw. A range function such as `rate` needs at least two points in its window, so windows must widen with coarser tiers. Averaging is only valid when you downsample sum and count separately; averaging averages is the classic mistake, and percentiles cannot be recovered from rolled-up percentiles, which is why we store histogram buckets, not per-instance p99s." },
        { t: "h", text: "The query path" },
        { t: "compare", title: "Executing `sum by (service)(rate(http_requests_total{code=~\"5..\"}[5m]))` over 7 days", items: [
          { name: "Single engine, scan everything", pros: ["Simple"], cons: ["One slow query reads billions of samples, serially; one tenant can hog it", "No caching of repeated panels"], useWhen: "Small deployments." },
          { name: "Frontend splits by time, caches results, queriers run in parallel", pros: ["A 7-day query is split into 7 one-day sub-queries run in parallel on different queriers", "Results for completed days are immutable, so they cache forever; a dashboard refresh recomputes only the last partial interval", "Per-tenant queues give fair scheduling and a protection against heavy queries"], cons: ["More moving parts; cache invalidation for late or out-of-order data (store only data older than the OOO window)"], useWhen: "Production multi-tenant. This is our choice." }
        ] },
        { t: "list", ordered: true, items: [
          "**Frontend**: split a long range into day-sized sub-queries aligned to the step, look each up in the results cache (a [[cache-strategies]] read-through cache keyed by query, tenant and time slice), schedule misses fairly per tenant.",
          "**Querier**: use the label index to find matching series ids (postings intersection), then ask ingesters for recent chunks and the store gateway for block chunks, de-duplicate samples from replicas, and evaluate the expression.",
          "**Store gateway**: keeps block indexes (and Bloom filters) in memory or on local SSD, fetches only the needed byte ranges of chunk files from object storage, and shards blocks across instances with a hash ring.",
          "**Merge**: apply rate, aggregate across series, return the matrix. Results are bounded by series and sample limits."
        ] },
        { t: "h", text: "Cardinality: the thing that actually kills metrics systems" },
        { t: "p", text: "A metric's series count is the product of the distinct values of its labels. `http_requests_total` with service (200) x endpoint (50) x method (5) x code (10) = 500,000 series, already substantial. Add `user_id` (1M values) and it becomes 5e11 combinations, bounded in practice by what actually occurs, but enough to exhaust memory in minutes. Defences:" },
        { t: "list", ordered: false, items: [
          "**Policy**: labels are for bounded dimensions (service, region, status class). Unbounded values (user id, request id, URL with parameters) belong in logs and traces or exemplars.",
          "**Enforcement at the distributor**: per-tenant limits on active series (reject new series beyond the cap, but keep updating existing ones), max label count, max label value length.",
          "**Visibility**: a per-metric cardinality report ('top 20 metrics by series count') and a usage dashboard shown to the owning team; most explosions are caused by one deploy.",
          "**Relabeling at the collector** to drop or hash-bucket offending labels before they cost anything.",
          "**Approximate counting** of active series per tenant with [[probabilistic-structures]] (HyperLogLog) when exact counting is too expensive on the write path."
        ] },
        { t: "callout", kind: "interview", title: "Interviewer favourite", text: "'A new deployment added a pod_uid label and the cluster is out of memory. What do you do?' Strong answer: cap per-tenant active series so only that tenant suffers, identify the metric from the cardinality report, relabel-drop the label at the collector via a config push, and add a pre-merge lint for new label names. Mention that series churn (short-lived pods creating new series constantly) hurts the index even if the live series count is low." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: alert evaluation, deduplication and routing",
      blocks: [
        { t: "p", text: "Dashboards are looked at occasionally; alerts must work when nobody is looking. The alerting path has stricter availability than the rest of the system." },
        { t: "h", text: "Evaluation" },
        { t: "p", text: "A **ruler** loads rule groups and runs each group's rules in order every `interval` by issuing an instant query to the query tier (or, for the lowest latency, evaluating against local ingester data). The result is a set of series satisfying the expression; each becomes an alert instance identified by its label set, with a state machine: **inactive, pending** (true, but not yet for the `for` duration), **firing**, and **resolved**. **Recording rules** precompute expensive expressions (`job:http_errors:rate5m`) into new series, so dashboards and alerts read cheap pre-aggregated data." },
        { t: "p", text: "Rule evaluation scales with the number of rules (20,000 rules at a 30 s interval is about 667 queries/s), so rulers are sharded: each rule group is assigned to one ruler by hash, with a ring and replication for failover. Two rulers evaluating the same group (HA) is acceptable because the alert manager deduplicates, which is the key simplification: **evaluators are replicated and idempotent; dedup is centralised downstream.**" },
        { t: "compare", title: "Where to evaluate rules", items: [
          { name: "Query the global store (ruler pulls)", pros: ["One engine and consistent semantics", "Rules can span tenants and regions"], cons: ["Rule latency is query latency plus ingestion delay", "Heavy rules compete with dashboards unless isolated"], useWhen: "Default. Pair with recording rules and a dedicated query path for the ruler." },
          { name: "Streaming evaluation on Kafka (Flink-style windows)", pros: ["Detects within seconds; scales independently"], cons: ["A second implementation of the query language; semantics diverge from dashboards"], useWhen: "A handful of critical SLO alerts needing sub-10-second detection." },
          { name: "Evaluate at the edge (each Prometheus per cluster)", pros: ["Alerts keep working when the central platform is down: the blast radius is small"], cons: ["Rules need to be distributed; no cross-cluster expressions"], useWhen: "Always keep a minimal local rule set for the most critical alerts." }
        ] },
        { t: "h", text: "The alert manager: dedup, group, route" },
        { t: "steps", items: [
          { title: "Deduplicate", text: "Every ruler sends each alert to every alert manager instance. Alerts with identical label sets are one alert regardless of how many rulers sent it. State is replicated among alert manager instances by gossip ([[gossip-protocol]]): each notification is recorded as sent in the cluster so two instances do not normally both page the same person. Gossip gives AP behaviour: if instances are partitioned, they fail open and you may get duplicate pages instead of missing one. That is the right bias for alerting." },
          { title: "Group", text: "A node failure produces 400 alerts (every service on that host). Grouping by `(cluster, alertname)` sends one notification listing 400 instances, after `group_wait` (30 s) to collect them. Without grouping, the pager melts and the human stops trusting it." },
          { title: "Inhibit", text: "If `DatacenterDown` is firing, suppress `ServiceHighLatency` alerts with the same datacenter label: the cause is known, the symptoms are noise." },
          { title: "Silence", text: "Humans mute matching alerts for a time window during maintenance; silences are stored and replicated with expiry." },
          { title: "Route", text: "A routing tree matches labels (`team=payments, severity=page`) to receivers (PagerDuty, Slack, email, webhook) with per-route timing. Unmatched alerts go to a default receiver; a default is mandatory so nothing is silently dropped." },
          { title: "Repeat and resolve", text: "While still firing, re-notify every `repeat_interval`. When an alert stops arriving or `endsAt` passes, send a resolved notification." }
        ] },
        { t: "h", text: "Who watches the watchers" },
        { t: "list", ordered: false, items: [
          "**Dead man's switch**: a rule `vector(1)` that always fires, sent to an *external* service (a hosted pager or a second cluster). If the external service stops receiving the heartbeat, it pages. This detects 'our entire monitoring pipeline is down', which cannot alert about itself.",
          "**Cross-monitoring**: each region's platform is scraped by the other region's, and by a small independent monitoring stack (different code path, different cloud account) for the platform's own SLIs.",
          "**Meta-alerts**: ingestion lag, rule evaluation failures and missed evaluations, alert manager notification failure rate, scrape success ratio. Rule evaluation failure must page; a rule that errors out is an alert that cannot fire.",
          "**Alert on symptoms, not causes**: page on SLO burn rate ([[slo-sla-sli]]): 'error budget burning 14.4x too fast over 1 hour, or 6x over 6 hours' beats 'CPU above 80%'. Multi-window burn-rate alerts give fast detection of big problems and slow detection of slow leaks with few false pages."
        ] }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["What breaks", "When", "Mitigation"], rows: [
          ["Ingester memory (active series)", "Series count growth, cardinality explosions, high churn from short-lived pods", "Per-tenant series limits, shard count scaled with series (5M each), series churn dashboards, relabel drops, shuffle sharding to confine tenants"],
          ["Distributor CPU decoding and hashing", "Samples/s growth", "Stateless horizontal scaling behind an L4 balancer; batch size 1,000-5,000 samples; ship protobuf with interned labels"],
          ["Hot ingest shard", "One giant exporter (kube-state-metrics) with hundreds of thousands of series, or skewed hash", "Series-level hash (not target), tenant shard-size limits, split big exporters across collectors"],
          ["Slow dashboards", "Wide queries, many series, long ranges", "Recording rules, query splitting and result caching, downsampled tiers, limits per query, dashboard-level query budget"],
          ["Compactor lag", "Many small blocks from many ingesters", "Shard compaction by tenant and time, vertical compaction, run on spot instances"],
          ["Object storage request cost and latency", "Store gateway fetching small ranges", "Index and chunk caching (memcached), prefetch, larger block compaction"],
          ["Alert manager and rule evaluator scale", "20,000 rules at a 30 s interval", "Shard rule groups, dedicated query path, recording rules, per-rule timeouts"],
          ["AZ loss", "Zonal outage", "Ingester replicas in different zones, with Kafka acks=all across zones (direct-write designs use RF 3 with write quorum 2); collectors fail over to other regions' endpoints; alert path has a per-region fallback"],
          ["Collector scrape load", "100,000 targets x 10 s", "Shard collectors by target hash with consistent hashing; a local agent per host for huge fleets; relax to 30-60 s for low-value targets"]
        ] },
        { t: "h", text: "10x and 100x" },
        { t: "p", text: "**10x (500M series):** cost dominates before correctness. Storage per tenant per metric must be budgeted: cardinality quotas, aggregation at ingest (drop instance label for metrics nobody slices per instance, saving 100x series), cheaper resolution defaults (30-60 s), and sparse histograms (native histograms) to cut bucket series. Move the head to bigger boxes and the index to disk-based structures. **100x:** a single global cluster is no longer sensible. Google's Monarch is the reference: **regional zones keep data local** (collection and the TSDB per zone), a **global query layer** fans queries to zones, and a **global config plane** distributes rules. Data stays where produced, queries cross zones, and a global outage cannot take out local alerting." },
        { t: "h", text: "Failure handling" },
        { t: "list", ordered: false, items: [
          "**Ingester dies**: replicas hold the same series (RF 2-3); Kafka retains the stream; the replacement replays its WAL then resumes from Kafka. If the local disk is lost, committed offsets are not enough: it must rewind Kafka to the last block uploaded to object storage, so Kafka retention has to cover more than one block period. Queries merge replicas, so no gap.",
          "**Kafka cluster down**: collectors buffer in memory and on local disk (bounded, tens of minutes), then drop oldest first and increment a 'dropped samples' counter, itself reported by an out-of-band path.",
          "**Object storage slow or down**: recent data (the last few hours) is still served from ingesters' memory and local blocks; older queries degrade or fail but alerts keep working because they read recent data.",
          "**Overload**: shed by tenant (429 for the noisy tenant), never globally; prioritise the alert read path over dashboards (separate queues, separate query-frontend instances).",
          "**Backfill and replays** write into the OOO window or into dedicated historic blocks produced offline, not into the live head."
        ] }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why not"], rows: [
          ["Collection", "Pull from local exporters, push upstream", "Pure push (StatsD, OTLP) or pure pull", "Pure pull cannot reach NAT'ed or ephemeral sources; pure push loses the free `up` health signal"],
          ["Ingestion buffer", "Kafka between distributor and ingester", "Direct write with quorum to ingesters (Cortex classic)", "Direct is simpler and lower latency, but ingester outages and rollouts surface directly to writers; Kafka makes them transparent at the cost of an extra system"],
          ["Storage", "Purpose-built TSDB with object-storage blocks", "Cassandra/Bigtable rows, ClickHouse, or TimescaleDB", "Generic stores usually compress float time series less well and lack native label indexing; ClickHouse is a legitimate choice for high-cardinality event-like metrics and ad hoc SQL"],
          ["Resolution tiers", "Raw 15 d, 5 m for 1 y, 1 h for 2 y", "Keep raw forever", "About 5.6x more storage per year (237 TB versus 42 TB) and slower long-range queries, for data nobody needs at 10 s granularity"],
          ["Long-term architecture", "Sharded and replicated with object storage (Thanos, Mimir)", "Federation of independent Prometheus servers", "Federation gives no global dedup and is brittle at large scale, but is much simpler and fine for modest setups"],
          ["Alert evaluation", "Ruler over the query tier plus edge fallback", "Streaming evaluation for everything", "Semantics diverge from dashboards; reserve streaming for a few SLO alerts"],
          ["Alert dedup", "Gossip-replicated alert manager (AP)", "Consensus-backed notification state (CP)", "Duplicate page beats missed page; CP adds unavailability on partition"],
          ["Histograms", "Bucket histograms (aggregatable)", "Client-side summaries (precomputed quantiles)", "Summaries cannot be averaged or merged across instances"]
        ] },
        { t: "p", text: "**Buy versus build.** Datadog, New Relic, Grafana Cloud and managed Prometheus services remove the whole problem at a per-series and per-host price; at small scale buying is correct. The decision flips when the bill is dominated by custom metrics cardinality, when data residency forbids SaaS, or when metrics are an input to production control loops (autoscaling) that must live inside your blast radius. In an interview, say you would start with managed Prometheus-compatible storage and build the described platform only if scale or cost forces it." },
        { t: "p", text: "**Time-series database choices** are covered in [[time-series-dbs]]: InfluxDB (own engine, push model), VictoriaMetrics (very efficient single binary and cluster), M3DB (Uber), TimescaleDB (Postgres extension), and ClickHouse (columnar SQL). The shape of the design above is unchanged by the choice; the exercise is understanding why each exists." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions interviewers ask",
      blocks: [
        { t: "h", text: "1. How do you compute a p99 latency across 500 instances?" },
        { t: "p", text: "Not by averaging per-instance p99s, which is mathematically meaningless. Each instance exports a **histogram** (cumulative bucket counters). Sum the buckets across instances by `le`, take the `rate` over the window, and interpolate the 0.99 quantile within the bucket where cumulative count crosses 99%. Accuracy is limited by bucket boundaries (a p99 between 0.5 s and 1 s buckets is estimated linearly), so choose boundaries around your SLO. Alternatives are mergeable sketches such as DDSketch (which guarantees bounded relative error) or t-digest, at the cost of a non-standard format." },
        { t: "h", text: "2. Why does rate() on a counter handle restarts?" },
        { t: "p", text: "Counters only increase. If a sample is lower than the previous one, the process restarted and the counter reset to zero; `rate` treats the drop as a reset and adds the post-reset value. This is why we store counters as cumulative values and not as per-interval deltas computed at the agent, which would lose data if a push was missed (a delta is lost forever, a cumulative value self-heals at the next sample)." },
        { t: "h", text: "3. How do you avoid alert fatigue?" },
        { t: "p", text: "Page only on user-visible symptoms and SLO burn rates; use `for` durations so transient spikes do not page; group and inhibit; every page must be actionable with a runbook link; track alert precision (pages that led to action) per rule and delete or demote the rest; tier severities (page now, ticket tomorrow, dashboard only). Review the top noisy alerts weekly." },
        { t: "h", text: "4. A single query over 30 days is timing out. What do you do?" },
        { t: "p", text: "Check what it scans (series count and samples). Run it against the downsampled tier by raising the step; add a recording rule for the inner aggregation so the query reads one precomputed series instead of 10,000; split by time and parallelise; cache completed day slices; add a limit that rejects the unbounded regex matcher that caused it." },
        { t: "h", text: "5. How would you support multi-tenancy and prevent noisy neighbours?" },
        { t: "p", text: "Tenant id on every request; per-tenant limits for ingestion rate, active series, label sizes, query concurrency, samples scanned; shuffle sharding to give each tenant a subset of ingesters and queriers so a tenant's bad behaviour affects only its subset; per-tenant fair queues in the query frontend; per-tenant usage dashboards. See [[multi-tenancy]]." },
        { t: "h", text: "6. Can you alert on 'no data'?" },
        { t: "p", text: "Yes, and you must. Use `absent()` or a scrape-success rule (`up == 0 for 5m`), and an end-to-end synthetic canary metric written by the platform itself every 10 s whose absence at the query side pages ('write-to-read delay exceeds 60 s'). Absent data is silent by default, so every service should have an explicit staleness alert." },
        { t: "h", text: "7. How do you make the query tier highly available while deduplicating HA replicas?" },
        { t: "p", text: "Run N stateless queriers behind a balancer. Each pulls from every replica of the ingesters and store gateways and merges, dropping duplicate `(series, timestamp)` pairs; for HA scrapers with slightly different timestamps, use a replica label and pick one replica's series per time window. The cost of HA is read amplification (each query touches several replicas). Our Kafka-fed design needs one healthy replica of each shard; quorum-write designs with RF 3 need responses from 2 of 3, not all." },
        { t: "h", text: "8. Why use a TSDB's own block format instead of Parquet in object storage?" },
        { t: "p", text: "You can: there are experiments that convert TSDB blocks to Parquet and serve PromQL from them (for example the Thanos parquet gateway proof of concept). The trade-off is that purpose-built blocks provide per-series chunk compression and an inverted label index tailored to label-matching queries, giving faster point lookups for dashboards, while Parquet gives ecosystem integration and ad hoc SQL ([[olap-data-warehouse]]). Often both: blocks for operational queries, Parquet export for analytics." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "compare", title: "Adequate versus strong", items: [
          { name: "Adequate answer", pros: ["Agents send metrics to a collector, store in a time-series DB, dashboard on top, alerts when a threshold is crossed", "Knows Prometheus pulls, StatsD pushes", "Mentions downsampling and retention"], cons: ["Puts metrics in 'a database' without saying why generic ones fail", "Never mentions cardinality", "Alerting is a threshold check with no dedup, grouping or HA", "No numbers on series count, memory or storage per tier"], useWhen: "A pass; interviewers will probe the gaps." },
          { name: "Strong answer", pros: ["Sizes by active series and samples/s: 50M series, 5M samples/s, about 650 GB/day compressed", "Explains Gorilla delta-of-delta and XOR and gives the 16 B to about 1.5 B result", "Uses an inverted label index and explains cardinality as the main failure mode, with enforcement", "Chooses pull or push with justification and handles short-lived jobs", "Separates ingestion (Kafka, ingesters), storage (blocks in object storage), query (frontend, queriers, caches), and rules and alerts", "Designs alert dedup with replicated rulers and a gossip alert manager, grouping, inhibition, and a dead man's switch", "Explains downsampling correctness (sum and count, histograms) and why you cannot average percentiles"], cons: [], useWhen: "The profile of a strong infrastructure SDE-2." }
        ] },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "Storing each sample as a row in MySQL at 5M samples/s.",
          "Averaging percentiles or averaging pre-averaged data.",
          "Allowing arbitrary labels with no cardinality control.",
          "Alerts that depend on the same pipeline they monitor, with no out-of-band check.",
          "Single alert manager instance, or one that both pages twice and loses pages in partitions.",
          "Ignoring that missing data is a failure mode."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second pitch", text: "'Agents pull from local exporters and push to regional collectors, which write through stateless distributors, enforcing tenant series limits, into a Kafka buffer partitioned by series hash. Ingesters keep a WAL plus in-memory head and cut two-hour blocks with Gorilla compression, about 1.5 bytes per sample, to object storage; 50M series at 10 s is 5M samples/s, 650 GB/day, 10 shards at 15 GB RAM. A compactor downsamples to 5 minutes and 1 hour. Queries go through a frontend that splits and caches, then queriers that merge ingesters and a store gateway. A sharded ruler evaluates rules and sends to a gossiped alert manager that dedups, groups and routes, with a dead man's switch watching the whole thing. The main way it fails is label cardinality, so we cap series per tenant at the door.'" }
      ]
    }
  ],
  takeaways: [
    "Size a metrics system by active series (memory, index, shards) and samples per second (CPU, network), not by host count: 100,000 targets x 500 series at 10 s is 50M series and 5M samples/s.",
    "A purpose-built TSDB wins on compression: delta-of-delta timestamps and XOR floats turn 16 bytes per sample into about 1.5, which makes a 15-day raw tier only about 10 TB.",
    "Label cardinality multiplies; one unbounded label (user id) can multiply series 1,000,000x. Enforce per-tenant series limits at ingestion and keep unbounded values out of labels.",
    "Pull gives a free health signal (`up`) and rate control; push reaches ephemeral and NAT'ed sources. Use both, and insert a Kafka buffer so ingester outages do not lose data.",
    "Downsample with sum, count, min and max (and histogram buckets); never average percentiles or average averages.",
    "Alerting is a separate, higher-availability path: replicated idempotent evaluators, a gossip alert manager that dedups, groups, inhibits and routes, favouring a duplicate page over a missed one.",
    "Monitoring must monitor itself: dead man's switch to an external system, alerts on rule-evaluation failures and ingestion lag, and alerts on absent data.",
    "Beyond one cluster, keep data regional and fan queries out globally (Monarch-style) so a central failure cannot blind local alerting."
  ],
  interviewQuestions: [
    { q: "Why can't you store 5 million samples per second in PostgreSQL, and what do purpose-built TSDBs do differently?", level: "SDE-2", hint: "Per-row overhead, random B-tree writes, compression.", answer: ["A row per sample costs tens of bytes of overhead and B-tree index maintenance; random inserts at millions per second do not sustain.", "A TSDB appends to a WAL and in-memory chunks, flushes immutable time-bounded blocks, and compresses with delta-of-delta timestamps and XOR floats (about 1.4 B per sample).", "It also keeps an inverted index from labels to series so label-filtered queries do not scan everything."] },
    { q: "A team adds a `request_id` label to a metric. What happens and how does your design protect the system?", level: "SDE-2", hint: "Series count multiplies per distinct value.", answer: ["Every distinct request id creates a new series, exploding memory, index size and compaction cost, and the label values never repeat so series churn is maximal.", "The distributor enforces per-tenant active series caps and label limits, returning 429 for new series while existing ones keep working; shuffle sharding confines the damage.", "Detect via per-metric cardinality reports, drop the label with collector relabeling, and move request-level detail to logs or traces."] },
    { q: "Design the alert pipeline so a single failing service pages once in normal operation, without risking a lost page.", level: "SDE-2", hint: "Idempotent evaluators plus dedup downstream, AP alert manager.", answer: ["Replicated rulers evaluate and send firing alerts with identical label sets every interval; the alert manager dedups by labels and groups by alertname and team.", "Alert managers form a gossip cluster that shares notification state; under partition they may duplicate a page but will not miss one.", "A dead man's switch to an external pager detects a total pipeline failure."] },
    { q: "Dashboards for the last year are slow and expensive. How do you fix it?", level: "SDE-2", hint: "Tiers and recording rules.", answer: ["Serve long ranges from 5-minute and 1-hour rollups chosen automatically by step (beyond 15 days there is no raw data).", "Downsample counters with last value and reset count, gauges with min, max, sum, count, and histograms with summed buckets so results stay correct.", "Add recording rules for expensive aggregations and cache completed-day query slices in the query frontend."] }
  ],
  quiz: [
    { q: "A service exports a p99 latency gauge from each of 300 instances. A dashboard averages them to show overall p99. What is wrong?", options: ["Percentiles cannot be averaged; export histogram buckets and compute the quantile after summing buckets", "Nothing; the mean of p99s is the overall p99", "It should use the max of the p99s instead, which is always exact", "It should be a counter, not a gauge"], answer: 0, explain: "A quantile is not linear; the average of per-instance p99s has no defined relationship to the fleet-wide p99, and instances with little traffic get equal weight. Summing bucket counters across instances and then interpolating gives a valid aggregate. The max of p99s overstates and is also not the fleet p99." },
    { q: "Which change adds the most risk to ingester memory?", options: ["Doubling the number of dashboards", "Increasing the scrape interval from 10 s to 5 s", "Adding a `customer_id` label with 200,000 values to a request-count metric that has 500 series", "Extending raw retention from 15 to 30 days"], answer: 2, explain: "Memory in the head scales with active series; the label multiplies 500 series by up to 200,000 values. Halving the interval doubles samples/s (CPU and storage) but not series. Dashboards affect the query tier, and longer retention affects object storage, not the in-memory head." },
    { q: "Why does the design store counters as cumulative values rather than per-interval deltas computed by the agent?", options: ["Cumulative values compress worse but are easier to read", "A lost delta is gone forever, while a cumulative value self-corrects at the next sample and rate() handles resets", "Deltas cannot be stored as floats", "Cumulative values make histograms unnecessary"], answer: 1, explain: "If a push or scrape fails, a delta-based pipeline permanently loses that interval's count. With cumulative counters the next sample carries the full total, so a gap only reduces resolution, and rate() detects a decrease as a counter reset. Compression is not the reason." },
    { q: "Two alert manager instances lose connectivity to each other during an outage. Both keep receiving the firing alert. What is the intended behaviour?", options: ["Both stop sending notifications until the partition heals", "Only the instance with the lowest id notifies, guaranteed by consensus", "Both send notifications, so the on-call may get a duplicate page but no alert is missed", "Both drop the alert after the group wait"], answer: 2, explain: "The alert manager chooses availability: gossip-shared notification state is best effort, so under a partition each side notifies independently. Duplicate pages are annoying; a missed page during an outage is far worse. A consensus design would risk stopping notifications precisely when the system is degraded." },
    { q: "A query for the last 90 days with a 1-hour step is slow because it reads raw 10 s data. What is the best structural fix?", options: ["Add more RAM to ingesters", "Increase the scrape interval to 60 s globally", "Switch the TSDB to a relational database", "Select a rollup tier (here 1-hour) automatically from the range and step, and cache completed day slices"], answer: 3, explain: "A 90-day range at 1-hour step needs only 2,160 points per series, which the 1-hour tier holds exactly, instead of 777,600 raw samples (90 x 8,640). Ingester RAM does not help historical block reads, and a global scrape interval change throws away resolution for everything." },
    { q: "Your whole monitoring cluster loses power. Which mechanism tells you?", options: ["An alert rule `up == 0` on the cluster", "A dead man's switch heartbeat sent to an external system that pages when it stops", "The alert manager's resolved notification", "A dashboard turning red"], answer: 1, explain: "A system cannot alert about its own total failure: the rule evaluator and alert manager are down too. An always-firing heartbeat received by an independent external service converts silence into a page. Dashboards and rules both depend on the failed cluster." }
  ],
  flashcards: [
    { front: "Series vs sample", back: "A series is a unique label set (metric name plus labels); a sample is one (timestamp, value) point of a series. Memory scales with series, write rate with samples/s." },
    { front: "Gorilla compression", back: "Timestamps: delta-of-delta (a regular interval costs about 1 bit). Values: XOR with previous float, store only the meaningful bits. About 1.37 bytes per sample versus 16." },
    { front: "Label cardinality", back: "The number of distinct series produced by label value combinations. Unbounded labels (user id, request id) cause memory and index blow-ups; enforce per-tenant limits." },
    { front: "Pull vs push metrics", back: "Pull: collector scrapes, free up/down signal, rate control, needs discovery. Push: works for ephemeral and NAT'ed sources, needs auth and rate limiting, silence is ambiguous." },
    { front: "Why a Kafka buffer before the TSDB?", back: "Absorbs bursts and ingester outages, lets several consumers (TSDB, streaming alerts, archive) read the same samples, and allows replay after failures." },
    { front: "Inverted index in a TSDB", back: "Maps each label=value to a sorted list of series ids; label matchers become intersections and unions of postings lists." },
    { front: "Downsampling rule for gauges", back: "Keep min, max, sum and count per window so averages stay exact; never average averages. Counters keep last value and reset info; histograms sum buckets." },
    { front: "Alert manager responsibilities", back: "Dedup identical alerts from replicated rulers, group related alerts, inhibit symptoms when a cause fires, honour silences, route to receivers, repeat and resolve." },
    { front: "Dead man's switch", back: "An always-firing heartbeat alert sent to an external system that pages when the heartbeat stops, detecting total failure of the monitoring pipeline." },
    { front: "Recording rule", back: "A rule that precomputes an expensive query into a new series so dashboards and alerts read cheap pre-aggregated data." },
    { front: "Histogram vs summary", back: "Histograms export bucket counters that can be summed across instances to compute fleet quantiles; summaries export client-side quantiles that cannot be aggregated." }
  ],
  resources: [
    { title: "Prometheus: Overview and Storage", url: "https://prometheus.io/docs/prometheus/latest/storage/", type: "docs", author: "Prometheus authors", why: "The reference for WAL, head block, 2-hour blocks, retention and compaction in a real TSDB.", free: true },
    { title: "Gorilla: A Fast, Scalable, In-Memory Time Series Database", url: "https://www.vldb.org/pvldb/vol8/p1816-teller.pdf", type: "paper", author: "Pelkonen et al., Facebook (VLDB 2015)", why: "Source of delta-of-delta timestamp and XOR value compression and the 1.37 bytes per sample figure.", free: true },
    { title: "Monitoring Distributed Systems (SRE Book)", url: "https://sre.google/sre-book/monitoring-distributed-systems/", type: "book", author: "Google SRE Book", why: "Symptoms versus causes, the four golden signals, and what makes a page worth waking someone for.", free: true },
    { title: "Prometheus Alertmanager", url: "https://prometheus.io/docs/alerting/latest/alertmanager/", type: "docs", author: "Prometheus authors", why: "Grouping, inhibition, silencing, routing and the HA gossip cluster described in detail.", free: true },
    { title: "Thanos design", url: "https://thanos.io/tip/thanos/design.md/", type: "docs", author: "Thanos project", why: "A concrete long-term storage design: sidecar upload to object storage, store gateway, querier, compactor and downsampling.", free: true }
  ],
  viz: ["estimation-calculator", "bloom-filter"],
  checked: '2026-12-13',
  sources: [
    { title: "Gorilla: A Fast, Scalable, In-Memory Time Series Database", url: "https://www.vldb.org/pvldb/vol8/p1816-teller.pdf", supports: "Delta-of-delta and XOR compression, 1.37 bytes per point, about 96% of timestamps in one bit" },
    { title: "Prometheus: Storage", url: "https://prometheus.io/docs/prometheus/latest/storage/", supports: "Write-ahead log, in-memory head and two-hour blocks" },
    { title: "Prometheus source: HTTP API", url: "https://raw.githubusercontent.com/prometheus/prometheus/main/web/api/v1/api.go", supports: "Range queries are capped at 11,000 points per series" },
    { title: "Prometheus: Alerting high availability", url: "https://prometheus.io/docs/alerting/latest/high_availability/", supports: "Gossiped notification log, duplicates preferred over missed alerts, at-least-once delivery" },
    { title: "Grafana Mimir architecture", url: "https://grafana.com/docs/mimir/latest/get-started/about-grafana-mimir-architecture/", supports: "Kafka ingest storage is preferred from 3.0; classic mode writes to stateful ingesters" },
    { title: "Thanos: Compactor", url: "https://thanos.io/tip/components/compact.md/", supports: "Downsampling to 5 minute and 1 hour resolution with count, sum, min, max and counter aggregates" },
    { title: "Monarch: Google's Planet-Scale In-Memory Time Series Database", url: "https://www.vldb.org/pvldb/vol13/p3181-adams.pdf", supports: "Regional zones with global query and configuration planes" },
    { title: "Google SRE Workbook: Alerting on SLOs", url: "https://sre.google/workbook/alerting-on-slos/", supports: "Burn rates of 14.4 over 1 hour and 6 over 6 hours for paging" }
  ]
});
