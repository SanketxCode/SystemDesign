SDH.addTopic({
  id: "core-concepts",
  track: "start",
  kind: "concept",
  title: "Core Concepts: Latency, Throughput, Availability, Scalability",
  subtitle: "The shared vocabulary of system design, with the intuitions and the numbers that separate similar-sounding ideas",
  level: 1,
  minutes: 35,
  importance: 3,
  tags: ["latency", "throughput", "availability", "scalability", "consistency", "durability"],
  prereqs: [],
  related: ["numbers-every-engineer-knows", "requirements-gathering", "tradeoff-thinking", "availability-nines", "cap-theorem", "slo-sla-sli", "vertical-vs-horizontal"],
  summary: "Latency, throughput, availability, reliability, scalability, consistency, durability and fault tolerance are used loosely in everyday talk but precisely in system design. This topic defines each with an analogy, shows how they relate and conflict, uses percentiles and simple formulas, and prepares you to use the words correctly in an interview.",
  sections: [
    {
      id: "intuition",
      title: "The intuition: a coffee shop with a queue",
      blocks: [
        { t: "p", text: "Picture a coffee shop. A customer's **latency** is how long they wait from ordering to holding the cup: say 3 minutes. The shop's **throughput** is how many cups it makes per hour: say 120. These are different things. A shop with two baristas working in parallel can double throughput without making any single coffee faster. A shop with a faster espresso machine reduces latency of each coffee. Confusing the two is the most common vocabulary error in system design." },
        { t: "p", text: "Now stretch the analogy. Some days the espresso machine breaks and the shop is closed: that is an **availability** problem. Even when open, if the shop sometimes makes the wrong drink or loses orders, that is a **reliability** problem. If a lunch rush arrives and the shop can add two more baristas and a second machine to keep the same wait, it is **scalable**. If two cashiers disagree about whether your loyalty card has 9 or 10 stamps, that is **consistency**. If a fire destroys the till and the day's records are gone, that was **durability** failing. If the shop keeps serving coffee while one barista is sick, it is **fault tolerant**." },
        { t: "p", text: "Each of these properties is something you can state as a requirement, measure and buy with engineering effort. And most of them cost something in terms of the others: strong consistency can raise latency, extra redundancy raises cost, and high throughput techniques such as batching can hurt latency. System design interviews are largely about stating the properties you need, and choosing which to give up when they conflict. [[requirements-gathering]] shows how to elicit them; this topic defines them precisely." },
        { t: "diagram", dir: "LR", caption: "The properties as questions you ask about a system: each has a measurement and a typical lever to improve it.",
          nodes: [
            { id: "sys", label: "The system", kind: "service" },
            { id: "lat", label: "Latency", kind: "cache", sub: "how long one request takes" },
            { id: "thr", label: "Throughput", kind: "gateway", sub: "how many per second" },
            { id: "av", label: "Availability", kind: "lb", sub: "is it up when needed?" },
            { id: "rel", label: "Reliability", kind: "worker", sub: "does it do the right thing?" },
            { id: "sc", label: "Scalability", kind: "queue", sub: "does it keep up as load grows?" },
            { id: "con", label: "Consistency", kind: "db", sub: "do readers agree?" },
            { id: "dur", label: "Durability", kind: "storage", sub: "is saved data kept?" }
          ],
          edges: [
            { from: "sys", to: "lat" }, { from: "sys", to: "thr" }, { from: "sys", to: "av" }, { from: "sys", to: "rel" },
            { from: "sys", to: "sc" }, { from: "sys", to: "con" }, { from: "sys", to: "dur" }
          ] }
      ]
    },
    {
      id: "how-it-works",
      title: "Latency vs throughput (and Little's law)",
      blocks: [
        { t: "p", text: "**Latency** is the time one operation takes from request to response, measured in milliseconds. **Throughput** is how many operations complete per unit time, measured in requests per second (RPS or QPS), messages per second or MB per second. A highway makes the distinction vivid: latency is the travel time for one car, throughput is cars per hour passing a point. Adding lanes raises throughput; raising the speed limit lowers latency." },
        { t: "table", head: ["", "Latency", "Throughput"], rows: [
          ["Question", "How long does one request take?", "How many requests can we complete per second?"],
          ["Units", "ms, seconds", "requests/s, MB/s"],
          ["Improved by", "Caching, locality, faster algorithms, fewer hops, async for non-critical work", "Parallelism, more machines, batching, pipelining"],
          ["Hurt by", "Network distance, disk I/O, lock contention, queueing", "Bottleneck resources, serial sections, coordination"],
          ["User perception", "Directly felt: page load, button response", "Felt only when it saturates: errors and slowdowns at peak"]
        ] },
        { t: "p", text: "They interact. **Batching** trades latency for throughput: sending 100 messages in one network call is far more efficient per message, but each message waits for the batch to fill. **Queueing** is the other link: as a server approaches its throughput limit, requests wait in line and latency rises sharply, not linearly. A server at 50 percent utilisation may respond in 10 ms and the same server at 95 percent may take several times longer, with tails much worse. This is why capacity planning targets 50 to 70 percent utilisation at peak ([[capacity-planning]])." },
        { t: "h", text: "Little's law: connecting concurrency, throughput and latency" },
        { t: "p", text: "A beautifully simple relation holds for any stable system: **average number in the system = arrival rate x average time in the system** (L = lambda x W). It lets you convert between throughput and the concurrency you must support." },
        { t: "calc", title: "Little's law in practice", lines: [
          { label: "Target throughput", expr: "assumption", result: "2,000 requests/s" },
          { label: "Average latency per request", expr: "assumption", result: "150 ms = 0.15 s" },
          { label: "Requests in flight (concurrency)", expr: "2,000 x 0.15", result: "300" },
          { label: "Threads per server if each handles 1 request at a time", expr: "assumption", result: "100 threads" },
          { label: "Servers needed (concurrency only)", expr: "300 / 100", result: "3, plus headroom (about 5)" },
          { label: "If latency doubles to 300 ms (same throughput)", expr: "2,000 x 0.3", result: "600 in flight: twice the capacity needed" },
          { label: "If throughput doubles to 4,000 req/s at the original 150 ms", expr: "4,000 x 0.15", result: "600 in flight: also twice the capacity needed" }
        ], note: "Two lessons. First, a slow dependency silently multiplies the concurrency you need: when a downstream service goes from 150 ms to 300 ms, the same traffic needs twice as many in-flight requests, threads and connections, which is how one slow service exhausts thread pools upstream ([[circuit-breaker-bulkhead]], [[timeouts-load-shedding]]). Second, you can size connection pools and thread counts directly from throughput and latency." },
        { t: "sequence", caption: "Why latency rises sharply near saturation: requests queue behind each other.",
          actors: [{ id: "c", label: "Clients" }, { id: "q", label: "Request queue" }, { id: "s", label: "Server" }],
          steps: [
            { from: "c", to: "q", text: "Arrival rate below capacity: requests handled almost immediately", note: "Utilisation ~50%: queue is usually empty" },
            { from: "q", to: "s", text: "Dequeue, service time ~10 ms" },
            { from: "c", to: "q", text: "Arrival rate approaches capacity: bursts overlap", note: "Utilisation ~95%: queue often non-empty" },
            { from: "q", to: "s", text: "Each request waits for those ahead; waiting time can dwarf service time" },
            { from: "s", to: "c", text: "Latency spikes, then timeouts and retries add more load", dashed: true, note: "Retry storms make it worse" }
          ] }
      ]
    },
    {
      id: "percentiles",
      title: "Percentiles and tail latency",
      blocks: [
        { t: "p", text: "An **average** latency hides what users actually feel. Latency distributions have a long right tail: most requests are fast and a few are very slow (garbage-collection pauses, cold caches, queueing, a retry after a timeout). Systems are therefore described with **percentiles**: p50 (median) means half of requests are faster than this, p95 means 95 percent are, p99 means 99 percent are, and p99.9 means 999 of 1,000 are. Percentiles answer 'how bad is the experience for the unluckiest 1 percent?'." },
        { t: "calc", title: "Why the mean misleads", lines: [
          { label: "Requests observed", expr: "1,000", result: "1000" },
          { label: "Fast requests (100 ms each)", expr: "985 x 100 ms", result: "98,500 ms" },
          { label: "Slow requests (5,000 ms each)", expr: "15 x 5,000 ms", result: "75,000 ms" },
          { label: "Mean latency", expr: "(98,500 + 75,000) / 1,000", result: "173.5 ms" },
          { label: "p50 (median)", expr: "500th fastest", result: "100 ms" },
          { label: "p99", expr: "990th fastest (slow ones are the top 1.5%)", result: "5,000 ms" },
          { label: "Fraction of users who see a slow request at least once in 10 requests", expr: "1 - 0.985^10", result: "~14%" }
        ], note: "The mean of 173 ms describes nobody: most users saw 100 ms and 1.5 percent saw 5 seconds. The p50 hides the problem, the p99 reveals it. Because users issue many requests per session, a 1.5 percent slow rate affects roughly 1 in 7 users within ten requests (1 - 0.985^10 = 0.141)." },
        { t: "h", text: "Tail amplification in fan-out" },
        { t: "p", text: "A request that fans out to many backends is slow if *any* of them is slow. If each backend has a 1 percent chance of being slow (its p99 is the slow value), the chance that at least one of N parallel calls is slow is 1 - 0.99^N." },
        { t: "table", head: ["Backends called in parallel (N)", "P(at least one slow call)", "Meaning"], rows: [
          ["1", "1.0%", "Your p99 is the backend's p99"],
          ["10", "9.6% (1 - 0.99^10 = 0.0956)", "Roughly 1 in 10 requests sees a backend's p99 behaviour"],
          ["100", "63.4% (1 - 0.99^100 = 0.634)", "Most requests see at least one slow backend"]
        ], caption: "Fan-out turns rare backend slowness into common user-visible slowness. This is the core observation of 'The Tail at Scale' (see resources)." },
        { t: "p", text: "Mitigations include hedged requests (send a duplicate after a short delay and use the first answer), tight timeouts, load shedding, and keeping fan-out narrow. Service level objectives are therefore expressed in percentiles: 'p99 under 300 ms over 30 days' ([[slo-sla-sli]], [[observability]])." },
        { t: "callout", kind: "interview", title: "Say percentiles, not averages", text: "In an interview, replace 'the latency should be low' with 'p50 under 50 ms and p99 under 300 ms'. It shows you know averages hide tails, and it gives you something concrete to design against." }
      ]
    },
    {
      id: "availability",
      title: "Availability vs reliability",
      blocks: [
        { t: "p", text: "**Availability** is the fraction of time a system is able to serve requests: uptime / (uptime + downtime). It is usually quoted in 'nines'. **Reliability** is the probability that the system performs its function **correctly** over a period; it includes correctness, not just being up. A system that responds quickly with wrong data is available but not reliable. A system that is down for a minute but never corrupts data may be reliable but not highly available." },
        { t: "table", head: ["Availability", "Downtime per year", "Downtime per 30-day month"], rows: [
          ["99%", "~3.65 days", "~7.2 hours"],
          ["99.9%", "~8.76 hours", "~43 minutes"],
          ["99.99%", "~52.6 minutes", "~4.3 minutes"],
          ["99.999%", "~5.26 minutes", "~26 seconds"]
        ], caption: "Each additional nine cuts allowed downtime by 10x and typically costs much more than 10x in redundancy, automation and process." },
        { t: "p", text: "Two formulas cover most interview reasoning. **Series** (all components needed): availability is the product, so it gets worse. **Parallel** (any one of redundant components suffices): unavailability is the product, so it gets better, assuming failures are independent." },
        { t: "calc", title: "Composing availability", lines: [
          { label: "Three services in series, each 99.9%", expr: "0.999 x 0.999 x 0.999", result: "0.997 = 99.7% (~26 hours/year down)" },
          { label: "One server at 99%", expr: "single", result: "99% available" },
          { label: "Two such servers in parallel (independent)", expr: "1 - (0.01 x 0.01)", result: "1 - 0.0001 = 99.99%" },
          { label: "Three in parallel", expr: "1 - 0.01^3", result: "99.9999%" },
          { label: "Same two servers if they share one power supply and switch at 99.9%", expr: "~min(99.99%, 99.9%)", result: "~99.9%: shared dependency caps it" }
        ], note: "Redundancy is powerful only if failures are independent and failover works. A shared database, a shared deployment pipeline or a shared region silently becomes the real ceiling. The simulator below lets you compose components and see the resulting availability ([[availability-nines]])." },
        { t: "viz", id: "availability-calculator", caption: "Combine components in series and parallel and see how overall availability, nines and yearly downtime change." },
        { t: "callout", kind: "note", title: "Related terms", text: "**SLI** is a measured indicator (for example fraction of requests under 300 ms). **SLO** is the target for it (99.9 percent). **SLA** is a contract with consequences if missed. **MTBF** (mean time between failures) and **MTTR** (mean time to repair) give availability = MTBF / (MTBF + MTTR); reducing MTTR through fast detection and rollback is often cheaper than raising MTBF ([[slo-sla-sli]])." }
      ]
    },
    {
      id: "scalability",
      title: "Scalability",
      blocks: [
        { t: "p", text: "A system is **scalable** if, as load grows, you can keep performance acceptable by adding resources, without a redesign and at a proportionate cost. It is not about being fast now; it is about the **shape of the curve** when load doubles. Two directions exist. **Vertical scaling** (scale up) means a bigger machine: easy, no code change, but with a ceiling and a single point of failure. **Horizontal scaling** (scale out) means more machines: near-unlimited ceiling, but it requires the application to be stateless or partitionable and introduces coordination, partial failure and consistency challenges ([[vertical-vs-horizontal]], [[stateless-vs-stateful]])." },
        { t: "table", head: ["", "Vertical (scale up)", "Horizontal (scale out)"], rows: [
          ["How", "Bigger CPU, more RAM, faster disk", "More machines behind a load balancer or partitioned data"],
          ["Pros", "Simple, no distributed-system problems, great for databases up to a point", "Near-linear capacity growth, fault tolerance from redundancy, commodity hardware"],
          ["Cons", "Hardware ceiling, cost grows faster than capacity, single point of failure, downtime to resize", "Needs stateless services or sharding, harder consistency, more operational complexity"],
          ["Typical use", "First step for databases, small services", "Web and app tiers, caches, sharded storage"]
        ] },
        { t: "h", text: "Why scaling is not linear" },
        { t: "p", text: "Adding machines rarely gives proportional speedup. **Amdahl's law** states that if a fraction s of the work is inherently serial, the maximum speedup is 1/s no matter how many machines you add: with 5 percent serial work, the ceiling is 20x. In distributed systems the 'serial fraction' shows up as a single leader that takes all writes, a global lock, a hot key, a shared database or a cross-shard coordination step. Finding and removing that bottleneck is the heart of scalability work." },
        { t: "list", ordered: false, items: [
          "**Load scalability:** can it handle 10x the requests? Typically by stateless replicas, caching, partitioning, queues.",
          "**Data scalability:** can it handle 10x the data? Partitioning, tiered storage, indexes that do not degrade.",
          "**Geographic scalability:** can it serve users worldwide with acceptable latency? CDN, multi-region ([[multi-region-architecture]]).",
          "**Organisational scalability:** can more teams work on it independently? Service boundaries and ownership ([[monolith-vs-microservices]])."
        ] },
        { t: "callout", kind: "sde2", title: "Name the bottleneck", text: "A strong answer to 'how does this scale?' is not 'add more servers'. It is 'the first bottleneck is the single database primary at around 5,000 writes per second; we relieve reads with a cache and replicas, and when writes exceed one node we shard by user id'. Always name what breaks first and the next lever." }
      ]
    },
    {
      id: "consistency-durability",
      title: "Consistency and durability",
      blocks: [
        { t: "h", text: "Consistency" },
        { t: "p", text: "In system design, **consistency** most often means: after a write, do all readers see the same, latest value? Distributed systems that replicate data across machines have to choose how strictly to guarantee this. **Strong consistency** (linearizability) makes the system behave as if there were one copy: every read returns the latest acknowledged write. **Eventual consistency** only promises that if writes stop, all replicas converge; in between, readers may see stale data. There are useful points in between: read-your-writes, monotonic reads, causal consistency ([[consistency-models]])." },
        { t: "p", text: "Be careful: the C in ACID (a transaction leaves the database in a valid state) and the C in CAP (single-copy visibility) are different ideas. The CAP theorem says that during a network partition a replicated system must choose between consistency and availability; the PACELC extension adds that even without a partition there is a trade-off between latency and consistency ([[cap-theorem]], [[pacelc]])." },
        { t: "compare", title: "Strong vs eventual consistency", items: [
          { name: "Strong consistency", pros: ["Simple to reason about, no stale reads", "Required for balances, inventory, unique constraints"], cons: ["Higher write and read latency (coordination, quorum, leader)", "Reduced availability during partitions", "Harder to scale across regions"], useWhen: "Correctness depends on seeing the latest value: payments, seat booking, leader election." },
          { name: "Eventual consistency", pros: ["Low latency, high availability, easy to scale and replicate across regions", "Works well for caches and replicas"], cons: ["Stale reads, conflicts must be resolved", "Application must tolerate anomalies"], useWhen: "Feeds, likes counters, product catalogue views, analytics, where seconds of staleness are acceptable." }
        ] },
        { t: "h", text: "Durability" },
        { t: "p", text: "**Durability** means that once the system acknowledges a write, the data survives crashes and failures. It is the 'D' in ACID. Mechanisms include writing to a write-ahead log and flushing to disk before acknowledging, replicating to other machines or zones before acknowledging, and keeping backups. Durability is distinct from availability: a database that is down for an hour but loses nothing is durable but not available. It is also distinct from consistency." },
        { t: "p", text: "Durability is often quoted as a very high number of nines for object stores; for example, Amazon S3 states a design target of 99.999999999 percent (eleven nines) durability for objects. Interpreted arithmetically, with 10 million objects and an annual loss probability of 1e-11 per object, the expected number lost per year is 10^7 x 10^-11 = 10^-4, about one object per 10,000 years. That figure is a design target based on replication and repair, and does not protect against accidental deletion or software bugs, so versioning and backups still matter ([[object-storage]], [[disaster-recovery]])." },
        { t: "table", head: ["Choice", "Durability effect", "Latency effect"], rows: [
          ["Ack after in-memory write only", "Lost if the node crashes before flush", "Lowest latency"],
          ["Ack after fsync to local disk (WAL)", "Survives process or OS crash, not disk loss", "Adds ~0.1 to several ms depending on device"],
          ["Ack after sync replication to another zone", "Survives machine and zone loss", "Adds a network round trip (about 1 ms in-region)"],
          ["Ack after sync replication to another region", "Survives regional disaster", "Adds 50 to 150 ms; often avoided on hot paths"]
        ], caption: "Durability is bought with latency. Choose the cheapest guarantee that matches the data's value." }
      ]
    },
    {
      id: "fault-tolerance",
      title: "Fault tolerance vs high availability",
      blocks: [
        { t: "p", text: "These terms overlap and are often confused. **High availability (HA)** aims to minimise downtime: a component fails, a standby takes over, and service is restored after a short interruption (seconds to minutes of failover). **Fault tolerance** aims for *no* user-visible interruption: the system continues operating correctly through failures, typically by running redundant components in active-active mode so that no failover step is needed. Fault tolerance is stricter and costlier." },
        { t: "table", head: ["", "High availability", "Fault tolerance"], rows: [
          ["Goal", "Minimise downtime", "Zero visible interruption"],
          ["Typical design", "Active-passive with failover; health checks, automatic promotion", "Active-active redundancy; requests transparently retried or served by peers"],
          ["Behaviour on failure", "Brief outage during failover (seconds to minutes)", "No outage; degraded capacity at most"],
          ["Cost", "Moderate (standby capacity)", "Higher (duplicate capacity, complex state synchronisation)"],
          ["Example", "Database primary with a replica that is promoted on failure", "Stateless service across three zones where any node can serve any request; quorum-based store that survives one node loss"]
        ] },
        { t: "diagram", dir: "LR", caption: "Active-passive (HA with failover) vs active-active (fault tolerant). In the first, the standby is idle until failover; in the second, both serve traffic.",
          nodes: [
            { id: "lb1", label: "Load balancer", kind: "lb" },
            { id: "a1", label: "Primary", kind: "service", sub: "serving" },
            { id: "p1", label: "Standby", kind: "service", sub: "idle, replicating" },
            { id: "lb2", label: "Load balancer", kind: "lb" },
            { id: "a2", label: "Node A", kind: "service", sub: "serving" },
            { id: "b2", label: "Node B", kind: "service", sub: "serving" }
          ],
          edges: [
            { from: "lb1", to: "a1", label: "100%" }, { from: "a1", to: "p1", label: "replicate", dashed: true },
            { from: "lb1", to: "p1", label: "on failover", dashed: true },
            { from: "lb2", to: "a2", label: "50%" }, { from: "lb2", to: "b2", label: "50%" }
          ],
          groups: [{ label: "Active-passive (HA)", nodes: ["lb1", "a1", "p1"] }, { label: "Active-active (FT)", nodes: ["lb2", "a2", "b2"] }] },
        { t: "p", text: "Failure behaviour also has a vocabulary. A **single point of failure (SPOF)** is any component whose failure takes the system down. **Graceful degradation** means a failure removes features rather than the whole service (the recommendation widget disappears but checkout still works). **Failover** is the switch to a standby. **Redundancy** is the duplication that makes all of the above possible. The standard SDE-2 move is to walk the diagram, mark each SPOF and say how you remove it ([[failure-modes-spof]])." }
      ]
    },
    {
      id: "tradeoffs",
      title: "How the properties conflict",
      blocks: [
        { t: "p", text: "Rarely can you maximise everything. The pairs below are the conflicts that recur in designs. [[tradeoff-thinking]] shows how to discuss them aloud." },
        { t: "table", head: ["Tension", "Why they conflict", "Typical resolution"], rows: [
          ["Latency vs throughput", "Batching and queueing raise throughput but delay each item; low-latency paths avoid batching", "Batch small and bounded (for example flush every 5 ms or 100 items), separate latency-critical path from bulk path"],
          ["Consistency vs availability (partition)", "Under a network split, a node must either refuse (consistent) or answer with possibly stale data (available)", "Choose per operation: strong for money, eventual for feeds ([[cap-theorem]])"],
          ["Consistency vs latency (no partition)", "Coordinating replicas before answering costs round trips", "Local reads with bounded staleness; quorum only where needed ([[quorums]])"],
          ["Durability vs write latency", "Acknowledging after fsync or replication is slower than acknowledging from memory", "Group commit, battery-backed or replicated logs, async replication for low-value data"],
          ["Availability vs cost", "Each extra nine needs more redundancy, automation and on-call", "Set targets per tier; critical path gets the nines, the rest degrades gracefully"],
          ["Scalability vs simplicity", "Sharding, caching and queues add moving parts", "Scale only to the next order of magnitude you can justify with numbers ([[back-of-envelope]])"]
        ] },
        { t: "callout", kind: "tip", title: "A routine for any conflict", text: "Name both properties, name the mechanism that links them, decide which the product values on this operation, and state what you give up. 'We choose availability for the feed read path, so users may see a post a few seconds late; for the payment path we choose consistency, so during a partition the payment endpoint may reject requests.'" }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview: using the vocabulary",
      blocks: [
        { t: "callout", kind: "interview", title: "Spoken: 30-second property summary for any design", text: "\"For this system I will target p99 read latency under 200 milliseconds and about 99.95 percent availability. Reads can be eventually consistent with a few seconds of staleness, but writes to the order table need strong consistency and must be durable before we acknowledge, so we will replicate synchronously within the region. We scale reads horizontally with caches and replicas, and the first bottleneck I expect is the primary database's write capacity.\"" },
        { t: "p", text: "Common probes: 'what is the difference between availability and reliability?' (up versus correct), 'what is the difference between latency and throughput?' (one request's time versus requests per second; they can move independently), 'is it possible to be consistent and available?' (yes when there is no partition; the trade-off is forced only during one, and latency trade-offs persist otherwise), and 'what is the difference between high availability and fault tolerance?' (brief failover versus no interruption)." },
        { t: "list", ordered: false, items: [
          "Always attach a number: percentile and threshold for latency, nines for availability, RPS for throughput.",
          "Distinguish the layers: read versus write path, critical versus non-critical features.",
          "Avoid saying 'highly scalable' unless you have said what it scales to and what breaks first.",
          "Treat durability separately: say when you acknowledge a write and what it survives."
        ] }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls and misconceptions",
      blocks: [
        { t: "list", ordered: false, items: [
          "**'Fast' means high throughput.** Fast per request (latency) and many per second (throughput) are independent. A batch job can have enormous throughput and hours of latency.",
          "**Quoting averages.** Mean latency is dominated by neither typical nor worst cases. Use p50, p95 and p99 together.",
          "**Equating availability with reliability or durability.** Up, correct and not-lost are three separate properties.",
          "**Assuming replicas are independent.** Two instances behind the same load balancer, in the same zone, deployed by the same pipeline are not independent. The shared piece caps availability.",
          "**'More servers will fix it'.** If the bottleneck is a single primary database, a hot key or a lock, more stateless servers add load without adding capacity.",
          "**Mixing the two C's.** ACID consistency (valid state) is not CAP consistency (single-copy visibility).",
          "**Believing five nines is a toggle.** It requires redundancy at every layer, automated failover tested regularly, safe deployments and disciplined operations; each nine is a different order of effort.",
          "**Ignoring tail amplification.** Calling 50 services per request makes the slowest of 50 your latency; narrow fan-out or hedge requests.",
          "**Treating durability as free.** Synchronous replication and fsync cost latency; choose per data class."
        ] }
      ]
    }
  ],
  takeaways: [
    "Latency is the time for one request; throughput is requests per second. They are independent and sometimes opposed (batching raises throughput but makes each item wait longer).",
    "Little's law (in-flight = throughput x latency) turns a slow dependency into a concurrency problem: double the latency at the same throughput needs double the threads and connections.",
    "Describe latency with percentiles; the mean hides the tail. Fan-out multiplies tail risk: with 100 parallel calls and a 1 percent slow rate each, about 63 percent of requests see a slow call.",
    "Availability is being up (measured in nines); reliability is being correct. Series dependencies multiply availability down; independent parallel redundancy multiplies unavailability down.",
    "Scalability is the shape of the curve as load grows. Name the first bottleneck (single primary, hot key, lock) and the lever that relieves it, instead of saying 'add servers'.",
    "Consistency is about whether readers agree; durability is about acknowledged writes surviving failures. Both cost latency; choose per operation.",
    "High availability tolerates a brief failover; fault tolerance continues without interruption through active-active redundancy at higher cost.",
    "Properties conflict. State both sides, the mechanism connecting them, which one the product values, and what you give up."
  ],
  interviewQuestions: [
    {
      q: "Your service's average latency is 120 ms but users are complaining. What would you check and why?",
      level: "SDE-2",
      hint: "Percentiles, not averages, and where the tail comes from.",
      answer: [
        "Look at the latency distribution (p50, p95, p99, p99.9), not the mean; a long tail of slow requests can coexist with a healthy-looking average.",
        "Break down by endpoint, region, client type and dependency to find which slice is slow; check fan-out count because many parallel calls amplify tail latency.",
        "Typical tail causes: garbage-collection pauses, cold caches, queueing near saturation, lock contention, retries after timeouts, noisy neighbours, a slow replica or shard.",
        "Mitigate by hedged requests, tighter timeouts with fallback, load shedding, caching, and adding capacity to reduce utilisation. Define an SLO in percentiles and alert on it ([[slo-sla-sli]], [[observability]])."
      ]
    },
    {
      q: "Explain the difference between availability, reliability and durability with an example of a system that has one without the others.",
      level: "SDE-2",
      hint: "Up, correct, not-lost.",
      answer: [
        "Availability: the fraction of time the system serves requests. Reliability: correctness of behaviour over time. Durability: acknowledged data is not lost.",
        "Available but unreliable: an API that responds to every request but sometimes returns stale or wrong data because of a replication bug.",
        "Durable but unavailable: a database that is down for an hour for failover yet loses no committed data.",
        "Reliable and available but not durable: a cache that always serves correct results while up and never loses uptime, but loses contents on restart; acceptable because the data can be rebuilt.",
        "Connect to design: set separate targets for each, since they cost different things ([[availability-nines]])."
      ]
    },
    {
      q: "A service calls five downstream services in series, each with 99.95 percent availability. What availability can it promise, and how would you improve it?",
      level: "SDE-2",
      hint: "Multiply; then remove hard dependencies.",
      answer: [
        "Series availability is 0.9995^5, about 0.9975, so roughly 99.75 percent, about 22 hours of downtime a year, worse than any single dependency.",
        "Improve by removing hard dependencies from the critical path: cache or replicate the data the service needs, make non-essential calls optional with graceful degradation, parallelise where possible and run dependencies redundantly.",
        "Add timeouts, retries with backoff and jitter, and circuit breakers so that a failing dependency does not consume threads ([[retries-backoff-jitter]], [[circuit-breaker-bulkhead]]).",
        "Verify failures are independent: shared infrastructure caps the gain."
      ]
    },
    {
      q: "What is the difference between scaling vertically and horizontally, and when would you choose each for a database?",
      level: "SDE-2",
      hint: "Ceiling, complexity, single point of failure.",
      answer: [
        "Vertical: bigger machine, simple and often the best first step for a relational database since it keeps transactions and joins on one node; limited by hardware ceiling, cost curve and the SPOF.",
        "Horizontal: more machines, via read replicas (scale reads) and sharding (scale writes and data), at the cost of cross-shard queries, rebalancing and operational complexity ([[replication]], [[sharding-partitioning]]).",
        "Choose vertical until measured limits are near and a ceiling is visible; add read replicas and caches next; shard when write throughput or dataset size exceeds one node.",
        "Say what triggers each step using numbers from the estimation ([[back-of-envelope]])."
      ]
    }
  ],
  quiz: [
    {
      q: "A checkout service handles 1,000 requests per second and each request waits about 250 ms on a payment provider. Roughly how many requests are in flight on average, and what happens if the provider slows to 1 second?",
      options: [
        "About 250 in flight; at 1 second about 1,000 in flight, so thread and connection pools sized for 250 will be exhausted.",
        "About 25 in flight; no change when the provider slows.",
        "About 1,000 in flight in both cases.",
        "About 4 in flight; slowdown has no effect on concurrency."
      ],
      answer: 0,
      explain: "Little's law: in flight = 1,000 x 0.25 = 250. At 1 second latency the same throughput requires 1,000 in flight, four times more. If pools are sized for 250 they saturate, new requests queue or are rejected, and the failure spreads upstream. This is why timeouts, bulkheads and load shedding exist."
    },
    {
      q: "A dashboard shows mean latency of 80 ms and the team declares the service healthy. Support tickets say pages sometimes hang for several seconds. What best explains it?",
      options: [
        "Tickets are exaggerated; the mean is the best summary.",
        "The mean hides a long tail: perhaps 1 to 2 percent of requests are very slow, which p99 and p99.9 would reveal.",
        "The mean is always lower than the median.",
        "The network is dropping all packets."
      ],
      answer: 1,
      explain: "Latency distributions are skewed. A small fraction of multi-second requests barely moves the mean but affects many users over a session. Track p95, p99 and p99.9 and look at per-dependency breakdowns. The mean is not necessarily lower than the median, and total packet loss would not produce an 80 ms mean."
    },
    {
      q: "A request fans out to 50 backend services in parallel, each with p99 latency of 200 ms and a median of 20 ms. Which statement is most accurate about the overall request?",
      options: [
        "Its p99 will be about 200 ms.",
        "Its median latency will be about 20 ms.",
        "It will frequently experience backend-slow behaviour: the chance at least one of 50 calls is in its slowest 1 percent is about 1 - 0.99^50, roughly 40 percent.",
        "Fan-out reduces latency because calls run in parallel."
      ],
      answer: 2,
      explain: "Parallel calls finish when the slowest one does. The probability that all 50 are fast is 0.99^50 = 0.605, so about 39.5 percent of requests hit at least one slow backend, so the aggregate's p99 is far worse than 200 ms and even its median is above 20 ms. Parallelism removes the sum of latencies but exposes you to the max."
    },
    {
      q: "A team has an active database primary with a standby that is promoted automatically when the primary fails, typically after about 40 seconds. Which description fits best?",
      options: [
        "Fault tolerant: no interruption ever occurs.",
        "Highly available with a brief failover interruption, but not fault tolerant in the strict sense.",
        "Neither available nor durable.",
        "Strongly consistent by definition."
      ],
      answer: 1,
      explain: "A failover window of tens of seconds is the signature of active-passive high availability: downtime is minimised but not eliminated. Strict fault tolerance would continue without user-visible interruption, typically using active-active or quorum designs. Consistency depends on replication mode and is unrelated to the failover description."
    },
    {
      q: "Two web servers, each 99% available, run behind one load balancer that is 99.9% available. Assuming independent failures, which is the closest estimate of end-to-end availability?",
      options: [
        "99.99%, because there are two servers.",
        "99.89%, because the servers combine to 99.99% in parallel but the load balancer in series limits it to about 0.9999 x 0.999.",
        "99%, because that is the individual server availability.",
        "99.9999%, because adding redundancy multiplies the nines."
      ],
      answer: 1,
      explain: "The pair in parallel is 1 - 0.01^2 = 99.99%. The load balancer is a series element: 0.9999 x 0.999 = 0.9989, about 99.89 percent. The single load balancer is now the weakest link, so the next improvement is redundancy there. Redundancy only helps components that are actually duplicated."
    },
    {
      q: "A payment system acknowledges a write after it is in the leader's memory and replicates to followers asynchronously. The leader crashes before replication. What property has been violated and how would you fix it?",
      options: [
        "Throughput; add more leaders.",
        "Durability of an acknowledged write; acknowledge only after the write is persisted (WAL fsync) and replicated to a quorum or another zone, accepting added latency.",
        "Scalability; shard the database.",
        "Availability; add more load balancers."
      ],
      answer: 1,
      explain: "An acknowledged write that disappears breaks durability. Fixes are to flush to a write-ahead log and replicate synchronously (to a quorum or at least another zone) before acknowledging. The cost is latency, usually a millisecond or so within a region; this is exactly the durability-latency trade-off. The other options address different properties."
    }
  ],
  flashcards: [
    { front: "Latency vs throughput.", back: "Latency: time for one request (ms). Throughput: requests completed per second. Parallelism raises throughput; caching and locality reduce latency." },
    { front: "Little's law.", back: "Average in flight = arrival rate x average time in system. 2,000 req/s x 0.15 s = 300 in flight. A slower dependency needs proportionally more concurrency." },
    { front: "Why use percentiles instead of the mean?", back: "Latency has a long tail; the mean describes nobody. p50 shows typical, p99 shows what the unluckiest 1 percent see." },
    { front: "Tail amplification formula.", back: "With N parallel calls, each slow with probability p, P(at least one slow) = 1 - (1-p)^N. For p = 1% and N = 100, about 63%." },
    { front: "Availability vs reliability.", back: "Availability: is the system up and serving. Reliability: does it behave correctly over time. Wrong answers fast is available but not reliable." },
    { front: "Series and parallel availability.", back: "Series: multiply availabilities (gets worse). Parallel independent redundancy: unavailability multiplies, 1 - (1-A)^N (gets better)." },
    { front: "Availability: downtime for 99.9% and 99.99% per year.", back: "About 8.76 hours and about 52.6 minutes." },
    { front: "Vertical vs horizontal scaling.", back: "Vertical: bigger machine, simple, hits a ceiling and is a SPOF. Horizontal: more machines, needs stateless or partitioned design, adds coordination and complexity." },
    { front: "Amdahl's law in one line.", back: "If a fraction s of work is serial, maximum speedup is 1/s. With 5 percent serial, max 20x regardless of machines." },
    { front: "Strong vs eventual consistency.", back: "Strong: reads always see the latest acknowledged write, at higher latency and reduced availability under partition. Eventual: replicas converge over time, so reads may be stale but the system is faster and more available." },
    { front: "Durability in one sentence and how to get it.", back: "Acknowledged writes survive failures. Get it with a write-ahead log fsync, replication to other zones or regions, and backups; each costs latency." },
    { front: "High availability vs fault tolerance.", back: "HA minimises downtime, usually via active-passive failover with a short interruption. FT continues with no visible interruption, usually via active-active redundancy at higher cost." }
  ],
  resources: [
    { title: "Designing Data-Intensive Applications, chapter 1: Reliable, Scalable, Maintainable", url: "https://dataintensive.net/", type: "book", author: "Martin Kleppmann", why: "The clearest definitions of reliability, scalability, percentiles and describing load; read chapter 1 first.", free: false },
    { title: "The Tail at Scale", url: "https://research.google/pubs/the-tail-at-scale/", type: "paper", author: "Jeffrey Dean and Luiz Andre Barroso", why: "Explains why fan-out makes tail latency dominate and introduces hedged requests.", free: true },
    { title: "Google SRE book: Embracing Risk", url: "https://sre.google/sre-book/embracing-risk/", type: "book", author: "Google SRE team", why: "How availability targets are chosen as a cost trade-off rather than a maximum, with error budgets.", free: true },
    { title: "Google SRE book: Monitoring Distributed Systems", url: "https://sre.google/sre-book/monitoring-distributed-systems/", type: "book", author: "Google SRE team", why: "The four golden signals and why percentiles beat averages in monitoring.", free: true },
    { title: "Eventually Consistent", url: "https://www.allthingsdistributed.com/2008/12/eventually_consistent.html", type: "article", author: "Werner Vogels", why: "A readable introduction to consistency choices and why large systems accept eventual consistency.", free: true },
    { title: "How NOT to Measure Latency", url: "https://www.youtube.com/watch?v=lJ8ydIuPFeU", type: "video", author: "Gil Tene", why: "A memorable talk on why averages, and many monitoring tools, mislead about latency.", free: true }
  ]
});
