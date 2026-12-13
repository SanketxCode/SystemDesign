SDH.addTopic({
  id: 'data-management-microservices',
  track: 'architecture',
  kind: 'concept',
  title: 'Data Management in Microservices',
  subtitle: 'Each service owns its data. Then you must rebuild joins, transactions and reports without the one thing that made them easy: a shared database.',
  level: 3,
  minutes: 40,
  importance: 3,
  tags: ['database-per-service', 'saga', 'outbox', 'cqrs', 'api-composition', 'eventual-consistency', 'reporting', 'data-ownership'],
  prereqs: ['monolith-vs-microservices', 'saga-pattern', 'outbox-pattern'],
  related: ['cqrs', 'event-driven-architecture', 'change-data-capture', 'event-sourcing', 'distributed-transactions', 'idempotency-exactly-once', 'domain-driven-design', 'microservice-patterns', 'consistency-models', 'olap-data-warehouse', 'message-queues', 'sql-vs-nosql'],
  summary: 'The defining rule of microservice data management is that each service owns its data and is the only code that touches it, which removes coupling through the database. The price is that cross-service joins, transactions and reports must be rebuilt using API composition, replicated read models (CQRS views fed by events), sagas with the transactional outbox, deliberate duplication of reference data, and a separate analytics pipeline.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the database is the real API',
      blocks: [
        { t: 'p', text: "Suppose the shop is split into Orders, Customers and Inventory services ([[monolith-vs-microservices]]), but all three still talk to one shared database. Orders joins directly against the `customers` table to print a name on an invoice. Inventory updates `orders.status` when stock arrives. Reporting reads everything. It looks like microservices: separate repositories, separate deployments. But the **database schema has become the real API**, and it is an unversioned, undocumented one with no access control. When the Customers team renames `full_name` to `display_name`, Orders breaks in production. When Inventory adds a lock-heavy batch update, Orders slows down. Teams must coordinate every schema change, which is exactly the coupling microservices were supposed to remove." },
        { t: 'p', text: "The rule that fixes this is **database per service** (more precisely: *data ownership per service*). Each service has a private data store that no other service may read or write directly. Other services get data only through the owner's API or events. The owner can then change its schema, switch from PostgreSQL to DynamoDB, or shard, without anyone else noticing, as long as the contract holds." },
        { t: 'diagram', dir: 'LR', caption: 'Left: shared database, services coupled through tables. Right: each service owns a private store, and data crosses boundaries only through APIs and events.', nodes: [
          { id: 'o1', label: 'Orders', kind: 'service' },
          { id: 'c1', label: 'Customers', kind: 'service' },
          { id: 'i1', label: 'Inventory', kind: 'service' },
          { id: 'sdb', label: 'One shared DB', kind: 'db', sub: 'schema = hidden API' },
          { id: 'o2', label: 'Orders', kind: 'service' },
          { id: 'c2', label: 'Customers', kind: 'service' },
          { id: 'odb', label: 'Orders DB', kind: 'db' },
          { id: 'cdb', label: 'Customers DB', kind: 'db' }
        ], edges: [
          { from: 'o1', to: 'sdb' },
          { from: 'c1', to: 'sdb' },
          { from: 'i1', to: 'sdb' },
          { from: 'o2', to: 'odb' },
          { from: 'c2', to: 'cdb' },
          { from: 'o2', to: 'c2', label: 'API / events only', dashed: true }
        ] },
        { t: 'h', text: 'What you give up, and must rebuild' },
        { t: 'p', text: "A single database gave you four things for free. Each now needs an explicit replacement:" },
        { t: 'table', head: ['Single database gave you', 'In microservices you need', 'Section'], rows: [
          ['JOINs across any tables', 'API composition, replicated read models (CQRS), or deliberate data duplication', 'Cross-service queries'],
          ['ACID transactions across entities', 'Sagas, the transactional outbox, idempotent consumers, and tolerance of eventual consistency', 'Consistency'],
          ['One place to run reports', 'A data pipeline into a warehouse or lake (CDC, events)', 'Reporting'],
          ['Referential integrity (foreign keys)', 'Business-level checks, id references with validation, eventual cleanup, and reconciliation jobs', 'Reference data']
        ] },
        { t: 'callout', kind: 'note', title: 'Where this rule comes from', text: "Database per service is the data-side expression of **bounded contexts** ([[domain-driven-design]]): a model and its data belong together behind one boundary. Chris Richardson's microservices.io catalogues it as a pattern, and Microsoft's Azure Architecture Center and AWS prescriptive guidance say the same. It is not a rule about *servers*: two services may share a database *server* or cluster if their schemas are private and access-controlled, though a physical split is safer for blast radius." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: queries across services',
      blocks: [
        { t: 'p', text: "The first thing teams lose is the join. The query 'show my last 10 orders with product names and delivery status' touches Orders, Catalog and Shipping, each with its own store. There are three standard answers; choose by how big, how fresh and how frequent the query is." },
        { t: 'h', text: 'Option 1: API composition' },
        { t: 'p', text: "A **composer** (an API gateway, a BFF or a small query service, see [[microservice-patterns]]) calls each owning service and joins in memory. Orders returns 10 orders with product ids and shipment ids; Catalog is called once with a batch of 10 product ids; Shipping is called once with 10 shipment ids; the composer merges them. Always use batch endpoints (`GET /products?ids=1,2,3`) and parallel calls to avoid the N+1 trap of calling Catalog 10 times." },
        { t: 'list', ordered: false, items: [
          "**Good for:** small, bounded result sets, data that must be fresh, queries with simple joins.",
          "**Bad for:** large lists, joins of two large sets, sorting or filtering by fields from different services ('orders over 5000 INR where the customer lives in Pune'). In-memory joins over big data are slow and the query's availability is the product of its dependencies' availability."
        ] },
        { t: 'h', text: 'Option 2: a read model fed by events (CQRS view)' },
        { t: 'p', text: "When composition is too slow or the query needs filtering and sorting across services, **precompute the join**. A dedicated **read model** (also called a materialised view or projection) subscribes to events from all the services involved and maintains a denormalised table (or search index) shaped exactly for the query. This is the query half of [[cqrs]]: commands go to the owning services, queries go to the view." },
        { t: 'diagram', dir: 'LR', caption: 'A denormalised order-history view built from events. Writes go to the owners; the view is updated asynchronously and is eventually consistent.', nodes: [
          { id: 'ord', label: 'Orders service', kind: 'service' },
          { id: 'cat', label: 'Catalog service', kind: 'service' },
          { id: 'shp', label: 'Shipping service', kind: 'service' },
          { id: 'bus', label: 'Event bus', kind: 'stream', sub: 'Kafka / SNS+SQS' },
          { id: 'proj', label: 'Projector', kind: 'worker' },
          { id: 'view', label: 'Order-history view', kind: 'search', sub: 'denormalised, indexed' },
          { id: 'api', label: 'Query API', kind: 'gateway' }
        ], edges: [
          { from: 'ord', to: 'bus', label: 'OrderPlaced' },
          { from: 'cat', to: 'bus', label: 'ProductRenamed' },
          { from: 'shp', to: 'bus', label: 'ShipmentUpdated' },
          { from: 'bus', to: 'proj' },
          { from: 'proj', to: 'view', label: 'upsert' },
          { from: 'api', to: 'view', label: 'single-store query' }
        ] },
        { t: 'list', ordered: false, items: [
          "**Strengths:** one fast query on one store; supports filtering, sorting and pagination; reads do not hit the owning services; the owners can be down and the view still serves.",
          "**Costs:** the view is **eventually consistent** (a user may place an order and not see it for a second); you must build projectors, handle event ordering, duplicates and replays ([[idempotency-exactly-once]]), and be able to **rebuild the view** from scratch by replaying history ([[event-sourcing]], Kafka retention, or a snapshot plus the log).",
          "**Read-your-writes:** to hide the lag, return the new order from the write response and have the UI show it optimistically, or route that user's next read to the owning service for a short time ([[replication-lag-patterns]])."
        ] },
        { t: 'h', text: 'Option 3: replicate the reference data you need' },
        { t: 'p', text: "If Orders needs the customer's display name and tier every time it renders an invoice, calling Customers on every request couples their availability. Instead, Orders keeps **its own copy** of the few customer fields it needs, updated by `CustomerUpdated` events. This is **deliberate duplication of reference data**. Some rules make it safe:" },
        { t: 'list', ordered: false, items: [
          "**One owner, many copies.** Exactly one service is the source of truth for each fact. Copies are read-only caches; nobody edits them.",
          "**Copy only what you need,** not the whole entity, so the contract is small and changes are rare.",
          "**Distinguish a snapshot from a live reference.** An order line must keep the **price and product name at the time of purchase** (a historical fact, never updated). The customer's current email, in contrast, should track the owner. Know which is which.",
          "**Tolerate staleness** where the business can, and refresh on read or on event; for critical decisions (credit limit at checkout) call the owner synchronously or re-validate.",
          "**Refer by id.** Foreign keys across services become plain ids with no database constraint; orphaned references are handled by the business rules (a deleted customer's orders stay, with the data anonymised)."
        ] },
        { t: 'compare', title: 'Which cross-service read strategy?', items: [
          { name: 'API composition', pros: ['Always fresh and simple; no new infrastructure.', 'Data stays only with its owner.'], cons: ['Latency and availability bound by all calls.', 'In-memory join limits: large results, cross-service sort and filter are hard.'], useWhen: 'Detail pages, small lists, admin screens, low QPS.' },
          { name: 'CQRS read model from events', pros: ['Fast single-store queries with filter, sort and paging; resilient to owner downtime.', 'Scales reads independently.'], cons: ['Eventual consistency, projection code, replays and schema evolution.', 'More infrastructure and operational burden.'], useWhen: 'High-QPS list and search screens, cross-service filtering, dashboards, anything composition cannot do.' },
          { name: 'Replicated reference data', pros: ['No runtime dependency on the owner; local joins stay cheap.'], cons: ['Staleness and duplication; needs an event contract and backfill procedure.'], useWhen: 'Small, slow-changing data used on a hot path: names, tiers, currency, product title.' }
        ] }
      ]
    },
    {
      id: 'consistency',
      title: 'Consistency across services: sagas, outbox, idempotency',
      blocks: [
        { t: 'p', text: "Placing an order changes Orders (new order), Inventory (stock reserved) and Payments (charge). One database used to make this atomic. Now there are three databases and a network between them, so atomicity across them is gone, and [[distributed-transactions]] (2PC) are usually the wrong tool: they hold locks across the network, couple every participant's availability, and many modern stores and external payment providers do not support them. The replacement is a set of cooperating patterns." },
        { t: 'h', text: 'The patterns and what each guarantees' },
        { t: 'table', head: ['Pattern', 'Problem it solves', 'What it guarantees', 'Where'], rows: [
          ['Saga', 'A business workflow across services needs all-or-compensated semantics', 'Eventual atomicity through local transactions and compensations; no isolation', '[[saga-pattern]]'],
          ['Transactional outbox', 'A service must update its own DB **and** publish an event atomically (the dual-write problem)', 'The event is recorded in the same local transaction as the change and published later at least once', '[[outbox-pattern]], [[change-data-capture]]'],
          ['Idempotent consumer (inbox)', 'At-least-once delivery means duplicates', 'Processing the same message twice has the same effect as once', '[[idempotency-exactly-once]]'],
          ['Event-carried state transfer', 'Consumers need current data without calling back', 'Events carry the changed state so receivers can update copies', '[[event-driven-architecture]]'],
          ['Reconciliation', 'Bugs and lost messages leave services out of sync', 'Periodic comparison against the source of truth repairs drift', 'Operations']
        ] },
        { t: 'h', text: 'The dual-write problem and the outbox, concretely' },
        { t: 'p', text: "Orders must insert the order row **and** announce `OrderPlaced`. If it commits the row and then crashes before publishing, the rest of the system never learns of the order. If it publishes first and the commit fails, the system acts on an order that does not exist. The **outbox** makes both one local transaction: write the event into an `outbox` table in the same database, and let a separate relay publish rows from that table (by polling or by tailing the database log with CDC)." },
        { t: 'code', lang: 'sql', caption: 'Outbox: the business row and the event row commit atomically; a relay publishes unpublished rows (at least once), and consumers deduplicate on event id.', code: "BEGIN;\n  INSERT INTO orders (id, customer_id, status, total_minor)\n  VALUES (881, 7, 'PLACED', 199900);\n\n  INSERT INTO outbox (event_id, aggregate_id, type, payload, created_at)\n  VALUES (gen_random_uuid(), 881, 'OrderPlaced',\n          '{\"orderId\":881,\"customerId\":7,\"total\":199900}', now());\nCOMMIT;\n\n-- relay (poller or CDC tail): publish, then mark as sent\nSELECT event_id, type, payload FROM outbox\n WHERE published_at IS NULL ORDER BY created_at LIMIT 100;\n\n-- consumer side (inbox): ignore duplicates\nINSERT INTO processed_events (event_id) VALUES ($1)\n  ON CONFLICT DO NOTHING;   -- 0 rows inserted => already handled, skip" },
        { t: 'sequence', caption: 'Placing an order end to end. Local transactions plus outbox events keep every service consistent eventually; the read model catches up asynchronously.', actors: [{ id: 'c', label: 'Client' }, { id: 'o', label: 'Orders' }, { id: 'b', label: 'Event bus' }, { id: 'i', label: 'Inventory' }, { id: 'v', label: 'Order view' }], steps: [
          { from: 'c', to: 'o', text: 'POST /orders' },
          { from: 'o', to: 'o', text: 'one local transaction: order PENDING + outbox row', note: 'atomic; no dual write' },
          { from: 'o', to: 'c', text: '202 Accepted (order id, PENDING)', dashed: true },
          { from: 'o', to: 'b', text: 'relay publishes OrderPlaced', note: 'at least once' },
          { from: 'b', to: 'i', text: 'OrderPlaced' },
          { from: 'i', to: 'i', text: 'reserve stock + outbox StockReserved', note: 'dedup on event id' },
          { from: 'i', to: 'b', text: 'StockReserved' },
          { from: 'b', to: 'o', text: 'StockReserved: continue saga (payment), then CONFIRMED' },
          { from: 'b', to: 'v', text: 'all order events', note: 'projection updates the query view' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'Redraw the boundary before you build the saga', text: "If two pieces of data must always change together under a strict invariant, the strongest fix is to put them in the **same service and the same database**, not to build a saga. Sagas are for workflows that truly cross business boundaries. A frequent root cause of painful sagas is a boundary drawn through an aggregate ([[domain-driven-design]])." },
        { t: 'h', text: 'Handling eventual consistency in the product' },
        { t: 'list', ordered: false, items: [
          "**Expose pending states** in the API and UI (PENDING, PROCESSING) instead of pretending operations are instantaneous; they double as semantic locks ([[saga-pattern]]).",
          "**Return 202 and a status resource** for operations that complete asynchronously, with polling or push notifications.",
          "**Make reads tolerant:** show 'updating' or last-known data and re-query; never make a business decision on a stale copy where the cost of error is high without re-validating at the owner.",
          "**Use versions and timestamps** on events and copies so late or out-of-order events do not overwrite newer state (ignore an event whose version is lower than the stored one).",
          "**Design for replay:** projections and consumers should be rebuildable by replaying from the log or a snapshot."
        ] }
      ]
    },
    {
      id: 'reporting',
      title: 'Reporting, analytics and sharing data without sharing a database',
      blocks: [
        { t: 'p', text: "Business teams want 'revenue by region by product category by week', which spans every service. The temptation is to give the analytics tool read access to all the production databases. Resist it: it recreates the shared-database coupling, adds heavy queries to the transactional stores, and breaks whenever a team changes a schema. The standard architecture is a separate analytical store fed by pipelines." },
        { t: 'diagram', dir: 'LR', caption: 'Reporting pipeline. Each service keeps its private store; changes flow out through CDC or events into a warehouse or lake owned by the data platform.', nodes: [
          { id: 's1', label: 'Orders DB', kind: 'db' },
          { id: 's2', label: 'Customers DB', kind: 'db' },
          { id: 's3', label: 'Inventory DB', kind: 'db' },
          { id: 'cdc', label: 'CDC / event stream', kind: 'stream' },
          { id: 'lake', label: 'Data lake', kind: 'storage', sub: 'raw, immutable' },
          { id: 'wh', label: 'Warehouse', kind: 'db', sub: 'modelled, columnar' },
          { id: 'bi', label: 'BI and reports', kind: 'client' }
        ], edges: [
          { from: 's1', to: 'cdc' },
          { from: 's2', to: 'cdc' },
          { from: 's3', to: 'cdc' },
          { from: 'cdc', to: 'lake' },
          { from: 'lake', to: 'wh', label: 'transform' },
          { from: 'wh', to: 'bi' }
        ] },
        { t: 'list', ordered: false, items: [
          "**CDC (change data capture)** tails each service's database log and streams row changes out without touching service code or adding load to queries ([[change-data-capture]]). Tools such as Debezium on Kafka are common.",
          "**Domain events as data products:** services publish well-defined events (`OrderPlaced`) that analytics consumes. These are more stable than raw table changes, which expose internal schemas. Many organisations use both: CDC for completeness, events for meaning.",
          "**Warehouse or lake** ([[olap-data-warehouse]], [[batch-processing]]): columnar storage for heavy scans, joins across domains, and history. This is where 'a join across everything' belongs.",
          "**Contracts and ownership:** treat the data a service emits for analytics as a public interface with a schema, versioning and an owner. 'Data mesh' is the organisational version of this idea: domain teams own and publish their data as products.",
          "**Operational reports** (the live screen the support agent uses) are a different need from analytics and are better served by CQRS read models than by the warehouse, since they need seconds of freshness."
        ] },
        { t: 'h', text: 'Choosing a store per service (polyglot persistence)' },
        { t: 'p', text: "Private data stores allow each service to choose the engine that suits its access pattern ([[sql-vs-nosql]], [[db-selection-guide]]): Orders on a relational database for transactional integrity, Catalog on a document store plus a search index, Sessions and carts in a key-value store, Recommendations in a graph or vector store. The benefit is real, but the cost is operating many engines. A sensible default is one or two well-understood databases used widely, and a specialised engine only where its advantage is large." },
        { t: 'h', text: 'How strict is the isolation?' },
        { t: 'table', head: ['Level', 'What is separate', 'Strength', 'Cost'], rows: [
          ['Private tables in a shared schema', 'Table ownership by convention', 'Weak: nothing prevents a cross-read except discipline', 'Cheapest; good as a stepping stone inside a modular monolith'],
          ['Schema per service in one database', 'Database permissions per schema', 'Better: enforced by grants; a shared server and a shared fate', 'Shared resource contention and a shared failure domain'],
          ['Database (instance) per service', 'Separate engine, resources, credentials', 'Strong: independent scaling, tuning and blast radius', 'More instances to operate and pay for'],
          ['Different engine per service', 'Technology as well as instance', 'Maximum fit per workload', 'Operational and skill breadth']
        ] },
        { t: 'callout', kind: 'tip', title: 'A migration path from a monolith', text: "Do not start by splitting the database. First enforce module ownership of tables inside the monolith; remove cross-module joins by replacing them with calls to the module's interface; then give each module its own schema; finally move a module to its own service and database with CDC to keep the old tables fed during the transition ([[microservice-patterns]])." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and when to bend the rule',
      blocks: [
        { t: 'table', head: ['Benefit of database per service', 'Cost'], rows: [
          ['Teams change schemas and engines freely', 'No joins, no cross-service foreign keys, and no ACID across services'],
          ['Independent scaling and failure isolation', 'More databases to provision, back up, secure and monitor'],
          ['Services hide internals behind clear contracts', 'Duplicated data and the need to keep copies in sync'],
          ['Right engine for each workload', 'Skills spread across engines; polyglot sprawl'],
          ['Natural fit with bounded contexts', 'Reports and cross-domain queries require pipelines and read models']
        ] },
        { t: 'h', text: 'When bending the rule is right' },
        { t: 'list', ordered: false, items: [
          "**Two services that always change together and need a strong invariant** probably belong in one service: merge them rather than building a saga.",
          "**Early stage or small team:** a shared database server with private schemas per module in a modular monolith gives most of the discipline at a fraction of the operational cost ([[monolith-vs-microservices]]).",
          "**Read-only reference data** such as country codes or currency tables can be shared as a library, a config artifact or a small service; it hardly justifies a service with a database.",
          "**Legacy transitions:** you may temporarily share a database during a strangler migration, with a plan and a date to remove it.",
          "**Cost and ops limits:** a hundred separate database instances may be impractical; consolidate onto a few clusters with schema-level isolation, as long as no cross-schema access is allowed."
        ] },
        { t: 'h', text: 'Failure modes to design for' },
        { t: 'list', ordered: false, items: [
          "**Silent drift:** a missed event leaves a copy or view permanently wrong. Add reconciliation jobs and the ability to rebuild.",
          "**Out-of-order or duplicate events** corrupting projections. Carry versions, dedupe by event id, make updates idempotent.",
          "**Schema evolution of events:** adding or renaming a field must not break consumers. Use a schema registry and compatibility rules (additive changes, tolerant readers) ([[grpc-protobuf]]).",
          "**Outbox relay lag or stall:** unpublished rows pile up and downstream data goes stale; alert on the age of the oldest unpublished row.",
          "**Distributed data deletion** (privacy requests): the user's data lives in many services, caches, views and the warehouse. Maintain a data map and propagate a `UserDeleted` event, with verification.",
          "**Consistency expectations in the product:** users confused by data that is 'not there yet'. Make states visible."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world use',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Amazon** is widely reported to have mandated that teams expose data and functionality only through service interfaces, with no direct database access between teams; this is the origin story most often told for the data ownership rule. Its own services are famous for using purpose-built databases per workload, a view reflected in Werner Vogels's writing on 'use the right tool'.",
          "**Netflix** runs a large number of services with their own data stores, a mix of Cassandra, EVCache and relational and other stores, and publishes data changes through its internal streaming platform for downstream consumers; it has described building CDC-based pipelines to keep derived stores in sync.",
          "**Uber** created the workflow engine Cadence for long-running cross-service processes (its creators later forked it as Temporal), and such workflows are a common way to implement orchestrated sagas.",
          "**Debezium and Kafka** are the common open-source implementation of the outbox relay and CDC pipelines; the outbox pattern is catalogued by Chris Richardson and used widely in e-commerce, banking and logistics systems.",
          "**Axon, MassTransit, NServiceBus, Eventuate and Temporal** provide frameworks for sagas, outboxes and event-sourced aggregates, so teams do not hand-roll them.",
          "**Data mesh and the lakehouse:** many large organisations publish domain events and CDC feeds into a central lake or warehouse (Snowflake, BigQuery, Databricks, Redshift) as the sanctioned way to analyse across services."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "This is one of the highest-yield topics in the track because every microservice design hits it: the moment you draw two services, the interviewer asks 'how do you query across them' and 'what about a transaction'. Pre-empt it: state data ownership when you introduce services, show an event bus, mention outbox and saga on the one workflow that needs it, and identify the one or two queries that need a read model." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "Each service owns its data and nobody else reads its tables, so schemas can evolve independently. For cross-service reads I use API composition for small fresh queries, and CQRS read models fed by events for big filtered lists; small, slow-changing reference data is replicated with events. For cross-service writes I avoid two-phase commit and use sagas with idempotent steps, and each service uses a transactional outbox so the database change and the event publish are atomic. Reporting goes through CDC or events into a warehouse. The price is eventual consistency, so I expose pending states, and I build reconciliation and replay for drift." },
        { t: 'h', text: 'Follow-ups to expect' },
        { t: 'list', ordered: false, items: [
          "**'Why not one shared database?'** Hidden coupling: schema changes and load in one service break or slow another; you cannot scale, tune or version independently. It is a distributed monolith.",
          "**'How do you do a join between Orders and Customers?'** Store the customer id in Orders, compose via API for small cases, replicate needed customer fields via events, or build a read model for list queries.",
          "**'What if the service crashes after the commit but before publishing the event?'** That is the dual-write problem: use an outbox so the event is committed with the data and a relay publishes it.",
          "**'Exactly-once?'** Delivery is at-least-once; consumers dedupe on event id or are naturally idempotent.",
          "**'How do you keep a read model correct?'** Idempotent projector, versions, ability to replay from the log, reconciliation against the source.",
          "**'How do you generate reports?'** CDC or events into a warehouse; never query production databases across services.",
          "**'How do you handle a user deletion request?'** Publish an erasure event, each service deletes or anonymises its copy including views and caches, and the warehouse purges."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What distinguishes a strong answer', text: "Treating the data model as part of the boundary decision (merge services that need atomic invariants), naming the specific mechanism for each lost capability (join, transaction, report), and describing how drift is detected and repaired. Weak answers say 'use events' without addressing duplicates, ordering or atomic publishing." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**The shared database in disguise:** a 'reporting' user or another team's service with read access to your tables. Close the back door; offer an API, an event or a replica with a contract.",
          "**Dual writes:** updating the database and publishing to a broker as two independent steps. Use the outbox.",
          "**Distributed transactions by habit:** reaching for 2PC across services. Prefer a saga, or redraw the boundary.",
          "**Chatty composition and N+1 calls:** composing lists by calling the owner once per item. Provide batch endpoints and read models.",
          "**Events that leak internals:** publishing raw table changes as the public contract. Publish designed domain events and version them.",
          "**Copies with no owner:** replicated fields that someone edits locally. Keep copies read-only and sourced from the owner.",
          "**Ignoring ordering and duplicates:** projectors that assume exactly-once, in-order delivery. Version and dedupe.",
          "**No rebuild path:** a read model or a copy that cannot be rebuilt turns every bug into a permanent data fix.",
          "**Orphaned ids and no reconciliation:** cross-service references drift; schedule consistency checks and repair jobs.",
          "**Expecting immediacy:** UI and API that assume a write is visible everywhere instantly. Show states and use read-your-writes techniques.",
          "**Too many database engines:** polyglot persistence adopted for fashion rather than need; every engine is an on-call burden."
        ] }
      ]
    }
  ],
  takeaways: [
    "Database per service means data ownership per service: only the owner touches its store; everyone else uses its API or events. A shared database is a hidden, unversioned API and creates a distributed monolith.",
    "Cross-service queries: API composition (small, fresh), CQRS read models fed by events (big filtered lists), and replicated read-only reference data (small, slow-changing, hot path).",
    "Replace distributed ACID with sagas for workflows, the transactional outbox for atomic change-plus-publish, and idempotent consumers for at-least-once delivery.",
    "Keep snapshots (price at purchase) distinct from live references, and make copies read-only with a single source of truth.",
    "If two things need a strict invariant together, put them in one service; redraw the boundary rather than building a saga.",
    "Reporting goes through CDC or events into a warehouse or lake, never through cross-service queries on production databases.",
    "Eventual consistency is a product concern: expose pending states, return 202 with a status resource, use versions to ignore stale events, and build reconciliation and replay.",
    "Isolation comes in degrees (shared schema, schema per service, instance per service); choose by blast radius needs and operational capacity, and keep polyglot persistence deliberate."
  ],
  interviewQuestions: [
    { q: 'Your Orders service needs customer names and product titles for an order-history screen with filters and pagination. The data lives in Customers and Catalog. Design it.', level: 'SDE-3', hint: 'Composition vs read model; snapshot vs reference.', answer: [
      'Orders stores customerId and, per order line, a snapshot of product title and price at purchase (a historical fact).',
      'For a simple detail page, compose via batch API calls in parallel with timeouts and optional fields.',
      'For the filtered, sorted list, build a CQRS read model: a projector consumes OrderPlaced, CustomerUpdated, ProductRenamed events and maintains a denormalised table or search index; query API reads only that store.',
      'Handle eventual consistency (return the new order on write, show pending), idempotent projector with versions, and the ability to rebuild from the log.'
    ] },
    { q: 'How do you atomically update your database and publish an event, and what are the failure modes of that mechanism?', level: 'SDE-3', hint: 'Outbox, relay, duplicates, ordering.', answer: [
      'Write the event to an outbox table in the same local transaction as the business change; a relay (poller or CDC from the log) publishes it and marks it sent.',
      'Delivery is at least once, so consumers dedupe by event id (inbox table) or are idempotent.',
      'Ordering is per aggregate if the relay preserves insertion order and the broker partitions by aggregate id.',
      'Failure modes: relay lag or stall (alert on oldest unpublished age), outbox table growth (purge or partition), poison events, schema evolution of payloads.'
    ] },
    { q: 'A teammate proposes giving the analytics team read access to every service database. What do you say, and what do you build?', level: 'SDE-2', hint: 'Coupling, load, schema drift; CDC to a warehouse.', answer: [
      'It recreates shared-database coupling: schema changes break reports, heavy queries hit transactional stores, and internal tables become an accidental public API.',
      'Build a pipeline: CDC (for example Debezium) or published domain events into a lake and warehouse with a documented schema and owner per feed.',
      'Operational freshness needs go to CQRS read models instead of the warehouse.',
      'Treat the emitted data as a contract with versioning; handle privacy deletion by propagating erasure events.'
    ] },
    { q: 'Inventory and Orders need to agree on stock at checkout, and you keep running into inconsistencies and compensations. What do you consider?', level: 'SDE-3', hint: 'Boundary may be wrong.', answer: [
      'Check whether the invariant (never oversell) requires immediate consistency; if so, the data may belong in one service and one transaction (or one aggregate), not two.',
      'If separate services are right, use reservation with expiry as a semantic lock: reserve stock, then pay, then confirm, with compensations (release) and idempotent steps.',
      'Define the pending state visible to users and consider optimistic overselling with backorder policy if the business allows.',
      'Reconcile periodically between the order ledger and inventory counts.'
    ] }
  ],
  quiz: [
    { q: 'Two services read and write the same `customers` table directly in a shared database. The Customers team wants to rename a column. What is the core problem this reveals?', options: ['Column renames are always forbidden', 'The database is acting as an unversioned API shared by both teams, so the change requires coordination and can break the other service', 'The table needs more indexes', 'The services should be written in the same language'], answer: 1, explain: 'A shared schema couples services at the data layer: any schema change is a breaking API change for every reader. Data ownership with API or event contracts lets the owner evolve its schema independently.' },
    { q: 'An order-history screen must filter orders by customer city, sort by total and paginate. City is in Customers, total is in Orders. Which approach scales best?', options: ['A CQRS read model denormalising both fields, updated from events', 'Fetch all orders then call Customers for each in a loop', 'A distributed join using 2PC', 'Give Orders read access to the Customers database'], answer: 0, explain: 'Filtering and sorting across services is the case composition handles badly (large in-memory joins). A denormalised read model fed by events supports indexed filtering, sorting and pagination in one store. Per-item calls are the N+1 anti-pattern; cross-DB access breaks ownership.' },
    { q: 'A service commits an order to its database and then publishes OrderPlaced to Kafka. The process crashes between the two steps. What is the right fix?', options: ['Publish first, then commit', 'Retry the whole request at the client', 'Wrap the database and Kafka in a distributed transaction', 'Use a transactional outbox: write the event in the same database transaction and publish it from a relay'], answer: 3, explain: 'This is the dual-write problem. The outbox turns two writes into one local atomic write, and the relay publishes at least once. Publish-first risks announcing events for orders that failed to commit; a distributed transaction couples availability and is often unsupported.' },
    { q: 'An order line stores the product title and unit price at the time of purchase and never updates them when Catalog changes the title later. Is this a mistake?', options: ['Yes, copies must always be refreshed from the owner', 'No, it is a deliberate snapshot of a historical fact; live references and snapshots should be distinguished', 'Yes, it violates database per service', 'No, but only if both services share a database'], answer: 1, explain: 'An order records what the customer bought at that moment. Updating it when the catalog changes would falsify history. Other fields, such as a customer\'s current email, may be live read-only copies refreshed by events.' },
    { q: 'Consumers of OrderPlaced sometimes process the same event twice after a broker redelivery, creating duplicate shipments. What should change?', options: ['Switch brokers to one claiming exactly-once delivery and rely on it', 'Make the consumer idempotent: record processed event ids in the same transaction as its effect and skip duplicates', 'Lower the retry count to zero', 'Run a single consumer instance with no failover'], answer: 1, explain: 'End-to-end exactly-once is achieved with at-least-once delivery plus idempotent processing. A processed-events (inbox) table updated in the same local transaction turns duplicates into no-ops. Zero retries risks message loss; a single instance reduces availability and still can redeliver.' },
    { q: 'The business asks for revenue by region by product category across all services. What is the recommended architecture?', options: ['A nightly job that queries all production databases from the BI tool', 'Replicate every table into every service', 'Stream changes or domain events from each service into a warehouse or lake and build the report there', 'Add a view that unions all service tables in the largest database'], answer: 2, explain: 'Analytical joins across domains belong in a store built for them, fed by CDC or events with documented contracts. Querying production databases couples the BI layer to internal schemas and adds load to transactional systems.' }
  ],
  flashcards: [
    { front: 'Database per service', back: 'Each service owns a private data store accessed only through its API or events. Prevents hidden coupling via the schema; costs joins and cross-service ACID.' },
    { front: 'Why not a shared database?', back: 'The schema becomes an unversioned shared API: changes break other teams, load interferes, and nothing can be scaled or evolved independently (distributed monolith).' },
    { front: 'API composition', back: 'A composer calls the owning services (in parallel, with batch endpoints) and joins results in memory. Simple and fresh; poor for large, sorted or filtered cross-service queries.' },
    { front: 'CQRS read model', back: 'A denormalised query store built by projecting events from several services. Fast filtered queries on one store; eventually consistent and must be rebuildable.' },
    { front: 'Transactional outbox', back: 'Write the event to an outbox table in the same local transaction as the data change; a relay publishes it at least once. Solves the dual-write problem.' },
    { front: 'Idempotent consumer / inbox', back: 'Store processed event ids in the same transaction as the effect so at-least-once duplicates have no additional effect.' },
    { front: 'Snapshot vs live reference', back: 'A snapshot (price at purchase) is a historical fact and never updated; a live reference (customer email) is a read-only copy kept current by events from the single owner.' },
    { front: 'Event-carried state transfer', back: 'Events include the changed data so consumers update local copies without calling back the owner, reducing runtime coupling.' },
    { front: 'How to do cross-service reporting', back: 'CDC or domain events into a warehouse or lake owned by the data platform. Never join across production databases.' },
    { front: 'Rule of thumb on invariants', back: 'If two entities must change atomically under a strict rule, they belong in the same service and database; redraw the boundary instead of building a saga.' }
  ],
  resources: [
    { title: 'Pattern: Database per service', url: 'https://microservices.io/patterns/data/database-per-service.html', type: 'article', author: 'Chris Richardson', why: 'The canonical statement of the rule, its options and consequences.', free: true },
    { title: 'Pattern: API Composition', url: 'https://microservices.io/patterns/data/api-composition.html', type: 'article', author: 'Chris Richardson', why: 'How to implement cross-service queries with composition and where it breaks down.', free: true },
    { title: 'Pattern: Transactional outbox', url: 'https://microservices.io/patterns/data/transactional-outbox.html', type: 'article', author: 'Chris Richardson', why: 'The standard fix for the dual-write problem, with polling and log-tailing variants.', free: true },
    { title: 'Pattern: CQRS', url: 'https://microservices.io/patterns/data/cqrs.html', type: 'article', author: 'Chris Richardson', why: 'Read models for queries that span services and their consistency implications.', free: true },
    { title: 'Data considerations for microservices (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/microservices/design/data-considerations', type: 'docs', author: 'Microsoft', why: 'Practical guidance on data ownership, eventual consistency and integration.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net', type: 'book', author: 'Martin Kleppmann', why: 'Chapters on derived data, event logs and change data capture explain the foundations.', free: false }
  ]
});
