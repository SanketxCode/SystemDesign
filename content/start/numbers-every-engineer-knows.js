SDH.addTopic({
  id: "numbers-every-engineer-knows",
  track: "start",
  kind: "concept",
  title: "Latency & Throughput Numbers to Memorize",
  subtitle: "The handful of order-of-magnitude figures that let you reject bad designs in seconds",
  level: 1,
  minutes: 30,
  importance: 3,
  tags: ["latency", "throughput", "capacity", "estimation", "interview"],
  prereqs: ["back-of-envelope"],
  related: ["core-concepts", "caching-fundamentals", "capacity-planning", "b-tree-vs-lsm", "tradeoff-thinking"],
  summary: "Good design depends on knowing roughly how fast memory, SSD, disk and the network are, and how much one server, database, cache or queue can do. This topic gives the latency ladder, throughput and capacity ballparks (flagged as order-of-magnitude), a way to memorise them, and a method for using them to prune designs before you draw them.",
  sections: [
    {
      id: "intuition",
      title: "Why memorise numbers at all?",
      blocks: [
        { t: "p", text: "A carpenter knows by feel that a 2x4 will span a doorway but not a garage. They do not compute it every time, and they do not propose designs that violate it. A software engineer needs the same feel for machines: is reading a record from another continent a millisecond or a hundred? Can one Redis node hold 50 GB? Will one database absorb 20,000 writes a second? Without that feel you cannot tell a sensible design from a fantasy, and you waste interview minutes on architectures that physics forbids." },
        { t: "p", text: "The numbers also reveal *why* certain patterns exist. Caching exists because memory is about 1,000x faster than SSD and about 1,000,000x faster than a cross-continent round trip. Batching exists because per-request overhead (a network round trip, a disk seek) dwarfs the per-byte cost. Replication across regions is asynchronous by default because the speed of light makes synchronous writes painfully slow. Once you know the ratios, the standard components stop looking like trivia and start looking inevitable." },
        { t: "callout", kind: "warn", title: "These are ballparks, not specifications", text: "Every figure in this topic is an **order of magnitude**, drawn from widely circulated reference tables and typical hardware of the last several years. Hardware improves, cloud instance types differ, and workloads vary by 10x or more. Use the numbers to decide between 'microseconds, milliseconds or hundreds of milliseconds', never to claim a precise value. When you quote one, say 'on the order of'." },
        { t: "p", text: "You will use this topic alongside [[back-of-envelope]] (the recipes) and later in nearly every case study. The goal is not rote memory of 20 figures; it is internalising a **ladder of ratios** and about a dozen capacity anchors." }
      ]
    },
    {
      id: "how-it-works",
      title: "The latency ladder",
      blocks: [
        { t: "p", text: "The most-cited table is the 'latency numbers every programmer should know' list popularised by Jeff Dean, with newer revisions adjusting for faster hardware. The figures below are rounded for today's typical hardware; the ratios between rungs matter more than any single value." },
        { t: "table", head: ["Operation", "Approx. time", "In perspective", "Design implication"], rows: [
          ["CPU register / L1 cache reference", "~1 ns", "1 ns", "Free; never a design concern"],
          ["L2 cache reference", "~3 to 10 ns", "~5 ns", "Free"],
          ["Mutex lock / unlock (uncontended)", "~20 to 50 ns", "~25 ns", "Cheap, but contended locks are not"],
          ["Main memory (RAM) reference", "~100 ns", "100 ns", "The baseline for 'fast'"],
          ["Compress 1 KB with a fast codec", "~2 to 5 microseconds", "~3 us", "Compression is cheap relative to network"],
          ["Send 1 KB over a 1 Gbps network (transmit time)", "~10 us", "~10 us", "Serialisation time is small for small payloads"],
          ["Random read 4 KB from NVMe/SSD", "~20 to 150 us", "~100 us", "1,000x slower than RAM; indexes matter"],
          ["Read 1 MB sequentially from RAM", "~100 to 250 us", "~250 us", "Sequential memory is fast"],
          ["Round trip within the same data centre / zone", "~0.2 to 1 ms", "~500 us", "Each service hop costs this, plus processing"],
          ["Read 1 MB sequentially from SSD", "~0.3 to 1 ms", "~1 ms", "Sequential reads are far cheaper than random"],
          ["Disk (HDD) seek", "~5 to 10 ms", "~10 ms", "Avoid random I/O on spinning disks"],
          ["Read 1 MB sequentially from HDD", "~5 to 20 ms", "~10 ms", "Sequential disk is okay; random is terrible"],
          ["Round trip between regions on one continent", "~30 to 80 ms", "~60 ms", "Do not put this on a synchronous hot path"],
          ["Round trip across continents (e.g. US-Europe)", "~70 to 150 ms", "~100 ms", "Limited by the speed of light in fibre"],
          ["Round trip to the far side of the world", "~150 to 300 ms", "~200 ms", "Use CDNs and regional deployments"]
        ], caption: "Order-of-magnitude latencies. Treat rows as bands: SSD could be 30 us or 120 us depending on device and queueing." },
        { t: "h", text: "Make it human: scale time by one billion" },
        { t: "p", text: "Numbers in nanoseconds are hard to feel. Multiply every latency by one billion so that 1 nanosecond becomes 1 second, and the ratios become tangible." },
        { t: "table", head: ["Operation", "Real time", "If 1 ns were 1 second"], rows: [
          ["L1 cache hit", "1 ns", "1 second"],
          ["RAM access", "100 ns", "100 seconds (under 2 minutes)"],
          ["SSD random read", "150 us", "about 41 hours (1.7 days)"],
          ["Same-DC round trip", "500 us", "about 5.8 days"],
          ["HDD seek", "10 ms", "about 116 days (nearly 4 months)"],
          ["Cross-continent round trip", "150 ms", "about 4.75 years"]
        ], caption: "Checking: 150 ms x 1e9 = 1.5e8 s = 4.75 years. A network round trip across an ocean is like waiting half a decade for something your CPU would fetch from RAM in two minutes." },
        { t: "diagram", dir: "TB", caption: "A request's journey, with typical latency per hop. The network hops, not the CPU or RAM, dominate the total.",
          nodes: [
            { id: "u", label: "User (browser)", kind: "user" },
            { id: "cdn", label: "CDN / edge", kind: "cdn", sub: "~10-40 ms RTT to user" },
            { id: "lb", label: "Load balancer", kind: "lb", sub: "< 1 ms" },
            { id: "app", label: "App server", kind: "service", sub: "~1-10 ms CPU" },
            { id: "cache", label: "Cache (RAM)", kind: "cache", sub: "~0.5 ms incl. network" },
            { id: "db", label: "Database (SSD)", kind: "db", sub: "~1-10 ms query" },
            { id: "far", label: "Cross-region replica", kind: "storage", sub: "~60-150 ms RTT" }
          ],
          edges: [
            { from: "u", to: "cdn", label: "WAN" }, { from: "cdn", to: "lb", label: "origin fetch" },
            { from: "lb", to: "app" }, { from: "app", to: "cache", label: "~0.5 ms" },
            { from: "app", to: "db", label: "on miss" }, { from: "db", to: "far", label: "async replicate", dashed: true }
          ] },
        { t: "h", text: "The five ratios to carry in your head" },
        { t: "list", ordered: true, items: [
          "**Memory vs SSD vs disk:** roughly RAM 100 ns, SSD 100 us, HDD 10 ms. Each step is about 1,000x to 100x slower. This justifies caches and in-memory indexes.",
          "**Same-DC vs cross-region:** 0.5 ms vs 50 to 150 ms, about 100 to 300x. This is why synchronous cross-region calls and writes are avoided.",
          "**Sequential vs random I/O:** on spinning disks, sequential reads can be 100x faster per byte than random; on SSDs the gap narrows but remains meaningful. This is why logs and LSM trees are fast ([[b-tree-vs-lsm]]).",
          "**Network round trip vs processing:** one network hop typically costs more than the CPU work it triggers. Fewer round trips beat faster code.",
          "**Compression vs transmission:** compressing a payload costs microseconds; sending the saved bytes over a WAN saves milliseconds. Compress anything crossing a slow link."
        ] },
        { t: "p", text: "A physical floor is worth knowing: light in optical fibre travels at roughly two-thirds the speed of light in a vacuum, about 200,000 km per second, or around 5 microseconds per kilometre one way. New York to London is about 5,600 km, so the one-way fibre time is at least 28 ms and the round trip at least 56 ms before any routing or queueing; real-world round trips are around 70 to 80 ms. No amount of engineering removes this, which is why multi-region designs must tolerate latency, not hide it." }
      ]
    },
    {
      id: "throughput",
      title: "Throughput and capacity: what one machine can do",
      blocks: [
        { t: "p", text: "Latency tells you how long one operation takes; throughput and capacity tell you how many you can do and how much you can hold. The following anchors are order-of-magnitude figures for a modern, well-configured single node. Real numbers swing widely with hardware, payload size, query complexity and durability settings, so always say 'ballpark' and offer to validate by load testing." },
        { t: "table", head: ["Component", "Ballpark per node", "What shifts it by 10x", "Where it bites"], rows: [
          ["Commodity server memory", "tens of GB to ~1 TB (typical cloud instances 16 GB to a few hundred GB)", "Instance family", "How much hot data fits in RAM"],
          ["Local SSD / NVMe storage capacity", "~1 to tens of TB per node", "Instance type", "Per-node data limit before sharding"],
          ["NVMe sequential throughput", "~1 to 3+ GB/s", "Device and queue depth", "Scans, compaction, backups"],
          ["SATA SSD sequential throughput", "~0.5 GB/s", "Device", "Older or cheaper fleets"],
          ["HDD sequential throughput", "~100 to 200 MB/s", "Rarely changes", "Cold storage, bulk scans"],
          ["Network interface", "10 to 25 Gbps common; 100 Gbps on large instances (1.25 to 12.5 GB/s)", "Instance size", "Egress-heavy services, replication"],
          ["Web or app server (stateless, light logic)", "~1,000 to 10,000+ requests/s per instance", "CPU per request, language, I/O waits", "Compute tier sizing"],
          ["Static file serving (nginx-class)", "~10,000s requests/s per node", "File size, TLS, caching", "Edge and CDN origin"],
          ["Single relational DB node (simple indexed queries)", "~1,000 to 10,000+ queries/s; durable writes ~1,000 to a few 1,000s/s", "Query complexity, schema, hardware, batching", "The first scaling wall"],
          ["Single in-memory cache node (Redis, Memcached; simple get/set)", "~100,000 ops/s (Memcached multi-threaded can be several times higher)", "Command type, payload size, pipelining", "Hot keys; cache cluster sizing"],
          ["Log-structured / wide-column NoSQL node (Cassandra-class)", "~10,000s writes/s per node", "Consistency level, row size, compaction", "Write-heavy ingestion"],
          ["Kafka broker", "~10s to 100s of MB/s per broker, millions of small messages/s across a cluster", "Replication, batching, message size, disk", "Event pipelines ([[kafka-deep-dive]])"],
          ["Object storage (e.g. S3-class)", "Time to first byte tens of ms; very high aggregate throughput; documented per-prefix request limits in the thousands/s", "Request pattern, prefixing", "Media and backups ([[object-storage]])"]
        ], caption: "Capacity anchors. Treat each as a median expectation for a well-tuned node, not a guarantee. Always follow with 'I would verify with a benchmark'." },
        { t: "h", text: "Availability numbers" },
        { t: "p", text: "Availability targets translate directly into allowed downtime. Know the first four by heart: they appear in nearly every NFR discussion." },
        { t: "table", head: ["Availability", "Downtime per year", "Downtime per month (30 d)", "Typical meaning"], rows: [
          ["99% (two nines)", "~3.65 days", "~7.2 hours", "Internal tools, batch systems"],
          ["99.9% (three nines)", "~8.76 hours", "~43.2 minutes", "Standard business services"],
          ["99.99% (four nines)", "~52.6 minutes", "~4.3 minutes", "Critical customer-facing services"],
          ["99.999% (five nines)", "~5.26 minutes", "~26 seconds", "Telecom or payments core; extremely costly"]
        ], caption: "Checking: 365 days x 24 h x 60 min = 525,600 min per year; 0.01 percent of that is 52.56 min. See [[availability-nines]] for composition rules." },
        { t: "callout", kind: "tip", title: "Compose, do not assume", text: "If a request needs three services in series, each 99.9 percent available, the combined availability is about 0.999^3 = 99.7 percent, roughly 26 hours of downtime a year, worse than any single component. Serial dependencies multiply; redundancy in parallel improves ([[availability-nines]])." }
      ]
    },
    {
      id: "pruning",
      title: "Using the numbers to prune designs",
      blocks: [
        { t: "p", text: "The payoff of memorising numbers is **elimination**. Before sketching a component, run three quick tests: does the data fit in memory, can one node sustain the rate, and does the latency budget survive the number of hops? Below are three worked pruning exercises." },
        { t: "h", text: "Test 1: a latency budget" },
        { t: "p", text: "Requirement: a product page must respond within 200 ms at the 99th percentile, for users in the same continent as the region. The proposed design makes the following sequential calls. Let us budget with typical ballparks." },
        { t: "calc", title: "Latency budget for one page request", lines: [
          { label: "User to edge/region round trip", expr: "assume", result: "40 ms" },
          { label: "TLS and connection reuse overhead (warm connection)", expr: "assume", result: "~0 ms" },
          { label: "Load balancer + app request handling", expr: "assume", result: "5 ms" },
          { label: "3 cache lookups, sequential", expr: "3 x 0.5 ms", result: "1.5 ms" },
          { label: "1 database query on SSD (indexed)", expr: "assume", result: "3 ms" },
          { label: "2 calls to other services (RTT 0.5 ms + 3 ms work)", expr: "2 x 3.5 ms", result: "7 ms" },
          { label: "Total (typical case)", expr: "40 + 5 + 1.5 + 3 + 7", result: "56.5 ms" },
          { label: "Add a cross-region call in the path", expr: "56.5 + 80 ms", result: "136.5 ms" },
          { label: "Add 2 retries after a timeout (each +50 ms)", expr: "136.5 + 100", result: "236.5 ms (over budget)" }
        ], note: "The user's network round trip dominates the typical case; internal hops are cheap. A single cross-region call more than doubles latency and, combined with a retry, blows the p99 budget. Conclusion: keep cross-region calls off the synchronous request path (replicate data to each region or serve it asynchronously), parallelise independent calls, and cap retries ([[retries-backoff-jitter]], [[timeouts-load-shedding]])." },
        { t: "h", text: "Test 2: does it fit on one node?" },
        { t: "p", text: "Requirement: user-profile lookups at 300,000 reads per second for 200 million users; each profile is about 1 KB. Total data is 200M x 1 KB = 200 GB, which fits in the memory of one large machine, and in a modest cluster certainly. But throughput is the problem: one cache node handles roughly 100,000 simple operations per second, so 300,000 per second needs at least 3 nodes, and with N+1 plus headroom (run at 60 percent), about 6. The conclusion is **'shard or replicate the cache across about six nodes'**, not 'we need a petabyte cluster' and not 'one Redis is fine'. See [[distributed-cache]] and [[consistent-hashing]]." },
        { t: "h", text: "Test 3: scan time and why batch jobs parallelise" },
        { t: "calc", title: "How long to scan 1 TB?", lines: [
          { label: "Data size", expr: "1 TB", result: "1,000,000 MB" },
          { label: "From one HDD at ~150 MB/s", expr: "1e6 / 150", result: "~6,670 s = ~1.85 hours" },
          { label: "From one NVMe SSD at ~3 GB/s (3,000 MB/s)", expr: "1e6 / 3,000", result: "~333 s = ~5.6 minutes" },
          { label: "From RAM at ~10 GB/s (illustrative)", expr: "1e6 / 10,000", result: "100 s" },
          { label: "Spread over 100 nodes, each HDD at 150 MB/s", expr: "10,000 MB / 150", result: "~67 s per node" },
          { label: "Network transfer of 1 TB over 10 Gbps (1,250 MB/s)", expr: "1e6 / 1,250", result: "800 s = ~13 minutes" }
        ], note: "A single disk scanning a terabyte takes about two hours, which is why analytic systems split data across many disks and nodes and scan in parallel ([[batch-processing]], [[olap-data-warehouse]]). Also note that moving data over the network can be as slow as reading it, so batch frameworks move compute to data where they can. All throughputs here are rounded assumptions." },
        { t: "h", text: "A pruning checklist" },
        { t: "list", ordered: false, items: [
          "**Fits in RAM?** If the hot data is under about 100 GB, one cache or in-memory store can hold it; you may not need to partition the data, only to replicate for throughput.",
          "**Fits on one disk?** If total data is under a few TB, a single database node holds it; sharding is about write or read *rate*, or growth, not size alone.",
          "**Rate within one node?** Compare required QPS with the 1,000 to 10,000+ per DB node and 100,000 per cache node anchors. If you are under 10 percent of them, do not add machinery.",
          "**Latency hops?** Count sequential network hops. At 0.5 ms each inside a data centre, 20 sequential hops is 10 ms (fine); one cross-region hop is 60 to 150 ms (not fine).",
          "**Bytes out?** Divide required egress by 10 or 25 Gbps per server. Anything beyond a few hundred Gbps is a CDN problem."
        ] },
        { t: "sequence", caption: "Pruning in action: how a candidate uses numbers to reject a proposed component, aloud.",
          actors: [{ id: "c", label: "Candidate" }, { id: "i", label: "Interviewer" }],
          steps: [
            { from: "i", to: "c", text: "Should we shard the database?" },
            { from: "c", to: "i", text: "Let me check: 500 writes per second peak, 2 TB over five years.", note: "Quote the numbers" },
            { from: "c", to: "i", text: "One primary handles low thousands of durable writes a second, and 2 TB fits on one node.", note: "Compare to anchors" },
            { from: "c", to: "i", text: "So no sharding yet; I would use a primary with replicas for availability and reads.", note: "Decision" },
            { from: "c", to: "i", text: "I would revisit at about 5,000 writes per second or 10 TB, and shard by user id.", note: "Name the trigger" }
          ] }
      ]
    },
    {
      id: "variants",
      title: "How the numbers shift: hardware, cloud and workload",
      blocks: [
        { t: "p", text: "Numbers drift. SSDs replaced disks for most online workloads, network speeds climbed from 1 to 25 to 100 Gbps, and memory per node grew into the terabytes. What stays stable are the **ratios and the physics**: the speed of light, the gap between memory and storage, and the cost of a round trip relative to computation. A candidate who says 'disks seek in 10 ms' for a database on NVMe sounds dated; a candidate who says 'on SSD a random read is around a hundred microseconds, still a thousand times slower than RAM' sounds current." },
        { t: "compare", title: "Cloud instance vs bare metal vs managed service", items: [
          { name: "Cloud VM", pros: ["Elastic; many sizes", "Network and disk characteristics published per instance type"], cons: ["Noisy neighbours add latency variance", "Network-attached disks add 0.5 to a few ms compared with local NVMe"], useWhen: "Default. Use published instance specs as your anchors, and note that network-attached storage is slower than local." },
          { name: "Bare metal / dedicated", pros: ["Predictable latency", "High local NVMe throughput"], cons: ["Slow to scale", "More operational burden"], useWhen: "Very latency-sensitive or very high-throughput storage systems." },
          { name: "Managed services (DynamoDB, managed Redis, etc.)", pros: ["Capacity documented and scalable by configuration", "Lower operational load"], cons: ["Limits are service-specific (per-partition, per-key throughput)", "Latency includes the service's network hop"], useWhen: "When time to market matters; read the service's published quotas and use them as anchors instead of generic figures." }
        ] },
        { t: "h", text: "Workload shapes the same hardware differently" },
        { t: "p", text: "The same database node can do 50,000 point reads per second on cached, indexed keys and 50 per second on full-table scans with joins. The same cache node does 100,000 get/set per second at 100-byte values and a tenth of that for 100-KB values because bandwidth becomes the limit. When you quote a capacity figure, attach the workload: 'about 10,000 simple indexed reads per second' rather than 'about 10,000 queries'." },
        { t: "h", text: "Tail latency widens the numbers" },
        { t: "p", text: "The table gives typical values. At p99 or p99.9, delays from garbage collection, queueing, retransmits and noisy neighbours can be 10x to 100x the median. A service that calls 10 backends in parallel experiences the slowest of ten, so its p50 is closer to their p90. Budget with percentiles, not averages ([[core-concepts]])." }
      ]
    },
    {
      id: "tradeoffs",
      title: "Trade-offs and limits of using memorised numbers",
      blocks: [
        { t: "compare", title: "Anchors vs benchmarks", items: [
          { name: "Rule-of-thumb anchors", pros: ["Instant; lets you prune in an interview or early design meeting", "Order-of-magnitude is usually enough to pick an architecture"], cons: ["Can be off by 10x for your workload", "Can embed outdated hardware assumptions"], useWhen: "Interviews, early design, sanity checks." },
          { name: "Load test your actual workload", pros: ["Real numbers for your schema, payloads and configuration", "Finds the true bottleneck"], cons: ["Takes time, needs infrastructure and realistic data", "Not available in a 45-minute interview"], useWhen: "Before committing to a capacity plan or a technology ([[capacity-planning]])." }
        ] },
        { t: "p", text: "In an interview, bridge them: give the anchor and say how you would confirm. 'A single Postgres node typically sustains thousands of simple queries a second; I would load-test our actual queries before relying on that.' This is accurate, humble and shows engineering maturity." },
        { t: "callout", kind: "warn", title: "Beware false precision in both directions", text: "Reciting 'Redis does exactly 110,000 ops per second' sounds knowledgeable but is wrong as a general claim. So is 'databases can do a million writes per second'. Interviewers prefer 'about 100,000 on the order of; depends on payload and pipelining'." },
        { t: "h", text: "Where do these numbers come from?" },
        { t: "list", ordered: false, items: [
          "**The latency table:** originated in talks by Jeff Dean at Google and spread widely; community versions such as the Colin Scott interactive page extrapolate to recent years.",
          "**Throughput figures:** vendor benchmarks, engineering blogs, and common production experience. For example Redis publishes benchmark guidance; Kafka's documentation and engineering posts give throughput patterns; cloud providers publish per-instance network and disk limits.",
          "**Availability:** pure arithmetic from percentages.",
          "**Your own measurements:** best source. In real work, replace any anchor with a measurement as soon as you can."
        ] }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview: how to use and say the numbers",
      blocks: [
        { t: "callout", kind: "interview", title: "Spoken: a 30-second numbers statement", text: "\"Some ballparks I will use: RAM access is about 100 nanoseconds, an SSD random read about 100 microseconds, a round trip inside a data centre about half a millisecond, and across regions 50 to 150 milliseconds. A single database node typically does thousands of simple queries a second, a cache node around 100,000. So at 500 writes a second I do not need to shard; and I will keep any cross-region call off the synchronous path.\"" },
        { t: "p", text: "How to deploy them in the stages of the framework ([[interview-framework]]):" },
        { t: "list", ordered: false, items: [
          "**Estimation stage:** after computing QPS and storage, compare to per-node anchors and state whether one node suffices.",
          "**High-level design:** justify caches ('memory is a thousand times faster than disk'), CDNs and regional placement with latency numbers.",
          "**Deep dive:** use sequential-versus-random I/O to justify log-structured storage or batch writes; use round-trip costs to justify batching and pipelining.",
          "**Failure and scale:** use the availability table to translate targets into downtime and show composition of serial dependencies."
        ] },
        { t: "p", text: "Likely follow-ups: 'how fast is a cross-region write if synchronous?' (at least one round trip, 60 to 150 ms, so replication is usually async or confined to a few regions), 'why not just put everything in memory?' (cost per GB, durability, and the need for a persistence story), and 'how many requests can one node handle?' (give an anchor, then say it depends on workload and you would load-test)." },
        { t: "callout", kind: "sde2", title: "SDE-2 signal", text: "Using a number to say 'no' is the strongest move. 'At 300 writes a second we do not need Kafka in the write path' is more impressive than adding Kafka. Seniors cut unnecessary components with evidence." }
      ]
    },
    {
      id: "memorise",
      title: "How to memorise this without rote",
      blocks: [
        { t: "p", text: "You do not need 40 numbers. Memorise a **scaffold** and let everything else hang from it." },
        { t: "steps", title: "A memorisation scaffold", items: [
          { title: "1. The three-step storage ladder", text: "RAM 100 ns, SSD 100 us (x1,000), disk 10 ms (x100). Remember it as 'nano, micro, milli' stepping up in thousands, ignoring the mid-values." },
          { title: "2. The network triple", text: "Same machine room 0.5 ms, same continent about 50 ms, across oceans about 100 to 150 ms. Remember '0.5, 50, 150' and the fact that each is about 100x or 3x the previous." },
          { title: "3. The capacity quartet", text: "Server RAM tens to hundreds of GB; database node thousands of QPS; cache node about a hundred thousand ops per second; NIC 10 to 25 Gbps. Remember '1k, 100k, 10G' as database, cache and network." },
          { title: "4. The availability trio", text: "99.9 is about 9 hours a year, 99.99 about 52 minutes, 99.999 about 5 minutes. Each extra nine divides by 10." },
          { title: "5. The day ladder", text: "1M per day is about 12 per second. Combined with the earlier topic [[back-of-envelope]], this is the core of all conversions." }
        ] },
        { t: "p", text: "Rehearse with flash cards, but even better, use them in practice problems: every time you solve a mock design, write down which anchors you used. After five or six mocks they become reflexive. The deck at the end of this topic is built for spaced repetition." }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls and misconceptions",
      blocks: [
        { t: "list", ordered: false, items: [
          "**Treating the table as law.** Quoting 'disk seek is 10 ms' for an NVMe-backed database is stale; saying 'an SSD does a million IOPS' without the context of queue depth and block size is misleading.",
          "**Ignoring the network hop on 'fast' stores.** Redis answers in microseconds inside the process, but from your app server it costs a network round trip of about half a millisecond. The hop, not Redis, is the cost.",
          "**Forgetting serialisation.** Serialising and deserialising large payloads (JSON for megabyte documents) can cost more than the network transfer. Binary formats and smaller payloads help ([[grpc-protobuf]]).",
          "**Assuming 'in-memory' means durable or free.** RAM costs roughly an order of magnitude more per GB than SSD and loses data on restart unless persisted.",
          "**Confusing latency and throughput.** A pipe can have 100 ms latency and 10 Gbps throughput. Doubling bandwidth does not halve latency ([[core-concepts]]).",
          "**Sequential thinking about parallel calls.** Fan-out latency is the max of the calls, not the sum, but also the slowest of many, so tail effects grow with fan-out.",
          "**Overusing synchronous cross-region calls.** At 80 ms per call, five sequential calls cost 400 ms. Replicate data or call in parallel.",
          "**Misplacing a decimal in throughput.** 100,000 versus 1,000,000 ops per second changes the number of cache nodes by 10x. Double-check and say your assumption."
        ] }
      ]
    }
  ],
  takeaways: [
    "Memorise a ladder of ratios, not a table: RAM about 100 ns, SSD about 100 us, HDD seek about 10 ms; same-DC round trip about 0.5 ms; cross-region 50 to 150 ms.",
    "All these values are order-of-magnitude ballparks that drift with hardware; the ratios and the speed-of-light floor are what stay stable. Say 'on the order of'.",
    "Network round trips usually cost more than the computation they trigger, so fewer hops and batching beat faster code; keep cross-region calls off the synchronous hot path.",
    "Capacity anchors: a DB node does thousands of simple queries per second, a cache node about 100,000 operations per second, a server NIC 10 to 25 Gbps, RAM tens to hundreds of GB per node.",
    "Availability to downtime: 99.9% is about 8.8 hours a year, 99.99% about 53 minutes, 99.999% about 5 minutes; serial dependencies multiply availabilities downward.",
    "Use numbers to prune: if data fits in RAM or one disk and the rate is under 10 percent of one node's anchor, do not add sharding, Kafka or heavy machinery.",
    "Percentiles matter: tail latency can be 10x to 100x the median, and parallel fan-out makes you wait for the slowest call.",
    "Pair every anchor with how you would verify it (load test), and replace it with measured data in real projects."
  ],
  interviewQuestions: [
    {
      q: "Why is caching so effective, in terms of numbers you know?",
      level: "SDE-2",
      hint: "Compare memory latency with storage and network latency, then mention hit rate.",
      answer: [
        "RAM access is about 100 ns, SSD random read about 100 us, a database query typically 1 to 10 ms including network, and a cross-region fetch 50 to 150 ms: caches turn the slow rungs into the fast ones.",
        "Effective latency is hit rate x cache latency + miss rate x backend latency; at a 95 percent hit rate with 0.5 ms cache and 5 ms backend, the average is 0.95 x 0.5 + 0.05 x 5 = 0.725 ms, roughly 7x better than the backend alone.",
        "It also protects the database: 95 percent hits mean the database sees 1/20 of the reads.",
        "Costs: invalidation, staleness, extra hop and memory cost. See [[caching-fundamentals]]."
      ]
    },
    {
      q: "A teammate proposes synchronous replication of every write to a second region 80 ms away. What is your reaction?",
      level: "SDE-2",
      hint: "Quantify the write latency; talk about alternatives.",
      answer: [
        "A synchronous write cannot complete before at least one cross-region round trip, so every write pays about 80 ms extra (plus processing), and availability depends on the remote region too.",
        "That may be unacceptable for latency-sensitive paths, and it couples availability: if the remote region is unreachable, writes either block or must be relaxed.",
        "Alternatives: asynchronous replication (low latency, small potential data loss on failover, replication lag), or synchronous replication across zones within a region (about 1 ms) for durability, with async cross-region for disaster recovery.",
        "Choose by RPO and latency requirements; see [[replication]] and [[multi-region-architecture]]."
      ]
    },
    {
      q: "You need 200,000 reads per second on small objects. How many Redis-class cache nodes do you need and what else do you check?",
      level: "SDE-2",
      hint: "Use the per-node anchor, add headroom, check hot keys and memory.",
      answer: [
        "At roughly 100,000 simple ops per second per node, you need at least 2 for raw throughput; with 60 percent target utilisation about 4, and one or two spares for failure, around 5 to 6.",
        "Check memory: the dataset size divided by per-node RAM; check key distribution because a hot key can overload one node regardless of cluster size ([[cache-pitfalls]]).",
        "Check network: 200,000 x object size; at 1 KB that is 200 MB/s, well within a 10 Gbps NIC.",
        "State that the anchor is a ballpark and confirm with a benchmark using real payload sizes and pipelining."
      ]
    },
    {
      q: "Your service has a 99.99 percent availability target but depends on three other services in series, each promising 99.9 percent. Is it achievable?",
      level: "SDE-2",
      hint: "Multiply availabilities; think about degradation.",
      answer: [
        "In series: 0.999 x 0.999 x 0.999 is about 0.997, so the best you can promise is about 99.7 percent, far below 99.99 percent.",
        "To reach the target, break the hard dependency: cache or replicate data so you can serve when a dependency is down, degrade gracefully (serve stale or partial results), use timeouts, retries with backoff and circuit breakers, or add redundancy for the dependencies.",
        "Clarify which functionality really needs 99.99 percent and design that path with minimal dependencies.",
        "Link: [[availability-nines]], [[circuit-breaker-bulkhead]]."
      ]
    }
  ],
  quiz: [
    {
      q: "A teammate designs an API where each request triggers 8 sequential calls to services in the same data centre. Each call takes about 0.5 ms of network plus 2 ms of work. Roughly what is the added latency and is it a concern for a 200 ms target?",
      options: [
        "About 20 ms; not a concern on its own, though parallelising independent calls would help.",
        "About 800 ms; it blows the budget.",
        "About 4 ms; negligible.",
        "About 200 ms; it consumes the entire budget."
      ],
      answer: 0,
      explain: "Each call is about 2.5 ms, so 8 sequential calls cost about 20 ms. That fits a 200 ms budget, but the habit of chaining calls multiplies tail latency, and parallelising independent calls is cheap insurance. If the calls were cross-region at 80 ms each, the same chain would cost 640 ms, which is the real concern."
    },
    {
      q: "You are told to place a hot read path's dataset (80 GB, read 50,000 times per second) on a single database node serving from SSD. Which analysis is most sound?",
      options: [
        "Fine: 50,000 reads per second is far under the SSD's capacity, so nothing else is needed.",
        "Impossible: databases cannot serve more than 100 reads per second.",
        "Likely strained: 50,000 reads/s is above the low-thousands-to-10,000 typical for a DB node, but the 80 GB hot set fits in RAM, so put a cache in front, or replicate.",
        "Move the data to a different continent to reduce load."
      ],
      answer: 2,
      explain: "Compare required rate with the per-node anchor: 50,000 is several times what a single DB node typically sustains for queries, but 80 GB fits in cache memory, so a cache layer (or read replicas) handles it cheaply. Option 0 confuses raw disk IOPS with query throughput; option 1 is false; moving continents adds latency."
    },
    {
      q: "A service promises 99.99% availability. How much downtime per month (30 days) does that allow?",
      options: [
        "About 26 seconds",
        "About 4.3 minutes",
        "About 43 minutes",
        "About 7.2 hours"
      ],
      answer: 1,
      explain: "30 days is 43,200 minutes; 0.01 percent of that is 4.32 minutes. 26 seconds corresponds to five nines, 43 minutes to three nines, and 7.2 hours to two nines. Each added nine divides allowed downtime by ten."
    },
    {
      q: "Your design stores a user's session in a database in Virginia, and users in Singapore hit it on every request. Roughly what is the unavoidable extra latency per request?",
      options: [
        "About 1 ms, since data centres are fast.",
        "About 5 ms, due to routing.",
        "About 200 ms or more for a round trip, set mostly by the speed of light in fibre and routing distance.",
        "None, if the database is on SSD."
      ],
      answer: 2,
      explain: "A US-East to Singapore round trip is typically on the order of 200 ms or more. Storage speed is irrelevant to a physics-bound network round trip. The fix is to place sessions near users (regional stores or signed tokens), not to speed up the database."
    },
    {
      q: "Which statement about a Redis-class cache node is the most defensible in an interview?",
      options: [
        "It handles exactly 110,000 operations per second.",
        "It can handle on the order of 100,000 simple operations per second, depending on value size and pipelining; I would benchmark with our payloads.",
        "It can handle millions of operations per second regardless of workload.",
        "It can handle around 100 operations per second, since it is single-threaded."
      ],
      answer: 1,
      explain: "A hedged order-of-magnitude with the main variables named is both accurate and credible. Exact figures are false precision, 'millions regardless' ignores payload and bandwidth limits, and 'single-threaded so 100 ops per second' misunderstands that in-memory single-threaded servers are still very fast for small operations."
    },
    {
      q: "Reading a 1 MB object takes 10 ms from an HDD sequentially, but an application issues 100 random 4 KB reads from the same HDD for a different query. Which statement best describes the expected outcome?",
      options: [
        "About the same time, since fewer bytes are read overall.",
        "Much faster, since 400 KB is less than 1 MB.",
        "Roughly 1 second, because each random read needs a seek of around 10 ms, so random access can be vastly slower than sequential for fewer bytes.",
        "Impossible to estimate without a benchmark."
      ],
      answer: 2,
      explain: "100 seeks x about 10 ms is about 1 second, 100x slower than reading 1 MB sequentially despite touching a fraction of the bytes. This sequential-versus-random gap is why indexes, log-structured storage and SSDs matter. Benchmarks refine the number but the order of magnitude is knowable from the seek time."
    }
  ],
  flashcards: [
    { front: "RAM vs SSD vs HDD access latency.", back: "RAM about 100 ns, SSD random read about 100 us (20 to 150 us), HDD seek about 10 ms. Each tier is roughly 100 to 1,000x slower than the previous." },
    { front: "Typical round-trip times by distance.", back: "Same data centre about 0.5 ms; same continent about 30 to 80 ms; across oceans about 100 to 150 ms; far side of the world 150 to 300 ms." },
    { front: "Why can you not make cross-ocean latency arbitrarily low?", back: "Light in fibre travels about 200,000 km/s (about 5 us per km), so NYC-London is at least about 56 ms round trip before routing." },
    { front: "Ballpark capacity of a single database node.", back: "Thousands to ten-thousand-plus simple indexed queries per second; fewer for complex queries and durable writes. Always say 'order of magnitude' and load-test." },
    { front: "Ballpark capacity of one Redis or Memcached node.", back: "On the order of 100,000 simple operations per second, limited by payload size, command mix and network." },
    { front: "Network interface speeds on typical servers.", back: "10 to 25 Gbps common, 100 Gbps on large instances. 10 Gbps is 1.25 GB/s." },
    { front: "Downtime per year for 99.9%, 99.99%, 99.999%.", back: "About 8.76 hours, 52.6 minutes, 5.26 minutes. Each extra nine divides downtime by 10." },
    { front: "Availability of three serial dependencies at 99.9% each.", back: "About 0.999^3 = 99.7 percent, so about 26 hours of downtime a year. Serial dependencies multiply availabilities." },
    { front: "Sequential vs random I/O on HDD.", back: "Sequential reads run around 100 to 200 MB/s while a random read costs a seek of about 10 ms; random can be 100x slower per byte. Motivates logs and LSM trees." },
    { front: "Three fast tests to prune a design.", back: "Does the hot data fit in RAM or one disk? Is the required rate under about 10 percent of one node's capacity? Does the latency budget survive the hop count?" },
    { front: "How long to scan 1 TB from one HDD vs NVMe?", back: "HDD at about 150 MB/s takes about 1.85 hours; NVMe at about 3 GB/s takes about 5.6 minutes. Parallelise across nodes to cut further." }
  ],
  resources: [
    { title: "Latency numbers every programmer should know", url: "https://gist.github.com/jboner/2841832", type: "article", author: "Jeff Dean (gist by Jonas Boner)", why: "The original-style table, short and canonical; use it to see the ratios, not as exact specs.", free: true },
    { title: "Interactive latency numbers", url: "https://colin-scott.github.io/personal_website/research/interactive_latency.html", type: "tool", author: "Colin Scott", why: "Shows how each latency number has changed by year, which teaches that ratios are stable while absolutes drift.", free: true },
    { title: "The Tail at Scale", url: "https://research.google/pubs/the-tail-at-scale/", type: "paper", author: "Jeffrey Dean and Luiz Andre Barroso", why: "Why p99 behaviour and fan-out dominate user-visible latency in large systems.", free: true },
    { title: "Designing Data-Intensive Applications", url: "https://dataintensive.net/", type: "book", author: "Martin Kleppmann", why: "Chapter 1 on describing load and performance gives the percentile framing used alongside these numbers.", free: false },
    { title: "Amazon Builders' Library", url: "https://aws.amazon.com/builders-library/", type: "article", author: "Amazon engineers", why: "Production-grade articles on timeouts, retries and load shedding that apply these latency numbers to real design.", free: true }
  ]
});
