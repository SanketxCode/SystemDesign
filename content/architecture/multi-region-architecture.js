SDH.addTopic({
  id: 'multi-region-architecture',
  track: 'architecture',
  kind: 'concept',
  title: 'Multi-Region & Geo-Distributed Architecture',
  subtitle: 'Run in more than one region for latency, survival and legal reasons, and pay for it in replication lag, conflicts and operational complexity.',
  level: 3,
  minutes: 40,
  importance: 2,
  tags: ['multi-region', 'active-active', 'active-passive', 'failover', 'geodns', 'anycast', 'data-residency', 'cell-based-architecture', 'rpo-rto'],
  prereqs: ['replication', 'dns', 'cap-theorem', 'disaster-recovery'],
  related: ['pacelc', 'consistency-models', 'crdts', 'quorums', 'load-balancing', 'cdn', 'failure-modes-spof', 'availability-nines', 'chaos-engineering', 'multi-tenancy', 'replication-lag-patterns', 'sharding-partitioning'],
  summary: 'Multi-region architecture places a system in several geographic regions to cut latency for far-away users, survive the loss of an entire region, and keep data inside legal borders. The central decisions are active-passive versus active-active, how data is replicated and how conflicts are resolved, how users are routed, and how failover is rehearsed. Cell-based architecture is the complementary technique for limiting blast radius inside and across regions.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: why one region is not enough',
      blocks: [
        { t: 'p', text: "A cloud **region** is a geographic area (for example Mumbai, Frankfurt or Virginia) containing several **availability zones (AZs)**, which are separate data centers with independent power and networking, a few kilometres to tens of kilometres apart. Most systems should first spread across AZs in one region: it is cheap, replication between AZs is fast (low single-digit milliseconds), and it survives the loss of a building. See [[failure-modes-spof]] and [[availability-nines]]." },
        { t: 'p', text: "Going beyond one region is a bigger step, and there are exactly three honest reasons to take it:" },
        { t: 'list', ordered: false, items: [
          "**Latency.** Light in fibre travels roughly 200,000 km/s, about two-thirds of the speed in a vacuum. Mumbai to Virginia is about 13,000 km, so even a perfect straight fibre gives ~65 ms one way and ~130 ms round trip; real routes are worse. A user making a request that needs three sequential round trips (TCP, TLS, request) waits several hundred milliseconds before the first byte if the server is on the other side of the planet. No amount of code optimisation beats the speed of light, only moving the server nearer ([[tcp-udp]], [[cdn]]).",
          "**Resilience.** Whole-region failures are rare but real: a major power or networking event, a bad configuration push to a regional control plane, a cloud provider outage affecting a single region's service. If your revenue depends on being up, the only defence is a second region that can take over. Regional outages at big cloud providers have made headlines repeatedly, so plan for them as an event with a nonzero probability, not a theoretical one.",
          "**Data residency and sovereignty.** Laws and contracts (the EU's GDPR, India's rules for certain financial data, sector regulations in healthcare and finance, government contracts) may require that some data stays in a country or bloc. This forces regional placement regardless of your performance needs."
        ] },
        { t: 'callout', kind: 'warn', title: 'Multi-region is the most expensive decision in this track', text: "Everything gets harder: data is replicated across slow links (so you meet CAP and PACELC head on: [[cap-theorem]], [[pacelc]]), cost multiplies, testing needs real failure drills, and the failure modes of the failover system itself become the new risk. Do not go multi-region because it sounds mature. Do it when you can name the requirement: a latency target, an RTO/RPO objective, or a legal rule." },
        { t: 'h', text: 'Vocabulary you need' },
        { t: 'table', head: ['Term', 'Meaning', 'Example'], rows: [
          ['RPO (recovery point objective)', 'How much recent data you can afford to lose, measured in time', 'RPO 5 s: after failover you may lose the last 5 s of writes'],
          ['RTO (recovery time objective)', 'How long you can be down before service is restored', 'RTO 10 min: traffic must be served from region B within 10 minutes of the failure'],
          ['Failover / failback', 'Moving traffic to the standby region; later moving it back', 'Failback is often harder than failover because data diverged'],
          ['Replication lag', 'The delay before a write in one region appears in another', 'Cross-continent asynchronous replication: typically tens of ms to seconds, unbounded during trouble'],
          ['Split brain', 'Both regions think they are primary and accept conflicting writes', 'Network partition between regions plus an over-eager automatic failover'],
          ['Data gravity', 'Large datasets are hard to move, so services cluster around them', 'A 500 TB warehouse in one region makes multi-region compute awkward']
        ] }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: from active-passive to active-active',
      blocks: [
        { t: 'p', text: "There is a ladder of strategies, ordered by cost and capability. The AWS disaster-recovery whitepaper names four rungs (backup and restore, pilot light, warm standby, multi-site active-active); the ideas apply on any cloud ([[disaster-recovery]])." },
        { t: 'table', head: ['Strategy', 'Standby region contains', 'Typical RTO', 'Typical RPO', 'Relative cost'], rows: [
          ['Backup and restore', 'Only backups copied across regions; infrastructure created on demand from code', 'Hours', 'Minutes to hours (backup interval)', 'Lowest'],
          ['Pilot light', 'Data replicated continuously; core infrastructure defined but compute off or minimal', 'Tens of minutes', 'Seconds to minutes', 'Low'],
          ['Warm standby', 'Full stack running at reduced scale; scale up on failover', 'Minutes', 'Seconds', 'Medium'],
          ['Active-passive (hot standby)', 'Full-scale stack, receives replicated data, serves no (or only read) traffic', 'Seconds to minutes', 'Seconds (async) or zero (sync)', 'High (about 2x)'],
          ['Active-active', 'Both (all) regions serve live traffic and accept writes', 'Near zero (traffic re-routed)', 'Depends on the data design; can be zero for partitioned data', 'Highest, plus engineering complexity']
        ], caption: 'RTO and RPO figures are indicative ranges; they depend entirely on automation quality and on how often you rehearse.' },
        { t: 'h', text: 'Active-passive' },
        { t: 'p', text: "One region (primary) serves all writes and normally all traffic. The secondary receives **asynchronous replication** of the data and has the application stack ready. If the primary fails, you **promote** the secondary's database to primary, point traffic at it and carry on. Reads in the secondary (a read replica) can serve local read traffic if staleness is acceptable." },
        { t: 'diagram', dir: 'LR', caption: 'Active-passive. All writes go to Region A; Region B holds an asynchronous copy and takes over on failure. Writes in flight at the moment of failure may be lost (the RPO).', nodes: [
          { id: 'u', label: 'Users', kind: 'client' },
          { id: 'dns', label: 'Global routing', kind: 'dns', sub: 'health-checked failover' },
          { id: 'ap', label: 'App stack (primary)', kind: 'service' },
          { id: 'ad', label: 'Primary database', kind: 'db' },
          { id: 'bp', label: 'App stack (standby)', kind: 'service' },
          { id: 'bd', label: 'Replica database', kind: 'db' }
        ], groups: [{ label: 'Region A (active)', nodes: ['ap', 'ad'] }, { label: 'Region B (passive)', nodes: ['bp', 'bd'] }], edges: [
          { from: 'u', to: 'dns' },
          { from: 'dns', to: 'ap', label: '100% normally' },
          { from: 'dns', to: 'bp', label: 'on failover', dashed: true },
          { from: 'ap', to: 'ad' },
          { from: 'bp', to: 'bd' },
          { from: 'ad', to: 'bd', label: 'async replication', dashed: true }
        ] },
        { t: 'list', ordered: false, items: [
          "**Pros:** conceptually simple; one writer, so no write conflicts; strong consistency within the primary.",
          "**Cons:** the standby is paid for but idle (a cost of roughly double); failover is a rare, scary event that tends not to work unless rehearsed; lagging replicas lose data on failover (RPO > 0); users far from the primary still see high latency for writes.",
          "**Danger:** the standby's capacity must be able to handle 100% of load. Teams discover at failover that the standby was sized for 20%. Load-test the standby, and use autoscaling plus pre-scaled capacity."
        ] },
        { t: 'h', text: 'Active-active' },
        { t: 'p', text: "Every region serves live traffic, and users are routed to the nearest healthy one. Failure of one region just means the others absorb its traffic. This improves latency and resilience together, but data is the hard part, because now the same logical data may be written in several regions at once." },
        { t: 'diagram', dir: 'LR', caption: 'Active-active with a home region per user. Each user is served by the nearest region; their data has one authoritative home, with replication to the other regions for reads and for failover.', nodes: [
          { id: 'eu', label: 'EU users', kind: 'client' },
          { id: 'us', label: 'US users', kind: 'client' },
          { id: 'g', label: 'Global routing', kind: 'dns', sub: 'latency / geo / anycast' },
          { id: 'ea', label: 'App EU', kind: 'service' },
          { id: 'ed', label: 'DB EU (home of EU users)', kind: 'db' },
          { id: 'ua', label: 'App US', kind: 'service' },
          { id: 'ud', label: 'DB US (home of US users)', kind: 'db' }
        ], groups: [{ label: 'Region EU', nodes: ['ea', 'ed'] }, { label: 'Region US', nodes: ['ua', 'ud'] }], edges: [
          { from: 'eu', to: 'g' },
          { from: 'us', to: 'g' },
          { from: 'g', to: 'ea' },
          { from: 'g', to: 'ua' },
          { from: 'ea', to: 'ed' },
          { from: 'ua', to: 'ud' },
          { from: 'ed', to: 'ud', label: 'async, bidirectional', dashed: true, bidir: true }
        ] },
        { t: 'h', text: 'The data problem: replication and conflicts' },
        { t: 'p', text: "Between regions the round trip is tens to hundreds of milliseconds, so **synchronous replication** (wait for the other region to acknowledge) makes every write that slow. Systems that need zero data loss across regions either accept that cost or use consensus-based databases (Google Spanner, CockroachDB, YugabyteDB) that commit a write only after a quorum of replicas, possibly across regions, agrees ([[consensus-raft-paxos]], [[quorums]]). Everyone else uses **asynchronous replication** and accepts replication lag and a nonzero RPO. If two regions can write the same item concurrently, you need a **conflict strategy**:" },
        { t: 'compare', title: 'Ways to handle cross-region writes', items: [
          { name: 'Single writer per item (home region / partitioning)', pros: ['No write conflicts by construction.', 'Easy to reason about; can use ordinary strongly consistent databases per region.', 'Works well when data naturally belongs to a geography or a tenant (a user, a shop, an account).'], cons: ['Writes from far away pay the cross-region latency (or are forwarded).', 'Failover of a home region requires reassigning ownership; items homed in the dead region are unavailable or stale until then.'], useWhen: 'Most business systems. Pin each user, tenant or order to a home region; route requests there. This is the default recommendation.' },
          { name: 'Last-writer-wins multi-master', pros: ['Any region accepts writes locally with low latency.', 'Simple replication model; DynamoDB global tables and Cassandra work this way.'], cons: ['Concurrent updates silently lose one write based on timestamps, which are subject to clock skew ([[time-and-clocks]]).', 'Invariants such as unique usernames or non-negative balances cannot be guaranteed.'], useWhen: 'Idempotent or overwrite-style data where the newest value is good enough: profiles, preferences, session blobs, cache-like data.' },
          { name: 'Mergeable data types (CRDTs, application merge)', pros: ['Concurrent writes converge without losing information (counters, sets, text).', 'Remains available during partitions.'], cons: ['Not every domain rule can be expressed as a merge; design effort and metadata overhead.'], useWhen: 'Collaborative or counter-like data: likes, carts, presence, shared documents ([[crdts]]).' },
          { name: 'Globally consistent database (consensus across regions)', pros: ['One logical database with strong consistency and transactions across regions.', 'No conflict handling in the application.'], cons: ['Every write pays cross-region quorum latency (tens to hundreds of milliseconds); more complex operations and typically higher cost.', 'Needs careful placement of leaders and replicas to keep latency tolerable.'], useWhen: 'Money, inventory or identity where lost or conflicting writes are unacceptable and the latency is tolerable. Spanner is the well-known example.' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'The honest summary of the CAP trade-off', text: "During a partition between regions you pick: stay available and accept divergence (AP, conflict handling needed), or stay consistent and refuse some requests (CP). Even without a partition there is the PACELC trade-off between latency and consistency ([[pacelc]]). Multi-region design is mostly deciding, per data type, which side to take. Not all data needs the same answer: the order ledger can be CP while the product-view counter is AP." },
        { t: 'h', text: 'Routing users to a region' },
        { t: 'p', text: "How does a request find the right region? Three families of mechanism, often combined ([[dns]], [[load-balancing]], [[proxies]]):" },
        { t: 'table', head: ['Mechanism', 'How it works', 'Strengths', 'Weaknesses'], rows: [
          ['GeoDNS / latency-based DNS', 'The authoritative DNS server returns a different IP depending on the resolver\'s location (geolocation) or on measured latency to each region (for example Amazon Route 53 geolocation and latency routing policies)', 'Simple; works with any client; can combine with health checks and weights', 'The decision uses the **resolver\'s** IP, not the user\'s; DNS answers are cached for the TTL, so failover is slow (often minutes) and some clients ignore TTLs'],
          ['Anycast', 'The same IP address is announced from many locations via BGP; the internet routes each client to the topologically nearest announcement (used by CDNs, public DNS resolvers and global load balancers; for example AWS Global Accelerator and the Google Cloud global external load balancer)', 'Fast failover (withdraw the route), no DNS caching problem, works for TCP and UDP; good for edge termination near the user', 'Routing follows BGP, not necessarily latency; long-lived connections can break when routes shift; operating it yourself is hard, so use a provider'],
          ['Application-level redirect or edge routing', 'An edge worker or global proxy looks at the user\'s home region (from a cookie, token or directory) and forwards or redirects', 'Exact control: route by tenant, user or data location rather than by geography', 'Extra hop; the edge component must itself be global and highly available'],
          ['Global load balancer with health checks', 'A managed front door (anycast IP) health-checks regional backends and shifts traffic automatically', 'Combines proximity, health and weights in a managed service', 'Provider lock-in; the front door is a dependency of its own']
        ] },
        { t: 'p', text: "For 'sticky to the home region' systems, a global entry point terminates TLS near the user (anycast and edge), then forwards over the provider's private backbone to the home region, which is usually faster and more reliable than the public internet path." },
        { t: 'sequence', caption: 'Regional failover in an active-passive setup using health-checked DNS plus database promotion. The slow parts are detection, DNS caching and data promotion; each has a budget.', actors: [{ id: 'hc', label: 'Health checks' }, { id: 'dns', label: 'DNS / routing' }, { id: 'ops', label: 'Controller / on-call' }, { id: 'a', label: 'Region A (primary)' }, { id: 'b', label: 'Region B (standby)' }], steps: [
          { from: 'hc', to: 'a', text: 'probe fails 3 times', note: 'detection: tens of seconds' },
          { from: 'hc', to: 'ops', text: 'alert: Region A unhealthy' },
          { from: 'ops', to: 'ops', text: 'decide: failover?', note: 'human or automation; guard against false positives and split brain' },
          { from: 'ops', to: 'a', text: 'fence old primary (stop writes)', note: 'if reachable; else rely on fencing tokens or storage-level cut-off' },
          { from: 'ops', to: 'b', text: 'promote replica; scale up app tier', note: 'data: loses unreplicated writes (RPO)' },
          { from: 'ops', to: 'dns', text: 'switch records to Region B' },
          { from: 'dns', to: 'b', text: 'clients re-resolve after TTL expires', note: 'cached answers delay switch by up to the TTL' },
          { from: 'b', to: 'dns', text: 'serving traffic', dashed: true }
        ] },
        { t: 'calc', title: 'Back-of-envelope: failover budget and replication', lines: [
          { label: 'Health-check interval x failures to declare unhealthy', expr: '10 s x 3', result: '30 s' },
          { label: 'Decision and approvals (automated)', expr: '~ 30 s', result: '30 s' },
          { label: 'Database promotion and warm-up', expr: '~ 60-120 s', result: '90 s' },
          { label: 'DNS TTL (clients may hold the old answer)', expr: '60 s', result: '60 s' },
          { label: 'Total RTO for an automated failover', expr: '30 + 30 + 90 + 60', result: '~ 210 s (3.5 min)' },
          { label: 'Writes per second x replication lag', expr: '2,000 w/s x 2 s', result: '4,000 writes at risk (RPO)' }
        ], note: "These are illustrative, not measured. The point is that RTO is the sum of detection, decision, promotion and propagation, and RPO is replication lag times write rate at the moment of failure. To get a smaller RTO, cut each term (anycast instead of DNS, automation, pre-warmed capacity); to get RPO zero you must replicate synchronously and pay the latency." }
      ]
    },
    {
      id: 'cells',
      title: 'Cell-based architecture and limiting blast radius',
      blocks: [
        { t: 'p', text: "Multi-region protects against the loss of a region. It does not protect against a bad deploy, a poison request or a runaway customer that takes down every region at once, because all regions run the same code and configuration. **Cell-based architecture** limits that blast radius by splitting the system, within each region, into many independent, identical, self-contained copies called **cells** (also called pods, stamps or shards of the whole stack). Each cell serves a fixed subset of customers. A thin, simple **routing layer** maps each customer to a cell." },
        { t: 'diagram', dir: 'TB', caption: 'Cells. Each cell is a complete copy of the service with its own data. A fault, a poison tenant or a bad deploy affects one cell, not all customers.', nodes: [
          { id: 'edge', label: 'Cell router', kind: 'gateway', sub: 'customer to cell mapping' },
          { id: 'c1', label: 'Cell 1', kind: 'service', sub: 'app + DB + queue' },
          { id: 'c2', label: 'Cell 2', kind: 'service', sub: 'app + DB + queue' },
          { id: 'c3', label: 'Cell 3', kind: 'service', sub: 'app + DB + queue' },
          { id: 'map', label: 'Mapping store', kind: 'db', sub: 'customer to cell' }
        ], edges: [
          { from: 'edge', to: 'c1', label: 'customers A-H' },
          { from: 'edge', to: 'c2', label: 'customers I-P' },
          { from: 'edge', to: 'c3', label: 'customers Q-Z' },
          { from: 'edge', to: 'map', label: 'lookup', dashed: true }
        ] },
        { t: 'list', ordered: false, items: [
          "**Blast radius math:** with 10 cells, a cell-level failure affects about 10% of customers; with 100 cells, 1%. Compare with a shared stack where the same failure affects 100%.",
          "**Deploy cell by cell:** roll out to a canary cell, observe, then proceed. A bad build hits few customers and you stop the rollout ([[deployment-strategies]]).",
          "**Capacity is simple:** a cell has a known maximum size, so you scale by adding cells instead of growing a shared component into new, untested regimes. Load-test one cell and multiply.",
          "**The router must be tiny and boring.** It is the one component shared by all cells, so it must be simple, heavily tested and almost never changed. Keep complicated logic out of it.",
          "**Cells and regions combine:** put cells in each region; a customer's cell has a primary placement and a failover cell in another region.",
          "**Cost:** duplication (every cell has its own minimum footprint), harder cross-customer features (global search, cross-customer analytics), rebalancing customers between cells, and a more complex control plane.",
          "**Related to multi-tenancy:** cells are the bridge model applied to the whole stack ([[multi-tenancy]]). Related to the Azure 'deployment stamp' pattern and AWS's cell-based architecture guidance."
        ] },
        { t: 'h', text: 'Static stability and avoiding control-plane dependence' },
        { t: 'p', text: "A key lesson from large cloud providers: during failover, do not depend on a **control plane** (the part that creates or reconfigures resources) in the failing area. The control plane is typically more complex and less available than the **data plane** that serves requests. A statically stable design keeps working without needing changes: capacity for failover is already provisioned, health decisions are pre-programmed, and failover means shifting traffic, not creating servers. AWS's Builders' Library article on static stability using Availability Zones makes the argument well, and the same principle applies across regions: do not rely on launching new instances in region B at the moment region A fails, because everyone else is doing the same thing and capacity may be unavailable." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs, residency and testing failover',
      blocks: [
        { t: 'h', text: 'Data residency' },
        { t: 'p', text: "Residency requirements flip the architecture from 'replicate everywhere' to 'keep it here'. The patterns:" },
        { t: 'list', ordered: false, items: [
          "**Regional data planes, global control plane.** User or tenant data is stored only in its home region (EU data in the EU); a thin global layer holds only non-personal routing and account metadata.",
          "**Region pinning by tenant or user** recorded in a directory and enforced at the edge, so a request from a traveller still gets routed to the home region.",
          "**Replication limits:** disaster recovery copies must stay inside the legal boundary (for example a second EU region). This reduces your options for failover geography.",
          "**Leaks to hunt:** logs, metrics, analytics pipelines, backups, search indexes, caches, support tooling and third-party SaaS integrations that quietly copy personal data out of region.",
          "**Cross-region features** (global search, global admin views) must work from region-local data or from anonymised aggregates.",
          "This is legal and contractual territory; the engineering job is to make the boundary enforceable and auditable, and to defer to legal counsel on what the boundary is."
        ] },
        { t: 'h', text: 'What multi-region costs' },
        { t: 'table', head: ['You gain', 'You pay'], rows: [
          ['Lower latency for distant users', 'Writes from far away are slow or need home-region routing; cross-region data access destroys the benefit'],
          ['Survival of a region outage', 'Replication lag means data loss on failover (RPO), standby capacity costs money, failover logic can itself fail'],
          ['Legal compliance', 'Per-region data planes; harder global features; duplicated operations'],
          ['Load distribution', 'More deployments to keep consistent; configuration drift between regions; larger on-call surface'],
          ['Isolation of regional faults', 'Shared global components (DNS, identity, config, deploy pipeline) become the new single points of failure']
        ] },
        { t: 'h', text: 'Failover must be rehearsed' },
        { t: 'p', text: "A failover path that is never exercised does not work. Capacity will be too small, credentials or certificates will be missing in the standby, a dependency will exist only in region A, and the runbook will be wrong. Three practices:" },
        { t: 'list', ordered: false, items: [
          "**Game days:** scheduled drills that fail over a region (start with a non-critical service or a staging mirror), measuring actual RTO and RPO against objectives ([[chaos-engineering]]).",
          "**Run live traffic from both regions regularly.** The best test of a standby is to use it: serve a share of production traffic from region B continuously (a form of active-active), so it is proven daily.",
          "**Inventory hidden single-region dependencies:** a global service that is homed in one region, a license server, an IAM or secrets store, the CI/CD pipeline, a DNS provider, a third-party API with one endpoint. Test by blocking the region at the network level.",
          "**Fencing and split-brain protection:** when promoting region B, make sure region A cannot continue accepting writes if it comes back (fencing tokens, revoking credentials, read-only mode). Decide whether failover is automatic or needs a human; for stateful systems many teams choose human approval with a one-button runbook, because a false-positive automatic failover is its own outage.",
          "**Failback plan:** reconciling data written in B during the outage and returning to normal is usually harder than the failover; script and rehearse it."
        ] },
        { t: 'callout', kind: 'tip', title: 'Move up the ladder one rung at a time', text: "Multi-AZ, then backups copied to a second region with infrastructure as code, then pilot light or warm standby, then active-active for the parts that justify it. A stateless front end and a CDN are easy to make multi-region early; the database is where the real cost lives. Many mature systems end up active-active for stateless and cache layers and 'home region' for state." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world use',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Netflix** has described running active-active across multiple AWS regions and regularly evacuating a region (shifting all traffic away from it) as a drill, using a tool-driven process; it relies on Cassandra with asynchronous cross-region replication for much of its state. Treat the details as dated and consult their engineering blog.",
          "**Amazon DynamoDB global tables** provide multi-region, multi-active replication; the default eventual-consistency mode resolves conflicts by last-writer-wins (a strongly consistent multi-region mode was added in 2025). **Aurora Global Database** uses one writer region and low-lag asynchronous replication to read-only secondary regions, with managed failover; it is the active-passive building block. **S3 Cross-Region Replication** is asynchronous.",
          "**Google Spanner** is a globally distributed, strongly consistent database using synchronous replication across replicas with Paxos groups and TrueTime for external consistency, designed for exactly the 'consistent across continents' case; **CockroachDB** and **YugabyteDB** are open-source-style analogues with configurable regional placement of data.",
          "**Azure Cosmos DB** offers multi-region writes with configurable consistency levels and conflict resolution policies.",
          "**Cloudflare and Google front-door services** use anycast so that users reach the nearest point of presence, and then carry traffic on private backbones.",
          "**Slack** has publicly described moving toward a cell-based architecture after a significant outage, to limit the blast radius of failures; **AWS** describes cell-based design as a practice inside its own services and in the Well-Architected guidance.",
          "**Uber and other ride-hailing and delivery companies** partition by city or region so that each geography is operationally independent: a natural fit, since a ride in Mumbai has no need of a database in Dallas ([[geospatial-indexing]]).",
          "**Banks and payment companies** typically choose active-passive with synchronous replication within a metro area for zero RPO, plus asynchronous replication to a far region for disaster recovery."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Multi-region appears as the last 10 minutes of almost any design: 'now make it global' or 'what if a whole region goes down?'. It is the standard test of whether you understand replication, consistency and failure at scale. Anchor your answer to requirements: user geography, RTO/RPO, consistency needs of each data type, and residency. Then choose a model per data type rather than one global answer." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "I start by asking about user distribution, availability targets and residency. For resilience I use multiple AZs first; for region failure I choose an RTO and RPO. Active-passive is simpler: one writer region, async replicas, health-checked failover with a rehearsed runbook, so RPO equals replication lag. Active-active serves users from the nearest region; to avoid write conflicts I give every user or tenant a home region and route to it, and use mergeable types or last-writer-wins only for data where that is acceptable. Routing uses anycast or latency-based DNS with health checks, remembering DNS caching slows failover. I also cap blast radius with cells and rehearse failover with game days." },
        { t: 'h', text: 'Follow-ups to expect' },
        { t: 'list', ordered: false, items: [
          "**'How do you handle a user who writes in two regions at once?'** Prefer one writer per item (home region). Otherwise LWW (accept losses), CRDTs for mergeable data, or a consensus database paying the latency.",
          "**'What happens during a network partition between regions?'** CAP: either one side stops accepting writes (CP) or both accept and reconcile later (AP). State which data gets which treatment.",
          "**'How fast is DNS failover?'** Bounded below by health-check detection and above by TTL and client caching; use low TTLs, anycast, or a global load balancer when seconds matter.",
          "**'How do you test failover?'** Game days, continuous traffic in both regions, blocking a region at the network level, fencing tests, failback rehearsal.",
          "**'How do you do GDPR-style residency?'** Region-pinned data planes by tenant, a global control plane with no personal data, in-region backups and logs, edge routing to the home region.",
          "**'What is a cell?'** A complete independent copy of the stack serving a subset of customers, behind a minimal router; limits blast radius and enables cell-by-cell deployment."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What distinguishes a strong answer', text: "Quantifying RTO and RPO and explaining what bounds them, picking a conflict strategy per data type, describing the failover mechanism including fencing and failback, and naming hidden single-region dependencies. Weak answers say 'replicate the database to another region' and stop." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**An untested standby.** Never failed over, so it fails at the worst moment. Rehearse and keep it in use.",
          "**Undersized standby.** Warm standby at 20% capacity cannot absorb 100% of traffic; autoscaling in a crisis competes with everyone else's.",
          "**Control-plane dependence during failover.** The plan needs to create resources in the failing region or call a global API that is itself down.",
          "**Split brain.** Automatic promotion without fencing: both regions accept writes and the data diverges beyond repair.",
          "**Assuming async replication means no data loss.** RPO is replication lag, which grows during incidents, the very time you need it.",
          "**Last-writer-wins on data with invariants.** Balances, inventory counts and unique constraints cannot be protected by LWW.",
          "**Cross-region chatty calls.** A service in region A synchronously calling a service in region B on every request adds 70 ms or more per call and couples the availability of both. Keep each request within one region.",
          "**DNS TTL surprises.** Some resolvers and clients ignore low TTLs, so a portion of traffic keeps going to the dead region for minutes.",
          "**Global shared components.** A single identity provider, secrets store, feature-flag service or CI pipeline that lives in one region silently re-creates a single point of failure.",
          "**Forgetting residency leaks.** Logs, analytics, backups and support tools copying personal data across borders.",
          "**Going active-active when active-passive satisfies the requirement.** Active-active's engineering and conflict costs are only justified by latency or near-zero RTO needs."
        ] }
      ]
    }
  ],
  takeaways: [
    "Go multi-region only for a named reason: latency for distant users, survival of a region outage (RTO/RPO), or data residency. Multi-AZ comes first.",
    "RTO is the sum of detection, decision, promotion and DNS or routing propagation; RPO is replication lag times write rate at failure. Define both before choosing a strategy.",
    "The strategy ladder is backup and restore, pilot light, warm standby, active-passive, active-active, ordered by cost and speed of recovery.",
    "Active-active needs a conflict strategy per data type: home region (single writer) is the default, then LWW, CRDTs or a consensus-based global database.",
    "Route with anycast or global load balancers for speed, GeoDNS or latency DNS for simplicity; DNS caching makes failover slow.",
    "Cell-based architecture caps blast radius within and across regions: independent copies of the stack, a tiny router, and cell-by-cell deployment.",
    "Rehearse failover and failback, fence the old primary to avoid split brain, avoid control-plane dependence, and hunt hidden single-region dependencies.",
    "Residency means regional data planes with a global control plane that holds no personal data; watch logs, backups and analytics for leaks."
  ],
  interviewQuestions: [
    { q: 'Design the multi-region strategy for a global e-commerce site. Where do you go active-active and where not?', level: 'SDE-3', hint: 'Per data type; stateless vs stateful; home region.', answer: [
      'Stateless front end, CDN, search and product catalog reads: active-active in all regions; catalog is read-mostly and replicated with eventual consistency.',
      'Carts and sessions: home region per user with replication for failover (or mergeable cart data).',
      'Orders, payments, inventory: single writer per item (home region or partitioned inventory per region) or a consensus database; do not use LWW; saga for cross-service workflows.',
      'Route by anycast or latency-based DNS with health checks; define RTO/RPO per tier; rehearse failover; cells to limit blast radius; residency via region pinning.'
    ] },
    { q: 'Region A goes down. Walk through what happens in an active-passive setup and what can go wrong.', level: 'SDE-3', hint: 'Detect, decide, fence, promote, route, failback.', answer: [
      'Detection via multi-location health checks; decision (human or automated) with guard against false positives; fence the old primary; promote the replica in B and scale up the app tier; switch routing; wait for DNS TTL and client caches.',
      'Data loss: unreplicated writes up to replication lag (RPO); decide how to reconcile them if A returns.',
      'Failure modes: standby undersized, missing secrets or certificates, hidden dependency on region A, split brain from missed fencing, control-plane unavailability.',
      'Failback: reconcile data and move traffic back in a rehearsed, controlled way.'
    ] },
    { q: 'Two users in different regions edit the same record at the same time in an active-active system. What are your options?', level: 'SDE-3', hint: 'Avoid, resolve, or merge.', answer: [
      'Avoid conflicts: route all writes for that record to its home region (single writer), accepting latency for distant writers.',
      'Resolve: last-writer-wins by timestamp or version vector, acceptable only if losing a write is tolerable and clocks are managed.',
      'Merge: CRDTs or application-level merge for counters, sets and collaborative text.',
      'Consensus: a globally consistent database with cross-region quorum writes, paying latency.',
      'Choose per data type and state the invariants that must hold.'
    ] },
    { q: 'What is a cell-based architecture and why would you use it?', level: 'SDE-3', hint: 'Blast radius.', answer: [
      'Split the stack into many identical, independent cells each serving a subset of customers, with a small router mapping customers to cells.',
      'Failures, bad deployments and noisy customers are contained to one cell; capacity planning is per cell; deployments proceed cell by cell with canaries.',
      'Costs: duplicated minimum footprint, harder cross-cell features, rebalancing and a simple but critical router.',
      'Complements multi-region and multi-tenancy.'
    ] }
  ],
  quiz: [
    { q: 'A team sets DNS TTL to 300 s for their failover record and assumes failover completes in 30 s after the health check fails. What is wrong?', options: ['Nothing; DNS changes are instant', 'Clients and resolvers may continue using the cached old answer for up to the TTL, so traffic can keep flowing to the failed region for minutes', 'DNS cannot be used for failover at all', 'The TTL only affects IPv6 clients'], answer: 1, explain: 'DNS answers are cached. Detection time plus TTL (and clients that ignore TTLs) bounds failover time. Lower TTLs help, and anycast or a global load balancer avoids the problem.' },
    { q: 'An active-active system uses last-writer-wins replication. Two regions concurrently decrement the same inventory counter from 5 to 4. What is the likely final value?', options: ['3, because both decrements are applied', '4, because one write overwrites the other and one decrement is lost', '5, because conflicts are rolled back', '0, because the system halts'], answer: 1, explain: 'LWW keeps only the newest write, so two concurrent read-modify-write operations lose one update. Counters and balances need CRDT counters, a single writer, or consensus-based transactions.' },
    { q: 'Why is a home region per user often the default choice for active-active designs?', options: ['It lets any region accept any write without coordination', 'It makes replication synchronous', 'It gives each item a single writer, eliminating write conflicts while still serving most traffic locally', 'It removes the need for failover'], answer: 2, explain: 'A single authoritative region per item avoids conflict resolution entirely. The costs are latency for users far from their home and the need to reassign ownership if the home region fails.' },
    { q: 'Your failover runbook says: in a regional outage, use the provider API to launch the standby fleet in region B. During a major event, launches fail. What principle was violated?', options: ['Using DNS for routing', 'Cell-based routing', 'Using too many availability zones', 'Static stability: failover should not depend on control-plane actions, capacity should already be provisioned'], answer: 3, explain: 'Control planes are less available than data planes and are stressed during large events when many customers fail over together. A statically stable design pre-provisions standby capacity so failover only shifts traffic.' },
    { q: 'Region A (primary) loses connectivity to Region B (standby) but is still serving users. An automated script promotes B to primary. What is the biggest risk?', options: ['Replication lag drops to zero', 'Split brain: both regions accept writes and data diverges', 'DNS TTL becomes shorter', 'The CDN cache is purged'], answer: 1, explain: 'A partition between regions is not the same as region A being down. Without fencing and quorum-based decisions, promoting B while A remains writable creates two primaries and conflicting data.' },
    { q: 'A company must keep EU customers\' personal data within the EU while serving global customers. Which design fits best?', options: ['One global database with replicas everywhere for speed', 'Regional data planes pinned by tenant or user, a global control plane with no personal data, and in-region backups and logs', 'Encrypt everything and replicate it to every region', 'Move all customers to the EU'], answer: 1, explain: 'Residency requires that personal data is stored and processed only in its home jurisdiction, including backups, logs and analytics. Global components may hold only non-personal routing data. Encrypted replication abroad may still violate the rule.' }
  ],
  flashcards: [
    { front: 'RPO vs RTO', back: 'RPO: how much recent data you can lose (time of writes). RTO: how long you can be down. Replication lag drives RPO; detection plus promotion plus routing drives RTO.' },
    { front: 'Active-passive', back: 'One region serves writes; the other holds async-replicated data and a ready stack, and takes over on failure. Simple, no write conflicts, but idle cost and untested failover risk.' },
    { front: 'Active-active', back: 'Multiple regions serve live traffic and accept writes. Better latency and resilience; needs a conflict strategy for data (home region, LWW, CRDT, consensus).' },
    { front: 'Home region pattern', back: 'Assign each user or tenant a single authoritative region for writes; route there. Avoids write conflicts; costs latency for distant users and ownership reassignment on failure.' },
    { front: 'GeoDNS vs anycast', back: 'GeoDNS returns different IPs by resolver location or latency but is cached by TTL. Anycast announces one IP from many sites via BGP, with fast failover and nearest routing.' },
    { front: 'Split brain', back: 'Two regions both act as primary and accept conflicting writes, usually after a partition plus a premature automatic failover. Prevent with fencing and quorum decisions.' },
    { front: 'Cell-based architecture', back: 'Independent identical copies of the whole stack (cells), each serving a subset of customers, behind a minimal router. Limits blast radius; deploy and scale cell by cell.' },
    { front: 'Static stability', back: 'Design failover so it needs no control-plane action: standby capacity is pre-provisioned and failover only shifts traffic.' },
    { front: 'Why not just synchronous cross-region replication?', back: 'Every write waits a cross-region round trip (tens to hundreds of ms). Used only where zero data loss is worth the latency (consensus databases such as Spanner).' },
    { front: 'Data residency design', back: 'Regional data planes pinned per tenant or user, a global control plane without personal data, and in-region backups, logs and analytics.' }
  ],
  resources: [
    { title: 'AWS Multi-Region Fundamentals', url: 'https://docs.aws.amazon.com/whitepapers/latest/aws-multi-region-fundamentals/aws-multi-region-fundamentals.html', type: 'docs', author: 'AWS', why: 'Pragmatic guidance on when and how to use multiple regions, with the trade-offs.', free: true },
    { title: 'Static stability using Availability Zones', url: 'https://aws.amazon.com/builders-library/static-stability-using-availability-zones/', type: 'article', author: 'Becky Weiss, Mike Furr, AWS', why: 'The control-plane versus data-plane lesson that also drives region failover design.', free: true },
    { title: 'Reducing the scope of impact with cell-based architecture', url: 'https://docs.aws.amazon.com/wellarchitected/latest/reducing-scope-of-impact-with-cell-based-architecture/reducing-scope-of-impact-with-cell-based-architecture.html', type: 'docs', author: 'AWS', why: 'Detailed explanation of cells, routing layers and blast radius.', free: true },
    { title: 'AWS Fault Isolation Boundaries', url: 'https://docs.aws.amazon.com/whitepapers/latest/aws-fault-isolation-boundaries/abstract-and-introduction.html', type: 'docs', author: 'AWS', why: 'How regions, AZs, and control and data planes bound failures.', free: true },
    { title: 'Deployment Stamps pattern', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/deployment-stamp', type: 'docs', author: 'Microsoft', why: 'The stamp or cell pattern for scaling out and isolating tenants and regions.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net', type: 'book', author: 'Martin Kleppmann', why: 'Chapter 5 on multi-leader and leaderless replication and conflict resolution.', free: false }
  ]
});
