SDH.addTopic({
  id: 'capacity-planning',
  track: 'reliability',
  kind: 'concept',
  title: 'Capacity Planning & Performance Tuning',
  subtitle: 'Know how much load one machine takes, how much you will get, and how much slack to keep, then tune in the order that actually pays.',
  level: 2,
  minutes: 35,
  importance: 2,
  tags: ['capacity', 'load-testing', 'littles-law', 'headroom', 'bottleneck', 'performance', 'forecasting', 'cost'],
  prereqs: ['back-of-envelope', 'auto-scaling'],
  related: ['numbers-every-engineer-knows', 'timeouts-load-shedding', 'observability', 'slo-sla-sli', 'availability-nines', 'caching-fundamentals', 'indexing', 'load-balancing', 'chaos-engineering', 'vertical-vs-horizontal'],
  summary: 'Capacity planning turns a traffic forecast into a number of machines, connections and dollars, with enough headroom to survive spikes and failures. The tools are load tests that find the real per-instance limit, Little\'s law and queueing intuition to size concurrency, bottleneck analysis to find what saturates first, and a strict habit of measuring before tuning.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the restaurant on Valentine\'s Day',
      blocks: [
        { t: 'p', text: "A restaurant has 20 tables, and a dinner takes about an hour, so it can seat roughly 20 parties an hour. On a normal Tuesday 12 parties arrive per hour and everyone is seated quickly. On Valentine's Day 30 arrive. The queue at the door grows without bound, wait times go from minutes to hours, people leave, and the kitchen is rushed and makes mistakes. Crucially, the problem does not appear gradually. At 12 parties per hour (60% full) a wait is rare; at 19 (95% full) a single large party creates a long queue; at 21 it never recovers." },
        { t: 'p', text: "Servers behave exactly the same. Latency stays flat while load grows, then bends sharply upward near saturation, and past it requests pile up, timeouts trigger retries, retries add load, and the system collapses ([[retries-backoff-jitter]], [[timeouts-load-shedding]]). **Capacity planning** is the discipline of staying on the flat part of that curve: knowing where the knee is, how far away the traffic forecast is from it, and how much you will pay for the gap." },
        { t: 'list', ordered: false, items: [
          "**Under-provisioned:** outages at peak, which are often exactly when the business matters (a sale, a launch, a match).",
          "**Over-provisioned:** a cloud bill that is 3x what is needed, and nobody notices for a year.",
          "**Guessed instead of measured:** 'we think one box does about 1,000 rps' turns out to be 300 once the database is involved.",
          "**Tuned blindly:** weeks spent optimising a function that was 2% of the latency while the real cost is one missing index."
        ] }
      ]
    },
    {
      id: 'how-it-works',
      title: 'The core method: measure, model, size, verify',
      blocks: [
        { t: 'steps', title: 'The capacity planning loop', items: [
          { title: 'Define the target', text: 'Peak requests per second, the latency SLO (for example p99 under 300 ms), and the availability goal ([[slo-sla-sli]]). Capacity without a latency target is meaningless: any server can process any load slowly.' },
          { title: 'Measure the unit', text: 'Load test one instance (or one shard) to find the maximum rate it sustains while meeting the SLO. That is the **per-unit capacity**, not the rate where it crashes.' },
          { title: 'Forecast demand', text: 'Take current peak traffic and project growth plus known events, with a margin.' },
          { title: 'Size with headroom and redundancy', text: 'Units needed = forecast peak / (per-unit capacity x target utilization), plus spare units to survive failures (N+1, N+2).' },
          { title: 'Verify and watch', text: 'Load test the whole system at the forecast, watch saturation signals in production, and redo the loop on a schedule or when traffic changes shape.' }
        ] },
        { t: 'h', text: 'Little\'s law: sizing concurrency' },
        { t: 'p', text: "The most useful single formula: **L = lambda x W**. The average number of things inside a system (L) equals the arrival rate (lambda) times the average time each spends inside (W). It holds for any stable system regardless of the arrival pattern or order of service, which is why it is trustworthy. Applied to services, L is **concurrency**: requests in flight, busy threads, open connections, occupied pool slots." },
        { t: 'calc', title: 'Worked example: sizing the orders API with Little\'s law', lines: [
          { label: 'Peak arrival rate (lambda)', expr: '2,000 requests per second', result: '2000 rps' },
          { label: 'Average time in service (W)', expr: '150 ms = 0.15 s', result: '0.15 s' },
          { label: 'Concurrent requests in flight (L)', expr: '2000 x 0.15', result: '300' },
          { label: 'Worker threads per instance', expr: 'configured pool', result: '50' },
          { label: 'Instances if run at 100% busy', expr: '300 / 50', result: '6' },
          { label: 'Instances at 60% target utilization', expr: '300 / (50 x 0.6) = 10', result: '10' },
          { label: 'Add N+2 for failures and deploys', expr: '10 + 2', result: '12 instances' },
          { label: 'If latency degrades to 600 ms (slow DB)', expr: '2000 x 0.6 = 1,200 in flight', result: '1200 (4x the concurrency)' }
        ], note: 'The last line is the dangerous insight: when a dependency slows down, W grows and L grows proportionally with no change in traffic. A thread pool sized for 300 in flight is exhausted at 1,200, and requests queue. This is why timeouts and bulkheads ([[circuit-breaker-bulkhead]]) matter for capacity.' },
        { t: 'p', text: "Little's law also sizes **connection pools**: with 2,000 queries per second to a database at 5 ms each, about 10 connections are busy on average, so a pool of 20 to 30 per cluster is plenty; a pool of 500 does not make the database faster, it just lets 500 queries fight over the same cores. Same for queues: a backlog of 6,000 messages with 2,000 per second drain rate means a 3 second delay." },
        { t: 'h', text: 'Why 100% utilization is a trap: queueing' },
        { t: 'p', text: "Requests arrive randomly (in bursts), so even if the average load is below capacity, they sometimes arrive together and wait. For the simplest queueing model (one server, random arrivals and service times, called M/M/1), the average time in system is service time divided by (1 minus utilization). With a 50 ms service time:" },
        { t: 'table', head: ['Utilization', 'Average response time', 'Multiple of service time', 'Reading'], rows: [
          ['50%', '100 ms', '2x', 'Comfortable'], ['70%', '167 ms', '3.3x', 'Typical target for latency-sensitive services'], ['80%', '250 ms', '5x', 'Getting tight; tail latency is worse than the mean'], ['90%', '500 ms', '10x', 'Spikes cause visible pain'], ['95%', '1,000 ms', '20x', 'Near collapse'], ['99%', '5,000 ms', '100x', 'Effectively broken']
        ], caption: 'Real systems are messier (many servers help, bursty traffic hurts, tail latencies are worse than averages), but the shape is the lesson: the curve goes vertical near 100%.' },
        { t: 'p', text: "That is why the target utilization is typically **50 to 70% at peak** for user-facing services, and higher (80 to 90%) for throughput-oriented batch work where latency does not matter. The remaining slack is not waste; it is what keeps latency flat and absorbs bursts while autoscaling reacts ([[auto-scaling]] takes minutes to add capacity, spikes take seconds)." },
        { t: 'viz', id: 'estimation-calculator', caption: 'Plug in users, requests per user and payload sizes to get QPS, peak QPS, storage and bandwidth; then divide peak QPS by your measured per-instance capacity to get a fleet size.' }
      ]
    },
    {
      id: 'load-testing',
      title: 'Load testing: finding the real numbers',
      blocks: [
        { t: 'p', text: "Estimates give you a hypothesis; a load test gives you the number. Different questions need different tests:" },
        { t: 'table', head: ['Test', 'Shape', 'Question it answers'], rows: [
          ['Smoke', 'Tiny load, short', 'Does the test script and the system work at all?'],
          ['Load', 'Ramp to expected peak and hold 15 to 60 minutes', 'Do we meet the SLO at the forecast peak? What is per-instance capacity at the knee?'],
          ['Stress', 'Keep ramping past peak until it breaks', 'Where is the breaking point and how does it fail: graceful (shed load, slow) or catastrophic (crash loop, data corruption)?'],
          ['Spike', 'Sudden jump, such as 1x to 5x in seconds', 'Can we survive a flash crowd while autoscaling lags? (see [[cs-flash-sale]])'],
          ['Soak (endurance)', 'Moderate load for 8 to 24 hours', 'Memory leaks, connection leaks, disk filling, GC drift, slow degradation.'],
          ['Failure under load', 'Load plus kill an instance or a zone', 'Does N+2 really hold? (overlaps with [[chaos-engineering]])']
        ] },
        { t: 'sequence', caption: 'One iteration of the capacity loop for a single instance: ramp until the SLO breaks, then back off to the knee.', actors: [{ id: 'g', label: 'Load generator' }, { id: 'i', label: 'One instance' }, { id: 'm', label: 'Metrics' }], steps: [
          { from: 'g', to: 'i', text: 'Ramp to 200 rps (open model)' },
          { from: 'i', to: 'm', text: 'p99 90 ms, CPU 25%', dashed: true },
          { from: 'g', to: 'i', text: 'Ramp to 400 rps' },
          { from: 'i', to: 'm', text: 'p99 140 ms, CPU 55%', dashed: true },
          { from: 'g', to: 'i', text: 'Ramp to 600 rps' },
          { from: 'i', to: 'm', text: 'p99 310 ms (SLO is 300 ms), CPU 80%, pool wait rising', dashed: true, note: 'knee between 400 and 600; per-instance capacity set at about 450 rps' },
          { from: 'g', to: 'i', text: 'Ramp to 800 rps (stress)' },
          { from: 'i', to: 'm', text: 'p99 2.4 s, errors 4%: past the knee', dashed: true }
        ] },
        { t: 'h', text: 'Doing it properly' },
        { t: 'list', ordered: false, items: [
          "**Use realistic traffic.** Replay sampled production requests or model the real mix (80% reads, 15% searches, 5% writes) and realistic payload sizes and user distributions. A test hitting one hot cache key will report magical numbers.",
          "**Use realistic data.** A database with 10,000 rows hides the full-table scans that 500 million rows expose. Test against production-sized data (anonymised).",
          "**Test a production-like environment,** or production itself carefully (off-peak, with synthetic tenants, with a kill switch). A staging environment at 1/10 scale gives numbers that do not scale linearly because caches, connection limits and noisy neighbours differ.",
          "**Avoid coordinated omission.** If the load generator waits for each response before sending the next one (closed model), a slow server slows the generator down and the test under-reports latency. Prefer open-model generation, which keeps arriving at the fixed rate whatever the server does (k6's `constant-arrival-rate` executor, Gatling's open injection, wrk2).",
          "**Look at percentiles,** p50, p95, p99, not averages, and at saturation signals (CPU, memory, connection pool wait, queue depth, GC pause), not only response time.",
          "**Run the generator on separate machines** and verify the generator itself is not the bottleneck.",
          "**Change one thing at a time** and keep results in version control so you can see regressions over releases."
        ] },
        { t: 'p', text: "Tools: **k6** (JavaScript scripting, good open model), **Gatling** (Scala/Java DSL), **Locust** (Python), **Apache JMeter** (GUI, plugin-heavy), **wrk/wrk2** and **vegeta** for simple HTTP rate tests, plus cloud services that distribute the generators. For services behind queues, test the consumer drain rate and backlog recovery separately ([[dead-letter-backpressure]])." }
      ]
    },
    {
      id: 'bottlenecks',
      title: 'Bottleneck analysis and tuning order',
      blocks: [
        { t: 'p', text: "The throughput of a pipeline equals its slowest stage. If the app tier can do 4,000 rps, the cache 100,000 and the database 1,500, the system does 1,500, and doubling the app servers changes nothing. **Find the bottleneck first.** It will move: fix the database and the next limit appears (network, a lock, the load balancer). Capacity work is repeatedly finding the current constraint." },
        { t: 'diagram', dir: 'LR', caption: 'A request path with the capacity of each stage. Figures are end-to-end requests per second (the database figure already allows for the 90% cache hit rate). Throughput is the minimum, so the database caps the whole system at 1,500 rps until it is fixed.', nodes: [
          { id: 'lb', label: 'Load balancer', kind: 'lb', sub: '50,000 rps' },
          { id: 'app', label: 'App tier (12 nodes)', kind: 'service', sub: '4,000 rps' },
          { id: 'cache', label: 'Cache', kind: 'cache', sub: '100,000 rps' },
          { id: 'db', label: 'Primary database', kind: 'db', sub: '1,500 rps: bottleneck' },
          { id: 'q', label: 'Work queue', kind: 'queue', sub: 'absorbs bursts' }
        ], edges: [
          { from: 'lb', to: 'app' }, { from: 'app', to: 'cache', label: 'hit 90%' }, { from: 'cache', to: 'db', label: 'misses' }, { from: 'app', to: 'q', label: 'async work', dashed: true }
        ] },
        { t: 'h', text: 'The USE and RED checklists' },
        { t: 'p', text: "Brendan Gregg's **USE method** says: for every resource (CPU, memory, disk, network, connection pools, thread pools, file descriptors), check **U**tilization (how busy), **S**aturation (is work queueing?), and **E**rrors. Saturation is the early warning: a CPU at 70% utilization with a run queue of 20 is already in trouble. For request-driven services use **RED**: **R**ate, **E**rrors, **D**uration, per endpoint ([[observability]])." },
        { t: 'table', head: ['Symptom', 'Likely bottleneck', 'How to confirm', 'Typical fix'], rows: [
          ['CPU near 100%, latency up', 'Compute (hot loop, serialisation, regex, TLS)', 'CPU profiler, flame graph', 'Optimise the hot path, cache results, scale out, faster instance type'],
          ['Latency high, CPU low, many threads blocked', 'Waiting on a dependency (DB, downstream service, lock)', 'Distributed trace, thread dump, pool wait metrics', 'Fix the slow dependency, add timeouts, bulkhead, async I/O'],
          ['DB CPU or IOPS high, slow queries', 'Missing index, N+1 queries, large scans', 'Slow query log, EXPLAIN ([[indexing]])', 'Add indexes, batch queries, cache reads, read replicas, then shard'],
          ['Memory climbing, long GC pauses, OOM kills', 'Leak, oversized caches or heap', 'Heap profile, GC logs', 'Fix the leak, bound caches ([[cache-eviction]]), tune heap'],
          ['Connection errors under load', 'Pool or file-descriptor limits, ephemeral port exhaustion', 'Pool wait time, `ss -s`, ulimit', 'Right-size pools using Little\'s law, reuse connections (keep-alive)'],
          ['Throughput flat as you add nodes', 'Shared serial resource (single DB primary, lock, hot partition)', 'Per-node vs total throughput, hot key metrics', 'Remove the serial point: partition, shard ([[resharding-hotspots]]), reduce contention'],
          ['Network saturated or high egress bill', 'Large payloads, no compression or CDN', 'NIC counters, response sizes', 'Compression, pagination, CDN ([[cdn]]), binary protocols ([[grpc-protobuf]])']
        ] },
        { t: 'h', text: 'The tuning order: measure first, cheap and big wins first' },
        { t: 'callout', kind: 'warn', title: 'Premature optimisation is guessing with confidence', text: "Never tune from intuition. Profile under realistic load, find where time actually goes, change one thing, measure again. Teams routinely discover that 80% of request latency is one database query or one downstream call that nobody suspected." },
        { t: 'steps', title: 'A sensible order of attack', items: [
          { title: '1. Measure and set a target', text: 'Establish the baseline (p50, p99, throughput, cost) and the goal, so you know when to stop.' },
          { title: '2. Remove unnecessary work', text: 'The fastest request is the one you do not make: eliminate duplicate calls, N+1 queries, over-fetching, chatty microservice hops, synchronous work that can be deferred to a queue.' },
          { title: '3. Fix data access', text: 'Indexes, query rewrites, batching, connection reuse. The database is the bottleneck far more often than application code.' },
          { title: '4. Cache', text: 'Cache hot reads at the right layer: CDN, application cache, database buffer ([[caching-fundamentals]]). A 90% hit rate cuts backend load 10x, which is usually cheaper than scaling the backend 10x.' },
          { title: '5. Make it asynchronous', text: 'Move non-critical work off the request path ([[message-queues]]), and smooth bursts with queues.' },
          { title: '6. Optimise code and runtime', text: 'Profile-guided changes, efficient serialisation, pooling, GC and thread tuning. Large effort for modest gain unless profiling shows a clear hotspot.' },
          { title: '7. Scale', text: 'Scale vertically (bigger instance, simple, limited) or horizontally ([[vertical-vs-horizontal]], [[load-balancing]], [[sharding-partitioning]]). Scaling a badly performing system multiplies its cost.' }
        ] },
        { t: 'p', text: "Remember **Amdahl's law**: if 10% of the work is serial, no number of machines gives more than 10x speedup. And scaling is rarely linear in practice: coordination, shared locks and cross-node communication add overhead (the Universal Scalability Law models this and even predicts throughput **falling** past some size). Test scaling empirically: does 2x the nodes give 1.9x the throughput, or 1.3x?" }
      ]
    },
    {
      id: 'headroom',
      title: 'Headroom, N+2, forecasting and cost',
      blocks: [
        { t: 'h', text: 'Redundancy headroom: N+1 and N+2' },
        { t: 'p', text: "Utilization headroom absorbs *load* variance. **Redundancy headroom** absorbs *capacity loss*. **N** is the number of units needed for peak load; **N+1** adds a spare so one failure is survivable, **N+2** survives one failure while another is down for maintenance or a deploy is rolling ([[deployment-strategies]]). With zones, think in failure domains: if you span 3 zones and want to survive losing one zone at peak, each zone must hold 50% of the peak load, so total capacity is 150% of peak, not 100%." },
        { t: 'calc', title: 'Worked example: surviving a zone loss', lines: [
          { label: 'Peak load needing 10 instances at target utilization', expr: 'from the sizing above', result: 'N = 10' },
          { label: 'Spread across 3 zones, survive loss of 1 zone', expr: 'remaining 2 zones must hold N', result: '5 per zone' },
          { label: 'Total instances', expr: '3 zones x 5', result: '15 (50% extra)' },
          { label: 'Same with 2 zones', expr: 'remaining 1 zone must hold N', result: '10 per zone = 20 (100% extra)' },
          { label: 'Same with 4 zones', expr: 'remaining 3 hold N: 10/3 rounds to 4 each', result: '16 (60% extra)' }
        ], note: 'More failure domains lower the cost of surviving one lost, up to a point. The same arithmetic applies to regions in active-active ([[disaster-recovery]]) and to Kafka brokers or database replicas.' },
        { t: 'h', text: 'Forecasting demand' },
        { t: 'list', ordered: false, items: [
          "**Organic growth:** fit a trend to peak traffic (not average) from monitoring. 8% month-over-month compounds to about 2.5x in a year (1.08^12 = 2.52), not 1.96x, so assume exponential growth until data shows otherwise.",
          "**Seasonality and events:** daily and weekly cycles, holidays, sales (Black Friday), marketing campaigns, sports finals, product launches. Ask the business for the calendar and plan a multiple of baseline for known spikes.",
          "**Step changes:** a new customer, a new region, a mobile app release, a viral link. Use scenarios (expected, high, extreme) rather than one number.",
          "**Lead time matters:** cloud instances take minutes; reserved capacity, GPUs, a new datacenter rack or a database re-shard can take weeks or months. Plan for the *longest lead item*, and re-forecast regularly (quarterly, plus before big events).",
          "**Leading indicators:** sign-ups, orders, active devices, and storage growth rate predict load before it hits; track capacity metrics as ratios (CPU per 1,000 rps, storage per user) because efficiency changes with releases."
        ] },
        { t: 'h', text: 'Cost versus headroom' },
        { t: 'p', text: "Every point of headroom costs money, so the target utilization is an economic decision. Suppose a fleet sized for 60% peak utilization costs $50,000 a month. Running at 80% instead would need 25% fewer instances, saving about $12,500 a month, but pushes the latency knee closer and increases the chance of an incident. If a one-hour outage costs $150,000 in lost revenue and the higher utilization raises that risk by even a couple of incidents per year, the saving is gone. The calculation is different for a batch cluster (no user waits, run hot) and a checkout service (run cool)." },
        { t: 'table', head: ['Lever', 'How it saves money', 'Risk'], rows: [
          ['Autoscaling ([[auto-scaling]])', 'Pay for average rather than peak; scale in at night', 'Reaction lag (minutes) versus spike; cold starts; use a floor and scheduled scaling for known peaks'],
          ['Reserved or committed capacity, savings plans', 'Large discounts for the baseline you always run', 'Lock-in; commit only to the stable floor'],
          ['Spot or preemptible instances', 'Deep discounts for interruptible work (batch, stateless workers)', 'Termination at short notice; keep an on-demand base'],
          ['Right-sizing', 'Many fleets run at 10 to 20% CPU on oversized instances', 'Memory-bound and burst needs; verify with metrics before downsizing'],
          ['Efficiency work (caching, indexes)', 'Reduces load rather than buying capacity', 'Engineering time; added complexity']
        ] },
        { t: 'callout', kind: 'sde2', title: 'Plan for degradation, not only for capacity', text: "You will never have enough capacity for every imaginable spike. The senior answer pairs capacity with **load shedding, priority queues and graceful degradation** ([[timeouts-load-shedding]]): when demand exceeds supply, keep checkout alive and drop recommendations. Capacity planning decides how often you need that fallback." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and failure modes',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Over-provisioning versus incidents.** Slack is insurance. Quantify the premium, and push expensive headroom to the places where failures hurt most.",
          "**Autoscaling is not capacity planning.** It reacts in minutes; it needs quota in the account, capacity in the zone, a healthy dependency chain (scaling stateless web servers into a database that cannot grow just moves the failure) and warm-up time. A scale-out can even make an incident worse by stampeding a struggling dependency. Plan the *ceiling* and the *dependencies*, then let autoscaling cover the variation inside it.",
          "**Load test fidelity versus cost.** Production-sized environments are expensive; shortcuts give misleading answers. Spend where results drive big decisions.",
          "**Averages hide tails.** Capacity set for mean latency fails the p99. Fan-out calls amplify tails: a request touching 100 backends each with a 1% slow chance is slow 63% of the time (1 - 0.99^100).",
          "**Stateful tiers are the hard part.** Stateless servers scale by adding boxes; databases, caches and queues need partitioning decisions made *before* you hit the wall, because resharding under load is risky ([[sharding-partitioning]], [[resharding-hotspots]]).",
          "**Hidden shared limits:** cloud API rate limits, DNS query limits, NAT gateway ports, file descriptors, per-account instance quotas, third-party API quotas. Inventory them."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world practice',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Google SRE** teaches capacity planning as a core responsibility: forecast demand, provision with lead time in mind, and verify with load tests; the SRE book chapters on handling overload and addressing cascading failures describe what happens when capacity is exceeded.",
          "**Netflix** has described regional evacuation drills and keeping enough capacity in surviving regions to absorb traffic, and uses predictive plus reactive autoscaling for its strongly diurnal load.",
          "**Retail and ticketing companies** pre-scale ahead of known events (Black Friday, major on-sales) instead of waiting for autoscaling, and use virtual waiting rooms to cap admitted load to what the backend can serve.",
          "**Amazon** has publicly discussed its Prime Day preparation including load testing and capacity reviews well before the event.",
          "**Cloud platforms** expose the tools: AWS Auto Scaling with predictive scaling, Compute Optimizer for right-sizing, Kubernetes Horizontal and Vertical Pod Autoscalers, and Cluster Autoscaler or Karpenter for nodes.",
          "**Database operators** track IOPS, connection counts and storage growth as capacity metrics; managed databases still require you to plan instance class, storage and read-replica counts ahead of need."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Capacity thinking is the heart of the **estimation** step of any design ([[back-of-envelope]], [[numbers-every-engineer-knows]]) and of the scaling discussion that follows. Interviewers like a candidate who converts QPS into server counts, states the assumption about per-machine throughput, adds headroom and says which component hits its limit first. It matters in every case study, especially [[cs-flash-sale]], [[cs-ticket-booking]], [[cs-twitter]] and [[cs-news-feed]]." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "\"Peak is 20,000 requests per second with a 200 ms average, so by Little's law about 4,000 requests are in flight. If a node runs 100 concurrent requests comfortably at 60% utilization, that is 4,000 / 60, about 67 nodes, plus N+2 for failures and deploys, so around 70. I would confirm per-node capacity with a load test at the p99 SLO, not guess it. The database is the likely first bottleneck, so I would cache reads, check indexes and plan read replicas, and I would tune only after measuring. For spikes I add load shedding and autoscaling, with scheduled pre-scaling for known events.\"" },
        { t: 'h', text: 'Follow-ups to be ready for' },
        { t: 'list', ordered: false, items: [
          "**Why not run servers at 90%?** Queueing delay explodes near saturation; bursts cause tail latency and timeouts, and there is no room to absorb a failed node. 50 to 70% for user-facing paths.",
          "**How do you know a single node's capacity?** Load test to the knee while holding the latency SLO; use open-model load; test with production-like data.",
          "**What breaks first as traffic grows 10x?** Name it: usually the primary database (writes, connections), then a shared cache, then fan-out services. Say how you would partition or cache.",
          "**How do you handle a known 10x spike?** Pre-scale (autoscaling cannot react fast enough), warm caches, queue and throttle, waiting room, degrade non-essential features.",
          "**Your latency doubled and CPU is flat. What now?** Look for a slow dependency, lock contention or pool exhaustion using traces and saturation metrics; Little's law says in-flight work grew."
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Sizing for average load.** Capacity is determined by peak (and peak of the worst day), not the mean.",
          "**Benchmarking where the system crashes,** not where it meets the SLO. Per-node capacity is the rate at the knee under your latency target.",
          "**Ignoring the dependency chain.** Doubling web servers doubles database connections and load; check the whole path.",
          "**Closed-loop load tests that hide tail latency** (coordinated omission) and tests against empty databases or perfectly cached data.",
          "**Tuning before measuring,** or optimising something that is not the bottleneck. Profile first.",
          "**Huge connection pools and thread counts** 'for safety' that overload the downstream. More concurrency than the bottleneck can serve only lengthens queues.",
          "**Forgetting failure and deploy capacity.** The fleet is fine until one zone is down during a rolling release.",
          "**Treating autoscaling as a plan.** No account quota, no zone capacity, slow warm-up or a scaling signal that lags.",
          "**Set and forget.** Efficiency changes with every release; forecast and test on a schedule, and alert on saturation, not only on errors ([[observability]])."
        ] }
      ]
    }
  ],
  takeaways: [
    'Capacity planning is a loop: set a latency-bound target, measure per-unit capacity with load tests, forecast peak demand, size with headroom and redundancy, then verify and re-forecast.',
    'Little\'s law, L = lambda x W, sizes concurrency: threads, connections and nodes. When a dependency slows down, in-flight work grows with no extra traffic.',
    'Latency curves bend sharply near saturation; run user-facing services at roughly 50 to 70% utilization at peak and watch saturation (queues), not just utilization.',
    'Per-node capacity is the rate that meets the SLO at the knee, found by realistic, open-model load tests on production-sized data.',
    'System throughput equals its slowest stage. Find the current bottleneck with USE and RED, fix it, and expect the bottleneck to move.',
    'Tune in this order after measuring: remove work, fix data access, cache, go async, optimise code, then scale. Never tune from intuition.',
    'Plan N+1 or N+2 redundancy per failure domain: surviving one of three zones means 150% of peak capacity in total.',
    'Forecast peaks with growth, events and lead times; balance cost against headroom, and pair capacity with load shedding because you cannot cover every spike.'
  ],
  interviewQuestions: [
    { q: 'Your API gets 5,000 requests per second at peak with a 120 ms average latency. Roughly how many instances do you need, and what assumptions did you make?', level: 'SDE-2', hint: 'Little\'s law, then utilization and redundancy.', answer: ['In flight L = 5,000 x 0.12 = 600 concurrent requests.', 'If an instance handles 50 concurrent requests at 60% target utilization (30 effective), 600 / 30 = 20 instances.', 'Add N+2 (and consider zone failure: with 3 zones, 150% total) so roughly 22 to 30 instances.', 'State assumptions: per-instance concurrency from a load test at the p99 SLO, latency stays at 120 ms (not at the dependency\'s mercy), peak vs average.', 'Note that the database connection count and its capacity scale with the fleet.'] },
    { q: 'p99 latency has tripled but CPU is at 35%. How do you investigate?', level: 'SDE-2', hint: 'Low CPU with high latency means waiting.', answer: ['Little\'s law: latency up means more requests in flight; check thread and connection pool saturation, queue depths and timeouts.', 'Use distributed traces to find the slow span: a downstream service, a lock, or a slow database query.', 'Check GC pauses, noisy neighbours, network issues and retry storms.', 'Check recent deploys and traffic mix changes; compare against baseline.', 'Mitigate: timeouts, circuit breaker, shed load, scale the bottleneck dependency; then fix the root cause and add an alert on saturation.'] },
    { q: 'How would you design a load test for a checkout service before Black Friday?', level: 'SDE-2', hint: 'Realism of traffic, data, and open-model load.', answer: ['Model traffic from last year\'s peak times a growth factor and a safety multiple; mix of endpoints from production logs.', 'Use production-sized, anonymised data and dependencies (or stubs with realistic latency for third parties).', 'Ramp, hold, then spike; soak test for leaks; run with an instance or a zone killed.', 'Open-model generator on separate machines, track p50/p95/p99, error rate and saturation metrics.', 'Define pass criteria up front (SLO at peak), fix bottlenecks and repeat; plan pre-scaling, waiting room and degradation switches.'] },
    { q: 'Your team wants to double the database fleet to fix slow pages. What do you do first?', level: 'SDE-3', hint: 'Evidence before spending.', answer: ['Profile: slow query log, query frequency by endpoint, N+1 patterns, lock waits, cache hit ratio and resource saturation on the DB.', 'Typical high-leverage fixes: missing indexes, batching, caching hot reads, moving reporting to replicas.', 'Check whether the DB is actually the bottleneck (traces) and whether scaling would remove it (a single-primary write bottleneck needs sharding, not more replicas).', 'Estimate cost of the alternatives and expected gain; verify with a load test.', 'Scale only after cheaper fixes, and plan the partitioning for the long term.'] }
  ],
  quiz: [
    { q: 'A service receives 800 requests per second and each request spends an average of 250 ms in the system. Roughly how many requests are in flight on average?', options: ['3.2', '32', '200', '1,000'], answer: 2, explain: 'Little\'s law: L = lambda x W = 800 x 0.25 = 200 concurrent requests. This is the number to compare with thread pool sizes and connection limits. If W doubles because a dependency slows, in-flight work doubles too, with no change in traffic.' },
    { q: 'A service runs at 90% CPU at peak and the team says "we are using what we pay for". A single instance fails during peak. What is the likely outcome?', options: ['The load balancer redistributes and everything continues normally', 'The survivors take extra load, drive past saturation, latency and errors spike and retries amplify the overload', 'Autoscaling immediately replaces the instance with no impact', 'Nothing, because 90% utilization leaves 10% slack for every instance'], answer: 1, explain: 'With no headroom, the survivors cannot absorb the failed node\'s share; queueing makes latency explode and clients retry, adding load. Target 50 to 70% utilization for latency-sensitive services and N+1 or N+2 redundancy. Autoscaling takes minutes.' },
    { q: 'You double the number of web servers behind the same single-primary database and throughput does not increase. What is the most probable explanation?', options: ['The database is the bottleneck, so the pipeline is limited by its slowest stage', 'The load balancer is broken', 'The web servers need more memory', 'Network latency between clients and servers'], answer: 0, explain: 'System throughput equals its slowest stage. Adding capacity upstream does not help once the database is saturated and may worsen it by adding connections. Confirm with USE metrics on the database, then reduce load (indexes, cache) or partition.' },
    { q: 'A team load tests with a script where each virtual user sends the next request only after receiving the previous response. The server stalls for 5 seconds midway. What is the problem with the result?', options: ['None; closed-loop tests are the most accurate', 'The test uses too many percentiles', 'The generator crashes automatically', 'The generator slows down while the server stalls, so the stall is under-represented in the latency percentiles (coordinated omission)'], answer: 3, explain: 'In a closed loop, a slow server reduces the arrival rate, so the many requests that would have waited during the stall never get recorded. Real users keep arriving. Open-model tools (k6 constant-arrival-rate, wrk2) send at a fixed rate and capture the true tail.' },
    { q: 'You run in 3 zones and need 12 instances at peak. You want to survive the loss of one entire zone at peak load. How many instances do you need in total, distributed evenly?', options: ['12', '18', '24', '36'], answer: 1, explain: 'After losing one zone, two zones must carry 12 instances, so 6 each, and 3 zones x 6 = 18. That is 50% above N. With only 2 zones the same goal would need 24, which is why more failure domains make zone-level redundancy cheaper.' },
    { q: 'Page load is slow. A developer proposes rewriting a JSON serialiser in a faster language. What should happen first?', options: ['Approve it, since serialisation is always slow', 'Profile under realistic load to see where time goes; the cost might be a missing database index or a slow downstream call', 'Double the instance size', 'Add a cache in front of the serialiser'], answer: 1, explain: 'Tuning without a measurement is guessing. Profiles frequently show one query or remote call dominating. Optimise the biggest measured contributor first, remeasure and stop at the target.' }
  ],
  flashcards: [
    { front: 'Little\'s law', back: 'L = lambda x W: average items in the system equals arrival rate times average time in the system. Use it to size concurrency, thread pools, connection pools and fleets.' },
    { front: 'Why not run at 100% utilization?', back: 'Queueing delay grows like 1/(1 - utilization): 2x service time at 50%, 10x at 90%, 20x at 95%. Bursts and failures need slack, so aim for about 50 to 70% at peak.' },
    { front: 'N+1 and N+2', back: 'N units handle peak; N+1 survives one failure; N+2 survives one failure while another is down for maintenance or deploys. Count by failure domain.' },
    { front: 'Types of load test', back: 'Smoke (works?), load (SLO at peak?), stress (where does it break?), spike (sudden surge?), soak (leaks over hours?), and failure-under-load.' },
    { front: 'Coordinated omission', back: 'A closed-loop load generator slows down when the server stalls and so under-records latency. Use open-model arrival-rate generation.' },
    { front: 'USE and RED methods', back: 'USE per resource: Utilization, Saturation, Errors. RED per service: Rate, Errors, Duration. Saturation (queues) is the early warning.' },
    { front: 'Tuning order', back: 'Measure; remove unnecessary work; fix data access (indexes, N+1); cache; go async; optimise code; then scale. Never tune from intuition.' },
    { front: 'Amdahl\'s law', back: 'If a fraction s of the work is serial, speedup from N workers is capped at 1/s. Shared locks and a single primary are serial parts.' },
    { front: 'Surviving a zone loss', back: 'With Z zones and N units needed at peak, provision N x Z/(Z-1) in total: 150% with 3 zones, 200% with 2.' },
    { front: 'Why can autoscaling not replace capacity planning?', back: 'It reacts in minutes, needs quota and zone capacity, depends on downstream tiers scaling too, and cannot cover spikes shorter than its lag.' }
  ],
  resources: [
    { title: 'The USE Method', url: 'https://www.brendangregg.com/usemethod.html', type: 'article', author: 'Brendan Gregg', why: 'A short checklist method for finding resource bottlenecks, with per-resource examples.', free: true },
    { title: 'Site Reliability Engineering: Handling Overload', url: 'https://sre.google/sre-book/handling-overload/', type: 'book', author: 'Google SRE', why: 'How to reason about per-client quotas, load shedding and graceful degradation when demand exceeds capacity.', free: true },
    { title: 'Site Reliability Engineering: Addressing Cascading Failures', url: 'https://sre.google/sre-book/addressing-cascading-failures/', type: 'book', author: 'Google SRE', why: 'What happens when one overloaded component pushes load onto others, and how to avoid it.', free: true },
    { title: 'Little\'s law', url: 'https://en.wikipedia.org/wiki/Little%27s_law', type: 'article', author: 'Wikipedia', why: 'Statement, assumptions and applications of the formula used throughout this topic.', free: true },
    { title: 'Grafana k6 documentation', url: 'https://grafana.com/docs/k6/latest/', type: 'docs', author: 'Grafana Labs', why: 'Open-source load testing with arrival-rate executors and thresholds you can wire into CI.', free: true }
  ],
  viz: ['estimation-calculator']
});
