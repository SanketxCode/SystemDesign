// Glossary of system design terms. Plain browser JS.
SDH.addGlossary([
 {
  "term": "Latency",
  "aka": [
   "response time",
   "delay"
  ],
  "def": "The time one request takes from being sent until its response arrives. It is measured in milliseconds and is usually reported as percentiles, not an average, because a few slow requests hide inside averages.",
  "topics": [
   "core-concepts",
   "numbers-every-engineer-knows"
  ],
  "see": [
   "Throughput",
   "p99",
   "Tail latency"
  ]
 },
 {
  "term": "Throughput",
  "aka": [],
  "def": "How much work a system completes per unit of time, such as requests per second or MB per second. Latency and throughput are related but different: you can have high throughput with high latency, for example by batching.",
  "topics": [
   "core-concepts"
  ],
  "see": [
   "Latency",
   "QPS"
  ]
 },
 {
  "term": "QPS",
  "aka": [
   "queries per second",
   "RPS",
   "requests per second"
  ],
  "def": "Queries (or requests) per second: the standard unit for how much traffic a service handles. In estimation you convert daily users to average QPS, then multiply by a peak factor of 2 to 10 to size the system.",
  "topics": [
   "back-of-envelope",
   "core-concepts"
  ],
  "see": [
   "Throughput"
  ]
 },
 {
  "term": "Percentile",
  "aka": [
   "pXX",
   "quantile"
  ],
  "def": "The value below which a given percentage of measurements fall. The p50 is the median, p99 means 99 percent of requests were faster than this value. Percentiles describe the experience of slow users far better than means do.",
  "topics": [
   "core-concepts",
   "observability"
  ],
  "see": [
   "p99",
   "Tail latency"
  ]
 },
 {
  "term": "p99",
  "aka": [
   "99th percentile"
  ],
  "def": "The latency that 99 percent of requests beat, so 1 in 100 requests is slower. It matters because in a fan-out of many calls, almost every user request hits at least one slow call.",
  "topics": [
   "core-concepts",
   "observability",
   "slo-sla-sli"
  ],
  "see": [
   "Percentile",
   "Tail latency",
   "SLO"
  ]
 },
 {
  "term": "Tail latency",
  "aka": [
   "long tail"
  ],
  "def": "The slowest small fraction of requests (p99, p99.9) that are far above the typical response time. Causes include garbage collection pauses, queueing, noisy neighbours and retries; fixes include hedged requests and timeouts.",
  "topics": [
   "core-concepts",
   "timeouts-load-shedding"
  ],
  "see": [
   "p99",
   "Hedged request"
  ]
 },
 {
  "term": "Hedged request",
  "aka": [
   "request hedging"
  ],
  "def": "A technique where a client sends the same request to a second replica if the first has not answered within a short delay, and uses whichever reply comes first. It trades a little extra load for much better tail latency, and works best for idempotent reads.",
  "topics": [
   "timeouts-load-shedding",
   "load-balancing"
  ],
  "see": [
   "Tail latency",
   "Idempotent"
  ]
 },
 {
  "term": "Scalability",
  "aka": [],
  "def": "The ability of a system to handle growing load by adding resources without redesigning it. A scalable system keeps latency acceptable as users, data or traffic grow.",
  "topics": [
   "core-concepts",
   "vertical-vs-horizontal"
  ],
  "see": [
   "Vertical scaling",
   "Horizontal scaling"
  ]
 },
 {
  "term": "Vertical scaling",
  "aka": [
   "scale up"
  ],
  "def": "Making a single machine bigger with more CPU, memory or faster disks. It is simple and needs no code changes, but it has a hard ceiling, gets expensive and remains a single point of failure.",
  "topics": [
   "vertical-vs-horizontal"
  ],
  "see": [
   "Horizontal scaling",
   "SPOF"
  ]
 },
 {
  "term": "Horizontal scaling",
  "aka": [
   "scale out"
  ],
  "def": "Adding more machines and spreading load across them. It scales almost without limit and improves availability, but requires stateless services, load balancing and handling of distributed data problems.",
  "topics": [
   "vertical-vs-horizontal",
   "stateless-vs-stateful"
  ],
  "see": [
   "Vertical scaling",
   "Stateless"
  ]
 },
 {
  "term": "Availability",
  "aka": [
   "uptime"
  ],
  "def": "The fraction of time a service is able to serve requests correctly, typically stated in nines such as 99.99 percent. It is improved by redundancy and fast failover.",
  "topics": [
   "availability-nines",
   "core-concepts"
  ],
  "see": [
   "Nines",
   "SLA",
   "SPOF"
  ]
 },
 {
  "term": "Nines",
  "aka": [
   "five nines"
  ],
  "def": "Shorthand for availability levels: 99.9 percent allows about 8.8 hours of downtime a year, 99.99 about 53 minutes, 99.999 about 5 minutes. Each extra nine is roughly ten times harder and costlier.",
  "topics": [
   "availability-nines",
   "slo-sla-sli"
  ],
  "see": [
   "Availability",
   "SLA"
  ]
 },
 {
  "term": "Reliability",
  "aka": [],
  "def": "The probability that a system performs its function correctly over time, including surviving faults. A system can be available yet unreliable if it returns wrong answers.",
  "topics": [
   "availability-nines",
   "failure-modes-spof"
  ],
  "see": [
   "Availability",
   "Fault tolerance"
  ]
 },
 {
  "term": "Fault tolerance",
  "aka": [],
  "def": "A system's ability to keep working correctly when some components fail. It is achieved through redundancy, replication, retries and graceful degradation.",
  "topics": [
   "failure-modes-spof",
   "availability-nines"
  ],
  "see": [
   "SPOF",
   "Graceful degradation"
  ]
 },
 {
  "term": "SPOF",
  "aka": [
   "single point of failure"
  ],
  "def": "A component whose failure takes down the whole system. You remove SPOFs with redundancy: multiple instances, replicas and standby load balancers.",
  "topics": [
   "failure-modes-spof",
   "availability-nines"
  ],
  "see": [
   "Fault tolerance",
   "Failover"
  ]
 },
 {
  "term": "Failover",
  "aka": [],
  "def": "Automatically switching traffic to a standby or replica when the primary fails. It can be active-passive or active-active, and good failover needs reliable failure detection to avoid split brain.",
  "topics": [
   "failure-modes-spof",
   "replication",
   "disaster-recovery"
  ],
  "see": [
   "Split brain",
   "Failure detection"
  ]
 },
 {
  "term": "Graceful degradation",
  "aka": [],
  "def": "Keeping core features working when a dependency fails by disabling or simplifying non-essential ones. Examples: showing cached recommendations or hiding a widget instead of an error page.",
  "topics": [
   "failure-modes-spof",
   "circuit-breaker-bulkhead"
  ],
  "see": [
   "Circuit breaker",
   "Load shedding"
  ]
 },
 {
  "term": "SLI",
  "aka": [
   "service level indicator"
  ],
  "def": "A measured metric of service health, such as the fraction of requests that succeed or complete under 300 ms. SLIs are the raw numbers that SLOs are built on.",
  "topics": [
   "slo-sla-sli"
  ],
  "see": [
   "SLO",
   "SLA"
  ]
 },
 {
  "term": "SLO",
  "aka": [
   "service level objective"
  ],
  "def": "An internal target for an SLI over a time window, for example 99.9 percent of requests succeed over 30 days. The gap between 100 percent and the SLO is the error budget.",
  "topics": [
   "slo-sla-sli",
   "availability-nines"
  ],
  "see": [
   "SLI",
   "SLA",
   "Error budget"
  ]
 },
 {
  "term": "SLA",
  "aka": [
   "service level agreement"
  ],
  "def": "A contract with customers promising a service level and usually specifying penalties such as credits when it is missed. SLAs are looser than internal SLOs so you have room to react.",
  "topics": [
   "slo-sla-sli"
  ],
  "see": [
   "SLO",
   "SLI"
  ]
 },
 {
  "term": "Error budget",
  "aka": [],
  "def": "The amount of unreliability an SLO allows (for 99.9 percent, 0.1 percent of requests or 43 minutes a month). When the budget is spent teams slow feature releases to focus on stability.",
  "topics": [
   "slo-sla-sli",
   "deployment-strategies"
  ],
  "see": [
   "SLO"
  ]
 },
 {
  "term": "RPO",
  "aka": [
   "recovery point objective"
  ],
  "def": "The maximum amount of data loss you accept in a disaster, measured as time since the last good copy. An RPO of 5 minutes means backups or replication must be at most 5 minutes behind.",
  "topics": [
   "disaster-recovery"
  ],
  "see": [
   "RTO",
   "Disaster recovery"
  ]
 },
 {
  "term": "RTO",
  "aka": [
   "recovery time objective"
  ],
  "def": "The maximum time a service may be down before it must be restored after a disaster. Lower RTO demands warmer standbys and more automation, which cost more.",
  "topics": [
   "disaster-recovery"
  ],
  "see": [
   "RPO"
  ]
 },
 {
  "term": "Disaster recovery",
  "aka": [
   "DR"
  ],
  "def": "The plans and infrastructure used to restore service after a major failure such as losing a region. Common tiers are backup and restore, pilot light, warm standby and multi-site active-active.",
  "topics": [
   "disaster-recovery",
   "multi-region-architecture"
  ],
  "see": [
   "RPO",
   "RTO"
  ]
 },
 {
  "term": "Idempotent",
  "aka": [
   "idempotency"
  ],
  "def": "An operation that gives the same result whether it is done once or many times. Making writes idempotent (using idempotency keys) makes retries safe, which is essential in payments and message processing.",
  "topics": [
   "idempotency-exactly-once",
   "api-design-best-practices",
   "retries-backoff-jitter"
  ],
  "see": [
   "Idempotency key",
   "At-least-once"
  ]
 },
 {
  "term": "Idempotency key",
  "aka": [],
  "def": "A unique client-generated token sent with a request so the server can detect duplicates and return the stored result instead of redoing the work. Stripe popularised this for payment APIs.",
  "topics": [
   "idempotency-exactly-once",
   "api-design-best-practices",
   "cs-payment-system"
  ],
  "see": [
   "Idempotent"
  ]
 },
 {
  "term": "Backpressure",
  "aka": [],
  "def": "A mechanism where a slow consumer signals producers to slow down or stop, instead of letting queues grow without bound. It can be bounded queues, blocking, credit-based flow control or rejecting requests.",
  "topics": [
   "dead-letter-backpressure",
   "timeouts-load-shedding"
  ],
  "see": [
   "Load shedding",
   "Consumer lag"
  ]
 },
 {
  "term": "Load shedding",
  "aka": [],
  "def": "Deliberately rejecting some requests (often the least important) when a service is overloaded so that it still serves the rest well. Returning fast errors beats timing out for everyone.",
  "topics": [
   "timeouts-load-shedding"
  ],
  "see": [
   "Backpressure",
   "Rate limiting"
  ]
 },
 {
  "term": "Thundering herd",
  "aka": [
   "stampede"
  ],
  "def": "A burst of simultaneous requests triggered by one event, such as many clients retrying at once or a hot cache key expiring. It can overwhelm the backend; mitigations are jitter, request coalescing and locks.",
  "topics": [
   "cache-pitfalls",
   "retries-backoff-jitter"
  ],
  "see": [
   "Cache stampede",
   "Jitter"
  ]
 },
 {
  "term": "Retry storm",
  "aka": [],
  "def": "A feedback loop where failing requests are retried so often that the extra load keeps the service down. Limit it with exponential backoff, jitter, retry budgets and circuit breakers.",
  "topics": [
   "retries-backoff-jitter",
   "circuit-breaker-bulkhead"
  ],
  "see": [
   "Exponential backoff",
   "Jitter"
  ]
 },
 {
  "term": "Exponential backoff",
  "aka": [],
  "def": "A retry policy that doubles the wait between attempts (for example 100 ms, 200 ms, 400 ms) up to a cap. It gives the dependency time to recover and spreads out retries.",
  "topics": [
   "retries-backoff-jitter"
  ],
  "see": [
   "Jitter",
   "Retry storm"
  ]
 },
 {
  "term": "Jitter",
  "aka": [],
  "def": "Random variation added to delays so that many clients do not retry or expire at the same instant. Full jitter picks a random wait between zero and the backoff cap.",
  "topics": [
   "retries-backoff-jitter",
   "cache-pitfalls"
  ],
  "see": [
   "Exponential backoff",
   "Thundering herd"
  ]
 },
 {
  "term": "Timeout",
  "aka": [
   "deadline"
  ],
  "def": "A limit on how long a caller waits for a response before giving up. Without timeouts, slow dependencies exhaust threads and connections; deadlines propagate the remaining time across calls.",
  "topics": [
   "timeouts-load-shedding"
  ],
  "see": [
   "Circuit breaker"
  ]
 },
 {
  "term": "Circuit breaker",
  "aka": [],
  "def": "A wrapper that stops calling a failing dependency after errors cross a threshold, failing fast for a cool-down period, then testing recovery in a half-open state. It prevents cascading failures.",
  "topics": [
   "circuit-breaker-bulkhead"
  ],
  "see": [
   "Bulkhead",
   "Retry storm"
  ]
 },
 {
  "term": "Bulkhead",
  "aka": [],
  "def": "Isolating resources such as thread pools or connection pools per dependency so that one failing dependency cannot consume everything. The name comes from ship compartments.",
  "topics": [
   "circuit-breaker-bulkhead",
   "failure-modes-spof"
  ],
  "see": [
   "Circuit breaker"
  ]
 },
 {
  "term": "Cascading failure",
  "aka": [],
  "def": "A failure that spreads: one overloaded component pushes load onto others, which then fail too. Timeouts, load shedding, circuit breakers and bulkheads are the standard defences.",
  "topics": [
   "failure-modes-spof",
   "circuit-breaker-bulkhead"
  ],
  "see": [
   "Load shedding",
   "Retry storm"
  ]
 },
 {
  "term": "Chaos engineering",
  "aka": [],
  "def": "Deliberately injecting failures (killing instances, adding latency) in controlled experiments to find weaknesses before real outages do. It starts from a hypothesis about steady-state behaviour.",
  "topics": [
   "chaos-engineering"
  ],
  "see": [
   "Game day"
  ]
 },
 {
  "term": "Game day",
  "aka": [],
  "def": "A planned exercise where a team simulates a failure scenario to practise response and test runbooks and alerts. It is the human side of chaos engineering.",
  "topics": [
   "chaos-engineering",
   "disaster-recovery"
  ],
  "see": [
   "Chaos engineering"
  ]
 },
 {
  "term": "Observability",
  "aka": [],
  "def": "The ability to understand a system's internal state from its outputs: logs, metrics and traces. Good observability lets you ask new questions during an incident without shipping new code.",
  "topics": [
   "observability"
  ],
  "see": [
   "Distributed tracing",
   "Golden signals"
  ]
 },
 {
  "term": "Distributed tracing",
  "aka": [
   "trace",
   "span"
  ],
  "def": "Following one request across many services by passing a trace ID and recording timed spans for each hop. It shows where latency and errors come from in a microservice call graph.",
  "topics": [
   "observability"
  ],
  "see": [
   "Observability"
  ]
 },
 {
  "term": "Golden signals",
  "aka": [],
  "def": "Four metrics from the Google SRE book that capture service health: latency, traffic, errors and saturation. If you can only monitor four things, monitor these.",
  "topics": [
   "observability",
   "slo-sla-sli"
  ],
  "see": [
   "Observability",
   "SLI"
  ]
 },
 {
  "term": "Canary release",
  "aka": [
   "canary"
  ],
  "def": "Rolling a new version out to a small percentage of traffic first and watching metrics before widening. If the canary degrades, it is rolled back with limited impact.",
  "topics": [
   "deployment-strategies"
  ],
  "see": [
   "Blue-green deployment",
   "Rolling deployment"
  ]
 },
 {
  "term": "Blue-green deployment",
  "aka": [],
  "def": "Running two identical environments, one live (blue) and one idle (green) with the new version, then switching traffic over at once. Rollback is just switching back, but it needs double capacity and careful database changes.",
  "topics": [
   "deployment-strategies"
  ],
  "see": [
   "Canary release"
  ]
 },
 {
  "term": "Rolling deployment",
  "aka": [
   "rolling update"
  ],
  "def": "Replacing instances of a service in small batches so capacity stays up during the release. It needs backwards-compatible versions running side by side.",
  "topics": [
   "deployment-strategies"
  ],
  "see": [
   "Canary release"
  ]
 },
 {
  "term": "Feature flag",
  "aka": [
   "feature toggle"
  ],
  "def": "A runtime switch that turns a feature on or off without redeploying, often per user or percentage. Flags decouple deployment from release and give an instant kill switch.",
  "topics": [
   "deployment-strategies"
  ],
  "see": [
   "Canary release"
  ]
 },
 {
  "term": "Sharding",
  "aka": [
   "horizontal partitioning"
  ],
  "def": "Splitting a dataset across multiple machines (shards) so each holds a subset, typically chosen by a shard key. It scales writes and storage but makes cross-shard queries and transactions harder.",
  "topics": [
   "sharding-partitioning",
   "resharding-hotspots"
  ],
  "see": [
   "Partition key",
   "Hot shard",
   "Consistent hashing"
  ]
 },
 {
  "term": "Partition key",
  "aka": [
   "shard key"
  ],
  "def": "The field whose value decides which shard or partition a row lives on. A good key spreads load evenly and keeps commonly queried data together; a bad one creates hot shards.",
  "topics": [
   "sharding-partitioning",
   "nosql-types"
  ],
  "see": [
   "Sharding",
   "Hot shard"
  ]
 },
 {
  "term": "Hot shard",
  "aka": [
   "hot partition",
   "hotspot"
  ],
  "def": "A shard receiving disproportionate traffic, for example one celebrity user or a monotonically increasing key. It limits scale because the busiest node becomes the bottleneck.",
  "topics": [
   "resharding-hotspots",
   "sharding-partitioning"
  ],
  "see": [
   "Sharding",
   "Hot key"
  ]
 },
 {
  "term": "Hot key",
  "aka": [],
  "def": "A single key accessed so often that the one cache or database node serving it is overloaded. Fixes include replicating the key, local caching and splitting it into suffixed sub-keys.",
  "topics": [
   "cache-pitfalls",
   "resharding-hotspots"
  ],
  "see": [
   "Hot shard",
   "Cache stampede"
  ]
 },
 {
  "term": "Resharding",
  "aka": [
   "rebalancing"
  ],
  "def": "Moving data between shards when adding or removing nodes or fixing skew. It must happen online, usually by copying then cutting over, and consistent hashing reduces how much moves.",
  "topics": [
   "resharding-hotspots",
   "consistent-hashing"
  ],
  "see": [
   "Consistent hashing",
   "Sharding"
  ]
 },
 {
  "term": "Consistent hashing",
  "aka": [],
  "def": "A hashing scheme that places nodes and keys on a ring so that adding or removing a node only remaps about 1/N of the keys. It is used in caches, Dynamo-style stores and load balancers.",
  "topics": [
   "consistent-hashing"
  ],
  "see": [
   "Virtual node",
   "Hash ring"
  ]
 },
 {
  "term": "Hash ring",
  "aka": [],
  "def": "The circular hash space used by consistent hashing; each key belongs to the next node clockwise from its hash. Replicas are the following nodes on the ring.",
  "topics": [
   "consistent-hashing"
  ],
  "see": [
   "Consistent hashing",
   "Virtual node"
  ]
 },
 {
  "term": "Virtual node",
  "aka": [
   "vnode"
  ],
  "def": "One physical server that owns many small positions on the hash ring. Vnodes even out load, speed up rebalancing and allow heterogeneous machines to hold different shares.",
  "topics": [
   "consistent-hashing",
   "resharding-hotspots"
  ],
  "see": [
   "Consistent hashing"
  ]
 },
 {
  "term": "Replication",
  "aka": [],
  "def": "Keeping copies of data on several machines for availability, durability and read scaling. The hard part is keeping copies consistent when writes happen concurrently or networks fail.",
  "topics": [
   "replication",
   "replication-lag-patterns"
  ],
  "see": [
   "Leader-follower replication",
   "Replication lag"
  ]
 },
 {
  "term": "Leader-follower replication",
  "aka": [
   "primary-replica",
   "master-slave"
  ],
  "def": "A replication setup where one node accepts writes and streams changes to followers that serve reads. It is simple and consistent for writes but the leader is a bottleneck and failover is delicate.",
  "topics": [
   "replication"
  ],
  "see": [
   "Replication lag",
   "Multi-leader replication"
  ]
 },
 {
  "term": "Multi-leader replication",
  "aka": [
   "multi-master"
  ],
  "def": "A setup where several nodes accept writes and replicate to each other, often across regions. It improves write availability and latency but requires conflict resolution.",
  "topics": [
   "replication",
   "multi-region-architecture"
  ],
  "see": [
   "Conflict resolution",
   "Last write wins"
  ]
 },
 {
  "term": "Leaderless replication",
  "aka": [
   "Dynamo-style"
  ],
  "def": "Any replica can accept reads and writes; clients or coordinators use quorums to decide success, and repair fixes divergence. Dynamo and Cassandra work this way.",
  "topics": [
   "replication",
   "quorums"
  ],
  "see": [
   "Quorum",
   "Read repair",
   "Hinted handoff"
  ]
 },
 {
  "term": "Replication lag",
  "aka": [],
  "def": "The delay between a write on the leader and its appearance on a follower. It causes stale reads, so apps use techniques like read-your-writes and monotonic reads.",
  "topics": [
   "replication-lag-patterns",
   "replication"
  ],
  "see": [
   "Read-your-writes",
   "Eventual consistency"
  ]
 },
 {
  "term": "Read-your-writes",
  "aka": [
   "read-after-write"
  ],
  "def": "A guarantee that a user always sees their own earlier writes, even if other users see slightly stale data. Implemented by reading from the leader for recent writes or tracking version tokens.",
  "topics": [
   "replication-lag-patterns",
   "consistency-models"
  ],
  "see": [
   "Replication lag",
   "Monotonic reads"
  ]
 },
 {
  "term": "Monotonic reads",
  "aka": [],
  "def": "A guarantee that once a client has seen a value, later reads never return an older one. It avoids data seeming to go back in time when reads hit different replicas.",
  "topics": [
   "replication-lag-patterns",
   "consistency-models"
  ],
  "see": [
   "Read-your-writes"
  ]
 },
 {
  "term": "Write-ahead log",
  "aka": [
   "WAL",
   "commit log"
  ],
  "def": "An append-only file where changes are recorded before being applied to the main data structure. After a crash the log is replayed to restore state, and it is also used for replication and CDC.",
  "topics": [
   "transactions-acid",
   "b-tree-vs-lsm",
   "change-data-capture"
  ],
  "see": [
   "Durability",
   "CDC"
  ]
 },
 {
  "term": "Durability",
  "aka": [],
  "def": "The ACID property that committed data survives crashes. It is typically achieved by flushing a write-ahead log to disk or replicas before acknowledging a commit.",
  "topics": [
   "transactions-acid"
  ],
  "see": [
   "Write-ahead log",
   "ACID"
  ]
 },
 {
  "term": "ACID",
  "aka": [],
  "def": "Four transaction guarantees: atomicity (all or nothing), consistency (invariants hold), isolation (concurrent transactions do not interfere) and durability (commits persist).",
  "topics": [
   "transactions-acid"
  ],
  "see": [
   "BASE",
   "Isolation level"
  ]
 },
 {
  "term": "BASE",
  "aka": [],
  "def": "A contrasting philosophy to ACID: basically available, soft state, eventually consistent. It describes many NoSQL systems that favour availability over immediate consistency.",
  "topics": [
   "sql-vs-nosql",
   "consistency-models"
  ],
  "see": [
   "ACID",
   "Eventual consistency"
  ]
 },
 {
  "term": "Isolation level",
  "aka": [],
  "def": "How strictly concurrent transactions are kept apart: read uncommitted, read committed, repeatable read, snapshot and serializable. Stronger levels prevent more anomalies but reduce concurrency.",
  "topics": [
   "isolation-levels-mvcc"
  ],
  "see": [
   "MVCC",
   "Serializable"
  ]
 },
 {
  "term": "Dirty read",
  "aka": [],
  "def": "Reading data written by a transaction that has not yet committed and may roll back. Read committed and above prevent it.",
  "topics": [
   "isolation-levels-mvcc"
  ],
  "see": [
   "Isolation level"
  ]
 },
 {
  "term": "Non-repeatable read",
  "aka": [
   "fuzzy read"
  ],
  "def": "Reading the same row twice in one transaction and getting different values because another transaction committed in between. Repeatable read and snapshot isolation prevent it.",
  "topics": [
   "isolation-levels-mvcc"
  ],
  "see": [
   "Phantom read"
  ]
 },
 {
  "term": "Phantom read",
  "aka": [],
  "def": "A query run twice in one transaction returns different sets of rows because another transaction inserted or deleted matching rows. Preventing it needs range locks or serializable isolation.",
  "topics": [
   "isolation-levels-mvcc"
  ],
  "see": [
   "Non-repeatable read",
   "Serializable"
  ]
 },
 {
  "term": "Write skew",
  "aka": [],
  "def": "An anomaly where two transactions read overlapping data, make decisions, and write to different rows so that together they break an invariant (two doctors both going off call). Snapshot isolation allows it; serializable does not.",
  "topics": [
   "isolation-levels-mvcc"
  ],
  "see": [
   "Snapshot isolation",
   "Serializable"
  ]
 },
 {
  "term": "Lost update",
  "aka": [],
  "def": "When two transactions read a value, modify it and write back, so one update silently overwrites the other. Atomic updates, compare-and-set or row locks prevent it.",
  "topics": [
   "isolation-levels-mvcc",
   "transactions-acid"
  ],
  "see": [
   "Optimistic locking"
  ]
 },
 {
  "term": "MVCC",
  "aka": [
   "multi-version concurrency control"
  ],
  "def": "Keeping several versions of each row so readers see a consistent snapshot without blocking writers. PostgreSQL and MySQL InnoDB use it; old versions are cleaned up later by vacuum or purge.",
  "topics": [
   "isolation-levels-mvcc"
  ],
  "see": [
   "Snapshot isolation"
  ]
 },
 {
  "term": "Snapshot isolation",
  "aka": [],
  "def": "Each transaction reads from a consistent snapshot taken when it started, and conflicting writes are detected at commit. It prevents most anomalies but still allows write skew.",
  "topics": [
   "isolation-levels-mvcc"
  ],
  "see": [
   "MVCC",
   "Write skew"
  ]
 },
 {
  "term": "Serializable",
  "aka": [
   "serializability"
  ],
  "def": "The strongest isolation: the outcome is as if transactions ran one at a time. It is implemented via actual serial execution, two-phase locking or serializable snapshot isolation.",
  "topics": [
   "isolation-levels-mvcc"
  ],
  "see": [
   "Isolation level",
   "Two-phase locking"
  ]
 },
 {
  "term": "Two-phase locking",
  "aka": [
   "2PL"
  ],
  "def": "A concurrency control scheme where a transaction acquires all its locks before releasing any. It gives serializability but can deadlock and block readers. Not to be confused with two-phase commit.",
  "topics": [
   "isolation-levels-mvcc"
  ],
  "see": [
   "Serializable",
   "Deadlock"
  ]
 },
 {
  "term": "Optimistic locking",
  "aka": [
   "optimistic concurrency control"
  ],
  "def": "Allowing concurrent work without locks and checking at write time (for example a version column) whether data changed, retrying on conflict. It works well when conflicts are rare.",
  "topics": [
   "isolation-levels-mvcc",
   "concurrency-basics"
  ],
  "see": [
   "Pessimistic locking",
   "Lost update"
  ]
 },
 {
  "term": "Pessimistic locking",
  "aka": [],
  "def": "Taking a lock on data before modifying it so others must wait. It avoids conflicts for hot rows at the cost of blocking and potential deadlocks.",
  "topics": [
   "isolation-levels-mvcc",
   "concurrency-basics"
  ],
  "see": [
   "Optimistic locking",
   "Deadlock"
  ]
 },
 {
  "term": "Deadlock",
  "aka": [],
  "def": "A situation where two or more threads or transactions each hold a lock the other needs, so none can proceed. Avoid it with consistent lock ordering, timeouts or detection.",
  "topics": [
   "concurrency-basics",
   "isolation-levels-mvcc"
  ],
  "see": [
   "Pessimistic locking"
  ]
 },
 {
  "term": "Index",
  "aka": [
   "database index"
  ],
  "def": "An auxiliary data structure (usually a B-tree) that lets the database find rows without scanning the whole table. Indexes speed reads but slow writes and use extra storage.",
  "topics": [
   "indexing"
  ],
  "see": [
   "B-tree",
   "Covering index"
  ]
 },
 {
  "term": "B-tree",
  "aka": [
   "B+ tree"
  ],
  "def": "A balanced, sorted tree with wide nodes sized to disk pages, giving logarithmic lookups and range scans. Most relational database indexes are B+ trees and they update pages in place.",
  "topics": [
   "indexing",
   "b-tree-vs-lsm"
  ],
  "see": [
   "LSM tree",
   "Index"
  ]
 },
 {
  "term": "Covering index",
  "aka": [],
  "def": "An index that contains all columns a query needs, so the database answers from the index without touching the table. It makes hot queries much faster at the cost of a bigger index.",
  "topics": [
   "indexing"
  ],
  "see": [
   "Index"
  ]
 },
 {
  "term": "Composite index",
  "aka": [],
  "def": "An index on several columns in a fixed order. It serves queries that filter on a left-most prefix of those columns, so column order matters.",
  "topics": [
   "indexing"
  ],
  "see": [
   "Index"
  ]
 },
 {
  "term": "LSM tree",
  "aka": [
   "log-structured merge tree"
  ],
  "def": "A storage design that buffers writes in memory, flushes them as sorted immutable files and merges them in the background. It gives very fast writes at the cost of read and space amplification.",
  "topics": [
   "b-tree-vs-lsm"
  ],
  "see": [
   "Memtable",
   "SSTable",
   "Compaction"
  ]
 },
 {
  "term": "Memtable",
  "aka": [],
  "def": "The in-memory sorted structure where an LSM database first stores writes before flushing to disk. A write-ahead log protects it against crashes.",
  "topics": [
   "b-tree-vs-lsm"
  ],
  "see": [
   "LSM tree",
   "SSTable"
  ]
 },
 {
  "term": "SSTable",
  "aka": [
   "sorted string table"
  ],
  "def": "An immutable file of key-value pairs sorted by key, produced when a memtable is flushed. Sorted order allows efficient merging, sparse indexes and range scans.",
  "topics": [
   "b-tree-vs-lsm"
  ],
  "see": [
   "LSM tree",
   "Compaction"
  ]
 },
 {
  "term": "Compaction",
  "aka": [],
  "def": "The background process in LSM stores that merges SSTables, discards overwritten and deleted entries and keeps reads fast. It consumes I/O and causes write amplification.",
  "topics": [
   "b-tree-vs-lsm"
  ],
  "see": [
   "SSTable",
   "Tombstone",
   "Write amplification"
  ]
 },
 {
  "term": "Tombstone",
  "aka": [],
  "def": "A marker written to record that a key was deleted, since immutable files cannot be edited. Tombstones are removed during compaction after a grace period so replicas learn about the delete.",
  "topics": [
   "b-tree-vs-lsm",
   "nosql-types",
   "merkle-anti-entropy"
  ],
  "see": [
   "Compaction"
  ]
 },
 {
  "term": "Write amplification",
  "aka": [],
  "def": "The ratio of bytes physically written to storage to bytes the application wrote. LSM compaction and B-tree page rewrites both amplify writes, which affects SSD wear and throughput.",
  "topics": [
   "b-tree-vs-lsm"
  ],
  "see": [
   "Read amplification",
   "Compaction"
  ]
 },
 {
  "term": "Read amplification",
  "aka": [],
  "def": "The number of disk reads or files consulted to answer a single query. LSM trees may check several SSTables (reduced by bloom filters), while B-trees read a few pages.",
  "topics": [
   "b-tree-vs-lsm"
  ],
  "see": [
   "Write amplification",
   "Bloom filter"
  ]
 },
 {
  "term": "Bloom filter",
  "aka": [],
  "def": "A compact probabilistic structure that answers \"definitely not present\" or \"possibly present\". It has no false negatives but some false positives, and is used to skip disk lookups and block cache penetration.",
  "topics": [
   "probabilistic-structures",
   "cache-pitfalls",
   "b-tree-vs-lsm"
  ],
  "see": [
   "HyperLogLog",
   "Count-min sketch"
  ]
 },
 {
  "term": "HyperLogLog",
  "aka": [
   "HLL"
  ],
  "def": "A probabilistic algorithm that estimates the number of distinct elements using a few kilobytes of memory with about 1 percent error. It is used for unique visitor counts.",
  "topics": [
   "probabilistic-structures"
  ],
  "see": [
   "Bloom filter",
   "Count-min sketch"
  ]
 },
 {
  "term": "Count-min sketch",
  "aka": [],
  "def": "A probabilistic table of counters that estimates how often each item occurs, never underestimating. It is used for heavy hitters and trending items in streams.",
  "topics": [
   "probabilistic-structures"
  ],
  "see": [
   "HyperLogLog"
  ]
 },
 {
  "term": "Inverted index",
  "aka": [],
  "def": "A mapping from each term to the list of documents containing it, the core structure of search engines. Queries intersect posting lists and rank results.",
  "topics": [
   "search-engines"
  ],
  "see": []
 },
 {
  "term": "Normalization",
  "aka": [],
  "def": "Organising relational tables to remove redundancy by storing each fact once and linking with keys. It protects integrity; denormalization reverses it for read speed.",
  "topics": [
   "relational-modeling"
  ],
  "see": [
   "Denormalization"
  ]
 },
 {
  "term": "Denormalization",
  "aka": [],
  "def": "Deliberately duplicating data to avoid joins and speed reads. It trades extra writes and risk of inconsistency for faster queries, common in NoSQL and read models.",
  "topics": [
   "relational-modeling",
   "sql-vs-nosql"
  ],
  "see": [
   "Normalization"
  ]
 },
 {
  "term": "Polyglot persistence",
  "aka": [],
  "def": "Using different databases for different workloads within one system, such as a relational store for orders, a cache for sessions and a search engine for text. It requires keeping the stores in sync.",
  "topics": [
   "db-selection-guide",
   "sql-vs-nosql"
  ],
  "see": [
   "CDC"
  ]
 },
 {
  "term": "OLTP",
  "aka": [],
  "def": "Online transaction processing: many small reads and writes of current data, such as orders and payments. Row-oriented relational databases are typical.",
  "topics": [
   "olap-data-warehouse"
  ],
  "see": [
   "OLAP"
  ]
 },
 {
  "term": "OLAP",
  "aka": [],
  "def": "Online analytical processing: large scans and aggregations over historical data for reporting. Columnar warehouses are optimised for it.",
  "topics": [
   "olap-data-warehouse"
  ],
  "see": [
   "OLTP",
   "Data warehouse"
  ]
 },
 {
  "term": "Data warehouse",
  "aka": [],
  "def": "A system that stores integrated historical data in columnar form for analytics. It is fed from operational databases via ETL or ELT pipelines.",
  "topics": [
   "olap-data-warehouse",
   "batch-processing"
  ],
  "see": [
   "OLAP"
  ]
 },
 {
  "term": "Time-series database",
  "aka": [
   "TSDB"
  ],
  "def": "A database optimised for timestamped data points written in order, with compression, downsampling and retention policies. It suits metrics and IoT workloads.",
  "topics": [
   "time-series-dbs",
   "cs-metrics-monitoring"
  ],
  "see": []
 },
 {
  "term": "Object storage",
  "aka": [
   "blob storage"
  ],
  "def": "Storage that holds immutable blobs addressed by key in a flat namespace and accessed over HTTP, like S3. It is cheap, durable and highly scalable but has higher latency than disks.",
  "topics": [
   "object-storage",
   "cs-object-store"
  ],
  "see": [
   "Erasure coding"
  ]
 },
 {
  "term": "Erasure coding",
  "aka": [],
  "def": "A way to protect data by splitting it into fragments plus parity so that any subset can rebuild it. It gives durability similar to triple replication using about half the space.",
  "topics": [
   "object-storage",
   "distributed-file-systems",
   "cs-object-store"
  ],
  "see": [
   "Object storage",
   "Replication"
  ]
 },
 {
  "term": "Geohash",
  "aka": [],
  "def": "A string encoding of latitude and longitude where common prefixes mean nearby locations. It lets you search nearby points with prefix queries, with edge cases at cell boundaries.",
  "topics": [
   "geospatial-indexing",
   "cs-proximity-service"
  ],
  "see": [
   "Quadtree"
  ]
 },
 {
  "term": "Quadtree",
  "aka": [],
  "def": "A tree that recursively divides a 2D area into four quadrants, splitting dense regions further. It supports efficient nearby-point searches with adaptive resolution.",
  "topics": [
   "geospatial-indexing",
   "cs-proximity-service"
  ],
  "see": [
   "Geohash"
  ]
 },
 {
  "term": "Snowflake ID",
  "aka": [],
  "def": "A 64-bit time-ordered unique ID made of a timestamp, a machine ID and a sequence number, generated without coordination. It is sortable by time and unique across nodes.",
  "topics": [
   "id-generation",
   "cs-unique-id-generator"
  ],
  "see": [
   "UUID",
   "Clock skew"
  ]
 },
 {
  "term": "UUID",
  "aka": [],
  "def": "A 128-bit identifier that is unique without coordination. Random UUIDs are not sortable, which hurts B-tree insert locality; time-ordered variants fix this.",
  "topics": [
   "id-generation"
  ],
  "see": [
   "Snowflake ID"
  ]
 },
 {
  "term": "CAP theorem",
  "aka": [
   "Brewer's theorem"
  ],
  "def": "States that during a network partition a distributed data store must choose between consistency (every read sees the latest write) and availability (every request gets a response). Partitions are unavoidable, so the real choice is what to give up when one occurs.",
  "topics": [
   "cap-theorem",
   "pacelc"
  ],
  "see": [
   "PACELC",
   "Network partition"
  ]
 },
 {
  "term": "PACELC",
  "aka": [],
  "def": "An extension of CAP: if there is a Partition choose Availability or Consistency, Else (normal operation) choose between Latency and Consistency. It explains why even healthy systems trade consistency for speed.",
  "topics": [
   "pacelc",
   "cap-theorem"
  ],
  "see": [
   "CAP theorem"
  ]
 },
 {
  "term": "Network partition",
  "aka": [
   "partition"
  ],
  "def": "A failure where nodes are alive but cannot communicate with each other, splitting the cluster into groups. Systems must decide whether each side keeps serving requests.",
  "topics": [
   "cap-theorem",
   "distributed-fundamentals"
  ],
  "see": [
   "Split brain",
   "CAP theorem"
  ]
 },
 {
  "term": "Split brain",
  "aka": [],
  "def": "A situation where two parts of a cluster each believe they are the leader and accept conflicting writes, usually after a partition. Quorums, fencing and consensus prevent it.",
  "topics": [
   "leader-election",
   "distributed-locks",
   "consensus-raft-paxos"
  ],
  "see": [
   "Fencing token",
   "Quorum"
  ]
 },
 {
  "term": "Strong consistency",
  "aka": [
   "linearizability"
  ],
  "def": "Every read returns the most recent completed write, as if there were a single copy of the data. It is intuitive but costs latency and availability in distributed settings.",
  "topics": [
   "consistency-models"
  ],
  "see": [
   "Eventual consistency",
   "Linearizable"
  ]
 },
 {
  "term": "Linearizable",
  "aka": [
   "linearizability"
  ],
  "def": "A strict form of consistency in which operations appear to take effect instantly at some point between their start and end, in an order consistent with real time. Locks and leader election need it.",
  "topics": [
   "consistency-models"
  ],
  "see": [
   "Strong consistency",
   "Sequential consistency"
  ]
 },
 {
  "term": "Sequential consistency",
  "aka": [],
  "def": "All processes see operations in the same order, and each process's own operations stay in program order, but that order need not match real time. It is weaker than linearizability.",
  "topics": [
   "consistency-models"
  ],
  "see": [
   "Linearizable",
   "Causal consistency"
  ]
 },
 {
  "term": "Causal consistency",
  "aka": [],
  "def": "A model that guarantees operations that are causally related (one could have influenced another) are seen in the same order by everyone, while unrelated ones may differ. It is the strongest model achievable without sacrificing availability.",
  "topics": [
   "consistency-models",
   "time-and-clocks"
  ],
  "see": [
   "Happened-before",
   "Eventual consistency"
  ]
 },
 {
  "term": "Eventual consistency",
  "aka": [],
  "def": "A guarantee that if no new updates occur, all replicas will eventually converge to the same value. It permits stale reads in the meantime and favours availability and latency.",
  "topics": [
   "consistency-models",
   "replication-lag-patterns"
  ],
  "see": [
   "Strong consistency"
  ]
 },
 {
  "term": "Quorum",
  "aka": [],
  "def": "The minimum number of nodes that must agree for an operation to succeed, usually a majority. With N replicas, choosing R + W > N makes reads overlap with the latest write.",
  "topics": [
   "quorums"
  ],
  "see": [
   "Quorum read-write",
   "Split brain"
  ]
 },
 {
  "term": "Quorum read-write",
  "aka": [
   "R + W > N"
  ],
  "def": "The rule that if a write must be acknowledged by W replicas and a read consults R replicas, then R + W > N guarantees the read sees at least one up-to-date copy. Tuning R and W trades latency against consistency.",
  "topics": [
   "quorums"
  ],
  "see": [
   "Quorum",
   "Sloppy quorum"
  ]
 },
 {
  "term": "Sloppy quorum",
  "aka": [],
  "def": "A relaxation where, if the designated replicas are unreachable, other healthy nodes temporarily accept writes. It boosts availability but weakens the overlap guarantee until hinted handoff completes.",
  "topics": [
   "quorums",
   "replication"
  ],
  "see": [
   "Hinted handoff",
   "Quorum"
  ]
 },
 {
  "term": "Hinted handoff",
  "aka": [],
  "def": "When a replica is down, another node stores the write with a hint and delivers it once the replica returns. It improves write availability in Dynamo-style systems.",
  "topics": [
   "quorums",
   "merkle-anti-entropy"
  ],
  "see": [
   "Sloppy quorum",
   "Read repair"
  ]
 },
 {
  "term": "Read repair",
  "aka": [],
  "def": "Fixing stale replicas during a read: the coordinator compares versions from several replicas and writes the newest value back to those that are behind. It heals data lazily.",
  "topics": [
   "quorums",
   "merkle-anti-entropy"
  ],
  "see": [
   "Anti-entropy",
   "Hinted handoff"
  ]
 },
 {
  "term": "Anti-entropy",
  "aka": [],
  "def": "A background process that compares replicas (often with Merkle trees) and copies missing or newer data to make them converge. It catches divergence that read repair misses.",
  "topics": [
   "merkle-anti-entropy",
   "gossip-protocol"
  ],
  "see": [
   "Merkle tree",
   "Read repair"
  ]
 },
 {
  "term": "Merkle tree",
  "aka": [
   "hash tree"
  ],
  "def": "A tree where each leaf is a hash of a data block and each parent hashes its children. Two replicas compare roots and descend only into differing branches, so they find differences cheaply.",
  "topics": [
   "merkle-anti-entropy"
  ],
  "see": [
   "Anti-entropy"
  ]
 },
 {
  "term": "Gossip protocol",
  "aka": [
   "epidemic protocol"
  ],
  "def": "A communication style where nodes periodically exchange state with random peers so information spreads like a rumour. It is used for membership and failure detection with no central coordinator.",
  "topics": [
   "gossip-protocol",
   "failure-detection"
  ],
  "see": [
   "Failure detection"
  ]
 },
 {
  "term": "Failure detection",
  "aka": [
   "heartbeat"
  ],
  "def": "Deciding that a remote node is down, usually by missing heartbeats for a timeout or by suspicion scores (phi accrual). It can never be perfectly accurate in asynchronous networks.",
  "topics": [
   "failure-detection"
  ],
  "see": [
   "Heartbeat",
   "Gossip protocol"
  ]
 },
 {
  "term": "Heartbeat",
  "aka": [],
  "def": "A small periodic message a node sends to show it is alive. Missing several heartbeats makes peers suspect failure.",
  "topics": [
   "failure-detection",
   "leader-election"
  ],
  "see": [
   "Failure detection"
  ]
 },
 {
  "term": "Consensus",
  "aka": [],
  "def": "Getting several nodes to agree on a single value or sequence of values despite failures. Paxos and Raft are the standard algorithms and underpin replicated logs, locks and leader election.",
  "topics": [
   "consensus-raft-paxos"
  ],
  "see": [
   "Raft",
   "Paxos",
   "Replicated log"
  ]
 },
 {
  "term": "Raft",
  "aka": [],
  "def": "A consensus algorithm designed to be understandable: it elects a leader per term and replicates a log to followers, committing entries once a majority has stored them.",
  "topics": [
   "consensus-raft-paxos",
   "leader-election"
  ],
  "see": [
   "Consensus",
   "Term",
   "Paxos"
  ]
 },
 {
  "term": "Paxos",
  "aka": [],
  "def": "The classic family of consensus protocols based on proposers, acceptors and learners that agree through numbered proposals. It is correct but famously hard to implement.",
  "topics": [
   "consensus-raft-paxos"
  ],
  "see": [
   "Raft",
   "Consensus"
  ]
 },
 {
  "term": "Term",
  "aka": [
   "epoch"
  ],
  "def": "A monotonically increasing number identifying a leadership period in Raft. Nodes reject messages from older terms, which prevents stale leaders from causing harm.",
  "topics": [
   "consensus-raft-paxos",
   "leader-election"
  ],
  "see": [
   "Raft",
   "Fencing token"
  ]
 },
 {
  "term": "Replicated log",
  "aka": [],
  "def": "An ordered sequence of commands that every replica applies in the same order to reach the same state. Consensus decides the order; it is the basis of replicated state machines.",
  "topics": [
   "consensus-raft-paxos",
   "replication"
  ],
  "see": [
   "Consensus",
   "Write-ahead log"
  ]
 },
 {
  "term": "Leader election",
  "aka": [],
  "def": "The process by which nodes choose one to coordinate work such as accepting writes. It is implemented with consensus, lease locks in ZooKeeper or etcd, or algorithms like Raft elections.",
  "topics": [
   "leader-election"
  ],
  "see": [
   "Lease",
   "Split brain"
  ]
 },
 {
  "term": "Lease",
  "aka": [],
  "def": "A lock that expires automatically after a time period unless renewed. Leases let a system recover when the holder crashes, but clock pauses mean holders may act after expiry unless fencing is used.",
  "topics": [
   "distributed-locks",
   "leader-election"
  ],
  "see": [
   "Fencing token"
  ]
 },
 {
  "term": "Fencing token",
  "aka": [],
  "def": "A monotonically increasing number issued with each lock or lease grant; the storage service rejects writes carrying an older token. It protects against a paused or delayed old lock holder.",
  "topics": [
   "distributed-locks"
  ],
  "see": [
   "Lease",
   "Split brain"
  ]
 },
 {
  "term": "Distributed lock",
  "aka": [],
  "def": "A lock shared across processes on different machines, used to ensure only one does a task at a time. It is built on systems like ZooKeeper, etcd or Redis and needs leases and fencing to be safe.",
  "topics": [
   "distributed-locks"
  ],
  "see": [
   "Fencing token",
   "Lease"
  ]
 },
 {
  "term": "Lamport clock",
  "aka": [
   "logical clock"
  ],
  "def": "A counter that each process increments on events and sets to max(local, received)+1 on messages, so that if event A happened before B then A has a smaller timestamp. It gives a consistent ordering without physical clocks.",
  "topics": [
   "time-and-clocks"
  ],
  "see": [
   "Vector clock",
   "Happened-before"
  ]
 },
 {
  "term": "Vector clock",
  "aka": [],
  "def": "A set of counters, one per node, attached to data to track causality. Comparing two vector clocks tells you whether one update came before the other or they are concurrent and conflict.",
  "topics": [
   "time-and-clocks",
   "consistency-models"
  ],
  "see": [
   "Lamport clock"
  ]
 },
 {
  "term": "Hybrid logical clock",
  "aka": [
   "HLC"
  ],
  "def": "A timestamp combining physical time with a logical counter so it stays close to wall-clock time while respecting causality. Used by CockroachDB and MongoDB.",
  "topics": [
   "time-and-clocks"
  ],
  "see": [
   "Lamport clock",
   "Clock skew"
  ]
 },
 {
  "term": "Happened-before",
  "aka": [],
  "def": "Lamport's partial order: A happened before B if they are in the same process in that order, or A sends a message that B receives, or via transitivity. Events with no such path are concurrent.",
  "topics": [
   "time-and-clocks"
  ],
  "see": [
   "Lamport clock"
  ]
 },
 {
  "term": "Clock skew",
  "aka": [
   "clock drift"
  ],
  "def": "The difference between clocks on different machines, which can be milliseconds or more even with NTP. It breaks last-write-wins and timestamp-based ordering.",
  "topics": [
   "time-and-clocks"
  ],
  "see": [
   "Last write wins",
   "Hybrid logical clock"
  ]
 },
 {
  "term": "Last write wins",
  "aka": [
   "LWW"
  ],
  "def": "A conflict resolution rule that keeps the version with the latest timestamp and discards others. It is simple but silently loses updates and is vulnerable to clock skew.",
  "topics": [
   "replication",
   "consistency-models",
   "crdts"
  ],
  "see": [
   "Clock skew",
   "CRDT"
  ]
 },
 {
  "term": "Conflict resolution",
  "aka": [],
  "def": "Deciding what to do when concurrent writes to the same data happen on different replicas. Options are last write wins, merging via CRDTs, or surfacing both versions to the application.",
  "topics": [
   "replication",
   "crdts"
  ],
  "see": [
   "CRDT",
   "Last write wins"
  ]
 },
 {
  "term": "CRDT",
  "aka": [
   "conflict-free replicated data type"
  ],
  "def": "A data type designed so replicas can be updated independently and always merge to the same result without coordination. Counters, sets and text sequences are examples.",
  "topics": [
   "crdts"
  ],
  "see": [
   "Eventual consistency",
   "Conflict resolution"
  ]
 },
 {
  "term": "Two-phase commit",
  "aka": [
   "2PC"
  ],
  "def": "A protocol where a coordinator asks all participants to prepare, then tells them to commit if all agreed or abort otherwise. It gives atomicity across nodes but blocks if the coordinator fails.",
  "topics": [
   "distributed-transactions"
  ],
  "see": [
   "Saga",
   "Three-phase commit"
  ]
 },
 {
  "term": "Three-phase commit",
  "aka": [
   "3PC"
  ],
  "def": "An extension of 2PC with an extra pre-commit phase to reduce blocking when the coordinator fails. It assumes bounded delays and is rarely used in practice.",
  "topics": [
   "distributed-transactions"
  ],
  "see": [
   "Two-phase commit"
  ]
 },
 {
  "term": "Saga",
  "aka": [
   "saga pattern"
  ],
  "def": "A long-running business transaction split into local transactions, each with a compensating action to undo it if a later step fails. It trades atomicity for availability across services.",
  "topics": [
   "saga-pattern",
   "distributed-transactions",
   "data-management-microservices"
  ],
  "see": [
   "Compensating transaction",
   "Orchestration vs choreography"
  ]
 },
 {
  "term": "Compensating transaction",
  "aka": [],
  "def": "An action that semantically reverses an earlier step, such as refunding a charge. It is used in sagas because the original commit cannot be rolled back.",
  "topics": [
   "saga-pattern"
  ],
  "see": [
   "Saga"
  ]
 },
 {
  "term": "Orchestration vs choreography",
  "aka": [
   "choreography"
  ],
  "def": "Two saga styles: in orchestration a central coordinator tells services what to do; in choreography services react to each other's events with no central controller. Orchestration is easier to follow, choreography more decoupled.",
  "topics": [
   "saga-pattern",
   "event-driven-architecture"
  ],
  "see": [
   "Saga"
  ]
 },
 {
  "term": "Exactly-once",
  "aka": [
   "exactly-once semantics"
  ],
  "def": "The effect that each message is processed once and only once. True delivery is impossible over unreliable networks, so systems achieve it as at-least-once delivery plus idempotent or transactional processing.",
  "topics": [
   "delivery-semantics",
   "idempotency-exactly-once"
  ],
  "see": [
   "At-least-once",
   "Idempotent"
  ]
 },
 {
  "term": "At-least-once",
  "aka": [],
  "def": "A delivery guarantee where a message is never lost but may be delivered more than once, typically via acknowledgements and retries. Consumers must be idempotent.",
  "topics": [
   "delivery-semantics"
  ],
  "see": [
   "At-most-once",
   "Exactly-once"
  ]
 },
 {
  "term": "At-most-once",
  "aka": [],
  "def": "A delivery guarantee where each message is delivered zero or one times; failures can lose messages but there are no duplicates.",
  "topics": [
   "delivery-semantics"
  ],
  "see": [
   "At-least-once"
  ]
 },
 {
  "term": "Message queue",
  "aka": [],
  "def": "A component that stores messages from producers until consumers process them, decoupling the two in time and rate. Typically each message goes to one consumer.",
  "topics": [
   "message-queues"
  ],
  "see": [
   "Pub/sub",
   "Dead letter queue"
  ]
 },
 {
  "term": "Pub/sub",
  "aka": [
   "publish-subscribe"
  ],
  "def": "A messaging pattern where publishers send events to a topic and every subscriber receives a copy. It fans out events to independent consumers without publishers knowing them.",
  "topics": [
   "pub-sub"
  ],
  "see": [
   "Message queue",
   "Topic"
  ]
 },
 {
  "term": "Topic",
  "aka": [],
  "def": "A named stream of messages in a pub/sub system or Kafka to which producers write and consumers subscribe. In Kafka a topic is split into partitions.",
  "topics": [
   "pub-sub",
   "kafka-deep-dive"
  ],
  "see": [
   "Partition (Kafka)",
   "Pub/sub"
  ]
 },
 {
  "term": "Partition (Kafka)",
  "aka": [
   "Kafka partition"
  ],
  "def": "An ordered, append-only log that is one shard of a Kafka topic. Order is guaranteed only within a partition, and partitions are the unit of parallelism and replication.",
  "topics": [
   "kafka-deep-dive"
  ],
  "see": [
   "Consumer group",
   "Offset"
  ]
 },
 {
  "term": "Offset",
  "aka": [],
  "def": "A sequential position number of a message within a Kafka partition. Consumers track the offset they have processed so they can resume or replay.",
  "topics": [
   "kafka-deep-dive",
   "delivery-semantics"
  ],
  "see": [
   "Consumer group",
   "Consumer lag"
  ]
 },
 {
  "term": "Consumer group",
  "aka": [],
  "def": "A set of consumers that share a topic's partitions so each partition is read by exactly one member of the group. Adding consumers scales processing up to the partition count.",
  "topics": [
   "kafka-deep-dive"
  ],
  "see": [
   "Partition (Kafka)",
   "Rebalance"
  ]
 },
 {
  "term": "Rebalance",
  "aka": [],
  "def": "Reassigning partitions among consumers in a group when members join or leave. It pauses consumption briefly, so frequent rebalances hurt throughput.",
  "topics": [
   "kafka-deep-dive"
  ],
  "see": [
   "Consumer group"
  ]
 },
 {
  "term": "ISR",
  "aka": [
   "in-sync replicas"
  ],
  "def": "In Kafka, the set of replicas that are fully caught up with the partition leader. A write acknowledged with acks=all is committed only after all ISR members have it, and a new leader is chosen from the ISR.",
  "topics": [
   "kafka-deep-dive",
   "replication"
  ],
  "see": [
   "Partition (Kafka)",
   "High-water mark"
  ]
 },
 {
  "term": "High-water mark",
  "aka": [],
  "def": "The highest offset replicated to all in-sync replicas; consumers can only read up to it. It ensures they never see data that could be lost in a leader failover.",
  "topics": [
   "kafka-deep-dive"
  ],
  "see": [
   "ISR"
  ]
 },
 {
  "term": "Consumer lag",
  "aka": [],
  "def": "The number of messages by which a consumer is behind the latest message in a partition. Rising lag signals that consumers cannot keep up and is a key alerting metric.",
  "topics": [
   "kafka-deep-dive",
   "dead-letter-backpressure"
  ],
  "see": [
   "Backpressure",
   "Offset"
  ]
 },
 {
  "term": "Dead letter queue",
  "aka": [
   "DLQ"
  ],
  "def": "A queue where messages that fail processing repeatedly are moved so they do not block the main flow. Engineers inspect and replay them later.",
  "topics": [
   "dead-letter-backpressure",
   "message-queues"
  ],
  "see": [
   "Poison message",
   "Retry storm"
  ]
 },
 {
  "term": "Poison message",
  "aka": [
   "poison pill"
  ],
  "def": "A message that always causes the consumer to fail, which would otherwise be retried forever and block the queue. Retry limits and dead letter queues contain it.",
  "topics": [
   "dead-letter-backpressure"
  ],
  "see": [
   "Dead letter queue"
  ]
 },
 {
  "term": "Transactional outbox",
  "aka": [
   "outbox pattern"
  ],
  "def": "Writing a business change and the event to publish in the same database transaction (into an outbox table), then a relay publishes the events. It avoids losing or inventing events when the DB and broker disagree.",
  "topics": [
   "outbox-pattern",
   "change-data-capture"
  ],
  "see": [
   "CDC",
   "Dual write"
  ]
 },
 {
  "term": "Dual write",
  "aka": [],
  "def": "Updating two systems (for example a database and a message broker) in separate steps, with no shared transaction. A crash between the writes leaves them inconsistent, which is why outbox exists.",
  "topics": [
   "outbox-pattern"
  ],
  "see": [
   "Transactional outbox"
  ]
 },
 {
  "term": "CDC",
  "aka": [
   "change data capture"
  ],
  "def": "Reading a database's change log to stream every insert, update and delete to other systems such as caches, search indexes and warehouses. Debezium is a popular tool.",
  "topics": [
   "change-data-capture",
   "outbox-pattern"
  ],
  "see": [
   "Write-ahead log",
   "Transactional outbox"
  ]
 },
 {
  "term": "CQRS",
  "aka": [
   "command query responsibility segregation"
  ],
  "def": "Separating the model that handles writes (commands) from the model that serves reads (queries), often with different stores. It lets each scale and be shaped independently at the cost of eventual consistency.",
  "topics": [
   "cqrs",
   "event-sourcing"
  ],
  "see": [
   "Event sourcing"
  ]
 },
 {
  "term": "Event sourcing",
  "aka": [],
  "def": "Storing every state change as an immutable event rather than overwriting current state; state is rebuilt by replaying events. It provides a full audit trail and time travel but adds complexity.",
  "topics": [
   "event-sourcing",
   "cqrs"
  ],
  "see": [
   "CQRS"
  ]
 },
 {
  "term": "Watermark",
  "aka": [],
  "def": "In stream processing, a marker saying that no events with an earlier event time are expected to arrive. It lets the system close windows and handle late data.",
  "topics": [
   "stream-processing"
  ],
  "see": [
   "Event time",
   "Window (streaming)"
  ]
 },
 {
  "term": "Event time",
  "aka": [],
  "def": "The time an event actually happened at the source, as opposed to the processing time when the system sees it. Correct results need event-time windows and watermarks.",
  "topics": [
   "stream-processing"
  ],
  "see": [
   "Watermark",
   "Window (streaming)"
  ]
 },
 {
  "term": "Window (streaming)",
  "aka": [
   "tumbling window",
   "sliding window"
  ],
  "def": "A bounded slice of an unbounded stream over which aggregates are computed. Tumbling windows do not overlap, sliding windows overlap and session windows follow activity gaps.",
  "topics": [
   "stream-processing"
  ],
  "see": [
   "Watermark",
   "Event time"
  ]
 },
 {
  "term": "MapReduce",
  "aka": [],
  "def": "A programming model where a map step processes input in parallel into key-value pairs and a reduce step aggregates values per key after a shuffle. Fault tolerance comes from re-running failed tasks.",
  "topics": [
   "batch-processing"
  ],
  "see": []
 },
 {
  "term": "Lambda architecture",
  "aka": [],
  "def": "A design combining a batch layer for accurate recomputation with a speed layer for low-latency approximate results, merged at query time. It duplicates logic, which Kappa tries to avoid.",
  "topics": [
   "lambda-kappa"
  ],
  "see": [
   "Kappa architecture"
  ]
 },
 {
  "term": "Kappa architecture",
  "aka": [],
  "def": "A simplification where everything is a stream: a single stream processing path, replaying the log to reprocess history. It avoids maintaining separate batch code.",
  "topics": [
   "lambda-kappa"
  ],
  "see": [
   "Lambda architecture"
  ]
 },
 {
  "term": "Event-driven architecture",
  "aka": [
   "EDA"
  ],
  "def": "A style where components communicate by publishing and reacting to events instead of calling each other directly. It reduces coupling and allows asynchronous scaling but makes flows harder to trace.",
  "topics": [
   "event-driven-architecture"
  ],
  "see": [
   "Pub/sub",
   "Orchestration vs choreography"
  ]
 },
 {
  "term": "Cache-aside",
  "aka": [
   "lazy loading"
  ],
  "def": "A caching pattern where the application checks the cache first, loads from the database on a miss and then populates the cache. It is simple and resilient but can serve stale data.",
  "topics": [
   "cache-strategies",
   "caching-fundamentals"
  ],
  "see": [
   "Write-through cache",
   "Write-back cache"
  ]
 },
 {
  "term": "Write-through cache",
  "aka": [],
  "def": "Writes go to the cache and the database together before returning, so the cache is always fresh. It costs write latency and may cache data never read.",
  "topics": [
   "cache-strategies"
  ],
  "see": [
   "Cache-aside",
   "Write-back cache"
  ]
 },
 {
  "term": "Write-back cache",
  "aka": [
   "write-behind"
  ],
  "def": "Writes go to the cache first and are flushed to the database asynchronously. It makes writes fast but risks data loss if the cache fails before flushing.",
  "topics": [
   "cache-strategies"
  ],
  "see": [
   "Write-through cache"
  ]
 },
 {
  "term": "Cache eviction",
  "aka": [],
  "def": "Removing entries when the cache is full, according to a policy such as LRU (least recently used), LFU (least frequently used) or TTL expiry.",
  "topics": [
   "cache-eviction"
  ],
  "see": [
   "LRU",
   "TTL"
  ]
 },
 {
  "term": "LRU",
  "aka": [
   "least recently used"
  ],
  "def": "An eviction policy that discards the item not used for the longest time. It is implemented with a hash map and a doubly linked list for O(1) operations.",
  "topics": [
   "cache-eviction",
   "lld-lru-cache"
  ],
  "see": [
   "Cache eviction",
   "LFU"
  ]
 },
 {
  "term": "LFU",
  "aka": [
   "least frequently used"
  ],
  "def": "An eviction policy that removes the item used least often. It keeps popular items longer than LRU but is slower to adapt when popularity changes.",
  "topics": [
   "cache-eviction"
  ],
  "see": [
   "LRU"
  ]
 },
 {
  "term": "TTL",
  "aka": [
   "time to live"
  ],
  "def": "A duration after which a cached entry or record expires automatically. TTLs bound staleness and also spread out expirations when randomised.",
  "topics": [
   "cache-eviction",
   "caching-fundamentals"
  ],
  "see": [
   "Cache eviction"
  ]
 },
 {
  "term": "Cache stampede",
  "aka": [
   "dog-piling"
  ],
  "def": "When a popular entry expires and many requests miss at once, all hammering the database to rebuild it. Locks, request coalescing, early refresh and jittered TTLs prevent it.",
  "topics": [
   "cache-pitfalls"
  ],
  "see": [
   "Thundering herd",
   "Hot key"
  ]
 },
 {
  "term": "Cache penetration",
  "aka": [],
  "def": "Repeated requests for keys that exist nowhere, so every one misses the cache and hits the database. Cache null results or use a bloom filter to block them.",
  "topics": [
   "cache-pitfalls"
  ],
  "see": [
   "Bloom filter",
   "Cache avalanche"
  ]
 },
 {
  "term": "Cache avalanche",
  "aka": [],
  "def": "Many cache entries expiring at the same moment, or the cache failing, so a flood of traffic reaches the database. Randomise TTLs and add redundancy.",
  "topics": [
   "cache-pitfalls"
  ],
  "see": [
   "Cache stampede"
  ]
 },
 {
  "term": "Cache invalidation",
  "aka": [],
  "def": "Removing or updating cached data when the source changes so readers do not see stale values. It is famously hard; choose TTLs, event-driven invalidation or versioned keys.",
  "topics": [
   "caching-fundamentals",
   "cache-strategies"
  ],
  "see": [
   "TTL"
  ]
 },
 {
  "term": "CDN",
  "aka": [
   "content delivery network"
  ],
  "def": "A geographically distributed network of edge servers that cache content close to users, reducing latency and origin load. It serves static assets and increasingly dynamic content.",
  "topics": [
   "cdn"
  ],
  "see": [
   "Edge"
  ]
 },
 {
  "term": "Edge",
  "aka": [
   "PoP",
   "point of presence"
  ],
  "def": "A location close to end users where a CDN or provider runs servers. Requests are served from the nearest edge, cutting round trips.",
  "topics": [
   "cdn"
  ],
  "see": [
   "CDN"
  ]
 },
 {
  "term": "Load balancer",
  "aka": [],
  "def": "A component that spreads incoming requests across multiple servers and removes unhealthy ones. L4 balancers route by IP and port, L7 balancers by HTTP content.",
  "topics": [
   "load-balancing"
  ],
  "see": [
   "Health check",
   "Round robin"
  ]
 },
 {
  "term": "Health check",
  "aka": [],
  "def": "A periodic probe a load balancer or orchestrator sends to a server to decide if it should receive traffic. Failing servers are taken out of rotation.",
  "topics": [
   "load-balancing",
   "service-discovery"
  ],
  "see": [
   "Load balancer"
  ]
 },
 {
  "term": "Round robin",
  "aka": [],
  "def": "A load balancing algorithm that cycles through servers in order. It is simple but ignores differences in server capacity and request cost.",
  "topics": [
   "load-balancing"
  ],
  "see": [
   "Least connections"
  ]
 },
 {
  "term": "Least connections",
  "aka": [],
  "def": "A load balancing algorithm that sends each request to the server with the fewest active connections. It adapts to uneven request durations.",
  "topics": [
   "load-balancing"
  ],
  "see": [
   "Round robin"
  ]
 },
 {
  "term": "Sticky session",
  "aka": [
   "session affinity"
  ],
  "def": "Routing a user's requests to the same server so server-local state is reused. It hampers even load distribution and failover; externalising sessions is usually better.",
  "topics": [
   "stateless-vs-stateful",
   "load-balancing"
  ],
  "see": [
   "Stateless"
  ]
 },
 {
  "term": "Stateless",
  "aka": [],
  "def": "A service that keeps no per-client state between requests, so any instance can handle any request. Stateless services scale horizontally and recover easily.",
  "topics": [
   "stateless-vs-stateful"
  ],
  "see": [
   "Sticky session",
   "Horizontal scaling"
  ]
 },
 {
  "term": "Rate limiting",
  "aka": [
   "throttling"
  ],
  "def": "Capping how many requests a client can make in a time period to protect services from abuse and overload. Common algorithms are token bucket, leaky bucket and sliding window.",
  "topics": [
   "rate-limiting-algorithms",
   "cs-rate-limiter"
  ],
  "see": [
   "Token bucket",
   "Load shedding"
  ]
 },
 {
  "term": "Token bucket",
  "aka": [],
  "def": "A rate limiting algorithm where tokens refill at a fixed rate and each request consumes one; bursts are allowed up to the bucket size. It is simple and widely used.",
  "topics": [
   "rate-limiting-algorithms"
  ],
  "see": [
   "Leaky bucket",
   "Sliding window"
  ]
 },
 {
  "term": "Leaky bucket",
  "aka": [],
  "def": "A rate limiting algorithm that processes requests from a queue at a constant rate, dropping them when the queue is full. It smooths bursts into steady output.",
  "topics": [
   "rate-limiting-algorithms"
  ],
  "see": [
   "Token bucket"
  ]
 },
 {
  "term": "Sliding window",
  "aka": [],
  "def": "A rate limiting approach that counts requests in a window ending at the current time, avoiding the boundary burst of fixed windows. A counter approximation saves memory.",
  "topics": [
   "rate-limiting-algorithms"
  ],
  "see": [
   "Token bucket"
  ]
 },
 {
  "term": "Service discovery",
  "aka": [],
  "def": "The mechanism by which services find the network locations of other service instances as they scale and move. It uses a registry (Consul, etcd) or DNS, with client-side or server-side lookup.",
  "topics": [
   "service-discovery"
  ],
  "see": [
   "Health check"
  ]
 },
 {
  "term": "Auto-scaling",
  "aka": [],
  "def": "Automatically adding or removing instances based on metrics such as CPU or queue depth. It handles variable load but needs warm-up time and cool-downs to avoid flapping.",
  "topics": [
   "auto-scaling"
  ],
  "see": [
   "Horizontal scaling"
  ]
 },
 {
  "term": "DNS",
  "aka": [
   "domain name system"
  ],
  "def": "The internet's phone book, translating names like example.com into IP addresses through a hierarchy of resolvers and name servers. Records are cached according to TTLs.",
  "topics": [
   "dns"
  ],
  "see": [
   "TTL"
  ]
 },
 {
  "term": "TCP",
  "aka": [],
  "def": "A reliable, ordered byte-stream protocol that uses a three-way handshake, acknowledgements, retransmission and congestion control. It guarantees delivery at the cost of extra latency.",
  "topics": [
   "tcp-udp"
  ],
  "see": [
   "UDP"
  ]
 },
 {
  "term": "UDP",
  "aka": [],
  "def": "A connectionless protocol that sends independent datagrams with no delivery or ordering guarantee. It has low overhead and suits real-time media, DNS and QUIC.",
  "topics": [
   "tcp-udp"
  ],
  "see": [
   "TCP",
   "QUIC"
  ]
 },
 {
  "term": "QUIC",
  "aka": [],
  "def": "A transport protocol built on UDP that has encryption, multiplexed streams without head-of-line blocking and fast connection setup. HTTP/3 runs on it.",
  "topics": [
   "http-evolution",
   "tcp-udp"
  ],
  "see": [
   "Head-of-line blocking"
  ]
 },
 {
  "term": "Head-of-line blocking",
  "aka": [
   "HOL blocking"
  ],
  "def": "When one stalled item at the front of a queue or connection delays everything behind it. HTTP/2 over TCP still suffers from it at the transport layer; QUIC avoids it.",
  "topics": [
   "http-evolution",
   "tcp-udp"
  ],
  "see": [
   "QUIC"
  ]
 },
 {
  "term": "TLS",
  "aka": [
   "SSL",
   "HTTPS"
  ],
  "def": "The protocol that encrypts and authenticates connections, using certificates and a handshake to agree on keys. HTTPS is HTTP over TLS.",
  "topics": [
   "https-tls"
  ],
  "see": []
 },
 {
  "term": "WebSocket",
  "aka": [],
  "def": "A protocol that upgrades an HTTP connection into a persistent two-way channel, letting servers push messages instantly. It suits chat and live updates but needs stateful connection handling.",
  "topics": [
   "realtime-comms"
  ],
  "see": [
   "Server-sent events",
   "Long polling"
  ]
 },
 {
  "term": "Long polling",
  "aka": [],
  "def": "A technique where the client sends a request that the server holds open until data is available, then the client immediately re-requests. It emulates push over plain HTTP.",
  "topics": [
   "realtime-comms"
  ],
  "see": [
   "WebSocket"
  ]
 },
 {
  "term": "Server-sent events",
  "aka": [
   "SSE"
  ],
  "def": "A one-way HTTP stream from server to browser for live updates, with automatic reconnection. It is simpler than WebSockets when clients do not need to send data.",
  "topics": [
   "realtime-comms"
  ],
  "see": [
   "WebSocket"
  ]
 },
 {
  "term": "API gateway",
  "aka": [],
  "def": "A single entry point for clients that routes requests to backend services and handles cross-cutting concerns such as authentication, rate limiting and TLS termination.",
  "topics": [
   "api-gateway"
  ],
  "see": [
   "Reverse proxy",
   "BFF"
  ]
 },
 {
  "term": "Reverse proxy",
  "aka": [],
  "def": "A server in front of backends that receives client requests and forwards them, providing load balancing, caching, TLS termination and protection. Nginx and Envoy are examples.",
  "topics": [
   "proxies"
  ],
  "see": [
   "Forward proxy",
   "API gateway"
  ]
 },
 {
  "term": "Forward proxy",
  "aka": [],
  "def": "A server that sits in front of clients and makes requests on their behalf, used for anonymity, filtering and caching. Clients are configured to use it.",
  "topics": [
   "proxies"
  ],
  "see": [
   "Reverse proxy"
  ]
 },
 {
  "term": "Pagination",
  "aka": [
   "cursor-based pagination"
  ],
  "def": "Returning large result sets in pages. Offset pagination is simple but slow and unstable on big or changing data; cursor (keyset) pagination uses a pointer to the last item and scales better.",
  "topics": [
   "api-design-best-practices",
   "rest-api-design"
  ],
  "see": []
 },
 {
  "term": "REST",
  "aka": [
   "RESTful"
  ],
  "def": "An API style that models resources with URLs and uses standard HTTP methods and status codes in a stateless way. It is the default for public web APIs.",
  "topics": [
   "rest-api-design"
  ],
  "see": [
   "gRPC"
  ]
 },
 {
  "term": "gRPC",
  "aka": [],
  "def": "A high-performance RPC framework using HTTP/2 and Protocol Buffers, with typed contracts and streaming. It is popular for internal service-to-service calls.",
  "topics": [
   "grpc-protobuf"
  ],
  "see": [
   "REST"
  ]
 },
 {
  "term": "Webhook",
  "aka": [],
  "def": "An HTTP callback where a service POSTs to a URL you provide when an event happens, instead of you polling. Receivers must verify signatures and handle retries and duplicates.",
  "topics": [
   "webhooks"
  ],
  "see": [
   "Idempotent"
  ]
 },
 {
  "term": "Microservices",
  "aka": [],
  "def": "An architecture of many small, independently deployable services each owning its data and a business capability. It enables team autonomy and independent scaling but adds distributed system complexity.",
  "topics": [
   "monolith-vs-microservices"
  ],
  "see": [
   "Monolith",
   "Bounded context"
  ]
 },
 {
  "term": "Monolith",
  "aka": [],
  "def": "An application deployed as a single unit. It is simple to build, test and operate, and a well-structured modular monolith is often the right start.",
  "topics": [
   "monolith-vs-microservices"
  ],
  "see": [
   "Microservices"
  ]
 },
 {
  "term": "Bounded context",
  "aka": [],
  "def": "A DDD concept: the boundary within which a particular model and its vocabulary apply consistently. Services are often aligned with bounded contexts.",
  "topics": [
   "domain-driven-design",
   "microservice-patterns"
  ],
  "see": [
   "Aggregate",
   "Microservices"
  ]
 },
 {
  "term": "Aggregate",
  "aka": [],
  "def": "A DDD cluster of related objects treated as one unit for consistency, accessed through a single root entity. Transactions generally stay within one aggregate.",
  "topics": [
   "domain-driven-design",
   "data-management-microservices"
  ],
  "see": [
   "Bounded context"
  ]
 },
 {
  "term": "Service mesh",
  "aka": [],
  "def": "An infrastructure layer of sidecar proxies that handles service-to-service networking such as retries, mTLS and telemetry outside the application code. Istio and Linkerd are examples.",
  "topics": [
   "service-mesh"
  ],
  "see": [
   "Sidecar"
  ]
 },
 {
  "term": "Sidecar",
  "aka": [],
  "def": "A helper process or container deployed alongside the main service that provides supporting features like proxying, logging or config. Service meshes are built from sidecars.",
  "topics": [
   "microservice-patterns",
   "service-mesh"
  ],
  "see": [
   "Service mesh"
  ]
 },
 {
  "term": "Strangler fig pattern",
  "aka": [],
  "def": "Gradually replacing a legacy system by routing slices of functionality to new services until the old one can be retired. It reduces migration risk.",
  "topics": [
   "microservice-patterns",
   "monolith-vs-microservices"
  ],
  "see": [
   "Monolith"
  ]
 },
 {
  "term": "BFF",
  "aka": [
   "backend for frontend"
  ],
  "def": "A dedicated backend tailored to one client type (mobile, web) that aggregates calls to underlying services. It avoids one-size-fits-all APIs.",
  "topics": [
   "microservice-patterns",
   "api-gateway"
  ],
  "see": [
   "API gateway"
  ]
 },
 {
  "term": "Multi-tenancy",
  "aka": [],
  "def": "Serving many customers (tenants) from the same application and infrastructure while isolating their data and performance. Models range from shared schema to database-per-tenant.",
  "topics": [
   "multi-tenancy"
  ],
  "see": [
   "Noisy neighbour"
  ]
 },
 {
  "term": "Noisy neighbour",
  "aka": [],
  "def": "A tenant or workload that consumes shared resources and degrades others on the same system. Quotas, rate limits and isolation reduce it.",
  "topics": [
   "multi-tenancy"
  ],
  "see": [
   "Multi-tenancy",
   "Bulkhead"
  ]
 },
 {
  "term": "Serverless",
  "aka": [
   "FaaS"
  ],
  "def": "A model where the cloud provider runs your code on demand and scales automatically to zero, billing per invocation. It removes server management but brings cold starts and execution limits.",
  "topics": [
   "serverless"
  ],
  "see": [
   "Cold start"
  ]
 },
 {
  "term": "Cold start",
  "aka": [],
  "def": "The extra latency when a serverless function or new container must be initialised before handling its first request. Provisioned concurrency and smaller packages mitigate it.",
  "topics": [
   "serverless"
  ],
  "see": [
   "Serverless"
  ]
 },
 {
  "term": "JWT",
  "aka": [
   "JSON Web Token"
  ],
  "def": "A signed, compact token carrying claims such as user ID and expiry, which services can verify without a database lookup. Tokens cannot easily be revoked before expiry, so keep them short-lived.",
  "topics": [
   "authn-authz"
  ],
  "see": [
   "OAuth 2.0"
  ]
 },
 {
  "term": "OAuth 2.0",
  "aka": [
   "OAuth"
  ],
  "def": "An authorization framework that lets an app obtain limited access to a user's resources through access tokens, without handling their password. OpenID Connect adds identity on top.",
  "topics": [
   "authn-authz"
  ],
  "see": [
   "JWT",
   "OIDC"
  ]
 },
 {
  "term": "OIDC",
  "aka": [
   "OpenID Connect"
  ],
  "def": "An identity layer on OAuth 2.0 that adds an ID token so an app can learn who the user is and implement single sign-on.",
  "topics": [
   "authn-authz"
  ],
  "see": [
   "OAuth 2.0"
  ]
 },
 {
  "term": "RBAC",
  "aka": [
   "role-based access control"
  ],
  "def": "Granting permissions to roles and assigning roles to users, simplifying administration. Finer-grained needs may use attribute-based or relationship-based models.",
  "topics": [
   "authn-authz"
  ],
  "see": []
 },
 {
  "term": "mTLS",
  "aka": [
   "mutual TLS"
  ],
  "def": "TLS where both client and server present certificates, so each side authenticates the other. It is commonly used between services in a mesh.",
  "topics": [
   "https-tls",
   "service-mesh",
   "security-fundamentals"
  ],
  "see": [
   "TLS",
   "Service mesh"
  ]
 },
 {
  "term": "DDoS",
  "aka": [
   "distributed denial of service"
  ],
  "def": "An attack that floods a service with traffic from many sources to exhaust its capacity. Defences are CDN and scrubbing absorption, rate limiting and autoscaling.",
  "topics": [
   "security-fundamentals"
  ],
  "see": [
   "Rate limiting",
   "CDN"
  ]
 },
 {
  "term": "SOLID",
  "aka": [],
  "def": "Five object-oriented design principles: single responsibility, open/closed, Liskov substitution, interface segregation and dependency inversion. They guide code that is easy to change and test.",
  "topics": [
   "solid",
   "oop-principles"
  ],
  "see": [
   "Dependency inversion"
  ]
 },
 {
  "term": "Dependency inversion",
  "aka": [
   "DIP",
   "dependency injection"
  ],
  "def": "The principle that high-level code should depend on abstractions, not concrete implementations; dependency injection supplies the implementation from outside. It makes code easy to test and swap.",
  "topics": [
   "solid"
  ],
  "see": [
   "SOLID"
  ]
 },
 {
  "term": "Strategy pattern",
  "aka": [],
  "def": "A behavioural pattern that puts interchangeable algorithms behind a common interface so the client can choose at runtime. It replaces long if-else chains such as pricing or parking-fee rules.",
  "topics": [
   "patterns-behavioral"
  ],
  "see": []
 },
 {
  "term": "Observer pattern",
  "aka": [],
  "def": "A behavioural pattern where a subject notifies registered observers automatically when its state changes. It underlies event listeners and notification features.",
  "topics": [
   "patterns-behavioral",
   "lld-notification"
  ],
  "see": [
   "Pub/sub"
  ]
 },
 {
  "term": "Factory pattern",
  "aka": [
   "factory method"
  ],
  "def": "A creational pattern that hides object creation behind a method or class so callers depend on an interface rather than a concrete type.",
  "topics": [
   "patterns-creational"
  ],
  "see": [
   "Singleton"
  ]
 },
 {
  "term": "Singleton",
  "aka": [],
  "def": "A creational pattern ensuring a class has only one instance with a global access point. It must be made thread-safe and is often better replaced by dependency injection.",
  "topics": [
   "patterns-creational",
   "concurrency-basics"
  ],
  "see": [
   "Factory pattern"
  ]
 },
 {
  "term": "Race condition",
  "aka": [],
  "def": "A bug where the result depends on the unpredictable timing of threads accessing shared data. Fix it with locks, atomic operations or immutable data.",
  "topics": [
   "concurrency-basics"
  ],
  "see": [
   "Mutex",
   "Deadlock"
  ]
 },
 {
  "term": "Mutex",
  "aka": [
   "lock"
  ],
  "def": "A lock allowing only one thread at a time into a critical section, protecting shared state from race conditions. Holding it too long hurts throughput.",
  "topics": [
   "concurrency-basics"
  ],
  "see": [
   "Race condition",
   "Deadlock"
  ]
 }
]);
