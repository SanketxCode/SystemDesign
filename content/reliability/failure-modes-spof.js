SDH.addTopic({
  id: 'failure-modes-spof',
  track: 'reliability',
  kind: 'concept',
  title: 'Failure Modes & Single Points of Failure',
  subtitle: 'Learn how systems really fail (slowly, partially, and all at once), how to hunt single points of failure, and how to limit the blast radius when one gets through.',
  level: 1,
  minutes: 32,
  importance: 3,
  tags: ['spof', 'failure-modes', 'gray-failure', 'cascading-failure', 'blast-radius', 'cells', 'bulkhead', 'resilience'],
  prereqs: ['availability-nines'],
  related: ['circuit-breaker-bulkhead', 'retries-backoff-jitter', 'timeouts-load-shedding', 'failure-detection', 'chaos-engineering', 'multi-region-architecture', 'replication', 'load-balancing'],
  summary: "A single point of failure (SPOF) is any component whose loss takes the whole service down, and the obvious ones are rarely the dangerous ones. Real outages come from partial and slow failures (gray failure), overload that spreads from one component to its neighbours (cascading failure), retries that amplify load, and self-sustaining overload states (metastable failure). The defences are redundancy across independent failure domains plus isolation that keeps the blast radius small.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: it is never the part you drew a box around',
      blocks: [
        { t: 'p', text: "A team builds a service with three app servers, a replicated database and a load balancer pair. The architecture review passes, because every box has a spare. Six months later the service is down for three hours. The cause: an SSL certificate expired, and the one place that stored it was the same configuration system everyone used. Nothing was broken in the sense of hardware. A single shared thing, invisible in the diagram, quietly sat in the path of every request." },
        { t: 'p', text: "A **single point of failure (SPOF)** is any component, process, person, credential or piece of data whose failure stops the system from working. Hardware redundancy removes the easy ones. The hard ones are logical: shared configuration, shared DNS, a single leader, one deploy pipeline, one human who knows how to restore the database." },
        { t: 'callout', kind: 'analogy', title: 'The wedding with one caterer', text: "A wedding planner books two photographers, two DJs and two cars, then discovers the venue's only entrance is a single narrow door and the caterer has one fridge. Redundancy is only meaningful where it was placed on purpose against a specific failure; anything shared by the redundant copies is still a single point." },
        { t: 'h', text: 'Why failures are harder than \"the server is down\"' },
        { t: 'p', text: "Textbook failures are tidy: a machine stops, everyone notices, a standby takes over (\"fail-stop\"). Production failures are messy. A machine answers but takes 30 seconds. A disk accepts writes and silently corrupts them. A network drops only the packets above 1,400 bytes. One replica of five serves stale data. A dependency starts returning errors at 10 percent. The system is not up and not down; it is **degraded**, and the dependent services react in ways that often make things worse. This topic is about those failure shapes and how to design against them. The availability arithmetic is in [[availability-nines]]; the remaining reliability topics ([[retries-backoff-jitter]], [[circuit-breaker-bulkhead]], [[timeouts-load-shedding]]) are the tools." }
      ]
    },
    {
      id: 'taxonomy',
      title: 'A taxonomy of failure modes',
      blocks: [
        { t: 'p', text: "Distributed-systems theory classifies how a component can misbehave, from easiest to hardest to tolerate. Knowing the vocabulary lets you say what you are defending against." },
        { t: 'table', head: ['Failure mode', 'What it looks like', 'Example', 'Typical defence'], rows: [
          ['Crash (fail-stop)', 'The component halts and stays halted; others can tell.', 'A process is OOM-killed; a host loses power.', 'Redundancy plus health checks and restart ([[load-balancing]])'],
          ['Omission', 'Some messages or responses are lost.', 'Packet loss, a dropped queue message.', 'Retries with idempotency ([[retries-backoff-jitter]]), acknowledgements'],
          ['Timing / performance', 'Answers are correct but late.', 'GC pause, noisy neighbour, slow disk, saturated link.', 'Timeouts, hedging, load shedding ([[timeouts-load-shedding]])'],
          ['Partial / partition', 'Some nodes can talk to each other and some cannot.', 'A network split between two zones.', 'Quorums, fencing ([[quorums]], [[cap-theorem]])'],
          ['Gray', 'Looks healthy to one observer and failing to another.', 'A node passes health checks but fails real requests.', 'End-to-end probes, client-side outlier detection'],
          ['Corruption / byzantine', 'Wrong results or arbitrary behaviour.', 'A bit flip, a buggy node returning bad data.', 'Checksums, validation, redundancy with voting, end-to-end integrity'],
          ['Overload', 'Demand exceeds capacity; everything slows then fails.', 'A flash sale, a retry storm.', 'Admission control, backpressure ([[dead-letter-backpressure]])'],
          ['Human / change', 'A deploy, config push or manual action breaks things.', 'A bad config sent to every region at once.', 'Staged rollouts, canaries, fast rollback ([[deployment-strategies]])']
        ], caption: 'In practice change and overload cause far more large outages than hardware crashes. Prepare for them first.' },
        { t: 'h', text: 'Why slow is worse than dead' },
        { t: 'p', text: "A crashed server is the best failure to have: connections are refused immediately, the load balancer removes it, and callers move on within milliseconds. A **slow** server is far worse. Callers hold connections and threads waiting for it. Their own thread pools fill. Their callers start waiting on them. The slowness propagates upstream as resource exhaustion, and the one slow dependency becomes an outage of everything that calls it, directly or indirectly. This is why timeouts, deadlines and bulkheads ([[timeouts-load-shedding]], [[circuit-breaker-bulkhead]]) are not optional extras: they convert \"slow\" into \"failed fast\", which the rest of the system knows how to handle." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: hunting for single points of failure',
      blocks: [
        { t: 'p', text: "SPOFs are found by deliberate interrogation, not by staring at the diagram. The method below works in design reviews and in interviews." },
        { t: 'steps', title: 'The SPOF hunt', items: [
          { title: '1. Draw the full request path, including the invisible parts', text: "Not just services and databases. Add DNS, CDN, certificates, load balancers, API gateway, authentication, rate limiter, service discovery, configuration and secrets stores, message brokers, the clock (NTP), and the build and deploy tooling." },
          { title: '2. For every box ask \"what if it is gone for 10 minutes\"', text: "Three possible answers: the request still works (soft dependency), works degraded (graceful), or fails (hard dependency or SPOF). Write the answer next to the box." },
          { title: '3. For every box ask \"how many of it are there and what do they share\"', text: "Two instances sharing a rack, a zone, a binary, a config file, a database or a credential are one failure domain. Redundancy counts only across the domain you want to survive ([[availability-nines]])." },
          { title: '4. Look for singletons in disguise', text: "A leader or primary (one node does the work and others only wait), a cron job on one machine, a single-partition queue, a hot key or hot shard, a lock service, one NAT gateway, one egress IP that partners allow-list." },
          { title: '5. Look at time and people', text: "Expiry dates (certificates, domains, API keys, licences), capacity limits that arrive on a date, a single engineer who holds the knowledge, a manual runbook step that needs one person's laptop." },
          { title: '6. Rank by impact and likelihood, then decide', text: "Fix, mitigate, or consciously accept and document. Not every SPOF is worth removing; an internal reporting tool with a single database can reasonably accept it. The mistake is not knowing." }
        ] },
        { t: 'diagram', dir: 'LR', caption: 'A request path with the hidden SPOFs marked in the subtitles. The boxes that look redundant (three app servers, replicated DB) are not where the risk lives.', nodes: [
          { id: 'u', label: 'Users', kind: 'user' },
          { id: 'dns', label: 'DNS provider', kind: 'dns', sub: 'single provider' },
          { id: 'lb', label: 'Load balancer', kind: 'lb', sub: 'cert expires in 40 days' },
          { id: 'app', label: 'App x3', kind: 'service', sub: 'same release, same zone' },
          { id: 'auth', label: 'Auth service', kind: 'service', sub: 'hard dependency' },
          { id: 'cfg', label: 'Config store', kind: 'db', sub: 'read at every start' },
          { id: 'db', label: 'Primary DB', kind: 'db', sub: 'one primary, manual failover' },
          { id: 'cron', label: 'Nightly job', kind: 'cron', sub: 'runs on one host' }
        ], edges: [
          { from: 'u', to: 'dns' },
          { from: 'dns', to: 'lb' },
          { from: 'lb', to: 'app' },
          { from: 'app', to: 'auth' },
          { from: 'app', to: 'cfg' },
          { from: 'app', to: 'db' },
          { from: 'cron', to: 'db' }
        ] },
        { t: 'table', head: ['Commonly missed SPOF', 'Why it hurts', 'Mitigation'], rows: [
          ['DNS provider or registrar', 'If DNS is unreachable, nothing resolves, however healthy the servers are.', 'Secondary DNS provider, sensible TTLs, registrar lock and renewals ([[dns]])'],
          ['Certificate or domain expiry', 'Total outage on a date known years ahead.', 'Automated renewal (ACME), expiry monitoring with long lead times'],
          ['Configuration or secrets store', 'If every process needs it at start, a restart storm during its outage cannot succeed.', 'Cache last-known-good config locally, fail static, staged config rollout'],
          ['Control plane versus data plane', 'If serving traffic requires calling the control plane (to scale, route or authorise), losing the control plane stops service.', 'Keep the data plane working without the control plane (\"static stability\"); control plane is for changes only'],
          ['Leader or primary', 'Writes stop until failover completes; a wrong failover splits the brain.', 'Automated election with fencing ([[leader-election]], [[consensus-raft-paxos]])'],
          ['Single availability zone or NAT/egress', 'One zone or one gateway is the path for everything.', 'Multi-AZ placement, one gateway per zone'],
          ['CI/CD and credentials', 'If the deploy system is down you cannot ship a fix during an incident.', 'Break-glass path, tested rollback without the normal pipeline'],
          ['A person', 'Only one engineer can restore the database or knows the system.', 'Runbooks, rotations, game days ([[chaos-engineering]])']
        ] },
        { t: 'callout', kind: 'tip', title: 'Static stability', text: "A design is statically stable when it keeps working after a dependency fails **without needing to do anything**: no failover decision, no scale-up, no call to a control plane. Example: provision enough capacity in each zone in advance so that losing a zone just means traffic shifts, rather than depending on an autoscaler to launch replacement instances in the very moment the zone is impaired. AWS describes this principle in its Builders Library; it is a strong way to answer 'what if the control plane is down'." }
      ]
    },
    {
      id: 'gray-failure',
      title: 'Gray failure: up for the health check, down for the user',
      blocks: [
        { t: 'p', text: "**Gray failure** is a failure that is subtle enough that the system's own failure detectors do not notice it, yet real enough that applications are affected. The name and analysis come from a 2017 Microsoft Research paper, \"Gray Failure: The Achilles' Heel of Cloud-Scale Systems\" (Huang et al.). The core idea is **differential observability**: the health checker and the real client observe the system differently, and only one of them sees the problem." },
        { t: 'list', ordered: false, items: [
          "A server whose `/health` endpoint answers instantly but whose database connections are all stuck. The load balancer keeps sending it traffic.",
          "A node that serves 10 percent of requests with a 20 second delay because of a failing disk.",
          "A switch dropping 1 percent of packets: TCP retransmits hide it from simple pings, but tail latency doubles.",
          "A replica that is alive but lagging so far behind that it returns stale data.",
          "A heartbeat that runs on its own thread and keeps ticking while the request-handling threads are deadlocked."
        ] },
        { t: 'p', text: "Why this is dangerous: binary health models (\"up\" or \"down\") do not fit it. The node is neither, so nobody removes it and nobody pages anyone, and a fleet of 100 nodes with one gray node has 1 percent of requests quietly failing for weeks. At larger scale this matters because **fan-out multiplies tail probability**: if a request touches 50 backends and each has a 1 percent chance of being slow, about 40 percent of requests (1 - 0.99^50 = 39.5 percent) hit at least one slow component. Dean and Barroso's \"The Tail at Scale\" develops this point." },
        { t: 'h', text: 'Detecting and handling gray failure' },
        { t: 'list', ordered: false, items: [
          "**Deep health checks and synthetic probes** that exercise the real path (read a row, call a dependency) rather than returning a constant. Balance this against the danger of a deep check failing on a shared dependency and ejecting every node at once.",
          "**Client-side or sidecar outlier detection**: the caller observes the real error rate and latency per backend and ejects statistical outliers, as Envoy does with outlier detection, or as other service-mesh proxies do ([[service-mesh]]).",
          "**Peer comparison**: compare each node with its peers on error rate and p99; treat a node much worse than the median as suspect.",
          "**Timeouts and hedged requests** so a single slow node does not set the user's latency ([[timeouts-load-shedding]]).",
          "**Measure at the user's edge** and break down by backend, zone and version so a 1 percent problem becomes visible ([[observability]], [[failure-detection]])."
        ] }
      ]
    },
    {
      id: 'cascading',
      title: 'Cascading failure and retry storms',
      blocks: [
        { t: 'p', text: "A **cascading failure** is one in which a failure in one part increases the probability of failure in other parts, so the problem spreads and grows. The classic trigger is overload: capacity falls (a node dies), the remaining nodes take more load, they slow down or die, and the next layer sees even more load. The Google SRE book devotes a chapter (\"Addressing Cascading Failures\") to this." },
        { t: 'calc', title: 'How losing one of four servers destroys the other three', lines: [
          { label: 'Each server can handle (capacity)', expr: '1,000 requests per second', result: '1,000 rps' },
          { label: 'Four servers run at 75% (total traffic 3,000 rps)', expr: '3,000 / 4 each', result: '750 rps each, 75%' },
          { label: 'One server crashes; three remain', expr: '3,000 / 3', result: '1,000 rps each = 100% of capacity' },
          { label: 'At 100% utilisation queues grow, latency jumps, timeouts fire and clients retry (say +20%)', expr: '3,000 x 1.2 / 3', result: '1,200 rps each = 120%' },
          { label: 'A second server dies of overload; two remain', expr: '3,600 / 2', result: '1,800 rps each = 180%' },
          { label: 'Same traffic but provisioned at 50% utilisation (6 servers at 500 rps)', expr: 'one dies: 3,000 / 5', result: '600 rps each = 60%, healthy' }
        ], note: "High utilisation is borrowed against the failure budget. Running a fleet at 75 percent looks efficient and is one failure away from a collapse. The headroom required is N+1 at least, and more when a whole zone can be lost: with three zones, losing one means the other two carry 150 percent of their normal load ([[capacity-planning]])." },
        { t: 'h', text: 'Retry amplification' },
        { t: 'p', text: "Retries are the main accelerant. Suppose the stack is client, API, service, database, and each layer retries a failed call up to 3 times (4 attempts total). When the database stops answering, one user click becomes 4 attempts from the client to the API, each of those 4 attempts from the API to the service, and each of those 4 attempts to the database: 4 x 4 x 4 = 64 database calls per user click. The database was already struggling, and now it sees 64 times the demand at exactly the moment it cannot cope. Even if only the bottom layer retries, load multiplies by the retry count. Mitigations are retry budgets, retrying at one layer only, backoff with jitter and circuit breakers ([[retries-backoff-jitter]], [[circuit-breaker-bulkhead]])." },
        { t: 'sequence', caption: 'A cascade in four steps: capacity loss, overload, timeouts and retries, then the failure moves upstream.', actors: [{ id: 'c', label: 'Clients' }, { id: 'api', label: 'API tier' }, { id: 'svc', label: 'Service B' }, { id: 'db', label: 'Database' }], steps: [
          { from: 'db', to: 'db', text: 'Disk slows down; queries take 5 s instead of 20 ms' },
          { from: 'svc', to: 'db', text: 'Requests pile up; thread pool fills', note: 'service B has no bulkhead or breaker' },
          { from: 'api', to: 'svc', text: 'Calls time out at 2 s and are retried 3 times', note: '4x load on B' },
          { from: 'c', to: 'api', text: 'Users see errors and refresh; clients also retry', note: 'another multiplier' },
          { from: 'api', to: 'api', text: 'API threads all blocked waiting on B; even unrelated endpoints fail' },
          { from: 'svc', to: 'db', text: 'Disk recovers, but the backlog of retries keeps the DB saturated', dashed: true, note: 'the outage persists after the cause is gone' }
        ] },
        { t: 'h', text: 'Metastable failures' },
        { t: 'p', text: "The last row of that sequence is the unsettling one: the trigger is gone, yet the system stays broken. Researchers (Bronson et al., HotOS 2021, and \"Metastable Failures in the Wild\", Huang et al., OSDI 2022) call this a **metastable failure**: a self-sustaining bad state in which a feedback loop, often retries, cache misses or queueing, keeps load above capacity even after the original trigger (a spike, a deploy, a brief slowdown) has ended. The system is stable in two states, normal and collapsed, and a sufficiently large push moves it from one to the other. Typical loops:" },
        { t: 'list', ordered: false, items: [
          "**Retry loop**: timeouts cause retries, retries add load, load causes timeouts. Work done after the client gave up is wasted, so useful throughput (goodput) falls to near zero while the servers are fully busy.",
          "**Cold cache loop**: a cache restart makes the database take all reads, the database slows, requests time out before the cache can be refilled, and the cache stays cold ([[cache-pitfalls]]).",
          "**Queue backlog loop**: a large backlog means each item waits so long that its client has already left, yet it is still processed, so the useful work never catches up.",
          "**Failover overload**: the standby that takes over is cold or smaller and immediately overloaded."
        ] },
        { t: 'p', text: "The standard way out is to reduce load below the recovery threshold rather than waiting: shed load aggressively, drop retries, stop non-critical traffic, restart with a cache pre-warm, and then re-admit traffic gradually. The standard way to avoid it is to bound amplification: retry budgets, deadlines so servers skip work whose caller has gone, queue limits that drop old items (LIFO or deadline-aware queues), and admission control ([[timeouts-load-shedding]])." }
      ]
    },
    {
      id: 'blast-radius',
      title: 'Containing failure: blast radius, bulkheads and cells',
      blocks: [
        { t: 'p', text: "You cannot prevent every failure, so design for **small blast radius**: the fraction of users, data or functions affected when something does fail. The name \"bulkhead\" comes from ship design, where watertight compartments stop one hull breach from sinking the whole vessel." },
        { t: 'h', text: 'Levels of isolation' },
        { t: 'table', head: ['Technique', 'What is isolated', 'Example'], rows: [
          ['Resource bulkheads', 'Thread pools, connection pools, queues per dependency or per caller class', 'A separate pool of 20 threads for the recommendation service so it cannot starve the payment path ([[circuit-breaker-bulkhead]])'],
          ['Process and host isolation', 'Noisy neighbours, memory leaks', 'Separate deployments for the heavy batch API and the interactive API'],
          ['Tenant or shard isolation', 'One customer\'s or shard\'s problem', 'Per-tenant quotas, sharded databases ([[sharding-partitioning]], [[multi-tenancy]])'],
          ['Cells', 'Entire stack copy serving a slice of users', 'Ten cells each hosting 10% of customers; a bad deploy goes to one cell first'],
          ['Shuffle sharding', 'Which workers a given customer can reach', 'Each customer maps to a random small subset of workers'],
          ['Region and provider', 'Large disasters', '[[multi-region-architecture]], [[disaster-recovery]]']
        ] },
        { t: 'h', text: 'Cell-based architecture' },
        { t: 'p', text: "In a cell-based design the whole service is deployed as many independent copies (cells), each complete with its own load balancers, application servers and data, and a thin routing layer assigns each customer to one cell. There is no shared state between cells. Because cells are the unit of deployment, a bad release goes first to one cell, so at most 1/N of customers can be affected, and you notice before the next. If a cell fails, only its customers are impacted, and capacity planning becomes simple: cells have a known maximum size that has been load-tested. Large cloud providers describe building their control planes and data planes this way. The costs are operational: more deployments to manage, a routing layer that must itself be highly available and simple, and uneven cell utilisation." },
        { t: 'diagram', dir: 'TB', caption: 'Cell-based architecture: a thin router assigns customers to cells. A failure or bad release in cell 2 affects only its customers.', nodes: [
          { id: 'cl', label: 'Clients', kind: 'client' },
          { id: 'rt', label: 'Cell router', kind: 'gateway', sub: 'customer id -> cell' },
          { id: 'c1', label: 'Cell 1', kind: 'service', sub: '33% of customers' },
          { id: 'c2', label: 'Cell 2 (impacted)', kind: 'service', sub: '33% of customers' },
          { id: 'c3', label: 'Cell 3', kind: 'service', sub: '33% of customers' },
          { id: 'd1', label: 'Data 1', kind: 'db' },
          { id: 'd2', label: 'Data 2', kind: 'db' },
          { id: 'd3', label: 'Data 3', kind: 'db' }
        ], edges: [
          { from: 'cl', to: 'rt' },
          { from: 'rt', to: 'c1' },
          { from: 'rt', to: 'c2' },
          { from: 'rt', to: 'c3' },
          { from: 'c1', to: 'd1' },
          { from: 'c2', to: 'd2' },
          { from: 'c3', to: 'd3' }
        ] },
        { t: 'h', text: 'Shuffle sharding: the combinatorics of small blast radius' },
        { t: 'p', text: "Plain sharding assigns each customer to one of N shards: if one customer is poisonous (sends a request that crashes workers), everyone on its shard suffers, which is 1/N of customers. **Shuffle sharding** gives each customer a random *subset* of workers. With 8 workers and 2 per customer there are C(8,2) = 28 distinct pairs. A poisonous customer takes down their 2 workers; another customer is wholly affected only if they have the *same* pair (1 in 28, 3.6 percent) and otherwise keeps at least one working worker and, with client retries, stays up. With 100 workers and 5 per customer there are C(100,5) = 75,287,520 combinations, so the chance two customers share a full set is about one in 75 million. AWS describes using this technique, for example in Route 53, and the idea is a favourite of senior-level interviews about multi-tenant isolation." },
        { t: 'callout', kind: 'note', title: 'Redundancy versus isolation', text: "Redundancy answers \"what if this component dies\". Isolation answers \"what if this component misbehaves and drags others with it\". You need both. Redundancy without isolation (three servers sharing one thread pool that a slow dependency can fill) fails as one." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: how much failure engineering is enough',
      blocks: [
        { t: 'compare', title: 'Remove the SPOF vs accept and recover quickly', items: [
          { name: 'Remove the SPOF (redundancy)', pros: ['Failure is invisible to users.', 'No dependence on a human or a recovery procedure working in the moment.'], cons: ['More components, more cost, more things that can be misconfigured.', 'Redundancy for stateful components brings consistency and split-brain risks ([[replication]], [[leader-election]]).', 'Untested standbys fail when needed.'], useWhen: 'User-facing, revenue-critical paths where minutes of downtime are unacceptable.' },
          { name: 'Accept the SPOF and optimise recovery', pros: ['Simple, cheap, easy to reason about.', 'Fast, rehearsed restore may be enough.'], cons: ['Outage lasts for the whole detect-decide-restore time.', 'Risk of data loss depending on backup frequency ([[disaster-recovery]]).'], useWhen: 'Internal tools, batch systems, dev environments, or where the downtime cost is lower than the redundancy cost.' }
        ] },
        { t: 'h', text: 'Costs of the resilience techniques themselves' },
        { t: 'list', ordered: false, items: [
          "Redundancy needs capacity headroom, so you pay for idle resources.",
          "Cells and shuffle sharding add routing complexity and make global features (cross-customer queries, global limits) harder.",
          "Health checks can cause outages: an over-eager deep check that depends on a shared service can eject every node simultaneously. Make checks cheap and local, with a safeguard such as \"never eject more than a fraction of the fleet\" (Envoy's panic threshold is an example of this idea).",
          "Failover itself is a risky operation. Rarely exercised failover paths are the most likely to be broken, which is the case for practising them regularly ([[chaos-engineering]]).",
          "Fallbacks hide failures and add untested code paths. A fallback that triggers rarely is a bug waiting for a bad day; keep them simple and test them."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'In real systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Netflix** popularised dependency isolation and fail-fast in the Hystrix library, and failure injection with Chaos Monkey and later tools. Hystrix is now in maintenance mode and many teams use Resilience4j or a service mesh instead ([[circuit-breaker-bulkhead]]).",
          "**Amazon Web Services** documents cell-based architecture, shuffle sharding, static stability and \"avoiding fallback\" in the Builders Library, and uses availability zones as the main isolation boundary within a region.",
          "**Google** describes cascading failure, overload, load shedding and graceful degradation at length in the SRE book, and \"The Tail at Scale\" covers gray and slow components in large fan-out systems.",
          "**Envoy and service meshes** implement outlier detection (eject hosts with consecutive errors), per-cluster circuit-breaking limits, retry budgets and panic thresholds in the data plane ([[service-mesh]]).",
          "**Public post-incident reports** from many large providers repeatedly show the same shapes: a configuration or software change reaching many places at once, a control plane that data-plane traffic secretly depended on, and retry or recovery traffic prolonging an outage. Reading a few postmortems is excellent interview preparation."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "At the end of nearly every design, interviewers ask some form of \"what are the failure modes?\" or \"where is the single point of failure?\" This is your chance to show seniority." },
        { t: 'callout', kind: 'interview', title: 'The 30-second spoken answer', text: "\"I walk the request path and ask, for each box, what happens if it is gone for ten minutes, and what its replicas share. The stateless tier and load balancer are replicated across three zones. The database has a synchronous standby with automated failover, though that is a risky moment so I would test it regularly. Beyond hardware, I worry about slow dependencies and cascading overload, so every remote call has a timeout and a circuit breaker, separate thread pools per dependency, retries with backoff, jitter and a budget, and load shedding at the edge. To limit blast radius I would roll out in cells or at least canary first.\"" },
        { t: 'h', text: 'Follow-ups and traps' },
        { t: 'list', ordered: false, items: [
          "**\"Is your load balancer a SPOF?\"** Not if there are several behind DNS or anycast, or a managed LB spread over zones. Name what sits above it (DNS) too.",
          "**\"What happens when a node is slow rather than dead?\"** Explain gray failure, why slow is worse than dead, timeouts, outlier ejection and hedging.",
          "**\"The database failed over; why is the site still down?\"** Cold caches, connection storms from clients reconnecting, retry amplification, stale connection pools, replication lag: the metastable pattern.",
          "**\"How do you limit the impact of a bad deploy?\"** Canary, cells, feature flags, automatic rollback on SLO burn ([[deployment-strategies]], [[slo-sla-sli]]).",
          "**Trap: answering \"add more replicas\" to everything.** Replicas fix independent hardware failures; they do not fix shared software, shared config, overload or retry storms."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What SDE-2 answers add', text: "Distinguish failure shapes (crash, slow, partial, overload) and give a different defence for each. Mention headroom for N+1 and zone loss. Explain retry amplification with numbers (3 retries means 4 attempts per layer, so 4 x 4 x 4 = 64x across three retrying layers). Talk about blast radius and rollout, not just redundancy. Bring up failover testing." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Redundancy theatre.** Two replicas in the same zone, on the same version, with the same config and the same upstream. Always ask what the copies share.",
          "**Only designing for crashes.** Hard crashes are the easy case; slowness, partial failures and overload cause the big outages.",
          "**Health checks that lie.** A constant 200 from `/health` says nothing about the ability to serve. A health check that depends on a shared service can create a fleet-wide ejection.",
          "**Unbounded retries and queues.** Both turn a temporary hiccup into a sustained overload. Bound and budget them ([[retries-backoff-jitter]], [[dead-letter-backpressure]]).",
          "**Running at high utilisation with no failure headroom.** 75 percent average utilisation with four nodes has no N+1.",
          "**Untested failover.** An untested standby, restore or runbook is a hope, not a control.",
          "**Control-plane dependencies in the request path.** Autoscaler, service discovery or config service outages should not stop existing traffic.",
          "**Shared fate through shared libraries and config.** One bug in a common client library or one bad global flag affects every service at once."
        ] }
      ]
    }
  ],
  takeaways: [
    "A SPOF is anything whose failure stops the service; the dangerous ones are logical and invisible in diagrams: DNS, certificates, config stores, leaders, control planes, deploy tooling and people.",
    "Hunt SPOFs by drawing the full request path and asking, per box, what happens if it is gone and what its replicas share. Redundancy only counts across the failure domain you want to survive.",
    "Slow is worse than dead: slow dependencies exhaust threads and propagate upstream, so use timeouts, bulkheads and breakers to convert slow into fast failure.",
    "Gray failure is a node that passes health checks but fails real requests; detect it with end-to-end probes, peer comparison and client-side outlier ejection.",
    "Cascading failure starts with lost capacity or overload and is amplified by retries (3 retries across 3 layers can mean dozens of calls per user request); keep N+1 headroom and budget retries.",
    "Metastable failures persist after the trigger ends because a feedback loop (retries, cold caches, backlogs) keeps load above capacity; recover by shedding load, then re-admit gradually.",
    "Limit blast radius with bulkheads, tenant isolation, cells and shuffle sharding, and roll changes out progressively so a bad change hits a small slice first."
  ],
  interviewQuestions: [
    { q: 'Walk me through how you would find single points of failure in this design.', level: 'SDE-2', hint: 'Interrogate every box and what is shared.', answer: [
      'Draw the complete request path including DNS, certificates, gateway, auth, config and secrets, broker, deploy tooling and people.',
      'For each component ask what happens if it is gone for ten minutes (works, degraded, fails) and what its replicas share (zone, release, config, credential).',
      'Look for singletons in disguise: leaders, cron jobs, hot shards, one NAT gateway, expiry dates, control-plane calls in the data path.',
      'Rank by impact and likelihood and either remove, mitigate, or consciously accept and document each.'
    ] },
    { q: 'One of your four servers crashes and within minutes the other three also go down. Explain what happened and how to prevent it.', level: 'SDE-2', hint: 'Capacity, retries, no load shedding.', answer: [
      'Four servers at 75 percent utilisation: losing one pushes the others to 100 percent, queues grow, timeouts fire, and client retries push load beyond capacity, so the next servers die. A cascade.',
      'Prevent it with N+1 (and zone-loss) headroom, load shedding so servers reject excess work early rather than queue it, timeouts shorter than client patience, retry budgets and circuit breakers.',
      'Fail-fast health checks and gradual re-admission avoid a thundering herd on the way back up.',
      'Practise it: remove a node in a load test and watch the others.'
    ] },
    { q: 'What is a gray failure, and why do health checks miss it?', level: 'SDE-2', hint: 'Differential observability.', answer: [
      'The component is degraded in ways the failure detector does not see but clients do, such as a healthy /health endpoint on a node with stuck DB connections or a lossy network path.',
      'Detectors typically test liveness (can you answer a ping), not whether real requests succeed quickly; the observers see different things.',
      'Detect it with deep or synthetic end-to-end checks, per-backend client-side error and latency tracking with outlier ejection, and comparison to peers.',
      'Mitigate impact with timeouts, retries to another node and hedged requests, and by measuring at the edge so partial degradation shows up in SLIs.'
    ] },
    { q: 'What is the difference between redundancy and isolation, and how does a cell-based architecture use both?', level: 'SDE-3', hint: 'Dies versus misbehaves.', answer: [
      'Redundancy covers a component dying: other copies take over. Isolation covers a component misbehaving (slow, buggy, overloaded) without harming others.',
      'A cell is a complete stack copy for a subset of customers with no shared state: replicated inside the cell, isolated across cells.',
      'A bad deploy, poison request or overload is confined to one cell, giving a blast radius of about 1/N and a safe deployment unit.',
      'Costs: routing layer, more deployments, uneven utilisation, harder cross-cell features.'
    ] },
    { q: 'With 8 workers, how does shuffle sharding with 2 workers per customer improve on plain sharding with 4 shards of 2 workers?', level: 'SDE-3', hint: 'Count the combinations.', answer: [
      'Plain sharding: 4 shards, so a poisonous customer harms 1/4 (25 percent) of customers completely.',
      'Shuffle sharding: C(8,2) = 28 possible pairs; a given other customer shares both workers with the poison customer only 1 time in 28 (3.6 percent), and otherwise retains a working worker.',
      'The benefit grows quickly with the pool size: C(100,5) is about 75 million combinations.',
      'It requires clients that retry on another worker and a routing layer that does the assignment.'
    ] }
  ],
  quiz: [
    { q: 'A service runs three identical instances behind a load balancer, all in the same availability zone, all on release 4.2. Which failure does the redundancy NOT protect against?', options: ['One instance crashing from a hardware fault', 'A kernel panic on one host', 'A memory leak in release 4.2 that kills all three after 9 days', 'A single process being OOM-killed'], answer: 2, explain: 'Independent faults (crash, panic, OOM on one host) are exactly what replicas absorb. A defect in the shared release is a common-cause failure that hits all copies at once, so the redundancy gives no protection. The same logic applies to the shared zone and shared configuration.' },
    { q: 'Which failure is usually the most damaging to its callers: a dependency that crashes immediately, or one that takes 30 seconds to answer every request?', options: ['The crash, because it removes capacity completely', 'They are equivalent, since both make the request fail', 'The crash, because load balancers cannot detect crashed nodes', 'The 30-second dependency, because callers hold threads and connections waiting, exhausting their own resources and propagating the failure upstream'], answer: 3, explain: 'A crash gives fast connection errors that callers handle in milliseconds. A slow dependency ties up threads and sockets for 30 seconds each, so callers run out of capacity themselves. This is why timeouts, bulkheads and breakers matter. Load balancers detect crashes easily; slow behaviour is the harder one.' },
    { q: 'Each of 3 layers (API, service, data layer client) retries failed calls up to 3 times (4 attempts total). The database stops responding. Roughly how many database call attempts does one user request cause in the worst case?', options: ['4', '12', '64', '9'], answer: 2, explain: 'Attempts multiply across layers: 4 x 4 x 4 = 64 when every layer retries. Adding the counts (12) or multiplying retries only (9, 3x3) understates it. This is why retries should happen at one layer, use a budget, and be paired with breakers.' },
    { q: 'After a brief database slowdown ends, a service keeps timing out for 40 minutes, with CPU pegged and goodput near zero. The most likely explanation and best first action is:', options: ['Hardware failure; replace the database host', 'A metastable state sustained by retries and a work backlog; shed load and drop retries so load falls below capacity, then re-admit gradually', 'A DNS issue; flush caches', 'Normal recovery; wait it out, it will clear on its own'], answer: 1, explain: 'The trigger has ended but the feedback loop (timeouts, retries, stale queued work) keeps demand above capacity, so the system stays collapsed. Waiting does not help because the loop is self-sustaining. You must cut load below the recovery threshold. The symptoms do not point to hardware or DNS.' },
    { q: 'A node passes its load balancer health check but 20 percent of the requests routed to it fail with errors. What is the best long-term fix?', options: ['Increase the health check interval', 'Add more nodes to dilute the bad one', 'Remove health checks since they are unreliable', 'Add outlier detection or per-backend success tracking at the client or proxy, and make health checks exercise the real path'], answer: 3, explain: 'This is gray failure: the checker and the real traffic observe different things. Outlier ejection based on actual request outcomes plus meaningful checks catches it. Longer intervals make detection worse, more nodes only dilutes the symptom, and removing checks removes protection against clean crashes.' },
    { q: 'You use shuffle sharding with 100 workers and 5 workers per customer. A customer sends poison requests that crash whichever workers they reach. What is the effect on other customers?', options: ['All customers lose service, since the workers are shared', 'About 5 percent of customers (one shard) are lost', 'Customers sharing only some of those 5 workers lose some capacity but can retry on their remaining workers; full loss needs an identical set, which is rare', 'No customer is affected at all, since routing is random'], answer: 2, explain: 'Each customer has its own random subset. Overlap is partial for most, and those customers still have unaffected workers (clients retry elsewhere). Only a customer with the identical 5 workers is totally impacted, about 1 in 75 million. Plain sharding would take out a whole shard. "No impact at all" overstates it because partial overlap does reduce capacity.' }
  ],
  flashcards: [
    { front: 'Single point of failure (SPOF)', back: 'Any component, dependency, credential or person whose failure stops the whole service. The dangerous ones are logical and shared: DNS, certificates, config stores, leaders, control planes, deploy tooling.' },
    { front: 'How do you hunt for SPOFs?', back: 'Draw the complete request path; for each box ask what happens if it is gone for ten minutes and what its replicas share (zone, release, config, credentials); check for singletons, expiry dates and control-plane dependencies.' },
    { front: 'Why is slow worse than dead?', back: 'A crash is detected and routed around in milliseconds. A slow dependency ties up callers\' threads and connections, so the slowness spreads upstream as resource exhaustion.' },
    { front: 'Gray failure', back: 'A component that looks healthy to the failure detector but is failing or degraded for real clients (differential observability). Catch it with deep checks, peer comparison and client-side outlier ejection.' },
    { front: 'Cascading failure', back: 'A failure that raises the probability of further failures, usually via overload: lost capacity shifts load to survivors, which then fail too. Retries multiply it. Defend with N+1 headroom, load shedding and breakers.' },
    { front: 'Retry amplification', back: 'If each of 3 layers makes 4 attempts, one request can cause 4 x 4 x 4 = 64 calls at the bottom. Use retry budgets, retry at one layer, backoff with jitter and circuit breakers.' },
    { front: 'Metastable failure', back: 'A self-sustaining collapsed state where a feedback loop (retries, cold caches, backlogs) keeps load above capacity after the trigger is gone. Recover by shedding load below capacity, then re-admitting traffic gradually.' },
    { front: 'Blast radius', back: 'The fraction of users, data or functions affected by a failure. Reduce with bulkheads, tenant isolation, cells, shuffle sharding and progressive rollouts.' },
    { front: 'Cell-based architecture', back: 'The service is deployed as many independent full-stack copies (cells), each serving a slice of customers via a thin router. A fault or bad deploy affects about 1/N of users.' },
    { front: 'Static stability', back: 'A design that continues working when a dependency or control plane fails without taking any action, such as pre-provisioned capacity per zone rather than relying on autoscaling during the failure.' }
  ],
  resources: [
    { title: 'Site Reliability Engineering: Addressing Cascading Failures', url: 'https://sre.google/sre-book/addressing-cascading-failures/', type: 'book', author: 'Google SRE team', why: 'Causes of cascading failure and the tools: load shedding, graceful degradation, retry limits, deadlines.', free: true },
    { title: 'Workload isolation using shuffle-sharding', url: 'https://aws.amazon.com/builders-library/workload-isolation-using-shuffle-sharding/', type: 'article', author: 'Colm MacCarthaigh, AWS Builders Library', why: 'Clear explanation of the combinatorics of shuffle sharding and blast radius.', free: true },
    { title: 'Avoiding fallback in distributed systems', url: 'https://aws.amazon.com/builders-library/avoiding-fallback-in-distributed-systems/', type: 'article', author: 'Jacob Gabrielson, AWS Builders Library', why: 'Why fallback paths are risky and how to favour static stability instead.', free: true },
    { title: 'The Tail at Scale', url: 'https://research.google/pubs/the-tail-at-scale/', type: 'paper', author: 'Jeffrey Dean, Luiz Andre Barroso', why: 'How slow components dominate latency in fan-out systems and techniques like hedged requests.', free: true },
    { title: 'Metastable Failures in the Wild (OSDI 2022)', url: 'https://www.usenix.org/conference/osdi22/presentation/huang-lexiang', type: 'paper', author: 'Lexiang Huang et al.', why: 'Study of real metastable outages and the retry and cache loops behind them.', free: true },
    { title: 'Azure Architecture Center: Bulkhead pattern', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/bulkhead', type: 'docs', author: 'Microsoft', why: 'Beginner-friendly description of isolating resources to contain failure.', free: true }
  ]
});
