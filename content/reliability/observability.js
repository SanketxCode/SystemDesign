SDH.addTopic({
  id: 'observability',
  track: 'reliability',
  kind: 'concept',
  title: 'Observability: Logs, Metrics, Traces',
  subtitle: 'Instrument systems so that you can ask new questions about their behaviour in production, without shipping new code to answer them.',
  level: 2,
  minutes: 33,
  importance: 2,
  tags: ['observability', 'logs', 'metrics', 'traces', 'opentelemetry', 'prometheus', 'red-method', 'use-method', 'alerting', 'cardinality'],
  prereqs: ['slo-sla-sli'],
  related: ['failure-modes-spof', 'circuit-breaker-bulkhead', 'retries-backoff-jitter', 'timeouts-load-shedding', 'deployment-strategies', 'chaos-engineering', 'capacity-planning', 'cs-metrics-monitoring', 'time-series-dbs', 'microservice-patterns'],
  summary: "Observability is the ability to understand what a system is doing from its outputs. Metrics tell you that something is wrong and how much, traces show where in a request path the time or error occurred, and logs give the detailed events explaining why. Good practice means structured logs with correlation ids, low-cardinality metrics following the RED and USE methods, sampled distributed traces, symptom-based alerts tied to SLOs, and dashboards that guide an investigation.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the dashboard of the car versus the mechanic',
      blocks: [
        { t: 'p', text: "A car has a dashboard with a few gauges: speed, fuel, engine temperature, a warning light. You glance at it while driving, and it tells you whether something is wrong. When the warning light comes on, the mechanic does not stare at the same dashboard. They plug in a diagnostic tool that reads detailed event logs from the engine, and they trace a specific fault through specific subsystems. Production software needs both: **aggregate signals** that tell you quickly that something is wrong, and **detailed evidence** that lets you work out why." },
        { t: 'p', text: "Without them, an incident looks like this. A customer tweets that checkout is slow. Nobody knows how many users are affected, since there are no metrics by endpoint. Engineers SSH into five servers and grep text logs in five formats. The checkout request crosses eight services and nobody can tell which one added the 4 seconds. After two hours someone guesses the database and restarts it, and the problem may or may not be fixed. The time spent here is the **mean time to detect and to diagnose**, the two largest pieces of MTTR, and by the arithmetic in [[availability-nines]] they dominate your availability." },
        { t: 'h', text: 'Monitoring versus observability' },
        { t: 'p', text: "**Monitoring** checks for known failure conditions: a CPU graph, an alert when disk is 90 percent full. It answers questions you thought of in advance (\"known unknowns\"). **Observability** is a property of the system: whether its telemetry is rich enough that you can answer questions you did not think of in advance (\"unknown unknowns\"), such as \"why is checkout slow only for users in one region on the Android app on version 7.3 using coupon codes?\". That requires high-dimensional, detailed data you can slice after the fact, rather than a fixed set of pre-aggregated graphs. In practice you need both, and the same telemetry serves both." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: the three signals',
      blocks: [
        { t: 'p', text: "The three classic **pillars** are metrics, logs and traces. They differ in cost, detail and the questions they answer." },
        { t: 'table', head: ['Signal', 'What it is', 'Best at', 'Weak at', 'Cost driver'], rows: [
          ['Metrics', 'Numeric measurements aggregated over time (counters, gauges, histograms) with a few labels', 'Is something wrong? How bad? Trends, alerting, SLOs, capacity', 'Explaining individual requests; high-cardinality detail', 'Number of distinct time series (cardinality)'],
          ['Logs', 'Timestamped records of discrete events, ideally structured (JSON)', 'Why did this particular thing happen? Exact errors, payloads, audit', 'Aggregation at scale is expensive; hard to follow a request across services without ids', 'Volume in bytes ingested and retained'],
          ['Traces', 'A tree of timed spans showing one request\'s path across services', 'Where did the time or error come from? Dependency structure', 'Not complete without sampling; needs instrumentation in every service', 'Spans per request x request rate (sampling controls it)']
        ] },
        { t: 'h', text: 'Metrics' },
        { t: 'p', text: "A **metric** is a named measurement with a timestamp and a set of key-value **labels** (also called tags or dimensions). The main types, using Prometheus terminology:" },
        { t: 'list', ordered: false, items: [
          "**Counter**: a value that only goes up (requests served, errors, bytes sent). You look at its rate of change: `rate(http_requests_total[5m])`. A restart resets it to zero, which `rate()` handles.",
          "**Gauge**: a value that goes up and down (queue length, memory used, in-flight requests, current temperature).",
          "**Histogram**: counts of observations falling into buckets (for example request durations of at most 5, 10, 25, 50, 100, 250, 500, 1000 ms). Histograms can be summed across servers and used to estimate any percentile after the fact, which is why they are the right type for latency SLIs ([[slo-sla-sli]]). A summary computes percentiles inside each process and cannot be aggregated across instances, since the p99 of the fleet is not the average of the per-instance p99 values."
        ] },
        { t: 'p', text: "Metrics are cheap to store because they are aggregates: one series costs the same whether it counts a thousand or a billion events. That is also their limit; you cannot recover individual requests from them. Prometheus (a pull-based time-series system that scrapes `/metrics` endpoints, with Alertmanager for alerts and Grafana for dashboards) is the dominant open-source choice, and its storage model is the one described in [[time-series-dbs]]." },
        { t: 'h', text: 'Logs' },
        { t: 'p', text: "A **log** is a record of something that happened. The big shift of the last decade is **structured logging**: emit each event as a JSON object with named fields instead of a free-text sentence, so that a log platform can filter and aggregate on fields without fragile regular expressions." },
        { t: 'code', lang: 'json', caption: 'One structured log event. Every field is queryable; trace_id links it to the trace and to every other log line of the same request.', code: "{\n  \"ts\": \"2026-12-13T09:41:07.312Z\",\n  \"level\": \"error\",\n  \"service\": \"checkout\",\n  \"version\": \"7.3.1\",\n  \"env\": \"prod\",\n  \"trace_id\": \"4bf92f3577b34da6a3ce929d0e0e4736\",\n  \"span_id\": \"00f067aa0ba902b7\",\n  \"user_id_hash\": \"u_9c1f\",\n  \"route\": \"POST /orders\",\n  \"msg\": \"payment authorisation failed\",\n  \"error\": \"upstream timeout\",\n  \"dependency\": \"payments\",\n  \"attempt\": 2,\n  \"duration_ms\": 1003\n}" },
        { t: 'list', ordered: false, items: [
          "**Use levels consistently.** ERROR means a human may need to act or a request failed; WARN means unexpected but handled; INFO for lifecycle and key business events; DEBUG off in production by default or sampled.",
          "**Log events, not noise.** One line per significant event with context beats ten lines of narration. A line per request at 10,000 rps is 864 million lines a day.",
          "**Never log secrets or personal data** (passwords, tokens, card numbers, full emails). Hash or redact; this is also a compliance matter ([[security-fundamentals]]).",
          "**Write to stdout** in containerised systems and let the platform collect it; use a shipper (Fluent Bit, Vector, Filebeat, the OpenTelemetry Collector) to forward it. Common backends: the ELK/Elastic stack (Elasticsearch, Logstash, Kibana), Grafana Loki, Splunk, Datadog, cloud-native services. Loki indexes only labels and keeps log text compressed, which is cheaper than full-text indexing but slower for arbitrary search ([[search-engines]])."
        ] },
        { t: 'h', text: 'Distributed traces' },
        { t: 'p', text: "A **trace** represents one request's whole journey. It is a tree of **spans**: each span is a timed operation (an HTTP handler, a database query, a call to another service) with a start time, duration, attributes and a parent. All spans of one request share a **trace id**. The idea was popularised by Google's Dapper paper and implemented in open-source systems such as Zipkin and Jaeger, and in commercial platforms." },
        { t: 'p', text: "The mechanism is **context propagation**. The first service creates a trace id and span id, and each outgoing call carries them in a header. The standard is the W3C Trace Context header: `traceparent: 00-<32 hex trace-id>-<16 hex parent-span-id>-<flags>`. The receiving service creates a child span with the same trace id and a new span id, and passes the context onward, including through message queues (put it in message headers) ([[message-queues]])." },
        { t: 'sequence', caption: 'Trace context flowing through three services. Each service reports its spans asynchronously to a collector; the backend stitches them into one trace by trace id.', actors: [{ id: 'u', label: 'Client' }, { id: 'g', label: 'Gateway' }, { id: 'o', label: 'Orders' }, { id: 'p', label: 'Payments' }, { id: 'col', label: 'Collector' }], steps: [
          { from: 'u', to: 'g', text: 'POST /orders', note: 'no trace header yet' },
          { from: 'g', to: 'o', text: 'POST /orders  traceparent: 00-4bf9...-a1-01', note: 'gateway creates trace 4bf9..., root span a1' },
          { from: 'o', to: 'p', text: 'POST /authorise  traceparent: 00-4bf9...-b2-01', note: 'orders span b2 is the parent of payments span' },
          { from: 'p', to: 'o', text: '200 after 410 ms', dashed: true },
          { from: 'o', to: 'g', text: '201 Created', dashed: true },
          { from: 'g', to: 'col', text: 'export span a1 (async batches)', dashed: true },
          { from: 'o', to: 'col', text: 'export spans b2, b3', dashed: true },
          { from: 'p', to: 'col', text: 'export span c4 (DB query 380 ms)', dashed: true }
        ] },
        { t: 'p', text: "Reading a trace as a waterfall tells you where the time went. Suppose `POST /orders` took 1,240 ms:" },
        { t: 'table', head: ['Span', 'Start (ms)', 'Duration (ms)', 'Note'], rows: [
          ['gateway: POST /orders', '0', '1,240', 'root span'],
          ['orders: validate + price', '15', '60', 'fast'],
          ['orders: SELECT stock', '80', '25', 'fast'],
          ['payments: POST /authorise', '115', '1,070', 'dominates the request'],
          ['payments: SELECT customer limits', '140', '980', 'the slow query: 79 percent of the whole request'],
          ['orders: INSERT order', '1,190', '40', 'fast']
        ], caption: 'A single trace points directly at one database query inside the payments service; metrics alone would only show that checkout p99 rose.' },
        { t: 'h', text: 'OpenTelemetry: one standard for instrumentation' },
        { t: 'p', text: "**OpenTelemetry (OTel)**, a CNCF project formed from the merger of OpenTracing and OpenCensus, standardises how telemetry is produced: APIs and SDKs for most languages, automatic instrumentation agents for common frameworks, the **OTLP** wire protocol, semantic conventions for attribute names, and the **Collector**, a vendor-neutral pipeline that receives, processes (batch, filter, sample, redact) and exports telemetry to any backend. Instrumenting with OTel avoids lock-in: you can send the same data to Jaeger, Prometheus, Grafana Tempo, Datadog or Honeycomb." },
        { t: 'diagram', dir: 'LR', caption: 'A typical telemetry pipeline. Applications emit via OpenTelemetry; the collector processes and routes signals to specialised backends; Grafana and the alert manager sit on top.', nodes: [
          { id: 'app', label: 'Services (OTel SDK)', kind: 'service', sub: 'metrics, logs, traces' },
          { id: 'col', label: 'OTel Collector', kind: 'gateway', sub: 'batch, sample, redact' },
          { id: 'prom', label: 'Prometheus', kind: 'db', sub: 'metrics' },
          { id: 'loki', label: 'Loki / Elasticsearch', kind: 'search', sub: 'logs' },
          { id: 'jaeger', label: 'Jaeger / Tempo', kind: 'db', sub: 'traces' },
          { id: 'graf', label: 'Grafana', kind: 'client', sub: 'dashboards, explore' },
          { id: 'am', label: 'Alertmanager', kind: 'worker', sub: 'route and page' }
        ], edges: [
          { from: 'app', to: 'col', label: 'OTLP' },
          { from: 'col', to: 'prom' },
          { from: 'col', to: 'loki' },
          { from: 'col', to: 'jaeger' },
          { from: 'prom', to: 'graf' },
          { from: 'loki', to: 'graf' },
          { from: 'jaeger', to: 'graf' },
          { from: 'prom', to: 'am', label: 'alert rules', dashed: true }
        ] },
        { t: 'h', text: 'Tying the three together' },
        { t: 'p', text: "The signals are strongest when linked. Put the **trace id into every log line** (as in the JSON above) so that from a slow trace you can jump to its logs, and attach **exemplars** (a trace id sample on a histogram bucket) so that from a latency spike on a graph you can jump straight to a representative slow trace. A **correlation id** (the trace id, or an id such as `X-Request-Id` generated at the edge and propagated and logged by every service) is the minimum viable version of this and costs almost nothing, and it works even before you have full tracing." }
      ]
    },
    {
      id: 'methods',
      title: 'What to measure: RED, USE and the four golden signals',
      blocks: [
        { t: 'p', text: "A system can emit thousands of metrics. Checklists keep you from drowning in them and from missing the vital ones." },
        { t: 'table', head: ['Method', 'Applies to', 'Signals', 'Question it answers'], rows: [
          ['RED (Tom Wilkie)', 'Request-driven services, endpoints', 'Rate (requests per second), Errors (failed requests per second or ratio), Duration (latency distribution)', 'Are users getting good service?'],
          ['USE (Brendan Gregg)', 'Resources: CPU, memory, disks, network, thread pools, connection pools, queues', 'Utilisation (fraction busy), Saturation (queued or waiting work), Errors', 'Is a resource a bottleneck or failing?'],
          ['Four golden signals (Google SRE book)', 'User-facing systems', 'Latency, Traffic, Errors, Saturation', 'A combined view; RED plus saturation']
        ], caption: 'Use RED on every service endpoint and USE on the resources behind it. Together they let you move from the symptom (RED) to the cause (USE).' },
        { t: 'h', text: 'Latency details that matter' },
        { t: 'list', ordered: false, items: [
          "**Measure latency separately for successes and errors.** Fast failures (an immediate 500) drag the average and percentiles down and make a broken service look healthy. Fast errors are good news only if they are not errors.",
          "**Use percentiles from histograms, never means.** Show p50, p95 and p99 (or the SLO threshold's good-ratio). Average latency hides the tail where the unhappy users live ([[slo-sla-sli]]).",
          "**Saturation often predicts trouble first.** Thread-pool queue length, connection-pool waiters, GC pause time and disk queue depth rise before errors do. Track in-flight requests and queue time ([[timeouts-load-shedding]]).",
          "**Measure at the boundary the user cares about**: the load balancer or gateway for the user view, and per dependency (client-side) so you can see which downstream is failing ([[circuit-breaker-bulkhead]])."
        ] },
        { t: 'code', lang: 'text', caption: 'The RED method as PromQL, for a service exposing http_requests_total and an http_request_duration_seconds histogram.', code: "# Rate: requests per second by route\nsum by (route) (rate(http_requests_total[5m]))\n\n# Errors: fraction of requests that are 5xx\nsum by (route) (rate(http_requests_total{code=~\"5..\"}[5m]))\n  / sum by (route) (rate(http_requests_total[5m]))\n\n# Duration: p99 latency from histogram buckets (aggregated across instances)\nhistogram_quantile(0.99,\n  sum by (le, route) (rate(http_request_duration_seconds_bucket[5m])))" }
      ]
    },
    {
      id: 'cardinality',
      title: 'Cardinality, volume and sampling: the cost problem',
      blocks: [
        { t: 'p', text: "Telemetry is a data-volume problem disguised as a tooling problem. Understanding what drives cost keeps observability affordable." },
        { t: 'h', text: 'Metric cardinality' },
        { t: 'p', text: "Every unique combination of label values is a separate **time series** that the database must index and store. The number of series is the product of the label value counts, so it multiplies quickly." },
        { t: 'calc', title: 'Cardinality explosion', lines: [
          { label: 'http_requests_total{method, route, code}: 5 methods x 50 routes x 10 status codes', expr: '5 x 50 x 10', result: '2,500 series (fine)' },
          { label: 'Add instance label: 200 pods', expr: '2,500 x 200', result: '500,000 series (acceptable, with care)' },
          { label: 'Add user_id as a label: 1,000,000 users', expr: '2,500 x 1,000,000', result: '2.5 billion possible series (disaster)' },
          { label: 'Memory per active series in a time-series database', expr: 'order of a few KB', result: '500,000 series is on the order of gigabytes; billions are impossible' }
        ], note: "Never use unbounded values (user ids, email, request ids, full URLs with ids in them, error message strings) as metric labels. Keep metric labels to small, bounded sets (method, route template, status class, region, version). Put high-cardinality detail into logs and traces, which are designed for it. Most hosted metrics vendors bill by series, so cardinality is also a direct cost." },
        { t: 'h', text: 'Log volume' },
        { t: 'calc', title: 'What logging every request costs', lines: [
          { label: 'Request rate', expr: '10,000 requests/s', result: '10,000 rps' },
          { label: 'Log lines per request across services (access, app, dependency)', expr: '5 lines', result: '50,000 lines/s' },
          { label: 'Average line size', expr: '1 KB', result: '50 MB/s' },
          { label: 'Per day', expr: '50 MB x 86,400', result: '~4.3 TB per day' },
          { label: 'Retaining 14 days hot', expr: '4.3 TB x 14', result: '~60 TB' }
        ], note: "Control volume with levels (INFO and above in production), sampling of repetitive success logs, dropping health checks, shorter retention for verbose data, and routing: keep errors and audit events long, sampled access logs short. Compression and cheap object storage for cold tiers help ([[object-storage]])." },
        { t: 'h', text: 'Trace sampling' },
        { t: 'p', text: "Storing every span is rarely affordable. If each request produces 20 spans of about 300 bytes, 10,000 rps generates 60 MB/s, about 5.2 TB a day, comparable to the logs. So traces are **sampled**." },
        { t: 'compare', title: 'Head-based vs tail-based sampling', items: [
          { name: 'Head-based', pros: ['Decision made at the first span (for example keep 1 percent, by hashing the trace id), so unsampled requests incur almost no cost.', 'Simple, stateless, scales well; the whole trace is kept or dropped consistently because the decision is propagated in the trace flags.'], cons: ['Random: a rare error or slow request has only a 1 percent chance of being kept, exactly the traces you most wanted.', 'You cannot decide based on outcome, since the outcome is not known yet.'], useWhen: 'High traffic where a representative sample is enough, and as a first line to cut volume.' },
          { name: 'Tail-based', pros: ['Decision after the trace completes: keep all traces with errors, with latency above a threshold, or from particular customers, and sample the boring ones at 1 percent.', 'Retains the interesting traces for debugging.'], cons: ['Needs a collector tier that buffers all spans of a trace until it finishes (memory and complexity), and all spans of one trace must reach the same collector instance.', 'The cost of generating and shipping every span is still paid before the decision.'], useWhen: 'When debugging rare failures and slow outliers matters. The OpenTelemetry Collector provides a tail-sampling processor.' }
        ] },
        { t: 'calc', title: 'Sampling arithmetic', lines: [
          { label: 'Full tracing', expr: '10,000 rps x 20 spans x 300 B', result: '60 MB/s, ~5.2 TB/day' },
          { label: 'Head sampling at 1%', expr: '5.2 TB x 0.01', result: '~52 GB/day' },
          { label: 'Tail sampling: keep 100% of errors (0.5% of traffic) and slow requests (1%), plus 0.5% of the rest', expr: '0.5% + 1% + ~0.5%', result: '~2% of traces, about 100 GB/day, all the interesting ones kept' }
        ], note: "Tail sampling costs more infrastructure but gives much higher diagnostic value per stored byte. Many teams combine a cheap head sample with always-keep rules for errors." }
      ]
    },
    {
      id: 'alerting',
      title: 'Alerting and dashboards: from data to action',
      blocks: [
        { t: 'h', text: 'Alert on symptoms, not causes' },
        { t: 'p', text: "An alert should mean \"a human must act now\". The Google SRE book's guidance is to page on **symptoms** that users experience (high error rate, high latency, data not fresh) rather than on **causes** (CPU at 90 percent, a node down, a queue deep). Causes are numerous, often harmless (a node failing in a redundant fleet is not a user problem) and change with the architecture; symptoms are few and map directly onto your SLOs. Cause-based signals still matter, but as dashboards and diagnosis aids, or as low-priority tickets, not pages." },
        { t: 'table', head: ['Alert', 'Symptom or cause', 'Verdict'], rows: [
          ['Checkout error ratio over 14x budget burn for 5 min and 1 hour', 'Symptom (SLO burn)', 'Page: users are failing and the budget is draining ([[slo-sla-sli]])'],
          ['p99 latency of /search above 800 ms for 10 minutes', 'Symptom', 'Page or ticket depending on the SLO'],
          ['CPU above 90 percent on one app node', 'Cause', 'Do not page. If the symptom appears, the dashboard will show it'],
          ['Disk will be full in 4 hours (predictive)', 'Cause with a near deadline', 'Page or urgent ticket: it will become a symptom unless acted on'],
          ['A replica is down in a 5-node cluster', 'Cause, redundancy absorbed it', 'Ticket: capacity is reduced but users are fine'],
          ['Certificate expires in 14 days', 'Time bomb', 'Ticket early, page if it gets close ([[failure-modes-spof]])']
        ] },
        { t: 'list', ordered: false, items: [
          "**Every page must be actionable, urgent and real.** If the response is \"ignore it\" the alert is noise. Alert fatigue makes people slow on real incidents. Review noisy alerts every week and delete or demote them.",
          "**Attach a runbook link** and the key dashboard to the alert: what it means, first checks, mitigation (roll back, fail over, toggle a feature flag). The person paged at 3 a.m. should not have to remember anything.",
          "**Use burn-rate alerts** based on SLOs with multiple windows rather than static thresholds ([[slo-sla-sli]]).",
          "**Alert on missing data**, too. A service that stops reporting metrics looks 'healthy' on every threshold alert. Use a dead-man's-switch (an always-firing alert that must reach the pager, proving the pipeline works).",
          "**Monitor the monitors.** Telemetry pipelines fail; if observability goes down during an incident you are blind. Keep it simple, separate from the production path, and highly available."
        ] },
        { t: 'h', text: 'Dashboards that help an investigation' },
        { t: 'p', text: "A good dashboard is organised to answer the first questions in an incident, in order, and is not a wall of 60 graphs. A layered design works well:" },
        { t: 'steps', title: 'Dashboard hierarchy', items: [
          { title: '1. Service overview (top-level)', text: "RED for the service and for each critical user journey, SLO status and remaining error budget, current deploys and feature-flag changes overlaid as annotations. This answers: is it broken, how badly, since when, did something change?" },
          { title: '2. Dependencies and saturation', text: "Per-dependency request rate, error rate and latency as seen by this service, circuit-breaker state, thread-pool and connection-pool usage, queue depths and lag ([[circuit-breaker-bulkhead]], [[dead-letter-backpressure]])." },
          { title: '3. Resource view (USE)', text: "CPU, memory, GC, disk, network per instance and per zone, to separate a code problem from a capacity problem or a bad node ([[capacity-planning]])." },
          { title: '4. Drill-down links', text: "From each panel link to filtered logs and example traces for the same time range and labels, so the investigation continues without copy-paste." }
        ] },
        { t: 'callout', kind: 'tip', title: 'Annotate changes', text: "Most incidents begin with a change. Show deploys, config pushes and flag flips as vertical lines on every graph. 'Errors started 2 minutes after release 7.3.1 reached 10 percent' reduces diagnosis to a rollback ([[deployment-strategies]])." },
        { t: 'h', text: 'A worked investigation' },
        { t: 'steps', title: 'Checkout p99 quadrupled at 09:40', items: [
          { title: 'Alert', text: "Burn-rate alert on the checkout latency SLO pages the on-call. The linked overview dashboard shows p99 rose from 300 ms to 1.2 s and the error ratio is flat." },
          { title: 'Narrow with metrics', text: "RED by route: only POST /orders is slow. The per-dependency panel shows payments call latency rose. A deploy annotation for payments appears at 09:38." },
          { title: 'Locate with traces', text: "Click the exemplar on the slow bucket: the trace shows 980 of 1,070 ms inside one `SELECT customer limits` span in the payments service." },
          { title: 'Explain with logs', text: "Filter logs by the trace id and service: the query now runs without an index after the migration in the 09:38 deploy." },
          { title: 'Mitigate and verify', text: "Roll back payments to the previous release; watch p99 recover on the same dashboard; open a ticket and write the postmortem. The whole chain used four tools linked by labels and a trace id." }
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Cost versus detail.** More dimensions and retention give richer answers and larger bills. Decide per signal what is worth keeping, and for how long: metrics cheaply for a year, logs for weeks, traces sampled for days.",
          "**Overhead on the hot path.** Instrumentation costs CPU and memory. Counters and histogram observations are cheap; synchronous logging to disk or the network can slow requests and block when the pipeline is down. Log asynchronously through a bounded buffer that drops, not blocks.",
          "**Build versus buy.** Open source (Prometheus, Grafana, Loki or ELK, Jaeger or Tempo, OpenTelemetry) gives control and low licence cost but real operational work, especially at scale. Hosted platforms (Datadog, New Relic, Honeycomb, cloud-provider services) cut operations but bill by volume and can become one of the largest line items. OpenTelemetry keeps the instrumentation portable either way.",
          "**Pull versus push for metrics.** Prometheus pulls from endpoints, which makes service discovery and 'is the target up' checks natural; short-lived jobs need a push gateway or push-based pipelines. Push (OTLP, StatsD) suits ephemeral workloads and firewalled networks.",
          "**Pre-aggregation versus raw events.** Metrics are fast and cheap but fixed in shape; wide structured events (as in Honeycomb's model) keep raw dimensions so you can slice any way, at higher storage cost. Observability-oriented teams lean on wide events for debugging and metrics for alerting.",
          "**Sampling loses data.** A sampled trace system cannot tell you about every request. Keep errors and slow requests always, and use logs or metrics for anything that needs exact counts."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'In real systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Google** published Dapper (tracing, the ancestor of Zipkin, Jaeger and OpenTelemetry tracing) and the SRE book's monitoring chapter that introduced the four golden signals and symptom-based alerting. Its internal Borgmon system inspired Prometheus.",
          "**Prometheus and Grafana** are the de facto open-source metrics stack in the Kubernetes world; Prometheus is a CNCF graduated project, and Grafana adds Loki (logs) and Tempo (traces) to cover all three signals.",
          "**Elastic (ELK)** stack remains widely used for log search and analytics; many companies run it at very large scale, with attention to indexing cost and retention ([[search-engines]]).",
          "**Jaeger** (originated at Uber) and **Zipkin** (originated at Twitter) are open-source tracing backends; both accept OpenTelemetry data.",
          "**OpenTelemetry** is a CNCF project and the common instrumentation standard, supported by essentially all major vendors.",
          "**Datadog, Honeycomb, New Relic, Splunk and cloud-native tools** (CloudWatch and X-Ray, Google Cloud Operations, Azure Monitor) provide hosted observability. Designing a monitoring system itself is a classic interview problem: see [[cs-metrics-monitoring]]."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Observability is rarely the main subject, but it earns points at the end of almost every design: \"how would you know it is working, and how would you debug it at 3 a.m.?\" In microservice designs ([[microservice-patterns]]) it is essential, since no one can reason about a request that spans ten services without traces." },
        { t: 'callout', kind: 'interview', title: 'The 30-second spoken answer', text: "\"I would instrument with OpenTelemetry and emit three signals. Metrics for each service following RED, rate, errors and duration from histograms, plus USE on resources like pools and queues, kept low-cardinality, with SLO burn-rate alerts that page on user-facing symptoms rather than CPU. Structured JSON logs carrying a trace id so I can jump from a bad request to its logs. And distributed traces with context propagation across services and queues, tail-sampled to keep all errors and slow requests. Dashboards go from service overview to dependency to resource, annotated with deploys, and each alert links a runbook.\"" },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**\"Logs vs metrics vs traces: when would you use each?\"** Metrics to detect and alert and for trends; traces to find which service or span is slow; logs for the details of why. Link them with trace ids.",
          "**\"A customer reports an error. How do you find their request?\"** Return a request/trace id to the client and in error pages; search logs by it; open the trace.",
          "**\"What would you alert on?\"** SLO burn rate on symptoms; a few urgent capacity predictions; absence of data. Not individual machine metrics.",
          "**\"Why not put user_id as a Prometheus label?\"** Cardinality: series count multiplies, memory and cost explode; put it in logs and traces.",
          "**\"How do you trace through a Kafka consumer?\"** Inject the trace context into message headers on produce, extract on consume, and link the consumer span to the producer span ([[kafka-deep-dive]]).",
          "**\"How would you design the monitoring system itself?\"** Agents or scrape, ingestion, time-series storage with downsampling, query, alert evaluation: see [[cs-metrics-monitoring]]."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What SDE-2 answers add', text: "Cardinality and sampling costs with numbers, percentiles from histograms rather than averages, symptom-based alerting tied to SLOs, correlation ids and context propagation across async boundaries, and a concrete drill-down from alert to metric to trace to log. Also mention keeping the monitoring path independent of the system it watches." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**High-cardinality labels** (user ids, URLs with ids, error text) that blow up the metrics database and the bill.",
          "**Averaging percentiles** across hosts or time. Aggregate histogram buckets, then compute the percentile.",
          "**Unstructured logs with no correlation id.** You cannot follow a request across services, and every query is a regex.",
          "**Logging sensitive data.** Tokens, passwords, card numbers and personal data in logs create security and compliance incidents ([[security-fundamentals]]).",
          "**Alerting on causes.** Pages for CPU, disk and node count that users never feel produce fatigue; then the real page is ignored.",
          "**No alert for silence.** A crashed exporter or broken pipeline makes every threshold alert go quiet. Alert on missing data and use a heartbeat.",
          "**Observing only the server side.** Client-side or synthetic monitoring catches DNS, CDN, TLS and network failures that server metrics never see ([[availability-nines]]).",
          "**Dashboards nobody can read.** Fifty unlabeled panels without units, thresholds or links slow diagnosis. Design for the first five minutes of an incident.",
          "**Broken trace propagation.** One service or queue hop that drops the headers cuts the trace in two. Test propagation through gateways, async queues and thread pools.",
          "**Tracing everything, then turning it off for cost.** Plan sampling from the start; tail-sample errors and slow requests.",
          "**Instrumentation added after the incident.** Add the metrics, ids and spans when you build, not when you are debugging in production."
        ] }
      ]
    }
  ],
  takeaways: [
    "Observability means you can explain unexpected behaviour from the outside using telemetry. Metrics say that something is wrong and how much, traces say where, logs say why, and trace ids link all three.",
    "Use histograms for latency so percentiles aggregate across instances; never average percentiles and never rely on mean latency.",
    "Follow RED (rate, errors, duration) for each service and USE (utilisation, saturation, errors) for each resource; the four golden signals are latency, traffic, errors and saturation.",
    "Metric cost is driven by cardinality, the product of label value counts: keep labels bounded, and put user ids and request ids in logs and traces. Logging every request at 10,000 rps can mean terabytes a day.",
    "Trace through context propagation (W3C traceparent) and sample: head-based sampling is cheap but random, tail-based keeps all errors and slow requests at the cost of a buffering collector tier.",
    "Alert on user-visible symptoms and SLO burn rate, not on causes; every page must be actionable with a runbook, and you must alert on missing data and monitor the monitors.",
    "OpenTelemetry standardises instrumentation and the Collector pipeline so that backends (Prometheus, Loki or ELK, Jaeger or Tempo, Datadog) can be swapped without re-instrumenting."
  ],
  interviewQuestions: [
    { q: 'Explain the difference between logs, metrics and traces, and how you would use them together to debug a latency regression.', level: 'SDE-2', hint: 'Detect, locate, explain.', answer: [
      'Metrics: aggregated numbers, cheap, good for alerting and trends. Logs: detailed events explaining individual cases. Traces: one request across services with timing per span.',
      'Debug flow: SLO burn alert, RED by route to find the slow endpoint, per-dependency panel, exemplar or trace to find the slow span, logs filtered by trace id for the reason, check deploy annotations.',
      'Link them with a trace id in logs and exemplars on histograms.',
      'Mention cost drivers: series count, log bytes, spans per request, and sampling.'
    ] },
    { q: 'You are designing observability for 40 microservices. What do you standardise and what do you alert on?', level: 'SDE-2', hint: 'Standards plus symptom alerts.', answer: [
      'Standardise instrumentation on OpenTelemetry with shared libraries or sidecars: RED metrics on every endpoint, structured JSON logs with trace id, service, version, W3C trace context propagation including through queues, common label names.',
      'Central pipeline through a collector with sampling and redaction; storage in Prometheus-compatible store, a log system and a trace backend; Grafana on top.',
      'Alert on SLO burn rate for user journeys (multi-window), not per-host causes; each alert has a runbook and links to a dashboard.',
      'Control cardinality and volume with label rules, log levels, and tail-based sampling.'
    ] },
    { q: 'Why is putting user_id in a Prometheus label a bad idea? What do you do instead?', level: 'SDE-2', hint: 'Series multiply.', answer: [
      'Each unique label combination is a new time series: 2,500 base series times 1,000,000 users is billions, exhausting memory and cost.',
      'Use bounded labels (route template, status class, region, version) for metrics.',
      'Record user-specific detail in structured logs and trace attributes, which handle high cardinality, and use exemplars to link a metric to a trace.',
      'If per-tenant metrics are needed, limit to top-N tenants or use tiers.'
    ] },
    { q: 'Head-based versus tail-based sampling: which and why?', level: 'SDE-3', hint: 'What do you want to keep?', answer: [
      'Head-based decides at the start (for example 1 percent by trace id); cheap and consistent but random, so rare errors and slow requests are mostly dropped.',
      'Tail-based decides after the trace completes: keep errors, slow requests and key customers, sample the rest; needs buffering collectors and routing all spans of a trace to the same instance.',
      'Typically combine: a modest head sample to bound volume plus tail rules or always-on capture for errors.',
      'Compute the cost: 10,000 rps x 20 spans x 300 B is about 5 TB/day unsampled versus about 100 GB/day with tail sampling.'
    ] }
  ],
  quiz: [
    { q: 'Latency histograms are exported by 50 service instances. A teammate computes fleet p99 as the average of each instance\'s own p99. What is wrong with this?', options: ['Nothing, averaging is the standard way', 'It should use the maximum of the instance p50 values', 'Percentiles cannot be computed for more than 10 instances', 'Percentiles are not additive: averaging per-instance p99 values does not give the fleet p99; sum the histogram buckets across instances and compute the percentile from the merged distribution'], answer: 3, explain: 'The p99 of a combined population depends on the whole distribution and the traffic per instance, not on the mean of the instance p99s. Histograms with shared bucket boundaries can be summed, which is why they are recommended for SLIs. A summary computed in each process cannot be merged this way.' },
    { q: 'A team adds a `customer_email` label to a request counter for 300,000 customers on top of 4,000 existing series. What happens?', options: ['Potentially up to about 1.2 billion series, causing memory exhaustion in the metrics database and a huge bill; email should go in logs or traces', 'Nothing; labels are free', 'Prometheus automatically drops the label', 'Queries become faster because they are more specific'], answer: 0, explain: 'Series count multiplies per label: 4,000 x 300,000 = 1.2 billion possible combinations. Time-series databases keep per-series state in memory, so cardinality is the main scaling limit and cost driver. Detailed identifiers belong in logs and traces, and are also personal data.' },
    { q: 'Which is the best page-worthy alert for an e-commerce checkout service?', options: ['CPU utilisation above 85 percent on any node', 'One of the five instances is down', 'The checkout error ratio is burning the monthly SLO budget at 14x over both the last hour and the last 5 minutes', 'Disk usage above 70 percent on a node'], answer: 2, explain: 'It measures a symptom customers feel and ties to the SLO and the budget at stake. The other three are causes that redundancy or autoscaling often absorb with no user impact; paging on them creates alert fatigue. Disk usage can warrant a ticket or a predictive alert when it will fill soon.' },
    { q: 'A request flows gateway -> orders -> payments -> Kafka -> shipping consumer, but the trace in the backend shows two disconnected pieces: the first three services and a separate trace for shipping. What is most likely missing?', options: ['Trace context propagation through the Kafka message headers (inject on produce, extract on consume)', 'More sampling', 'A larger collector', 'A different dashboard'], answer: 0, explain: 'Synchronous HTTP calls carry traceparent automatically in instrumented clients, but a message broker hop needs the context put into message headers and extracted by the consumer, otherwise the consumer starts a new trace. Sampling, collector size and dashboards do not cause broken parents.' },
    { q: 'You trace 10,000 rps with about 20 spans per request, each roughly 300 bytes, and keep everything. Approximately how much trace data per day is that?', options: ['About 5 GB', 'About 50 GB', 'About 5 TB', 'About 500 TB'], answer: 2, explain: '10,000 x 20 x 300 B = 60 MB/s, times 86,400 s is about 5.2 TB per day. That is why traces are sampled: head sampling at 1 percent leaves about 52 GB per day, and tail sampling keeps the interesting traces at a few percent.' },
    { q: 'Your metrics exporter silently crashes during an incident. All threshold alerts stay quiet and dashboards look flat. What practice would have caught this?', options: ['Lowering every alert threshold', 'Alerting on missing data and an always-firing heartbeat alert that must reach the pager, plus monitoring the monitoring pipeline', 'Adding more dashboards', 'Using only logs for alerting'], answer: 1, explain: 'Threshold alerts cannot fire without data. Absence of data alerts and a dead-man\'s-switch heartbeat prove the pipeline itself is alive. Lowering thresholds or adding dashboards does not help when no data arrives, and moving to logs only shifts the same dependency.' }
  ],
  flashcards: [
    { front: 'Metrics, logs, traces: what each answers', back: 'Metrics: is something wrong and how bad (aggregates, alerting). Traces: where in the request path. Logs: why (detailed events). Link them with a trace id.' },
    { front: 'Monitoring vs observability', back: 'Monitoring checks known failure conditions. Observability means telemetry is rich enough to answer questions you did not anticipate, by slicing high-dimensional data after the fact.' },
    { front: 'RED method', back: 'Rate, Errors, Duration for every request-driven service or endpoint (Tom Wilkie). Answers: are users getting good service?' },
    { front: 'USE method', back: 'Utilisation, Saturation, Errors for every resource: CPU, memory, disks, network, pools, queues (Brendan Gregg). Answers: is a resource the bottleneck?' },
    { front: 'Four golden signals', back: 'Latency, traffic, errors, saturation (Google SRE book). Essentially RED plus saturation.' },
    { front: 'Why histograms for latency?', back: 'Buckets can be summed across instances and any percentile computed afterwards. Never average per-instance percentiles; mean latency hides the tail.' },
    { front: 'Metric cardinality', back: 'Number of distinct label-value combinations = number of time series. It multiplies per label, so unbounded labels such as user_id explode memory and cost. Keep labels bounded; put detail in logs and traces.' },
    { front: 'Context propagation and traceparent', back: 'Each call carries trace id and parent span id (W3C header traceparent: 00-traceid-spanid-flags) so spans from many services join into one trace; also inject into message headers for queues.' },
    { front: 'Head vs tail sampling', back: 'Head: decide at the start, cheap but random (misses rare errors). Tail: decide after the trace finishes, keeping errors and slow requests; needs buffering collectors.' },
    { front: 'Alert on symptoms, not causes', back: 'Page on user-visible symptoms and SLO burn rate; treat CPU, node loss and similar causes as dashboard or ticket material. Every page needs to be actionable and have a runbook.' },
    { front: 'OpenTelemetry', back: 'Vendor-neutral CNCF standard for instrumentation: APIs, SDKs, OTLP protocol, semantic conventions and the Collector pipeline for processing and exporting telemetry to any backend.' }
  ],
  resources: [
    { title: 'OpenTelemetry: Observability primer', url: 'https://opentelemetry.io/docs/concepts/observability-primer/', type: 'docs', author: 'OpenTelemetry project', why: 'Beginner-friendly definitions of observability, signals, spans and context propagation.', free: true },
    { title: 'Site Reliability Engineering: Monitoring Distributed Systems', url: 'https://sre.google/sre-book/monitoring-distributed-systems/', type: 'book', author: 'Google SRE team', why: 'The four golden signals, symptoms versus causes, and good alerting philosophy.', free: true },
    { title: 'The RED Method: how to instrument your services', url: 'https://grafana.com/blog/2018/08/02/the-red-method-how-to-instrument-your-services/', type: 'article', author: 'Tom Wilkie, Grafana Labs', why: 'Source of RED and how it differs from USE.', free: true },
    { title: 'The USE Method', url: 'https://www.brendangregg.com/usemethod.html', type: 'article', author: 'Brendan Gregg', why: 'A resource-centric checklist with examples per resource type.', free: true },
    { title: 'Dapper, a Large-Scale Distributed Systems Tracing Infrastructure', url: 'https://research.google/pubs/dapper-a-large-scale-distributed-systems-tracing-infrastructure/', type: 'paper', author: 'Benjamin H. Sigelman et al., Google', why: 'The origin of modern distributed tracing, sampling and low-overhead instrumentation.', free: true },
    { title: 'Prometheus: metric and label naming', url: 'https://prometheus.io/docs/practices/naming/', type: 'docs', author: 'Prometheus authors', why: 'Practical naming rules and the explicit warning about high-cardinality labels.', free: true }
  ]
});
