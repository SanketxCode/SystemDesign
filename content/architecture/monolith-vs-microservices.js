SDH.addTopic({
  id: 'monolith-vs-microservices',
  track: 'architecture',
  kind: 'concept',
  title: 'Monolith vs Microservices',
  subtitle: 'Microservices trade function calls for network calls to buy independent teams and deployments. Know exactly what you are paying for.',
  level: 1,
  minutes: 30,
  importance: 3,
  tags: ['monolith', 'microservices', 'modular-monolith', 'conways-law', 'decomposition', 'architecture'],
  prereqs: ['core-concepts', 'stateless-vs-stateful'],
  related: ['microservice-patterns', 'domain-driven-design', 'data-management-microservices', 'service-mesh', 'api-gateway', 'service-discovery', 'deployment-strategies', 'observability', 'distributed-transactions'],
  summary: "A monolith ships all features as one deployable unit; microservices split the system into independently deployable services that each own a slice of the domain and its data. Microservices solve an organisational scaling problem (many teams stepping on each other) at the cost of network failures, eventual consistency and operational overhead. A well-structured modular monolith is the right default for most teams and products.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: one kitchen or a food court',
      blocks: [
        { t: 'p', text: "A small restaurant has one kitchen. The cook who grills also plates, and everyone sees everything. Changing the menu is a conversation across the pass. It is fast, cheap and easy to reason about. Now imagine the same restaurant grows to 300 cooks. One kitchen cannot hold them: they queue for the same stove, one person's spilled sauce ruins another's dish, and nobody dares to rearrange the shelves. The alternative is a **food court**: independent stalls with their own kitchens, their own staff, their own menus and their own opening hours. A stall can renovate without closing the others. But you now need a way to pay across stalls, a shared seating area, and a plan for when the noodle stall is closed and the combo meal depends on it." },
        { t: 'p', text: "That is the monolith-versus-microservices decision. A **monolith** is a system deployed as a single unit: one codebase (usually), one build, one process (or many identical copies of it), typically one database. **Microservices** are a set of small services, each deployed on its own, each owning one business capability and its own data, talking over the network. Note what the definition leaves out: size. A service is 'micro' relative to the whole system, not because of lines of code." },
        { t: 'h', text: 'What actually hurts in a large monolith' },
        { t: 'list', ordered: false, items: [
          "**Deploy coupling.** A one-line change to the coupon code ships together with 40 other teams' changes. One bad commit blocks every release, so releases get rarer, bigger and riskier.",
          "**Build and test time.** CI takes 90 minutes because everything is built and tested together.",
          "**Blast radius.** A memory leak or an infinite loop in the report generator takes down checkout, because they share a process.",
          "**Scaling by the whole.** Search needs 50 machines for CPU while orders need 4, but you can only replicate the whole thing.",
          "**Technology lock-in.** The whole system must use one language, framework and runtime version; upgrading the framework is a company-wide project.",
          "**Ownership blur.** Any code may call any other code, so boundaries erode and nobody owns the tangled middle."
        ] },
        { t: 'p', text: "Notice that most of these are about **people and change**, not raw performance. A monolith can scale to very large traffic by running many copies behind a load balancer ([[vertical-vs-horizontal]], [[load-balancing]]). What it cannot do easily is let 200 engineers change it independently. That is the problem microservices were invented for, and it is why the honest first question is never 'how much traffic?' but 'how many teams, and how often do they block each other?'" },
        { t: 'callout', kind: 'analogy', title: 'Conway\'s law', text: "In 1968 Melvin Conway observed that organisations design systems that mirror their communication structure. Four teams building a compiler will produce a four-pass compiler. Microservices are Conway's law used on purpose: pick the team boundaries first, then give each team a service boundary it can own end to end. If your services do not match your teams, you pay the network cost without getting the autonomy." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: decomposing an e-commerce system',
      blocks: [
        { t: 'p', text: "We will use one running example: an online shop. As a monolith it is a single deployable with modules for catalog, cart, orders, payments, inventory, shipping, notifications and a recommendation engine, all reading and writing one relational database." },
        { t: 'diagram', dir: 'LR', caption: 'The monolith: one deployable unit, one database. Any module can join against any table.', nodes: [
          { id: 'u', label: 'Web and mobile clients', kind: 'client' },
          { id: 'lb', label: 'Load balancer', kind: 'lb' },
          { id: 'm1', label: 'Shop app copy 1', kind: 'service', sub: 'catalog cart orders payments' },
          { id: 'm2', label: 'Shop app copy 2', kind: 'service', sub: 'inventory shipping notify' },
          { id: 'db', label: 'Single database', kind: 'db' }
        ], edges: [
          { from: 'u', to: 'lb', label: 'HTTPS' },
          { from: 'lb', to: 'm1' },
          { from: 'lb', to: 'm2' },
          { from: 'm1', to: 'db', label: 'SQL' },
          { from: 'm2', to: 'db', label: 'SQL' }
        ] },
        { t: 'p', text: "Placing an order in the monolith is one method call chain inside one process and one database transaction: check the cart, decrement stock, insert the order, record the payment, commit. If anything throws, the database rolls back and nothing happened. This is a lot of free correctness, and you will miss it." },
        { t: 'h', text: 'Decomposing by business capability, not by technical layer' },
        { t: 'p', text: "To split the shop you cut along **business capabilities**, the boundaries a product manager would recognise (this is the territory of [[domain-driven-design]] and its bounded contexts). The wrong cut is by technical layer ('the database service', 'the validation service'): every feature then touches every service and you get all the cost with none of the autonomy." },
        { t: 'diagram', dir: 'LR', caption: 'The same shop as microservices: each service owns its data; clients enter through a gateway; slow side effects go through events.', nodes: [
          { id: 'c', label: 'Clients', kind: 'client' },
          { id: 'gw', label: 'API gateway', kind: 'gateway' },
          { id: 'cat', label: 'Catalog', kind: 'service' },
          { id: 'ord', label: 'Orders', kind: 'service' },
          { id: 'pay', label: 'Payments', kind: 'service' },
          { id: 'inv', label: 'Inventory', kind: 'service' },
          { id: 'bus', label: 'Event bus', kind: 'stream' },
          { id: 'ntf', label: 'Notifications', kind: 'worker' },
          { id: 'cdb', label: 'Catalog DB (search)', kind: 'search' },
          { id: 'odb', label: 'Orders DB', kind: 'db' },
          { id: 'idb', label: 'Inventory DB', kind: 'db' }
        ], edges: [
          { from: 'c', to: 'gw', label: 'HTTPS' },
          { from: 'gw', to: 'cat' },
          { from: 'gw', to: 'ord' },
          { from: 'ord', to: 'pay', label: 'sync call' },
          { from: 'ord', to: 'inv', label: 'sync call' },
          { from: 'ord', to: 'bus', label: 'OrderPlaced' },
          { from: 'bus', to: 'ntf', label: 'consume' },
          { from: 'cat', to: 'cdb' },
          { from: 'ord', to: 'odb' },
          { from: 'inv', to: 'idb' }
        ] },
        { t: 'p', text: "Three things changed. First, each service has its own datastore, chosen to fit (search index for catalog, relational for orders), and **no other service may read it directly**. Second, 'place an order' is now a conversation across the network. Third, the order and the stock decrement no longer share a transaction, so the question 'what if payment succeeds and inventory fails?' needs an answer: a saga ([[saga-pattern]]), idempotent handlers ([[idempotency-exactly-once]]) and a transactional outbox ([[outbox-pattern]]). Chapter [[data-management-microservices]] covers that in depth." },
        { t: 'h', text: 'What a request costs now' },
        { t: 'sequence', caption: 'One checkout call in the microservice version. Every arrow is a network hop that can be slow, fail, or time out.', actors: [{ id: 'c', label: 'Client' }, { id: 'g', label: 'Gateway' }, { id: 'o', label: 'Orders' }, { id: 'i', label: 'Inventory' }, { id: 'p', label: 'Payments' }], steps: [
          { from: 'c', to: 'g', text: 'POST /orders' },
          { from: 'g', to: 'o', text: 'forward + auth context' },
          { from: 'o', to: 'i', text: 'reserve(sku, qty)', note: 'timeout 300 ms, retry once' },
          { from: 'i', to: 'o', text: 'reserved', dashed: true },
          { from: 'o', to: 'p', text: 'charge(order, amount)', note: 'idempotency key = order id' },
          { from: 'p', to: 'o', text: 'captured', dashed: true },
          { from: 'o', to: 'g', text: '201 Created', dashed: true },
          { from: 'g', to: 'c', text: 'order confirmed', dashed: true }
        ] },
        { t: 'calc', title: 'Back-of-envelope: why chatty services hurt', lines: [
          { label: 'In-process method call', expr: '~ 100 ns', result: '1e-7 s' },
          { label: 'Same-datacenter network call (p50)', expr: '~ 0.5 ms', result: '5e-4 s' },
          { label: 'Calls per page in a chatty design', expr: '20 sequential', result: '20' },
          { label: 'Latency added by the network alone', expr: '20 x 0.5 ms', result: '10 ms' },
          { label: 'Availability if each of 20 services is 99.9% and all are required', expr: '0.999^20', result: '~98.0%' }
        ], note: "Two lessons. Latency adds up along any sequential chain, and p99 is much worse than p50 ([[numbers-every-engineer-knows]]). Worse, **availability multiplies**: twenty hard dependencies at 99.9% each give roughly 98% for the whole request, about 7 days of downtime a year instead of 9 hours. Microservices need timeouts, fallbacks and bulkheads ([[circuit-breaker-bulkhead]], [[timeouts-load-shedding]]) to avoid this arithmetic." },
        { t: 'h', text: 'The plumbing you must now own' },
        { t: 'list', ordered: false, items: [
          "**Discovery and routing:** how does Orders find a healthy Inventory instance? ([[service-discovery]], [[load-balancing]]).",
          "**An edge:** one front door for authentication, rate limiting and routing ([[api-gateway]]).",
          "**Resilience:** timeouts, retries with backoff and jitter, circuit breakers ([[retries-backoff-jitter]]).",
          "**Observability:** a request now spans five processes; without distributed tracing, correlation ids and per-service dashboards you are blind ([[observability]]).",
          "**Deployment automation:** dozens of pipelines, container orchestration, canaries and rollbacks ([[deployment-strategies]]).",
          "**Contract management:** API versioning and compatibility, because services deploy at different times ([[api-design-best-practices]])."
        ] }
      ]
    },
    {
      id: 'variants',
      title: 'The spectrum: from big ball of mud to nano-services',
      blocks: [
        { t: 'p', text: "The choice is not binary. There is a spectrum of structures, and the most useful point on it for most teams is in the middle." },
        { t: 'compare', title: 'Three points on the spectrum', items: [
          { name: 'Big ball of mud monolith', pros: ['Fastest to start; no ceremony.', 'Simple deployment and debugging.'], cons: ['No internal boundaries: any code calls any code and any table joins any table.', 'Change becomes slower and riskier every quarter.', 'This, not the monolith itself, is what people are escaping when they split.'], useWhen: 'A prototype or the first months of a product, with a plan to add structure before the team grows.' },
          { name: 'Modular monolith', pros: ['One deployable, one transaction scope, in-process calls: simple operations and strong consistency.', 'Enforced module boundaries (separate packages, public interfaces, no cross-module table access) give most of the design benefits of microservices.', 'A module with a clean interface and its own tables can later be extracted into a service with limited pain.'], cons: ['Still one deploy and one runtime, so one release train and shared blast radius.', 'Needs discipline or tooling to keep boundaries from eroding.', 'All modules share a language and a scaling unit.'], useWhen: 'Default for most products up to dozens of engineers and often well beyond. Shopify has publicly described organising its large Rails monolith into components with enforced boundaries instead of splitting it into many services.' },
          { name: 'Microservices', pros: ['Independent deploy, scale, failure and technology choice per service.', 'Teams own a service end to end (build, run, on-call), which shortens decision loops at large scale.', 'Fault isolation: a crash in recommendations need not break checkout.'], cons: ['Every call is a network call: latency, partial failure, timeouts.', 'No cross-service transactions: sagas, eventual consistency, duplicated reference data.', 'Large operational surface: tracing, deployment, versioning, on-call, platform team.', 'Easy to get the boundaries wrong, and expensive to move them later.'], useWhen: 'Many teams that need to ship independently, clearly understood domain boundaries, and a platform that makes a new service cheap to run.' }
        ] },
        { t: 'h', text: 'Other shapes you will hear about' },
        { t: 'list', ordered: false, items: [
          "**Service-oriented architecture (SOA):** the earlier, enterprise generation of the same idea, usually with a shared enterprise service bus and heavyweight standards (SOAP, WS-*). Microservices are often described as SOA done with smart endpoints and dumb pipes.",
          "**Macroservices or 'right-sized' services:** a handful of coarse services aligned to large domains (say five for the shop: storefront, order management, fulfilment, payments, platform). Often the sweet spot for a company with 30 to 100 engineers.",
          "**Nano-services:** one function per service. The overhead of network, deployment and monitoring exceeds the value of the code; avoid.",
          "**Serverless functions:** a deployment model rather than a boundary choice; covered in [[serverless]].",
          "**Distributed monolith:** the failure mode where you have many deployables but they must be released together, share a database or call each other in long synchronous chains. You pay for both architectures and get the benefits of neither."
        ] },
        { t: 'h', text: 'A decision framework' },
        { t: 'p', text: "No single factor decides. Score your situation on these four axes and look for agreement." },
        { t: 'table', head: ['Factor', 'Favors monolith (or modular monolith)', 'Favors microservices'], rows: [
          ['Team size and structure', 'Under ~20-30 engineers, one or two teams that talk daily', 'Many teams (rule of thumb: more than 5-8 squads) blocked by shared release trains'],
          ['Domain clarity', 'Product still being discovered; boundaries change monthly', 'Stable, well-understood bounded contexts (see [[domain-driven-design]])'],
          ['Scaling needs', 'Uniform load; scale-out of the whole app is fine', 'Wildly different hot spots (search at 100x orders), or very different resource shapes (GPU, memory, batch)'],
          ['Deployment independence', 'One release a day or a week is fine', 'Teams need to deploy many times per day without coordination'],
          ['Consistency needs', 'Strong invariants across entities (money, inventory) in one transaction', 'Boundaries align with consistency boundaries; eventual consistency acceptable between them'],
          ['Operational maturity', 'No platform team, thin on-call, little tracing', 'CI/CD, containers, tracing, SLOs and a platform team already exist'],
          ['Fault isolation, compliance', 'Single failure domain is acceptable', 'Isolate PCI, PII or a risky component with separate access control and blast radius']
        ], caption: 'These are heuristics, not thresholds. The numbers shift with the quality of your tooling, not just headcount.' },
        { t: 'callout', kind: 'sde2', title: 'Default answer', text: "Start with a modular monolith. Draw boundaries as if they were services, enforce them in code, give each module its own tables, and talk to other modules only through a public interface. Extract a module into a service when a specific, named pressure appears: a team that needs independent deploys, a component with a very different scaling profile, or an isolation requirement. 'Monolith first' is advice popularised by Martin Fowler and others who observed that teams that started with microservices often drew the boundaries wrong." },
        { t: 'h', text: 'Migrating: the strangler idea in four steps' },
        { t: 'p', text: "If you already have a monolith and a real pressure to split, do not rewrite. Strangle it: grow the new system around the old one and move traffic piece by piece ([[microservice-patterns]] covers the pattern in detail)." },
        { t: 'steps', title: 'Extracting the Inventory module', items: [
          { title: 'Make the seam', text: 'Inside the monolith, put Inventory behind an interface and stop other modules from touching its tables. Add tests. Nothing is deployed differently yet.' },
          { title: 'Put a facade in front', text: 'Route all inventory calls through a proxy or an in-process adapter so the destination can be changed without touching callers.' },
          { title: 'Build and shadow the new service', text: 'Stand up the Inventory service with its own database; sync data from the monolith (change data capture, see [[change-data-capture]]); send shadow traffic and compare results.' },
          { title: 'Shift traffic, then delete', text: 'Move reads, then writes, behind a feature flag, ramping 1% to 100% with a rollback path. When the old code is cold, delete it and drop the old tables.' }
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: what microservices really cost',
      blocks: [
        { t: 'p', text: "Every benefit of microservices is paid for in a specific currency. Naming the currency is what separates a considered answer from a fashionable one." },
        { t: 'table', head: ['You gain', 'You pay'], rows: [
          ['Independent deployment', 'Backward-compatible APIs, contract tests, versioning and rollouts across services that are never deployed in lockstep'],
          ['Independent scaling', 'Capacity planning and autoscaling per service; many small clusters with poor bin-packing unless you have an orchestrator ([[auto-scaling]])'],
          ['Fault isolation', 'Partial failure: timeouts, retries (which can amplify load), circuit breakers, fallbacks, graceful degradation'],
          ['Technology freedom', 'Many stacks to secure, patch and staff; platform inconsistency; harder to move engineers between teams'],
          ['Team autonomy', 'Cross-service features need cross-team coordination; a change touching 5 services is a 5-team project'],
          ['Right-sized data stores', 'No joins and no cross-service ACID: [[saga-pattern]], [[cqrs]], duplicated reference data, eventual consistency, and a reporting pipeline']
        ] },
        { t: 'h', text: 'The failure modes, concretely' },
        { t: 'list', ordered: false, items: [
          "**Distributed monolith.** Services share a database or a shared 'common' library that changes constantly, or they call each other in a synchronous chain so that releasing one requires releasing three. Symptom: 'we cannot deploy Orders without deploying Inventory.' Fix: redraw boundaries or make coupling asynchronous.",
          "**Shared database.** Two services reading each other's tables is the same as one service with an unmanaged interface. A column rename breaks a team you have never met. See [[data-management-microservices]].",
          "**Chatty services.** A page that needs 30 calls to 12 services. Fix: coarser APIs, aggregation at a gateway or BFF ([[microservice-patterns]]), or denormalised read models ([[cqrs]]).",
          "**Cascading failure.** Service A slows down, callers hold threads waiting, their callers run out of threads, and the whole mesh falls over. Fix: timeouts shorter than the caller's timeout, budgets for retries, bulkheads and load shedding.",
          "**Version skew.** During a rollout old and new versions coexist; an incompatible field or removed endpoint breaks callers. Fix: expand-then-contract changes and consumer-driven contract tests.",
          "**Debugging and testing.** A bug that spans services is hard to reproduce locally. Integration environments drift. Fix: tracing, contract tests, and a few critical end-to-end tests rather than many.",
          "**Premature splitting.** Boundaries drawn before the domain is understood get redrawn at great expense, because moving a data model between services is a migration, not a refactor."
        ] },
        { t: 'h', text: 'When the monolith is the right answer' },
        { t: 'list', ordered: false, items: [
          "Fewer than a couple of dozen engineers, or fewer teams than you have candidate services.",
          "A new product where the domain model is still shifting weekly.",
          "Strong consistency across entities is the core of the product (a ledger, an inventory-and-checkout flow at modest scale).",
          "No platform team and no appetite for running a service fleet.",
          "The performance problem is one hot component: scale it as a separate deployment of the same codebase, or extract only that piece."
        ] },
        { t: 'callout', kind: 'warn', title: 'Microservices do not fix a messy codebase', text: "If the monolith's modules are tangled, microservices will turn the tangle into a tangle of network calls and distributed transactions. Untangling inside one process, where a refactor is a compiler error away, is cheaper in every dimension." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world examples',
      blocks: [
        { t: 'p', text: "Real histories are messier than blog-post summaries, so the claims below are stated at the level of detail the companies have themselves made public." },
        { t: 'list', ordered: false, items: [
          "**Amazon** moved from a large monolithic retail application to services in the early 2000s, driven by teams blocking each other, and is widely reported to have mandated that teams expose their functionality through service interfaces. The 'two-pizza team' (a team small enough to be fed by two pizzas) that owns a service end to end is the organisational half of the story. Amazon's own engineering writing stresses 'you build it, you run it'.",
          "**Netflix** moved from a datacenter monolith to AWS and a large set of microservices over several years after a major database corruption outage in 2008. It also open-sourced tools that became a generation of microservice infrastructure (Eureka for discovery, Hystrix for circuit breaking, Zuul as a gateway). Several of those are now in maintenance mode or replaced, which is itself a lesson: the plumbing keeps changing.",
          "**Uber** grew to a very large number of microservices (on the order of thousands, per its own engineering posts) and later wrote publicly about the cost: hard-to-trace dependency chains and unclear ownership. Its answer was not a return to a monolith but domain-oriented grouping of services into layers and domains with gateways in front of each domain. Treat 'Uber went back to a monolith' as inaccurate; they consolidated and structured.",
          "**Shopify** runs a very large Ruby on Rails application as a **modular monolith**, organised into components with enforced boundaries (they built tooling to detect violations). It is the best-known counterexample to 'at scale you must have microservices'.",
          "**Segment** published an account of moving a set of per-destination microservices back into one service because the operational overhead and shared-library churn outweighed the isolation benefits.",
          "**Amazon Prime Video** published a case in 2023 where one video-quality monitoring component built from distributed serverless pieces was cheaper and simpler as a single process, and presented it as a lesson about fit rather than a rejection of microservices.",
          "**Google, and many others,** keep very large codebases in a single repository and deploy many services from it; repository layout (monorepo) and deployment topology (monolith or services) are independent choices."
        ] },
        { t: 'callout', kind: 'note', title: 'The pattern across all of them', text: "Splitting was a response to a specific scaling pain (people, deploy frequency, blast radius). Every company that went far also built substantial platform tooling, and the ones that over-split paid for it later." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "In a design round, never open with 'we will use microservices'. Start with the requirements and sketch a small number of services only where it earns its keep. The interviewer wants to see that you can name the boundary, the data ownership and the failure behaviour, and that you do not split for its own sake. For a typical 45-minute problem, three to six services with clear ownership beats twenty tiny ones." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "A monolith is one deployable with one database: simple, fast to build, strongly consistent, and perfectly able to scale out behind a load balancer. Microservices split by business capability so that many teams can deploy and scale independently, but you pay with network latency, partial failure, no cross-service transactions and a lot of operational tooling. I would start with a modular monolith with enforced module boundaries, and extract a service only for a concrete reason: a team needing independent releases, a different scaling profile, or isolation. When I do split, each service owns its data, and cross-service workflows use sagas and events." },
        { t: 'h', text: 'Follow-ups to expect' },
        { t: 'list', ordered: false, items: [
          "**'How do you decide service boundaries?'** By business capability and bounded context ([[domain-driven-design]]), aligned to teams, with data ownership as the test: a service that needs another service's tables is a bad boundary.",
          "**'How do services communicate?'** Synchronous request/response (REST, gRPC) for queries that need an answer now; asynchronous events ([[event-driven-architecture]], [[message-queues]]) for notifications and workflows. Prefer async across domain boundaries to reduce coupling.",
          "**'How do you handle a transaction across services?'** [[saga-pattern]] with idempotent steps and an [[outbox-pattern]]; avoid [[distributed-transactions]] (2PC) except inside one database product.",
          "**'How do you migrate a monolith?'** Strangler fig: put a facade in front, extract one capability at a time, sync data with CDC, shift traffic gradually ([[microservice-patterns]]).",
          "**'What do you lose?'** Say it out loud: joins, ACID across entities, easy debugging, and simple deployment.",
          "**'How do you avoid a distributed monolith?'** No shared database, no lockstep deployments, async where possible, versioned contracts, and boundaries owned by one team."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What distinguishes a strong answer', text: "Naming the organisational driver (Conway's law), quantifying the cost (network hops, multiplied availability), proposing the modular monolith as a legitimate answer, and describing the data-ownership rule. Weak answers recite benefits ('scalable, flexible') without costs, or propose 15 services for a URL shortener." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Splitting by technical layer.** 'Controller service', 'DAO service'. Every feature crosses every service. Split by business capability.",
          "**Starting with microservices on day one.** You will draw the wrong boundaries, and moving data between services is far more expensive than moving code between packages.",
          "**Shared database or shared domain library.** It re-couples what you split. A shared library of pure utilities is fine; a shared library of domain entities is a hidden monolith.",
          "**Synchronous call chains of depth 5+.** Latency adds, availability multiplies, and retries multiply load. Flatten with events, caches or aggregation.",
          "**Ignoring data consistency.** Treating a cross-service workflow as if it were a transaction. Design for partial failure from the start ([[saga-pattern]]).",
          "**No platform investment.** Each team reinvents logging, deploys and secrets. A paved road (templates, CI/CD, observability, service catalog) is the real prerequisite.",
          "**Counting services as progress.** The metric is how independently teams can ship, not how many repositories exist.",
          "**Forgetting the on-call cost.** A service you own is a pager you carry. Many tiny services with thin ownership produce orphaned systems that break at night.",
          "**Big-bang rewrite.** Rewriting a working monolith from scratch usually stalls. Strangle incrementally and keep shipping."
        ] }
      ]
    }
  ],
  takeaways: [
    "Microservices are mainly an organisational scaling tool: independent deploys and ownership for many teams, not a performance trick. A monolith scales out fine behind a load balancer.",
    "The cost is real and specific: network latency, partial failure, availability that multiplies across hard dependencies, no cross-service transactions, and heavy operational tooling.",
    "Default to a modular monolith with enforced boundaries and per-module data; extract a service for a named reason (team autonomy, scaling profile, isolation).",
    "Decompose by business capability and bounded context, never by technical layer; the data ownership rule is the boundary test.",
    "Each service owns its datastore; nobody reads another service's tables. Cross-service consistency uses sagas, outbox and events.",
    "The distributed monolith (shared DB, lockstep deploys, deep sync chains) is the worst outcome: all the cost and none of the autonomy.",
    "Migrate with a strangler approach: seam, facade, shadow, shift traffic, delete. Avoid big-bang rewrites.",
    "Real companies differ: Amazon and Netflix split heavily with big platforms, Shopify runs a modular monolith, others consolidated after over-splitting."
  ],
  interviewQuestions: [
    { q: 'When would you choose a monolith over microservices for a new product, and what would you do to keep it healthy?', level: 'SDE-2', hint: 'Team size, domain uncertainty, operational maturity; modularity inside.', answer: [
      'Small team, domain still changing, no platform team: a monolith ships faster, has simple ops and gives ACID transactions across entities.',
      'Keep it healthy as a modular monolith: separate modules with public interfaces, no cross-module table access, enforced by tests or tooling (for example architecture tests or a dependency checker).',
      'Scale it horizontally behind a load balancer and give it a stateless design; extract a module later only for a concrete reason.',
      'Mention that extraction is cheap if each module already owns its tables and talks through an interface.'
    ] },
    { q: 'Your monolith has 120 engineers, a weekly release train and frequent merge conflicts. How do you move toward microservices?', level: 'SDE-2', hint: 'Strangler, boundaries first, data last.', answer: [
      'Identify bounded contexts with the domain and the teams; pick a first candidate that is loosely coupled and valuable to decouple (often an edge capability such as notifications or search, not the core ledger).',
      'Introduce a seam and a facade or gateway; build the new service; sync data via CDC or dual-run; shadow traffic; shift gradually behind flags; keep a rollback path.',
      'Invest in the platform first: CI/CD, container orchestration, tracing, service templates, contract tests.',
      'Split the database along with the service or you create a distributed monolith; plan for sagas and reference data duplication.',
      'Measure outcomes: deploy frequency, lead time, change failure rate, not number of services.'
    ] },
    { q: 'Checkout calls Inventory, Payments, Pricing and Fraud synchronously, each at 99.9% availability. What is wrong and how do you improve it?', level: 'SDE-2', hint: 'Availability multiplies; separate hard from soft dependencies.', answer: [
      'Four hard dependencies at 99.9% give about 99.6% for the request, plus tail latency from the slowest call; retries can amplify load during incidents.',
      'Classify dependencies: payment and inventory reservation are required; pricing can use a cached or slightly stale value; fraud can degrade to async review with a risk threshold.',
      'Apply timeouts below the caller deadline, circuit breakers, bulkheads and fallbacks; call independent services in parallel.',
      'Move non-critical work to events after commit (notifications, analytics).'
    ] },
    { q: 'What is a distributed monolith and how do you detect and fix one?', level: 'SDE-2', hint: 'Coupling that survived the split.', answer: [
      'Many deployables that still change together: shared database, shared domain libraries, lockstep releases, or long synchronous chains.',
      'Detect: a feature always needs PRs in 3+ repos; releases must be ordered; one outage takes everything; the dependency graph is a mesh with cycles.',
      'Fix: give each service its own data and API, replace table sharing with APIs or events, break cycles, introduce async messaging, version contracts, or merge services that always change together.',
      'Merging back is a valid fix: wrong boundaries are worse than no boundaries.'
    ] }
  ],
  quiz: [
    { q: 'A 12-person startup is building its first product, the domain is still changing every month, and they have no dedicated DevOps. Which architecture is the best default?', options: ['Twelve microservices, one per engineer, to maximise autonomy', 'A serverless function per endpoint with a database per function', 'A modular monolith with clear module boundaries and one database', 'A microservice architecture with a service mesh from day one'], answer: 2, explain: 'With few engineers, a shifting domain and no platform capacity, the overhead of services outweighs their benefits, and early boundaries will be wrong. A modular monolith keeps change cheap and lets you extract a service later. The other options import operational complexity the team cannot afford.' },
    { q: 'Services Orders and Billing both read and write the same `invoices` table directly, but are deployed separately. What is the best description?', options: ['A well-designed microservice architecture because they are deployed separately', 'A valid CQRS split', 'An event-driven architecture', 'A distributed monolith: a shared database couples their schemas and release timing'], answer: 3, explain: 'A shared database is an undeclared, unversioned API. A schema change in one service can break the other, so they cannot evolve independently. Separate deployables do not make an architecture microservices; data ownership and independent change do.' },
    { q: 'A request passes through 10 services in sequence, each at 99.9% availability and each required. Roughly what is the best-case availability of the request, ignoring everything else?', options: ['About 99.0%', '99.9%', 'About 99.99%', 'About 90%'], answer: 0, explain: '0.999^10 is about 0.990. Availabilities multiply across hard serial dependencies, so the whole chain is always less available than its weakest link. Fix by removing hard dependencies, using fallbacks, caches, or async hand-off.' },
    { q: 'Search traffic is 100x checkout traffic and needs different hardware, but the team is small and the codebase well modularised. What is the most proportionate step?', options: ['Rewrite everything as microservices', 'Add a service mesh and split into 30 services', 'Extract only search into its own service or deployment, keeping the rest as a monolith', 'Move all data to a NoSQL database'], answer: 2, explain: 'Architecture should follow a specific pressure. Search has a distinct scaling and resource profile, so extracting it is justified, and the rest of the system does not need to change. Wholesale splitting adds cost without addressing the pain.' },
    { q: 'Which statement best matches Conway\'s law as applied to microservices?', options: ['Services should be as small as possible', 'Teams should share one database to communicate', 'Each service must be written in a different language', 'System structure tends to mirror the communication structure of the organisation, so align service boundaries with team boundaries'], answer: 3, explain: 'Conway observed that designs copy the organisation\'s communication paths. If service boundaries cut across teams, every change requires cross-team coordination and the autonomy benefit disappears. The deliberate use of this is sometimes called the inverse Conway manoeuvre.' },
    { q: 'During a strangler migration, the new Inventory service is built and receives mirrored (shadow) production traffic. What is the purpose of the shadow phase?', options: ['To permanently run two copies of every request', 'To compare the new service\'s results with the old one under real load before any user depends on it', 'To avoid writing tests', 'To remove the need for a rollback plan'], answer: 1, explain: 'Shadow traffic validates behaviour and performance with production inputs without user impact. You still need a gradual cut-over and a rollback path afterwards; shadowing reduces risk, it does not remove it.' }
  ],
  flashcards: [
    { front: 'Monolith', back: 'A system deployed as a single unit, usually one codebase and one database. Simple to build and operate, strongly consistent, scalable by running many copies.' },
    { front: 'Microservices', back: 'Independently deployable services organised around business capabilities, each owning its data and communicating over the network. Buys team autonomy and isolation, costs latency, consistency and operations.' },
    { front: 'Modular monolith', back: 'One deployable with strictly enforced internal module boundaries and per-module data. Gives most design benefits of services without network cost; the sensible default.' },
    { front: 'Conway\'s law', back: 'Systems mirror the communication structure of the organisation that builds them. Align service boundaries with team boundaries.' },
    { front: 'Distributed monolith', back: 'Many deployables that must change or release together (shared DB, shared domain lib, sync chains). All the cost of microservices, none of the autonomy.' },
    { front: 'Why does availability drop with more microservices?', back: 'Availability multiplies across hard serial dependencies: 20 required services at 99.9% give about 98%. Mitigate with timeouts, fallbacks, caching, async.' },
    { front: 'Rule for splitting a service', back: 'Split by business capability (bounded context) and data ownership, never by technical layer. If it needs another service\'s tables, the boundary is wrong.' },
    { front: 'Strangler fig migration', back: 'Grow the new system around the old: facade in front, build new capability, sync data, shift traffic gradually, delete the old code. Never a big-bang rewrite.' },
    { front: 'When to extract a service from a monolith', back: 'A named pressure: a team needs independent deploys, a component has a very different scaling profile, or you need isolation (security, compliance, blast radius).' }
  ],
  resources: [
    { title: 'takeUforward: Microservices', url: 'https://takeuforward.org/blogs/system-design/microservices', type: 'article', author: 'takeUforward', why: 'Introductory overview using an e-commerce split into account, product and inventory services.', free: true },
    { title: 'takeUforward: Software architecture patterns', url: 'https://takeuforward.org/blogs/system-design/software-architecture-patterns', type: 'article', author: 'takeUforward', why: 'Compares layered, client-server, microservices, event-driven, microkernel, hexagonal and space-based patterns, and separates them from design patterns.', free: true },
    { title: 'Microservices (the defining article)', url: 'https://martinfowler.com/articles/microservices.html', type: 'article', author: 'James Lewis, Martin Fowler', why: 'The standard definition, characteristics and honest trade-offs; read this first.', free: true },
    { title: 'Monolith First', url: 'https://martinfowler.com/bliki/MonolithFirst.html', type: 'article', author: 'Martin Fowler', why: 'Short argument for starting with a monolith and finding boundaries before splitting.', free: true },
    { title: 'Deconstructing the Monolith', url: 'https://shopify.engineering/deconstructing-monolith-designing-software-maximizes-developer-productivity', type: 'article', author: 'Shopify Engineering', why: 'How a very large Rails app uses components and boundaries instead of microservices.', free: true },
    { title: 'Microservices architecture style (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/guide/architecture-styles/microservices', type: 'docs', author: 'Microsoft', why: 'Benefits, challenges and when to use the style, with a reference architecture.', free: true },
    { title: 'Building Microservices, 2nd edition', url: 'https://samnewman.io/books/building_microservices_2nd_edition/', type: 'book', author: 'Sam Newman', why: 'The practical book on boundaries, migration and the costs, including a chapter on whether you should.', free: false },
    { title: 'How Do Committees Invent?', url: 'https://www.melconway.com/Home/Committees_Paper.html', type: 'paper', author: 'Melvin Conway', why: 'The original 1968 statement of Conway\'s law.', free: true }
  ]
});
