SDH.addTopic({
  id: 'cqrs',
  track: 'messaging',
  kind: 'concept',
  title: 'CQRS',
  subtitle: 'Let the model that changes data and the model that reads data be different things, and pay the consistency bill honestly.',
  level: 3,
  minutes: 30,
  importance: 2,
  tags: ['cqrs', 'read-model', 'projection', 'eventual-consistency', 'denormalization', 'event-driven'],
  prereqs: ['event-driven-architecture', 'consistency-models'],
  related: ['event-sourcing', 'outbox-pattern', 'change-data-capture', 'replication-lag-patterns', 'message-queues', 'search-engines', 'saga-pattern'],
  summary: 'CQRS (Command Query Responsibility Segregation) splits a system into a write side that validates commands and a read side that serves queries from models shaped for the screens that use them. The read side is updated from the write side asynchronously, so you trade simplicity and immediate consistency for independent scaling and fast, denormalized reads. It is a heavy tool that most systems do not need.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: one model, two jobs',
      blocks: [
        { t: 'p', text: "Take an e-commerce order. To **write** it correctly you need strict rules: the customer must exist, stock must be available, the total must equal the sum of the lines, a cancelled order cannot be shipped. The natural shape for that is a normalized relational model with foreign keys, constraints and small transactions. To **read** it, the order history screen wants something completely different: the order, its items with product names and thumbnails, the shipping status, the customer's display name, all in one flat JSON document, sorted by date, filtered by status, maybe searchable by product name." },
        { t: 'p', text: "With one model serving both jobs, every compromise hurts someone. The order-history query joins six tables and gets slow as data grows. Someone adds a denormalized column to make it fast, and now the write path must keep it in sync. Someone adds an index for a report, and writes slow down. The domain objects that enforce business rules grow getters and setters that exist only for the UI. The model is pulled in two directions, and the read side usually wins the arguments because its pain is visible on a dashboard." },
        { t: 'p', text: "Most apps read far more than they write. A typical product page might see a hundred reads per write, and in social feeds the ratio is far higher. The two sides have different scaling needs, different consistency needs, and different data shapes. **CQRS** says: stop forcing them to share." },
        { t: 'callout', kind: 'analogy', title: 'A restaurant', text: "Taking an order is done by a waiter who checks the kitchen can actually make it and writes a ticket: a careful, rule-heavy act. The menu board in the lobby is a different artifact built for reading at a glance. When the kitchen runs out of salmon, the board gets updated a few minutes later. A customer can occasionally order salmon off a stale board and be told no. The system is built so that this is cheap to handle, and the board is far faster to read than interrogating the kitchen every time." },
        { t: 'h', text: 'Where the name comes from' },
        { t: 'p', text: "CQRS extends Bertrand Meyer's **CQS** (Command Query Separation) principle: a method should either change state (a command) or return data (a query), never both. Greg Young generalized this from methods to whole models and services, and Martin Fowler's short article on the pattern is the standard introduction. Fowler's own summary is blunt: for most systems CQRS adds risky complexity. Keep that in mind through the rest of this page." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: commands, queries, and a sync path',
      blocks: [
        { t: 'p', text: "A CQRS system has two sides joined by a synchronization path." },
        { t: 'list', ordered: false, items: [
          "**Command side (write model).** Receives commands: intentions such as `PlaceOrder`, `CancelOrder`, `ChangeAddress`. A command is named for what the user wants (imperative, task-based), not for a CRUD operation like `UpdateOrder`. The handler loads the aggregate, validates business rules, and persists the change. It may reject the command. It returns success or failure, not query data.",
          "**Query side (read model).** Answers queries such as `GetOrderHistory(customer 7)`. It has no business rules and no side effects. It reads from one or more **read models** (also called views or projections): precomputed structures shaped exactly like the responses. A read model can live in a relational table, Elasticsearch, Redis, a document store, or a materialized view.",
          "**Sync path.** Something converts changes on the write side into updates on the read side, typically asynchronously. Common choices: the write side publishes domain events through an [[outbox-pattern]] to a broker such as Kafka, or a [[change-data-capture]] connector tails the write database's log and feeds a projector."
        ] },
        { t: 'diagram', dir: 'LR', caption: 'CQRS with an async sync path. The write store is the source of truth; read stores are derived and rebuildable.',
          nodes: [
            { id: 'ui', label: 'Client / UI', kind: 'client' },
            { id: 'cmd', label: 'Command handler', kind: 'service', sub: 'validates rules' },
            { id: 'wdb', label: 'Write store', kind: 'db', sub: 'normalized, source of truth' },
            { id: 'bus', label: 'Event stream', kind: 'stream', sub: 'Kafka / CDC' },
            { id: 'proj', label: 'Projector', kind: 'worker', sub: 'builds read models' },
            { id: 'rdb', label: 'Read store', kind: 'db', sub: 'denormalized view' },
            { id: 'es', label: 'Search index', kind: 'search' },
            { id: 'qry', label: 'Query service', kind: 'service' }
          ],
          edges: [
            { from: 'ui', to: 'cmd', label: 'commands' },
            { from: 'cmd', to: 'wdb', label: 'ACID tx' },
            { from: 'wdb', to: 'bus', label: 'events / change log' },
            { from: 'bus', to: 'proj' },
            { from: 'proj', to: 'rdb', label: 'upsert' },
            { from: 'proj', to: 'es', label: 'index' },
            { from: 'ui', to: 'qry', label: 'queries' },
            { from: 'qry', to: 'rdb' },
            { from: 'qry', to: 'es' }
          ] },
        { t: 'h', text: 'Worked example: order history' },
        { t: 'p', text: "Write store, normalized: `orders(id, customer_id, status, placed_at)`, `order_items(order_id, sku, qty, price)`, `customers(id, name)`, `products(sku, title, image_url)`. Customer 7 places order 881 with two items. The command handler runs one local transaction inserting into `orders` and `order_items`, and in the same transaction writes an `OrderPlaced` row to an outbox table." },
        { t: 'p', text: "The projector consumes `OrderPlaced`, looks up the customer name and product titles (from its own local copies, populated by their own events), and upserts one document into the read store keyed by `customer_id`:" },
        { t: 'code', lang: 'json', caption: 'The read model is exactly the response body. The query is one key lookup, no joins.', code: "{\n  \"customerId\": 7,\n  \"orders\": [\n    {\n      \"orderId\": 881,\n      \"status\": \"PLACED\",\n      \"placedAt\": \"2026-12-13T09:41:07Z\",\n      \"items\": [\n        { \"sku\": \"SKU-9\", \"title\": \"Steel bottle\", \"qty\": 2 },\n        { \"sku\": \"SKU-3\", \"title\": \"Cork mat\", \"qty\": 1 }\n      ]\n    }\n  ]\n}" },
        { t: 'p', text: "Later `OrderShipped` arrives; the projector finds order 881 inside the document and flips its status. The query side never touches the write database. If the read store dies, nobody loses data: you rebuild it by replaying events or by re-reading the write store, which is why read models are described as **disposable** and the write store as **authoritative**." },
        { t: 'h', text: 'A projector that is safe to retry' },
        { t: 'p', text: "Event delivery is at-least-once ([[delivery-semantics]]), so the projector must tolerate duplicates and reordering within reason. The usual trick is to store the last applied version per entity next to the read model and ignore anything older:" },
        { t: 'code', lang: 'js', caption: 'Idempotent projection: apply an event only if it is newer than what the view already reflects.', code: "async function onOrderEvent(ev, db) {\n  // ev = { orderId, customerId, version, type, data }\n  const view = (await db.get('order_view', ev.orderId)) || { version: 0 };\n  if (ev.version <= view.version) return;          // duplicate or stale: skip\n  if (ev.version !== view.version + 1) {            // versions start at 1\n    throw new Error('gap: retry later');             // out of order: let the broker redeliver\n  }\n  const next = apply(view, ev);                    // pure function: (view, event) -> view\n  next.version = ev.version;\n  await db.put('order_view', ev.orderId, next);    // single atomic write of state + version\n}" },
        { t: 'p', text: "The `apply` function being pure is what makes replay safe. Rebuilding a read model is just running every historical event through it from the beginning." }
      ]
    },
    {
      id: 'consistency',
      title: 'Eventual consistency and what it does to the UI',
      blocks: [
        { t: 'p', text: "Once the read side is updated asynchronously, there is a window, usually milliseconds to seconds but unbounded when something is broken, in which the write side has a fact the read side does not. This is **eventual consistency** between models, and the cost shows up in the user interface first." },
        { t: 'sequence', caption: 'The classic bug report: "I placed the order and it is not in my history."',
          actors: [ { id: 'u', label: 'User' }, { id: 'api', label: 'Command API' }, { id: 'w', label: 'Write store' }, { id: 'p', label: 'Projector' }, { id: 'r', label: 'Read store' } ],
          steps: [
            { from: 'u', to: 'api', text: 'POST /orders (PlaceOrder)' },
            { from: 'api', to: 'w', text: 'commit order 881 + outbox row' },
            { from: 'api', to: 'u', text: '201 Created, id 881', note: 'user is redirected to Order History immediately' },
            { from: 'u', to: 'r', text: 'GET /orders?customer=7', note: 'read store has not seen the event yet' },
            { from: 'r', to: 'u', text: 'list WITHOUT order 881', dashed: true },
            { from: 'w', to: 'p', text: 'OrderPlaced event (~200 ms later)' },
            { from: 'p', to: 'r', text: 'upsert view for customer 7' }
          ] },
        { t: 'p', text: "There is no way to eliminate this window without merging the models again, so the design question becomes how to hide or tolerate it. The usual options, from cheapest to most involved:" },
        { t: 'list', ordered: false, items: [
          "**Return the result of the command.** The `201` carries the new order; the UI renders it from that response and does not re-query. Many CQRS screens never read their own writes at all.",
          "**Optimistic UI.** The client adds the order to its local list immediately and reconciles when the read model catches up.",
          "**Read-your-writes with a version token.** The command returns the new aggregate version (or a log offset). The client passes it with the next query; the query service waits briefly until the read model has reached that version, or falls back to the write store. This is the same idea as sticky reads in [[replication-lag-patterns]].",
          "**Route specific reads to the write store.** The 'confirmation page right after checkout' reads from the source of truth; the browsable history reads from the view.",
          "**Say it in the product.** 'Your order is being processed' with a spinner is honest, and users accept it far more readily than a silently missing row."
        ] },
        { t: 'callout', kind: 'warn', title: 'Validate against the write side, never the read side', text: "A command handler must make decisions from the write model. If `PlaceOrder` checks stock by calling the query service, a stale view lets two buyers take the last unit. Read models are for displaying, not for deciding." },
        { t: 'p', text: "Monitor the gap. A useful metric is **projection lag**: the difference between the latest event offset on the write side and the offset the projector has applied, which is exactly the consumer-lag idea from [[dead-letter-backpressure]] applied to read models. Alert on it, because a stuck projector looks like a healthy system to everyone except the users staring at stale data." },
        { t: 'viz', id: 'consumer-lag-backpressure', caption: 'A projector is just a consumer. Slow it down and watch the staleness window of your read model grow.' }
      ]
    },
    {
      id: 'variants',
      title: 'Variants: how far do you take the split?',
      blocks: [
        { t: 'p', text: "CQRS is a spectrum, and most of the disagreement online comes from people describing different points on it. Pick the lightest level that solves your actual problem." },
        { t: 'table', head: ['Level', 'What is separated', 'Sync mechanism', 'Consistency', 'Typical reason'], rows: [
          ['1. Separate code paths', 'Command handlers and query handlers/DTOs in one service, one database', 'None (same tables)', 'Strong', 'Clean code; queries return flat DTOs, writes use rich domain objects'],
          ['2. Read replica or materialized view', 'Reads go to a replica or DB-maintained view', 'Database replication / view refresh', 'Replica lag, usually small', 'Offload read traffic or heavy reports'],
          ['3. Separate read store, derived from write DB', 'Different store technology for reads (search, cache, document)', 'CDC or outbox + projector', 'Eventual', 'Search, feeds, dashboards that the write schema serves poorly'],
          ['4. CQRS + event sourcing', 'Write side is an append-only event log; read side projections', 'Event store feeds projectors', 'Eventual', 'Audit, temporal queries, strong event-centric domain']
        ], caption: 'Level 1 gives you most of the code-clarity benefit for free. Levels 3 and 4 carry the operational cost.' },
        { t: 'h', text: 'CQRS without event sourcing' },
        { t: 'p', text: "This is the common and sensible form. The write side is an ordinary database (Postgres, MySQL) holding current state. Changes are published through an outbox or captured with CDC. Read models are fed from those changes. You do not need an event log as your source of truth, and you do not need to model aggregates as streams of events. If you only remember one thing about CQRS and event sourcing, remember that **they are independent patterns that happen to combine well**." },
        { t: 'h', text: 'CQRS with event sourcing' },
        { t: 'p', text: "Here the write side stores events, not current state ([[event-sourcing]]). That makes the sync path natural, because the events already exist and are the unit of change, and it makes rebuilding any read model a replay. The price is that you adopt the whole event-sourcing burden: schema evolution of events, snapshots, harder deletion, and a steep learning curve. Choose this only when the audit trail or temporal behavior is a real requirement, not because the two patterns are often taught together." },
        { t: 'compare', title: 'CQRS without ES vs with ES', items: [
          { name: 'CQRS, state-based write side', pros: ['Familiar storage, tooling and ops', 'Rebuild read models from a table scan or CDC snapshot', 'Easy to adopt incrementally on one hot screen'], cons: ['No built-in history unless you add audit tables', 'Read model rebuild needs the snapshot-plus-changes dance ([[change-data-capture]])'], useWhen: 'You need independent read scaling or a different read shape, and have no strong need for history.' },
          { name: 'CQRS + event sourcing', pros: ['Perfect audit log; new read models can be built from history', 'Natural fit for event-driven integration', 'Temporal queries: state as of any past moment'], cons: ['Event versioning and upcasting forever', 'Deletion and privacy are hard', 'Much more to learn and operate'], useWhen: 'The domain is naturally a sequence of facts (ledgers, bookings, logistics) and history itself is a product feature.' }
        ] },
        { t: 'h', text: 'Read-model flavors' },
        { t: 'list', ordered: false, items: [
          "**One view per screen.** Each UI screen has its own table shaped like its response. Fast and simple, but many views to maintain.",
          "**Search model.** Orders indexed into Elasticsearch/OpenSearch for full text and facets ([[search-engines]]).",
          "**Cache-shaped model.** A Redis hash per customer, rebuilt on change, TTL-free because projections keep it fresh.",
          "**Analytical model.** Events land in a column store for aggregates, completely isolated from the OLTP path."
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and when NOT to use it',
      blocks: [
        { t: 'p', text: "CQRS is one of the most over-applied patterns in the industry. It is attractive because the diagrams look principled and the vocabulary sounds serious. The cost is real: **two models, a sync pipeline, eventual consistency, and operational surface** (projectors, lag monitoring, rebuild tooling, dead-letter handling)." },
        { t: 'table', head: ['You gain', 'You pay'], rows: [
          ['Read and write sides scale independently (50 read replicas, 3 write nodes)', 'Eventual consistency between sides; every UI flow must be reviewed for read-after-write'],
          ['Read models match the UI exactly: one lookup, no joins, predictable latency', 'More moving parts: broker or CDC, projector, rebuild tooling, lag alerts'],
          ['Write model stays small and focused on invariants', 'Duplicated data and the risk that projections drift from truth'],
          ['Different storage technology per need (relational writes, search reads)', 'Harder debugging: "why is this field wrong" means tracing event to projector to view'],
          ['New read models can be added without touching write code', 'Team needs to understand idempotency, ordering and replay']
        ] },
        { t: 'h', text: 'Do not reach for CQRS when' },
        { t: 'list', ordered: false, items: [
          "It is a CRUD app. A form that edits a record and a page that shows it do not need two models.",
          "A read replica or an index solves the problem. If the pain is slow reads, try indexes, caching ([[cache-strategies]]), a materialized view or replicas first. Each is an order of magnitude cheaper to run.",
          "You need strong consistency between the action and the view everywhere (financial balance shown right after transfer, for example). You can special-case such reads, but if that is most of the system, the split buys little.",
          "The team is small and new to async systems. Debugging stale projections at 2 a.m. is a poor first distributed-systems lesson.",
          "The whole system is the pattern. CQRS applies to a **bounded context** where the read and write needs genuinely diverge, not to an entire company's code. A system is allowed to use it for 'order search' and plain CRUD for 'user settings'."
        ] },
        { t: 'callout', kind: 'sde2', title: 'The senior move', text: "Propose the lightest version first: 'writes go to Postgres; for the feed and search screens we add a derived read store fed by CDC.' Then say what you would watch to justify going further. Interviewers reward the candidate who names the cost and the cheaper alternative, not the one who draws the full diagram unprompted." },
        { t: 'h', text: 'Failure modes' },
        { t: 'list', ordered: false, items: [
          "**Projector stuck or crashed.** Reads go stale silently. Mitigate with lag alerts and a staleness indicator in the API response.",
          "**Poison event.** One malformed event blocks a partition. Needs a retry limit and a dead-letter path ([[dead-letter-backpressure]]).",
          "**Projection bug.** Fix the code, wipe the view, replay from the start. This only works if events (or a snapshot plus change log) are retained long enough.",
          "**Dual-write.** Writing to the database and the broker in two separate steps loses events on crash. Use the [[outbox-pattern]] or CDC instead.",
          "**Reorder.** Events for one entity must be applied in order. Partition by entity id so one entity's events share a partition ([[kafka-deep-dive]])."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real systems that look like CQRS',
      blocks: [
        { t: 'p', text: "Few companies write a blog post saying 'we use CQRS', but the shape is everywhere once you look for a write-optimized source of truth feeding purpose-built read stores." },
        { t: 'list', ordered: false, items: [
          "**Search over a transactional database.** A relational store takes writes and a connector (Debezium or Kafka Connect, see [[change-data-capture]]) streams changes into Elasticsearch or OpenSearch. This is level-3 CQRS, even if nobody calls it that.",
          "**Social feeds and timelines.** Posts are written once; per-user timelines are precomputed read models updated by fan-out workers ([[cs-news-feed]] style). The 'write' is tiny; the 'read model' is a large derived structure.",
          "**Database-native materialized views and read replicas.** Postgres materialized views, MySQL replicas, and DynamoDB streams feeding secondary stores are the lightweight end of the spectrum.",
          "**Axon Framework and similar libraries** (Java) offer explicit command and query buses, and often pair with event sourcing; Marten (.NET) and EventStoreDB/Kurrent provide event stores with projections. They exist because teams adopting event-sourced CQRS need plumbing for projection management.",
          "**Analytics pipelines.** OLTP writes, an event log in the middle, and a warehouse or OLAP store for reads is CQRS at the organization scale."
        ] },
        { t: 'p', text: "Treat the above as pattern recognition, not endorsements: each of these is a derived-read-store design chosen for a specific problem, and none of them requires the vocabulary." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "CQRS rarely is the question. It is a tool you reach for when a design has an obvious asymmetry: a social feed, a search over transactional data, an order system with a reporting dashboard, a ledger with a balance view. Bring it up when you can say exactly which read is painful and why a separate model fixes it." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "CQRS splits the model that handles writes from the models that serve reads. Commands go to a normalized, rule-enforcing write store. Changes flow, usually through an outbox or CDC into Kafka, to projectors that build denormalized read stores shaped for each query, like a per-user order list in Redis or an Elasticsearch index. Reads become single lookups and scale independently. The cost is eventual consistency, so I would return the created resource from the command, use a version token for read-your-writes where it matters, and monitor projection lag. I would only do this for the contexts where read and write needs diverge, since for plain CRUD it is overkill." },
        { t: 'h', text: 'Follow-ups to expect' },
        { t: 'list', ordered: false, items: [
          "**Do you need event sourcing for CQRS?** No. State-based write store plus outbox or CDC is the common form.",
          "**How do you avoid dual writes?** Outbox in the same transaction, or CDC on the database log.",
          "**User creates something and does not see it. Fix?** Return the result, optimistic UI, version token, or route that read to the write side.",
          "**How do you rebuild a read model?** Replay events from the start, or take a snapshot of the write store and then apply the change stream from the snapshot offset.",
          "**How do you keep ordering?** Partition by aggregate id; one partition per entity gives per-entity order.",
          "**Where do you NOT use it?** CRUD, small teams, systems demanding read-after-write everywhere."
        ] },
        { t: 'callout', kind: 'warn', title: 'Trap answers', text: "'CQRS means two databases' is wrong: level 1 uses one. 'CQRS requires event sourcing' is wrong. 'The read side is eventually consistent so it is fine to validate there' is a correctness bug. 'We use CQRS because it scales' with no named bottleneck sounds like cargo cult." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Adopting it for the whole system.** Apply per bounded context ([[domain-driven-design]]) where read and write needs truly differ.",
          "**CRUD-named commands.** `UpdateOrder` says nothing. `ChangeShippingAddress`, `CancelOrder` carry intent, which is where the write model gets its value.",
          "**Commands that return query data.** A command may return an id or a version; do not turn it into a back door for reading.",
          "**Business logic in projectors.** Projectors should be mechanical and replayable. If a projector decides things (rejecting events, calling external services) rebuilds produce different results.",
          "**Non-deterministic projections.** Using `now()` or random values inside `apply` makes replays diverge. Take time from the event.",
          "**No rebuild plan.** You will ship a projection bug. If rebuilding takes three days and requires manual steps, you do not have a read model, you have a liability.",
          "**Ignoring ordering across entities.** Per-entity order is cheap; global order is expensive. Design views so they only need the former, or tolerate a brief inconsistency across entities.",
          "**Skipping the version/gap check.** Applying events blindly lets a duplicate or out-of-order event corrupt the view."
        ] }
      ]
    }
  ],
  takeaways: [
    'CQRS separates the model that validates and changes state (commands) from the models that serve reads (queries), so each can be shaped and scaled for its own job.',
    'It does not require two databases or event sourcing. The lightest useful form is separate code paths over one store; the common heavy form is a write database plus CDC or outbox feeding read stores.',
    'The cost is eventual consistency between sides. Design the UI for it: return created resources from commands, use optimistic UI, version tokens, or route specific reads to the write store.',
    'Always validate commands against the write model; a stale read model must never decide anything.',
    'Projectors must be idempotent and deterministic, tracking the last applied version per entity, so replays and redeliveries are safe and read models are disposable.',
    'Monitor projection lag like consumer lag; a stuck projector fails silently.',
    'Most systems do not need CQRS. Try indexes, caches, replicas or materialized views first, and use CQRS only inside a bounded context with truly divergent read and write needs.'
  ],
  interviewQuestions: [
    { q: 'Explain CQRS and when you would use it for a social media feed or order system.', level: 'SDE-2', hint: 'Name the asymmetry, then the sync path, then the consistency cost.',
      answer: ['Writes are small, rule-enforcing and go to a normalized store; reads are many and want denormalized, precomputed shapes (a per-user timeline, an order list).', 'Sync path: outbox or CDC to Kafka, projector builds read stores keyed by what the query needs.', 'Gain: single-lookup reads, independent scaling, per-need storage tech.', 'Cost: eventual consistency, more infrastructure, lag monitoring; mitigate read-your-writes with returned results or version tokens.', 'Only apply where read/write needs diverge; plain CRUD stays plain.'] },
    { q: 'A user places an order and immediately sees an empty order list. How do you fix it without giving up CQRS?', level: 'SDE-2', hint: 'There are at least four fixes, with different costs.',
      answer: ['Return the created order in the command response and render from it.', 'Optimistic UI that inserts locally and reconciles later.', 'Version token: command returns aggregate version; query waits until read model reaches it or falls back to write store.', 'Route this single read to the write store; keep the rest on the view.', 'Explain why a blanket "just read from the write DB" defeats the pattern.'] },
    { q: 'How do you keep the read model in sync reliably, and rebuild it after a bug?', level: 'SDE-2', hint: 'Dual write is the trap.',
      answer: ['Never write DB and broker separately; use a transactional outbox or log-based CDC ([[outbox-pattern]], [[change-data-capture]]).', 'Partition by entity id for per-entity ordering; projector tracks last applied version for idempotency.', 'Rebuild: new empty view, replay events from the start (or snapshot + change stream), then switch queries over (blue/green views).', 'Projector code must be deterministic and free of side effects.'] },
    { q: 'Is CQRS the same as event sourcing? Should we use both?', level: 'SDE-3', hint: 'Independent patterns; justify ES separately.',
      answer: ['No. CQRS splits models; ES stores state as a log of events. Either works without the other.', 'ES pairs well because events feed projections and enable rebuilds.', 'ES costs: schema evolution, snapshots, GDPR deletion, learning curve.', 'Use ES only when history/audit/temporal queries are a first-class requirement.'] }
  ],
  quiz: [
    { q: 'A team has a Postgres-backed product catalog. Reads are slow because the listing page joins five tables. They propose full CQRS with Kafka, projectors and a document store. What is the most defensible first step?', options: ['Add the right indexes, caching or a materialized view, and escalate to CQRS only if that fails', 'Adopt event sourcing so projections are easy to rebuild', 'Split the Postgres table into two databases so reads and writes never share a table', 'Move all reads to the write node to guarantee consistency'], answer: 0, explain: 'CQRS carries permanent operational cost. Indexes, caches, replicas and materialized views solve most read problems with far less machinery. Event sourcing is unrelated to the slowness, and moving reads onto the write node makes the contention worse.' },
    { q: 'A command handler for `PlaceOrder` checks stock by calling the query service, which reads a projection updated by events. Two customers buy the last unit within 300 ms of each other. What happened?', options: ['The broker delivered the events out of order', 'The projection was stale, so both validations passed against old data', 'Kafka duplicated one of the commands', 'The write database lost an update because of weak isolation'], answer: 1, explain: 'Decisions must be made against the write model, which can enforce the invariant atomically. The read model lags by design, so validating against it allows both orders. Ordering and duplication are not the cause here.' },
    { q: 'Which statement about CQRS is correct?', options: ['It requires a separate database for reads and a separate one for writes', 'It requires event sourcing on the write side', 'It can be as light as separate command and query code paths over one database', 'It guarantees strong consistency between the two models'], answer: 2, explain: 'The pattern is about separating models and responsibilities. One database with distinct command handlers and query DTOs is already CQRS. Separate stores and event sourcing are optional escalations, and asynchronous sync makes consistency eventual.' },
    { q: 'A projector processes `OrderShipped` for order 881 twice because the broker redelivered after a timeout. The view shows the shipped timestamp overwritten with a later value. What design would have prevented this?', options: ['Disabling retries in the consumer', 'Using a larger consumer batch size', 'Making the broker exactly-once and removing all projector checks', 'Storing the last applied event version per entity and skipping events with a version less than or equal to it'], answer: 3, explain: 'Delivery is at-least-once, so the projector must be idempotent. A per-entity version check makes duplicates harmless. Disabling retries loses events, and relying only on broker guarantees leaves the side-effect on the view store unprotected.' },
    { q: 'After a projection bug is fixed, what is the safest way to repair the read model?', options: ['Build a new view by replaying events (or snapshot plus change stream) with the fixed code, then switch queries to it', 'Patch the corrupted rows by hand in the read store', 'Restart the projector so it reprocesses only the latest event', 'Copy the write database tables directly into the read store'], answer: 0, explain: 'Read models are derived and disposable. Replaying with fixed, deterministic code produces a correct view and the switch can be atomic. Hand patches cannot be verified, and restarting from the latest event repairs nothing historic.' },
    { q: 'Users of a banking app must see their balance immediately after a transfer, on every screen. Which conclusion is most reasonable?', options: ['Use CQRS everywhere and tolerate stale balances', 'CQRS read models are a poor fit for the balance read; serve it from the write store or strongly consistent path and use views only where staleness is acceptable', 'Switch to event sourcing, which makes reads strongly consistent', 'Cache the balance for 5 minutes to reduce load'], answer: 1, explain: 'The requirement is read-after-write on a critical value, which an asynchronous read model cannot promise. Keep that read on the authoritative store and use CQRS only for the parts that tolerate lag. Event sourcing does not change this; caching makes it worse.' }
  ],
  flashcards: [
    { front: 'CQRS', back: 'Command Query Responsibility Segregation: use separate models for changing state (commands) and for reading it (queries), each optimized for its job.' },
    { front: 'Command vs query', back: 'A command expresses intent and may change state or be rejected (PlaceOrder). A query returns data and has no side effects.' },
    { front: 'Read model (projection)', back: 'A precomputed, denormalized view built from write-side changes and shaped like a query response. Disposable and rebuildable.' },
    { front: 'Does CQRS need event sourcing?', back: 'No. They are independent. A normal database plus outbox or CDC can feed read models. Event sourcing just makes the feed and rebuilds natural.' },
    { front: 'How is the read side kept in sync?', back: 'Asynchronously: events from an outbox or CDC stream go through Kafka (or similar) to projectors that upsert read stores.' },
    { front: 'Read-your-writes in CQRS', back: 'Return the created resource from the command, use optimistic UI, pass a version token the query waits on, or route that one read to the write store.' },
    { front: 'Why validate commands on the write side?', back: 'Read models lag and can be stale; only the write model can enforce invariants atomically.' },
    { front: 'Projection lag', back: 'Gap between the latest write-side offset and what the projector has applied. Monitor and alert on it.' },
    { front: 'Idempotent projector', back: 'Tracks the last applied version per entity and ignores older or duplicate events, so at-least-once delivery is safe.' },
    { front: 'When not to use CQRS', back: 'CRUD apps, small teams, strong read-after-write everywhere, or when indexes, caches, replicas or materialized views already solve the problem.' }
  ],
  resources: [
    { title: 'CQRS', url: 'https://martinfowler.com/bliki/CQRS.html', type: 'article', author: 'Martin Fowler', why: 'Short, sober introduction including the warning that most systems should not use it.', free: true },
    { title: 'CQRS pattern (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/cqrs', type: 'docs', author: 'Microsoft', why: 'Practical view of the variants, consistency issues, and when the pattern fits or not.', free: true },
    { title: 'Pattern: Command Query Responsibility Segregation', url: 'https://microservices.io/patterns/data/cqrs.html', type: 'article', author: 'Chris Richardson', why: 'CQRS in the context of microservice queries that span services.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net/', type: 'book', author: 'Martin Kleppmann', why: 'Chapter 11 frames derived data and read models as the natural output of an event log.', free: false }
  ],
  viz: ['consumer-lag-backpressure']
});
