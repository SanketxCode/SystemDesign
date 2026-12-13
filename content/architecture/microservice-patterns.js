SDH.addTopic({
  id: 'microservice-patterns',
  track: 'architecture',
  kind: 'concept',
  title: 'Microservice Patterns: Strangler, BFF, Sidecar, Anti-Corruption',
  subtitle: 'A toolbox of structural patterns for migrating, shaping and gluing services together without coupling them.',
  level: 2,
  minutes: 35,
  importance: 2,
  tags: ['strangler-fig', 'bff', 'sidecar', 'ambassador', 'anti-corruption-layer', 'api-composition', 'gateway-aggregation'],
  prereqs: ['monolith-vs-microservices', 'api-gateway'],
  related: ['service-mesh', 'domain-driven-design', 'data-management-microservices', 'cqrs', 'graphql', 'proxies', 'circuit-breaker-bulkhead', 'service-discovery', 'change-data-capture'],
  summary: 'Once you have more than one service, the same few structural problems keep appearing: how to migrate off a legacy system safely, how different clients get the data they need, how to add cross-cutting features such as TLS and retries without changing every service, and how to keep an ugly external model out of your clean domain. This topic covers the standard answers: strangler fig, backend-for-frontend, gateway aggregation and API composition, sidecar, ambassador and anti-corruption layer.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: recurring shapes in service architectures',
      blocks: [
        { t: 'p', text: "After you decide to run several services ([[monolith-vs-microservices]]), you hit the same handful of problems on every project, and over time the industry converged on named answers. These names matter in interviews because they compress a paragraph of design into one word, and they matter in real work because they stop you from reinventing a worse version." },
        { t: 'table', head: ['Problem you face', 'Pattern', 'One-line idea'], rows: [
          ['We must replace a legacy system without a big-bang rewrite', 'Strangler fig', 'Route traffic through a facade and move one capability at a time to the new system.'],
          ['Mobile, web and partners need different payloads from the same services', 'Backend for frontend (BFF)', 'One thin backend per client experience, owned by the client team.'],
          ['A screen needs data from five services', 'Gateway aggregation / API composition', 'One component calls the services in parallel and merges the results.'],
          ['Every service needs TLS, logging, config, metrics, retries', 'Sidecar', 'Deploy a helper process next to each service instance that handles cross-cutting concerns.'],
          ['A service must call something awkward (legacy, flaky, third party)', 'Ambassador', 'A sidecar-style proxy that handles retries, timeouts, auth and routing for outbound calls.'],
          ['An external or legacy model would pollute our domain model', 'Anti-corruption layer (ACL)', 'A translation layer so the old concepts never leak into the new code.']
        ], caption: 'Six patterns, six problems. The rest of this topic works through them with one running e-commerce example.' },
        { t: 'p', text: "A useful mental split: **strangler fig** and **anti-corruption layer** are about **migration and boundaries between models**; **BFF**, **gateway aggregation** and **API composition** are about **how clients get data** out of many services; **sidecar** and **ambassador** are about **keeping cross-cutting plumbing out of business code**. The last pair is the foundation of the service mesh ([[service-mesh]])." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: migration and boundary patterns',
      blocks: [
        { t: 'h', text: 'Strangler fig: replace a system one vine at a time' },
        { t: 'p', text: "The name comes from the strangler fig tree, which grows around a host tree and eventually replaces it. Martin Fowler borrowed the image for software: you do not rewrite the legacy system and flip a switch (the 'big-bang rewrite', which has a long record of overrunning and failing). Instead you put a **facade** (a reverse proxy, API gateway or routing layer, see [[proxies]] and [[api-gateway]]) in front of the old system. All traffic flows through it. Then you build new functionality in the new system and change the routing rules so that, slice by slice, the facade sends requests to the new code instead of the old." },
        { t: 'p', text: "Our example: the shop's legacy monolith handles catalog, cart, checkout and accounts. We want to extract **Catalog** first because it is read-heavy, has a clear boundary and is the first to hit scaling problems." },
        { t: 'diagram', dir: 'LR', caption: 'Strangler fig. The facade is the only thing clients know about; routing rules move, one path at a time, from the monolith to new services.', nodes: [
          { id: 'c', label: 'Clients', kind: 'client' },
          { id: 'f', label: 'Facade / gateway', kind: 'gateway', sub: 'routing rules + flags' },
          { id: 'old', label: 'Legacy monolith', kind: 'service', sub: 'cart, checkout, accounts' },
          { id: 'new', label: 'New Catalog service', kind: 'service' },
          { id: 'ndb', label: 'Catalog store', kind: 'db' },
          { id: 'odb', label: 'Legacy database', kind: 'db' }
        ], edges: [
          { from: 'c', to: 'f', label: 'all traffic' },
          { from: 'f', to: 'new', label: '/products/* (moved)' },
          { from: 'f', to: 'old', label: 'everything else' },
          { from: 'new', to: 'ndb' },
          { from: 'old', to: 'odb' },
          { from: 'odb', to: 'ndb', label: 'CDC sync', dashed: true }
        ] },
        { t: 'steps', title: 'The four steps, concretely', items: [
          { title: 'Introduce the facade', text: 'Place a proxy in front of the monolith that forwards everything unchanged. Deploy and run it for a while. This alone is valuable: you now have a single place to measure, throttle and later redirect traffic.' },
          { title: 'Build the new slice behind the facade', text: 'Implement Catalog as a service with its own datastore. Keep it fed from the legacy database using [[change-data-capture]] so both systems agree, or write to both with a clear source of truth. Verify with shadow traffic: send copies of real requests to the new service and diff the responses without returning them.' },
          { title: 'Shift traffic gradually', text: 'Change the routing for `/products/*` using a feature flag or weighted routing: 1%, 10%, 50%, 100%, watching error rate and latency. A rollback is flipping the flag back. Move reads first, writes second, and make the new service the system of record last.' },
          { title: 'Retire the old slice', text: 'When the old catalog code receives no traffic, delete it and its tables. Repeat for the next slice (Cart, then Checkout). The facade may stay as the long-term gateway.' }
        ] },
        { t: 'callout', kind: 'warn', title: 'The hard part is data, not code', text: "Moving the endpoints is easy. The slice's data is entangled with other tables through joins and foreign keys. You will need a period of dual representation, a defined source of truth per phase, and a plan for replacing joins with API calls or replicated read models ([[data-management-microservices]]). Plan the data migration first." },
        { t: 'h', text: 'Anti-corruption layer: keep the old model out' },
        { t: 'p', text: "When two systems with different models talk to each other, the dominant one tends to infect the other. The legacy order system has an `ORD_HDR` with a `STATUS_CD` of `'A'`, `'P'`, `'X'` and a `CUST_NO` that is a 9-digit string. If your new Orders service uses those concepts directly, your clean domain is now shaped by a 20-year-old schema. An **anti-corruption layer** (a term from [[domain-driven-design]]) is a translator that sits at the boundary: it maps the foreign model to your model in one place, so the rest of your code only sees your own concepts." },
        { t: 'diagram', dir: 'LR', caption: 'ACL: the adapter translates in both directions. Inside the new service nothing knows what STATUS_CD means.', nodes: [
          { id: 'dom', label: 'New Orders domain', kind: 'service', sub: 'Order, Customer, PlacedAt' },
          { id: 'acl', label: 'Anti-corruption layer', kind: 'service', sub: 'translator + facade' },
          { id: 'leg', label: 'Legacy order system', kind: 'external', sub: 'ORD_HDR, STATUS_CD' }
        ], edges: [
          { from: 'dom', to: 'acl', label: 'our model', bidir: true },
          { from: 'acl', to: 'leg', label: 'their model', bidir: true }
        ] },
        { t: 'p', text: "An ACL usually has three parts: a **facade** that simplifies the awkward API into a narrow interface the domain wants, an **adapter** that does the call and protocol handling, and a **translator** that converts data structures and semantics (status codes, units, identifiers, time zones). It also sets a place for cross-cutting defences: caching, a [[circuit-breaker-bulkhead]], schema validation, and logging of unexpected values from the old side." },
        { t: 'list', ordered: false, items: [
          "**Where it lives:** inside the new service as a package, as a separate small service, or in the strangler facade. A separate deployable makes sense when several new services need the same translation.",
          "**Cost:** one more hop and code to maintain; it must be kept in sync with the legacy contract. That is the point: all the mess is in one box.",
          "**Not just for legacy:** use the same pattern for third-party APIs (a payment gateway, a shipping carrier) so that swapping the vendor changes one adapter, not your domain.",
          "**Lifetime:** ACLs in strangler migrations are temporary; those for third parties are permanent."
        ] }
      ]
    },
    {
      id: 'client-data',
      title: 'How clients get data: BFF, gateway aggregation, API composition',
      blocks: [
        { t: 'p', text: "Microservices break data into pieces, but a product page needs it back as one thing. The product page of our shop needs the product (Catalog), price (Pricing), stock status (Inventory), average rating (Reviews) and recommendations. A mobile client on a poor connection should not make five round trips." },
        { t: 'h', text: 'Gateway aggregation: one call in, many calls out' },
        { t: 'p', text: "In **gateway aggregation** a gateway (or a small service behind it) accepts a single client request, fans it out to several backend services **in parallel**, waits for the results and returns one combined response. The client does one request instead of five; the fan-out happens inside the data center where round trips cost about a millisecond rather than a hundred." },
        { t: 'sequence', caption: 'Aggregation for a product page. Calls are parallel; the slowest dependency sets the latency, and optional parts have a deadline and a fallback.', actors: [{ id: 'c', label: 'Mobile app' }, { id: 'a', label: 'Aggregator' }, { id: 'cat', label: 'Catalog' }, { id: 'pr', label: 'Pricing' }, { id: 'rv', label: 'Reviews' }], steps: [
          { from: 'c', to: 'a', text: 'GET /product-page/42' },
          { from: 'a', to: 'cat', text: 'getProduct(42)', note: 'three calls start at the same time' },
          { from: 'a', to: 'pr', text: 'getPrice(42)' },
          { from: 'a', to: 'rv', text: 'getRatingSummary(42)', note: 'deadline 150 ms; optional' },
          { from: 'cat', to: 'a', text: 'product', dashed: true },
          { from: 'pr', to: 'a', text: 'price', dashed: true },
          { from: 'rv', to: 'a', text: 'timeout, use null', dashed: true },
          { from: 'a', to: 'c', text: 'merged JSON (reviews omitted)', dashed: true }
        ] },
        { t: 'p', text: "Rules that make aggregation safe: call independent services in parallel, give every call a deadline shorter than the client's, classify each part as **required or optional** (a missing review summary should not fail the page), and return partial results with a flag. Failing to do this turns the aggregator into the weakest link of the system, with the availability of all its dependencies multiplied." },
        { t: 'h', text: 'API composition: the same idea for queries across service-owned data' },
        { t: 'p', text: "**API composition** is the data-management name for the same mechanism. When a query needs data that lives in several services' databases (for instance 'orders of customer 7 with product names and shipment status'), you cannot write a SQL join. A **composer** calls each owning service's API and joins the results in memory. It is the simplest way to answer cross-service queries ([[data-management-microservices]]) and is perfect for small, bounded result sets." },
        { t: 'list', ordered: false, items: [
          "**Strengths:** no new infrastructure, always fresh data, data stays with its owner.",
          "**Limits:** it is an in-memory join. Large result sets, sorting across services, and pagination of joined data are awkward and expensive; availability is the product of all services' availability; consistency across the calls is not guaranteed (the order might exist while its shipment does not yet).",
          "**When it stops working:** when you need a filtered, sorted, paginated list that spans services (for example 'all orders with a delayed shipment, newest first'). Then maintain a denormalised read model fed by events: [[cqrs]]."
        ] },
        { t: 'callout', kind: 'note', title: 'Aggregation versus composition', text: "They are the same mechanism viewed from two sides. Gateway aggregation is about **reducing client round trips** at the edge; API composition is about **answering queries over data owned by multiple services**. In an interview you can name both and say they are implemented by a gateway, a BFF, a GraphQL layer ([[graphql]]) or a dedicated query service." },
        { t: 'h', text: 'Backend for frontend (BFF): one backend per experience' },
        { t: 'p', text: "A single general-purpose API starts out fine and then rots. The web app wants a rich payload, the mobile app wants a small one with fewer fields, the smart-TV app needs a different shape again, and partners need a stable public contract. Each new client request becomes a negotiation, the API accumulates optional parameters, and the team that owns the API becomes a bottleneck for every front-end team. Sam Newman's **backend for frontend** pattern gives each client experience its own thin backend, **owned by the team that builds that client**." },
        { t: 'diagram', dir: 'LR', caption: 'BFF: each client team owns a thin backend that aggregates and shapes data for its experience. Domain logic stays in the services.', nodes: [
          { id: 'web', label: 'Web app', kind: 'client' },
          { id: 'mob', label: 'Mobile app', kind: 'client' },
          { id: 'bw', label: 'Web BFF', kind: 'gateway' },
          { id: 'bm', label: 'Mobile BFF', kind: 'gateway' },
          { id: 'cat', label: 'Catalog', kind: 'service' },
          { id: 'ord', label: 'Orders', kind: 'service' },
          { id: 'rev', label: 'Reviews', kind: 'service' }
        ], edges: [
          { from: 'web', to: 'bw' },
          { from: 'mob', to: 'bm' },
          { from: 'bw', to: 'cat' },
          { from: 'bw', to: 'ord' },
          { from: 'bw', to: 'rev' },
          { from: 'bm', to: 'cat' },
          { from: 'bm', to: 'ord' }
        ] },
        { t: 'p', text: "A BFF typically aggregates calls, trims and reshapes payloads, handles client-specific concerns (pagination style, image sizes, push tokens, session handling) and often does authentication token translation. It should **not** contain business rules: if you find pricing logic in the mobile BFF, the web BFF will soon have a slightly different copy of it." },
        { t: 'compare', title: 'Single gateway vs BFF per client vs GraphQL', items: [
          { name: 'One shared API gateway', pros: ['One thing to run, secure and observe.', 'Consistent cross-cutting policy: auth, rate limits, logging.'], cons: ['Becomes a coordination bottleneck and a dumping ground for client-specific logic.', 'One payload shape serves no client well.'], useWhen: 'One or two similar clients, or as the thin edge in front of BFFs doing only routing and policy.' },
          { name: 'BFF per client experience', pros: ['Payloads shaped exactly for each client; front-end teams move without waiting.', 'Failures and deploys isolated per client.'], cons: ['Duplicated aggregation code across BFFs; more services to run.', 'Risk of business logic leaking into BFFs.'], useWhen: 'Distinct clients with different needs and separate teams (web, mobile, partner API).' },
          { name: 'GraphQL layer', pros: ['Clients ask for exactly the fields they need; one schema for all clients.', 'Avoids building a new endpoint for every UI change.'], cons: ['Query cost control, caching and N+1 resolver problems need care ([[graphql]]).', 'A central schema team can become the bottleneck.'], useWhen: 'Many clients with overlapping, fast-changing data needs. Often implemented as a BFF.' }
        ] }
      ]
    },
    {
      id: 'cross-cutting',
      title: 'Cross-cutting concerns: sidecar and ambassador',
      blocks: [
        { t: 'p', text: "Every service needs the same non-business chores: TLS, authentication of callers, metrics, log shipping, config reload, retries, timeouts, circuit breaking, discovery. Writing these into each service as a library works until you have services in Java, Go, Python and Node, each needing its own client library kept in sync, and an upgrade of the retry logic means redeploying everything." },
        { t: 'h', text: 'Sidecar: a helper process that travels with the service' },
        { t: 'p', text: "The **sidecar** pattern (named after the motorbike attachment) deploys a second process or container **in the same unit as the main application**: the same host, VM or, in Kubernetes, the same pod. Sharing the pod gives it the same network namespace (so it talks to the application on `localhost`), shared volumes and a shared lifecycle: it starts, scales and dies with the application instance. It is separately built and released, and independent of the application's language." },
        { t: 'diagram', dir: 'LR', caption: 'A sidecar in the same pod as the app. The app talks plain HTTP on localhost; the sidecar owns TLS, retries, metrics and log shipping.', nodes: [
          { id: 'ext', label: 'Other services', kind: 'service' },
          { id: 'sc', label: 'Sidecar proxy', kind: 'gateway', sub: 'TLS, retries, metrics' },
          { id: 'app', label: 'Order service (app)', kind: 'service' },
          { id: 'log', label: 'Log shipper', kind: 'worker', sub: 'second sidecar' },
          { id: 'obs', label: 'Telemetry backend', kind: 'external' }
        ], groups: [{ label: 'One pod / one unit of deployment', nodes: ['sc', 'app', 'log'] }], edges: [
          { from: 'ext', to: 'sc', label: 'mTLS' },
          { from: 'sc', to: 'app', label: 'localhost' },
          { from: 'app', to: 'log', label: 'stdout / files' },
          { from: 'sc', to: 'obs', label: 'metrics, traces', dashed: true },
          { from: 'log', to: 'obs', label: 'logs', dashed: true }
        ] },
        { t: 'list', ordered: false, items: [
          "**Typical sidecars:** a proxy for traffic (Envoy in Istio, the Linkerd proxy), a log or metrics shipper, a config or secrets refresher, a certificate rotator, a local cache, an authentication helper.",
          "**Benefits:** language-agnostic, upgradeable independently of the app, consistent behaviour for every team, strong isolation (a crash in the sidecar does not corrupt app memory).",
          "**Costs:** extra CPU and memory per instance (multiplied by every pod in the fleet), an extra local hop (typically sub-millisecond for a well-built proxy, but not free), more moving parts at startup and shutdown (the app must not start serving before the sidecar is ready, and the sidecar must drain after the app stops), and more to debug.",
          "**Failure mode:** if the sidecar dies the app is cut off, so health checks and lifecycle must treat the pair as one unit."
        ] },
        { t: 'h', text: 'Ambassador: a sidecar for the outbound side' },
        { t: 'p', text: "An **ambassador** is a sidecar (or a nearby proxy) that represents the application to the outside world. The app talks to `localhost:8080` as if the remote dependency were local; the ambassador handles the messy parts: service discovery, connection pooling, retries with backoff, timeouts, circuit breaking, TLS, authentication to a third-party API, request logging, and sharding of requests across a cache cluster. It is most valuable when the app is legacy code you cannot easily change, or when the target is awkward." },
        { t: 'table', head: ['', 'Sidecar (general)', 'Ambassador (specific kind of sidecar)'], rows: [
          ['Purpose', 'Any supporting capability for the app: logging, config, proxying, security', 'Client-side proxy for outbound calls to remote services'],
          ['Direction', 'Both inbound and outbound, or neither', 'Outbound requests only'],
          ['App awareness', 'App may not know it exists (log shipper) or talk to it (local cache)', 'App believes it is calling a local endpoint'],
          ['Example', 'Envoy proxying both directions; fluentd shipping logs', 'A local proxy that adds retries and auth for a legacy app calling a partner API; a twemproxy-style local proxy for a cache cluster']
        ] },
        { t: 'callout', kind: 'tip', title: 'From pattern to platform', text: "A sidecar proxy on every pod, managed centrally, is exactly a **service mesh** ([[service-mesh]]): the per-pod proxies are the data plane and a control plane pushes configuration. Learn the patterns here, then see them industrialised there. Whether you need a mesh or just a shared library plus a gateway is a trade-off covered in that topic." },
        { t: 'h', text: 'Related patterns worth naming' },
        { t: 'list', ordered: false, items: [
          "**Gateway offloading:** move cross-cutting edge concerns (TLS termination, authentication, rate limiting, WAF, compression) into the API gateway so services do not each implement them ([[api-gateway]]).",
          "**Gateway routing:** one public endpoint, path- or header-based routing to services.",
          "**Circuit breaker, bulkhead, retry:** resilience patterns that sidecars and ambassadors often implement ([[circuit-breaker-bulkhead]], [[retries-backoff-jitter]]).",
          "**Service discovery:** how callers find healthy instances, in client-side libraries, DNS, the orchestrator or the mesh ([[service-discovery]]).",
          "**Database per service, saga, outbox, CQRS:** data patterns covered in [[data-management-microservices]]."
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and when not to use each pattern',
      blocks: [
        { t: 'table', head: ['Pattern', 'Gain', 'Cost / risk', 'Skip it when'], rows: [
          ['Strangler fig', 'Incremental, reversible migration; value delivered early; no big-bang', 'Long period of running two systems; data synchronisation is hard; facade must be highly available; migration fatigue', 'The system is small enough to rewrite in weeks, or the legacy system will be switched off soon anyway'],
          ['Anti-corruption layer', 'Clean domain model; vendor or legacy swap is a local change', 'Extra hop and code; translation logic can hide real mismatches', 'The external model is already a good fit, or you are integrating with a system you will fully adopt'],
          ['BFF', 'Client-optimised payloads; client teams unblocked', 'More services; duplicated aggregation; risk of business logic creeping in', 'One client or near-identical clients; use a single gateway or GraphQL'],
          ['Gateway aggregation / API composition', 'Fewer client round trips; simple cross-service reads', 'Latency and availability bound by slowest/weakest dependency; in-memory joins do not scale', 'Large paginated or sorted cross-service queries: use a read model ([[cqrs]])'],
          ['Sidecar', 'Language-agnostic, consistent cross-cutting features', 'Resource overhead per instance; lifecycle complexity; extra hop', 'A few services in one language, where a library is simpler'],
          ['Ambassador', 'Hides retry, discovery, TLS from legacy or simple clients', 'Another process to run; hides failures if misconfigured (silent retries)', 'The client already has a mature resilient client library']
        ] },
        { t: 'h', text: 'Hazards that cut across patterns' },
        { t: 'list', ordered: false, items: [
          "**Gateway as a god component.** The more logic lands in the gateway, BFF or aggregator, the more it behaves like a new monolith that every team must change. Keep them thin: route, authenticate, aggregate, shape. No domain rules.",
          "**Retry storms.** Retries in the client, the ambassador and the sidecar multiply: three layers each making up to three attempts is 27 attempts per original request against a struggling dependency. Pick one layer for retries and use retry budgets.",
          "**Hidden latency.** Each layer you add (gateway, BFF, sidecar, ACL) adds a hop. Four hops of one millisecond each are fine; four hops each with its own queueing and p99 spikes are not. Measure end to end.",
          "**Shadow systems.** A strangler that never finishes leaves you maintaining two systems indefinitely. Give each slice an owner and a decommission date.",
          "**Pattern for its own sake.** Adopt a pattern in response to a pain you can name, in the order the pain arrives."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world use',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Strangler fig** is the dominant way large companies leave monoliths. Public examples include Amazon-style service extraction, and the AWS and Azure architecture guides both document it as the recommended approach to modernisation. Cloud vendors have shipped tooling for this (for example AWS Migration Hub Refactor Spaces, which managed the facade and incremental routing; check current availability), though a gateway or reverse proxy is enough.",
          "**BFF:** Sam Newman describes it from work at SoundCloud and others; Netflix has publicly described its API layer evolving toward client-specific adapters and, later, a federated GraphQL gateway for its studio and consumer apps.",
          "**Sidecars and the mesh:** Envoy, created at Lyft and now a CNCF graduated project, is the sidecar proxy used by Istio and many others; Linkerd ships its own Rust proxy. Kubernetes pods make the sidecar pattern a first-class deployment shape, and Kubernetes has native support for sidecar containers that start before, and stop after, the main container.",
          "**Ambassador:** appears in many legacy-integration setups, and the pattern name is used in Microsoft's cloud design patterns; the Ambassador API gateway product (now Emissary-ingress) took the name for a different purpose, so check the context when you read about it.",
          "**API composition and gateways:** AWS API Gateway, Kong, Apigee, Envoy-based gateways and Spring Cloud Gateway are common edges; many companies write custom aggregation in a BFF in Node.js or Go. GraphQL gateways (Apollo Federation, Hasura and others) productise aggregation.",
          "**Anti-corruption layers:** every payment integration worth its salt has one: a `PaymentGateway` interface in your domain with a Stripe adapter behind it, so the vendor's types and error codes never leak."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "These patterns show up as supporting characters in almost every system-design answer. You rarely design 'a strangler fig' from scratch, but you cite it when asked how to migrate, cite a BFF or aggregation layer when a feed or a dashboard pulls from many services, and cite a sidecar when asked how to add security or observability uniformly." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer (pick the one asked)', text: "Strangler fig: I put a routing facade in front of the legacy system, build the new service for one capability, keep data in sync with change data capture, shadow and then shift traffic gradually with a rollback flag, and delete the old code when it is cold. BFF: each client type gets its own thin backend, owned by that client team, which aggregates and shapes data from the services but holds no business rules. Sidecar: a helper process in the same pod handles TLS, retries and telemetry so every service gets them regardless of language; at scale that becomes a service mesh. Anti-corruption layer: a translator at the boundary so a legacy or vendor model never leaks into my domain." },
        { t: 'h', text: 'Follow-ups to expect' },
        { t: 'list', ordered: false, items: [
          "**'How do you handle the data in a strangler migration?'** CDC from the legacy database into the new store, a defined source of truth per phase, dual-write only with great care, reads moved before writes ([[change-data-capture]], [[data-management-microservices]]).",
          "**'What if one backend is slow in your aggregator?'** Parallel calls, per-call deadlines, optional versus required data, partial results, cached fallbacks, a circuit breaker.",
          "**'BFF versus API gateway versus GraphQL?'** A gateway is shared edge policy; a BFF is per-client shaping and ownership; GraphQL is a flexible query layer that can be the BFF.",
          "**'Sidecar or library for retries?'** A library is cheaper and has no extra hop if you have one or two languages; a sidecar gives uniform behaviour across many languages and independent upgrades at the cost of per-pod overhead.",
          "**'How do you query across services with pagination?'** API composition for small sets; for big filtered lists build a read model fed by events ([[cqrs]]).",
          "**'Where do you put authentication?'** Validate tokens at the gateway (offloading), propagate identity downstream, and enforce authorization in each service ([[authn-authz]])."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What distinguishes a strong answer', text: "Naming the cost of each pattern (extra hop, resource overhead, dual-running period), identifying where logic must NOT go (business rules in a BFF), and connecting the pieces: strangler plus CDC plus facade; sidecar leading to mesh. Candidates who recite names without any failure mode sound like they read a list." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Strangling the edges, never the core.** Teams extract easy leaf services and stop; the monolith's tangled heart remains. Plan the order including the hard parts.",
          "**Dual-write without a source of truth.** Writing to old and new databases from the application and hoping they agree. Prefer CDC from one primary and reconcile.",
          "**Business logic in BFFs and gateways.** Rules that differ per client; inconsistent pricing or validation. Keep rules in domain services.",
          "**Aggregator without deadlines.** One slow optional dependency stalls the whole page. Every call needs a timeout and a fallback.",
          "**N+1 calls in composition.** Fetching 50 orders then calling the product service 50 times. Use batch endpoints or an IDs-in, map-out API.",
          "**Retries at every layer.** Gateway, sidecar and client all retrying multiplies load during an incident. Centralise and budget.",
          "**Sidecar blind spots.** Not setting resource limits for the sidecar; starting the app before the proxy is ready; forgetting to drain on shutdown.",
          "**ACL erosion.** Domain code slowly starts importing legacy types because it is convenient. Enforce the boundary with package rules and code review.",
          "**Never decommissioning.** The strangler facade and the legacy system both live forever. Set exit criteria per slice."
        ] }
      ]
    }
  ],
  takeaways: [
    "Strangler fig migrates incrementally: facade in front, new slice behind it, data synced by CDC, traffic shifted gradually with rollback, old code deleted. The hard part is the data.",
    "An anti-corruption layer translates between models (facade, adapter, translator) so a legacy or vendor model never shapes your domain; use it for third parties too.",
    "Gateway aggregation and API composition fan out in parallel and merge; set deadlines, mark parts required or optional, and return partial results. Big cross-service queries need a read model instead ([[cqrs]]).",
    "A BFF is a thin backend per client experience, owned by the client team; it shapes data but must not contain business rules.",
    "A sidecar puts cross-cutting plumbing (TLS, retries, telemetry) in a co-located helper process; the ambassador is its outbound-proxy flavour. Many sidecars managed centrally are a service mesh.",
    "Every pattern adds a hop or a moving part. Watch for retry multiplication, resource overhead, gateway-as-monolith and never-finished migrations.",
    "Reach for a pattern when you can name the pain it fixes; otherwise a library, a gateway or a single API is simpler."
  ],
  interviewQuestions: [
    { q: 'Walk me through migrating a legacy monolith to services without downtime.', level: 'SDE-2', hint: 'Strangler fig, then talk about data.', answer: [
      'Put a routing facade or gateway in front; initially it forwards everything unchanged and gives you metrics and a switch.',
      'Pick a slice with a clean boundary, build it as a service with its own store, sync data from the legacy database with CDC, and verify with shadow traffic and response diffing.',
      'Shift traffic by feature flag or weights (1, 10, 50, 100%) with automatic rollback on error-rate or latency regressions; move reads before writes, and make the new store the source of truth last.',
      'Delete the old code and tables, repeat for the next slice, and keep an ACL where the new service must still call the legacy system.'
    ] },
    { q: 'A mobile product page needs data from 6 services. Design the API layer.', level: 'SDE-2', hint: 'Aggregation, parallelism, failure handling, who owns it.', answer: [
      'A mobile BFF (or aggregation endpoint) takes one request and calls the six services in parallel, so latency is the slowest required call, not the sum.',
      'Mark required (product, price) versus optional (reviews, recommendations) data; deadlines per call, partial responses, cached fallbacks, circuit breakers.',
      'Trim the payload to the mobile need and cache responses at the edge where possible; the BFF is owned by the mobile team and holds no business rules.',
      'If the shape changes constantly across clients, consider a GraphQL gateway as the BFF.'
    ] },
    { q: 'What problem does a sidecar solve, and what does it cost?', level: 'SDE-2', hint: 'Cross-cutting concerns in a polyglot fleet.', answer: [
      'It moves cross-cutting features (mTLS, retries, timeouts, metrics, log shipping) out of application code into a co-located process, so every service gets them regardless of language and they upgrade independently.',
      'Costs: CPU and memory per instance across the entire fleet, an extra local hop, lifecycle coordination (ready before app, drain after), more to debug, and a blast radius if it misbehaves.',
      'With a control plane managing all sidecars you have a service mesh; for few services in one language a shared library may be a better trade.'
    ] },
    { q: 'How would you integrate a new Orders service with a 20-year-old order system whose schema is awful?', level: 'SDE-3', hint: 'Protect your model.', answer: [
      'Build an anti-corruption layer: a facade that exposes the narrow operations the new domain needs, an adapter for the legacy protocol, and a translator mapping status codes, ids and units to the new model.',
      'Keep it as a separate module or service; add validation, a circuit breaker, caching and logging of unexpected values from the legacy side.',
      'Stop domain code from importing legacy types (package rules); treat the ACL as temporary if you are strangling the legacy system, permanent if it is a third-party vendor.'
    ] }
  ],
  quiz: [
    { q: 'During a strangler migration, the new Catalog service is receiving 100% of read traffic, but the legacy system is still the system of record for writes. Catalog updates made in the legacy back office are not appearing. What is the most likely missing piece?', options: ['A data synchronisation path, for example CDC from the legacy database to the new store', 'A second API gateway in front of the facade', 'A sidecar on the legacy system', 'An anti-corruption layer for every client'], answer: 0, explain: 'Moving reads before writes means the new store must be kept up to date from the legacy source of truth. CDC (or an equivalent sync) closes the gap. Extra gateways, sidecars or ACLs do not move data.' },
    { q: 'A BFF for the mobile app starts to contain discount rules, and the web BFF has a slightly different copy. What is the right fix?', options: ['Merge the BFFs into one gateway so there is one copy of everything', 'Add a third BFF for discount rules', 'Move the discount rules into a domain (pricing) service that both BFFs call', 'Keep both copies and add tests'], answer: 2, explain: 'BFFs should aggregate and shape data, not own business rules. Rules belong in a domain service so every client sees the same behaviour. Merging BFFs recreates the one-size-fits-all bottleneck; duplicating rules guarantees drift.' },
    { q: 'An aggregator calls Catalog, Pricing and Reviews in parallel. Reviews is occasionally slow (2 s). The page should still render fast. Which design is best?', options: ['Call the three sequentially so errors are easier to trace', 'Increase the timeout to 5 s so Reviews always completes', 'Remove Reviews from the page', 'Give Reviews a short deadline and treat it as optional, returning the page without it and using a cached summary if available'], answer: 3, explain: 'Optional data should have a tight deadline and a fallback so one slow dependency does not set the page latency. Sequential calls add latencies, and longer timeouts make the tail worse.' },
    { q: 'Each pod of 400 services has an Envoy-style sidecar using 100 MB memory. What is the main cost this introduces?', options: ['Applications must be rewritten in the proxy language', 'Fleet-wide overhead: the sidecar memory and CPU multiplied by every pod, plus an extra local hop and lifecycle coordination', 'Services can no longer use TLS', 'Database queries become slower by 10x'], answer: 1, explain: 'Sidecars are language-agnostic (no rewrite) and typically add sub-millisecond latency, but resource overhead scales with pod count and startup/shutdown ordering must be managed. This is one reason ambient or proxyless designs exist.' },
    { q: 'The client library, the sidecar proxy and the API gateway each make up to 3 attempts per call. A downstream service starts failing. What happens?', options: ['Load on the dependency stays the same because retries are idempotent', 'The first layer to retry cancels the others', 'Up to 27 attempts per original request hit the failing service, worsening the outage', 'Retries only apply to GET requests so nothing happens'], answer: 2, explain: 'Retries compound multiplicatively across layers: 3 x 3 x 3 = 27. That is a retry storm. Choose one layer for retries, use backoff with jitter and a retry budget.' },
    { q: 'Your team integrates with a payment vendor whose SDK types and error codes are spreading through your domain code. What should you introduce?', options: ['An anti-corruption layer: a domain-owned PaymentGateway interface with a vendor adapter and translator', 'A BFF for the payments team', 'A strangler facade', 'A service mesh'], answer: 0, explain: 'The ACL keeps vendor concepts at the boundary and exposes only your own domain model, so a vendor change touches one adapter. A strangler facade is for incremental replacement, and a mesh handles traffic, not model translation.' }
  ],
  flashcards: [
    { front: 'Strangler fig pattern', back: 'Incrementally replace a legacy system: put a facade in front, build new slices, route traffic to them gradually (with rollback), and delete old code. Avoids the big-bang rewrite.' },
    { front: 'Anti-corruption layer', back: 'A translation boundary (facade + adapter + translator) that keeps a legacy or external model from leaking into your domain model. Permanent for vendors, temporary for strangled legacy.' },
    { front: 'Backend for frontend (BFF)', back: 'A thin backend per client experience, owned by the client team, that aggregates and shapes data from services. Contains no business rules.' },
    { front: 'Gateway aggregation', back: 'One client request fans out to several services in parallel and returns one merged response. Needs deadlines, required vs optional parts and partial results.' },
    { front: 'API composition', back: 'Answering a cross-service query by calling each owning service and joining in memory. Fine for small results; for big filtered/sorted lists use a CQRS read model.' },
    { front: 'Sidecar', back: 'A helper process co-located with the app (same pod) providing cross-cutting features: TLS, retries, telemetry, log shipping. Language-agnostic, but costs resources per instance.' },
    { front: 'Ambassador', back: 'An outbound-proxy flavour of sidecar that represents remote services to the app on localhost and handles retries, discovery, auth and TLS.' },
    { front: 'Gateway offloading', back: 'Moving cross-cutting edge concerns (TLS termination, auth, rate limiting, compression) into the gateway so services do not each implement them.' },
    { front: 'Retry storm', back: 'Retries at several layers multiply (3 x 3 x 3 = 27 attempts), amplifying an outage. Retry in one layer with backoff, jitter and a budget.' },
    { front: 'First step of a strangler migration', back: 'Introduce a transparent facade in front of the legacy system so traffic can later be re-routed per path without clients noticing.' }
  ],
  resources: [
    { title: 'Strangler Fig Application', url: 'https://martinfowler.com/bliki/StranglerFigApplication.html', type: 'article', author: 'Martin Fowler', why: 'The origin of the metaphor and why incremental replacement beats rewrites.', free: true },
    { title: 'Strangler Fig pattern (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/strangler-fig', type: 'docs', author: 'Microsoft', why: 'Steps, considerations and when not to use it.', free: true },
    { title: 'Anti-corruption Layer pattern (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/anti-corruption-layer', type: 'docs', author: 'Microsoft', why: 'Concise definition and trade-offs of the translation layer.', free: true },
    { title: 'Backends for Frontends pattern', url: 'https://samnewman.io/patterns/architectural/bff/', type: 'article', author: 'Sam Newman', why: 'The author of the pattern explains when per-client backends pay off.', free: true },
    { title: 'Sidecar pattern (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/sidecar', type: 'docs', author: 'Microsoft', why: 'What belongs in a sidecar, and the lifecycle and cost considerations.', free: true },
    { title: 'Ambassador pattern (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/ambassador', type: 'docs', author: 'Microsoft', why: 'How an outbound proxy offloads retries, TLS and monitoring.', free: true },
    { title: 'Gateway Aggregation pattern (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/gateway-aggregation', type: 'docs', author: 'Microsoft', why: 'How aggregation reduces chatty client calls and what it risks.', free: true },
    { title: 'Pattern: API Composition', url: 'https://microservices.io/patterns/data/api-composition.html', type: 'article', author: 'Chris Richardson', why: 'The cross-service query pattern with its drawbacks.', free: true }
  ]
});
