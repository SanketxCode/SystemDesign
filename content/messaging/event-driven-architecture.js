SDH.addTopic({
  id: 'event-driven-architecture',
  track: 'messaging',
  kind: 'concept',
  title: 'Event-Driven Architecture',
  subtitle: 'Services announce what happened and others react, trading explicit control flow for loose coupling and a harder debugging story.',
  level: 2,
  minutes: 38,
  importance: 2,
  tags: ['events', 'choreography', 'orchestration', 'schema-registry', 'event-notification', 'eventual-consistency', 'microservices'],
  prereqs: ['message-queues', 'pub-sub'],
  related: ['kafka-deep-dive', 'delivery-semantics', 'outbox-pattern', 'saga-pattern', 'cqrs', 'event-sourcing', 'change-data-capture', 'monolith-vs-microservices', 'domain-driven-design', 'observability', 'idempotency-exactly-once'],
  summary: 'In an event-driven architecture services communicate by publishing events (facts about what happened) that other services consume asynchronously, instead of calling each other directly. It decouples teams and absorbs failures, but replaces a visible call stack with implicit flows, eventual consistency, schema-compatibility obligations and a real debugging cost. The key design choices are event content (notification versus carrying state), choreography versus orchestration, and how events evolve.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: shouting a fact instead of making a call',
      blocks: [
        { t: 'p', text: "A customer places an order. In a call-driven design the Order service calls Payment, then Inventory, then Shipping, then Email, then Analytics. Each call is synchronous, so the customer waits for the sum of all of them, and the order fails if the email provider is down. The Order service also contains the knowledge of who cares: five service clients, five timeouts, five error policies. When the loyalty team wants a sixth reaction, someone edits and redeploys the Order service." },
        { t: 'p', text: "In an **event-driven architecture (EDA)** the Order service finishes its own job, records it, and announces a fact in the past tense: `OrderPlaced{orderId: 881, customerId: 7, total: 1999}`. It does not know or care who listens. Payment, Inventory, Email and Analytics each subscribe and react in their own time. The loyalty team adds a subscriber and the Order service is untouched. The customer got a response as soon as the order was durably recorded." },
        { t: 'callout', kind: 'analogy', title: 'The town crier', text: "A direct call is a phone call to each person you want to inform. An event is a town crier announcing news in the square. The crier does not know who is listening, does not wait for replies, and a villager who was out of town hears about it later from the notice board (the broker's backlog)." },
        { t: 'h', text: 'What breaks without it' },
        { t: 'list', ordered: false, items: [
          "**Orchestration sprawl in one service.** The producer accumulates knowledge of every downstream and becomes the change bottleneck for the company.",
          "**Availability multiplication.** A request that synchronously touches 6 services at 99.9 percent each is about 99.4 percent available (0.999^6), before counting timeouts and retries ([[availability-nines]]).",
          "**Temporal and rate coupling.** All services must be up and equally fast at the same moment ([[message-queues]]).",
          "**Distributed monolith.** Services deployed separately but changing together, because they call each other's internals."
        ] },
        { t: 'p', text: "EDA is not free. This topic is as much about its costs as its benefits, because an SDE-2 candidate is expected to argue for it where it fits and against it where it does not." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: events, commands, and what goes in the payload',
      blocks: [
        { t: 'h', text: 'Message, command, event, query' },
        { t: 'p', text: "A **message** is any unit sent over a channel. Three kinds matter, and mixing them up causes design bugs." },
        { t: 'table', head: ['Kind', 'Meaning', 'Naming', 'Recipients', 'Expects a reaction?', 'Example'], rows: [
          ['Command', 'An instruction: please do X', 'Imperative: ReserveStock', 'One specific handler', 'Yes; the sender cares about the outcome and may fail if it fails', 'ReserveStock{order 881, SKU-9 x2}'],
          ['Event', 'A fact: X happened', 'Past tense: OrderPlaced', 'Zero to many, unknown to the publisher', 'No; the publisher is finished', 'OrderPlaced{order 881}'],
          ['Query', 'A request for data', 'GetOrder', 'One handler', 'Yes; a reply is the point', 'GetOrder(881) returns the order']
        ] },
        { t: 'p', text: "Rule: **events state facts, commands state intent.** An event cannot be rejected: 'OrderPlaced' already happened. A command can: 'ReserveStock' may fail because there is none. If you publish a command to a topic with many subscribers, you invite two services to act on it or none to; commands belong on a queue addressed to one handler ([[message-queues]]), events on a topic ([[pub-sub]])." },
        { t: 'h', text: 'Event notification vs event-carried state transfer' },
        { t: 'p', text: "The most important modelling choice is how much data an event carries. Martin Fowler's article 'What do you mean by Event-Driven?' separates several patterns; two are central." },
        { t: 'compare', title: 'Thin vs fat events', items: [
          { name: 'Event notification (thin)', pros: ['Small, stable payload: `OrderPlaced{orderId, occurredAt}`.', 'Publisher controls access: consumers must call back and are authorised then.', 'Low risk of leaking data or locking in a big schema.'], cons: ['Every consumer calls back to the source (N consumers, N queries), creating runtime coupling and load on the publisher.', 'If the publisher is down or the data has changed since, consumers see stale or missing data.', 'Fan-out of callbacks can amplify a spike.'], useWhen: 'Consumers need different slices and are few, data is sensitive, or the event is only a trigger ("something changed, re-read it").' },
          { name: 'Event-carried state transfer (fat)', pros: ['Consumers keep their own copy and do not call back, so they work when the publisher is down.', 'No read amplification; each consumer builds exactly the local view it needs ([[cqrs]]).', 'Natural for read models, search indexes and caches.'], cons: ['Bigger payloads and a schema that many consumers depend on.', 'Consumers hold copies that can go stale or be inconsistent; privacy and deletion rules apply to every copy.', 'Ordering matters: an old event must not overwrite a newer state.'], useWhen: 'Many consumers need the same data, autonomy matters more than freshness, or you are feeding a replica or read model.' }
        ] },
        { t: 'p', text: "A common middle ground is a **medium event**: identifiers, the changed fields and a version number, with a link or API for the rest. Include a **version or sequence number per entity** so consumers can discard stale updates." },
        { t: 'h', text: 'Anatomy of a good event' },
        { t: 'code', lang: 'json', caption: 'An event envelope. Metadata is separate from business data; ids and versions make dedupe and ordering possible.', code: "{\n  \"id\": \"evt-9d41c7e2\",\n  \"type\": \"order.placed\",\n  \"version\": 2,\n  \"occurredAt\": \"2026-12-13T09:41:07Z\",\n  \"producer\": \"order-service\",\n  \"correlationId\": \"req-5f21a\",\n  \"causationId\": \"cmd-77b0\",\n  \"aggregateId\": \"order-881\",\n  \"aggregateVersion\": 3,\n  \"data\": {\n    \"customerId\": \"cust-7\",\n    \"lines\": [{ \"sku\": \"SKU-9\", \"qty\": 2 }],\n    \"total\": { \"amount\": 1999, \"currency\": \"INR\" }\n  }\n}" },
        { t: 'p', text: "The **CloudEvents** specification standardises such an envelope (id, source, type, time, datacontenttype) so events can move between brokers and cloud vendors. The `id` is for deduplication, `correlationId` ties everything triggered by one user action together, `causationId` points to the message that directly caused this one, and the aggregate id and version support ordering." },
        { t: 'diagram', dir: 'LR', caption: 'Choreography of an order. No service calls another; the broker carries facts. Each service reacts and may publish its own event.', nodes: [
          { id: 'order', label: 'Order service', kind: 'service' },
          { id: 'bus', label: 'Event bus (Kafka)', kind: 'stream', sub: 'topics per domain' },
          { id: 'pay', label: 'Payment service', kind: 'service' },
          { id: 'inv', label: 'Inventory service', kind: 'service' },
          { id: 'mail', label: 'Email service', kind: 'service' },
          { id: 'search', label: 'Search indexer', kind: 'worker' },
          { id: 'dw', label: 'Data warehouse loader', kind: 'worker' }
        ], edges: [
          { from: 'order', to: 'bus', label: 'OrderPlaced' },
          { from: 'bus', to: 'pay', label: 'consume' },
          { from: 'bus', to: 'inv', label: 'consume' },
          { from: 'bus', to: 'mail', label: 'consume' },
          { from: 'bus', to: 'search', label: 'consume' },
          { from: 'bus', to: 'dw', label: 'consume' },
          { from: 'pay', to: 'bus', label: 'PaymentCaptured', dashed: true },
          { from: 'inv', to: 'bus', label: 'StockReserved', dashed: true }
        ] },
        { t: 'h', text: 'A worked flow, with timings' },
        { t: 'sequence', caption: 'Order 881 flows through the system. The user gets a response after the first step; the rest is asynchronous and each consumer works at its own pace.', actors: [{ id: 'u', label: 'Customer' }, { id: 'o', label: 'Order svc' }, { id: 'b', label: 'Event bus' }, { id: 'p', label: 'Payment svc' }, { id: 'i', label: 'Inventory svc' }], steps: [
          { from: 'u', to: 'o', text: 'POST /orders' },
          { from: 'o', to: 'o', text: 'save order 881 PENDING + outbox row', note: 'one local transaction ([[outbox-pattern]])' },
          { from: 'o', to: 'u', text: '202 Accepted, order 881 PENDING', dashed: true },
          { from: 'o', to: 'b', text: 'publish OrderPlaced(881)' },
          { from: 'b', to: 'p', text: 'OrderPlaced(881)' },
          { from: 'b', to: 'i', text: 'OrderPlaced(881)' },
          { from: 'p', to: 'b', text: 'PaymentCaptured(881)', dashed: true },
          { from: 'i', to: 'b', text: 'StockReserved(881)', dashed: true },
          { from: 'b', to: 'o', text: 'both events seen: confirm order', note: 'order service marks CONFIRMED, publishes OrderConfirmed' }
        ] }
      ]
    },
    {
      id: 'variants',
      title: 'Choreography vs orchestration, and related patterns',
      blocks: [
        { t: 'p', text: "Once several steps must happen in a business flow, a design question appears: who decides what happens next?" },
        { t: 'compare', title: 'Choreography vs orchestration', items: [
          { name: 'Choreography', pros: ['No central coordinator; teams stay autonomous.', 'Easy to add a new reaction to an existing event.', 'Natural for fan-out where reactions are independent.'], cons: ['The whole flow exists only in the heads and subscriptions of many services; nobody can read it.', 'Risk of event cycles and surprising chain reactions.', 'Hard to implement timeouts, deadlines and compensation order.', 'Hard to answer "what is the state of order 881?".'], useWhen: 'Reactions are independent, flows are short (2 or 3 hops), failure of one reaction should not affect others.' },
          { name: 'Orchestration', pros: ['The flow is written down in one place and testable.', 'Central state, timeouts and compensations; easy monitoring.', 'Participants stay simple and unaware of each other.'], cons: ['Orchestrator is a critical, coupled component.', 'Can attract business logic that belongs to participants.', 'Needs durable state and high availability.'], useWhen: 'Multi-step business transactions with ordering and compensation, long-running flows ([[saga-pattern]], [[task-scheduling-workflows]]).' }
        ] },
        { t: 'callout', kind: 'tip', title: 'Default', text: "Use events for **notification and fan-out** (tell the world what happened) and an **orchestrator for sagas** (a transaction with a defined outcome). Mixing both is normal: an orchestrator coordinates the saga and publishes domain events for everyone else." },
        { t: 'h', text: 'Patterns that sit on top of events' },
        { t: 'list', ordered: false, items: [
          "**Event sourcing** stores state as the sequence of events itself, and the log is the source of truth. EDA does not require it; many EDA systems keep a normal database and just publish events ([[event-sourcing]]).",
          "**CQRS** separates the write model from read models built by consuming events ([[cqrs]]).",
          "**Change data capture** turns database changes into events without the application publishing them ([[change-data-capture]]); combined with an outbox table it publishes domain events reliably ([[outbox-pattern]]).",
          "**Event streaming** keeps events durable and replayable for later consumers ([[kafka-deep-dive]]); **event routing** (EventBridge, Pub/Sub, SNS) delivers them to many targets with filters ([[pub-sub]]).",
          "**Request-reply over messaging**: a command with a `replyTo` queue and correlation id when you really need an async answer; avoid unless there is a reason."
        ] }
      ]
    },
    {
      id: 'contracts',
      title: 'Contracts: schemas, evolution and ordering',
      blocks: [
        { t: 'p', text: "In a call-driven system a breaking API change fails loudly at the caller. In an event-driven system the consumer is invisible to the publisher, and events sit in a log for days. A careless rename of `total` to `amount` breaks an unknown number of consumers, some of which are reading last week's events. **The event schema is a public API with unknown clients and a long memory.** Treat it that way." },
        { t: 'h', text: 'Schemas and registries' },
        { t: 'p', text: "Define events in a schema language: **Avro**, **Protobuf** or **JSON Schema**. A **schema registry** (Confluent Schema Registry, AWS Glue Schema Registry, Apicurio) stores versions of each subject's schema, gives each a numeric id, and the message carries only that id, so payloads stay compact and producers and consumers can fetch the exact schema. The registry enforces a **compatibility mode** when a new version is registered, rejecting incompatible changes in CI or at publish time." },
        { t: 'table', head: ['Compatibility', 'Rule', 'Upgrade order', 'Safe changes'], rows: [
          ['Backward', 'New schema can read data written with the old schema', 'Upgrade consumers first', 'Remove a field, add an optional field with a default'],
          ['Forward', 'Old schema can read data written with the new schema', 'Upgrade producers first', 'Add a field, remove an optional field'],
          ['Full', 'Both directions', 'Any order', 'Add or remove optional fields with defaults only'],
          ['None', 'No check', 'Coordinated big bang', 'Anything; avoid']
        ], caption: 'Confluent Schema Registry defaults to backward compatibility. With long retention and replay, you effectively need to read old events with new code, so backward compatibility is the floor.' },
        { t: 'list', ordered: false, items: [
          "**Additive changes only** in a version: add optional fields with defaults; never change a field's type or meaning; never reuse a field number (Protobuf) or name.",
          "**Breaking change = new event type or version**: publish `order.placed.v2` alongside v1, migrate consumers, then retire v1. Producers may dual-publish during the migration.",
          "**Be tolerant readers.** Consumers ignore unknown fields and do not fail on new enum values; they handle a default branch. This follows Postel's law applied to events.",
          "**Consumer-driven contract tests** check that the producer's schema still satisfies each consumer's needs before deploy.",
          "**Upcasting**: when the log contains old versions, a consumer converts each old event to the current shape on read."
        ] },
        { t: 'h', text: 'Ordering' },
        { t: 'p', text: "Brokers give ordering only within a partition or a message group ([[kafka-deep-dive]]). Key events by aggregate id so that all events of order 881 are ordered, and accept no ordering across different orders. Between **different topics** or services there is no ordering at all: PaymentCaptured may be consumed before OrderPlaced in a service that listens to both. Consumers must therefore be **order-tolerant**: buffer or park an event whose prerequisite has not arrived yet, use version numbers to ignore stale updates, and prefer state-based events (`OrderStatusChanged{to: PAID, version: 4}`) over diffs that only make sense in sequence." },
        { t: 'h', text: 'Idempotency' },
        { t: 'p', text: "Brokers deliver at-least-once, and replays are a feature of the log. Every consumer must treat a repeated event as harmless: dedupe on event id in the same transaction as the side effect, or make the write naturally idempotent ([[delivery-semantics]], [[idempotency-exactly-once]]). Publishers need care too: every committed state change must be published (at least once) and a rolled-back one never, which is the [[outbox-pattern]] problem." },
        { t: 'h', text: 'Eventual consistency in the product' },
        { t: 'p', text: "After the user clicks 'Place order', the order list service might not yet show it. Design for that: return the created resource from the write path, show a pending state, use optimistic UI, read-your-writes via the owning service, and make the UI poll or receive a push when the status changes ([[consistency-models]], [[realtime-comms]]). Do not hide the lag behind arbitrary sleeps." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: the real cost of events',
      blocks: [
        { t: 'table', head: ['You gain', 'You pay'], rows: [
          ['Loose coupling: add consumers without touching the producer', 'Implicit flow: no one place shows what happens when an order is placed'],
          ['Failure isolation and buffering: slow or dead consumers do not fail the request', 'Eventual consistency everywhere; users and other services see intermediate states'],
          ['Independent scaling, deployment and tech choices', 'Contract management: schema evolution, registries, compatibility testing'],
          ['Natural audit trail and replay with a log', 'Duplicates and reordering: idempotent, order-tolerant consumers are mandatory'],
          ['Peak absorption through backlog', 'Operational weight: broker, monitoring, dead letters, lag ([[dead-letter-backpressure]])'],
          ['Data distribution: each service gets what it needs', 'Data copies spread: privacy deletion, drift and reconciliation work']
        ] },
        { t: 'h', text: 'The debugging cost' },
        { t: 'p', text: "The first outage in an event-driven system teaches the lesson. 'Why did customer 7 not get the confirmation email?' has no stack trace. The answer involves the order service's outbox, the topic, a consumer group that was lagging, a retry topic, and a DLQ. You need investment in:" },
        { t: 'list', ordered: false, items: [
          "**Correlation and causation ids** on every event, and logs that include them, so one user action can be followed across services.",
          "**Distributed tracing across the broker.** Propagate trace context (W3C `traceparent`) in message headers so a trace shows the producer span linked to every consumer span ([[observability]]).",
          "**An event catalogue** (for example with AsyncAPI specs): who publishes what, who consumes it, schema owner, retention.",
          "**Consumer lag, age and DLQ dashboards** per subscription, with alerts.",
          "**Replay and reconciliation tools** to rebuild a derived store or re-send a missed reaction safely.",
          "**Business-level monitors**: 'orders placed but not confirmed after 5 minutes' catches silent breaks that technical metrics miss."
        ] },
        { t: 'h', text: 'When NOT to use EDA' },
        { t: 'list', ordered: false, items: [
          "**The caller needs the answer now**: login, price check, balance check. Use a synchronous call.",
          "**A small team and one deployable.** A modular monolith with in-process calls is simpler ([[monolith-vs-microservices]]). You can still raise domain events inside it.",
          "**The business flow is one atomic operation.** If the order and the stock decrement must commit together, put them in one database transaction rather than splitting them and inventing a saga.",
          "**No operational maturity for async.** If nobody will watch lag and DLQs, events fail silently.",
          "**Strong consistency requirements across services** with no tolerance for intermediate states."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Event backbones on Kafka.** Many large companies run domain events (orders, payments, shipments) through Kafka topics consumed by services, search indexers and data pipelines ([[kafka-deep-dive]]). Confluent's Schema Registry with Avro or Protobuf is the common contract tool.",
          "**AWS serverless EDA.** EventBridge routes events by pattern to Lambda, SQS, Step Functions and more; SNS to SQS handles fan-out; Step Functions orchestrate sagas ([[serverless]], [[cloud-primitives]]).",
          "**Azure and Google equivalents.** Azure Event Grid and Service Bus; Google Pub/Sub with Eventarc.",
          "**CQRS read models and search indexes** are fed by events ([[cqrs]], [[cs-search-engine]]).",
          "**E-commerce and delivery.** Order lifecycle, fulfilment and notifications are event chains, with an orchestrated saga for the money steps ([[cs-food-delivery]], [[cs-ticket-booking]], [[cs-notification-system]]).",
          "**Webhooks are public events.** Stripe and GitHub publish event types to your endpoint with retries and signed payloads, the same contracts and idempotency issues at an organisational boundary ([[webhooks]])."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Reach for events when a core action has many independent follow-ups, when teams must evolve independently, or when you need buffering and replay. State plainly what you give up. Interviewers like candidates who say 'I would keep the payment path synchronous and make the rest event-driven'." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "\"The order service saves the order and publishes an OrderPlaced event through an outbox, so the DB write and the publish cannot diverge. Payment, inventory, email and analytics subscribe independently, so a slow email service never fails an order. Events are keyed by order id for per-order ordering, carry an event id so consumers dedupe, and are versioned in a schema registry with backward compatibility. For the money steps I would use an orchestrated saga instead of pure choreography so the flow, timeouts and compensations are visible. The costs are eventual consistency and harder debugging, so I add correlation ids and tracing across the broker.\"" },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**'Thin or fat events?'** Thin when consumers are few, data sensitive or freshness matters; fat when many consumers need autonomy; include entity version either way.",
          "**'How do you change an event schema safely?'** Additive, optional-with-default changes under a compatibility check; breaking changes as a new version run in parallel.",
          "**'How do you handle out-of-order events?'** Version numbers, last-writer-by-version, park until prerequisites arrive, partition by aggregate id.",
          "**'How do you find out why something did not happen?'** Correlation ids, tracing, lag/DLQ dashboards, business monitors.",
          "**'Choreography or orchestration?'** Choreography for independent reactions; orchestration for sagas ([[saga-pattern]])."
        ] },
        { t: 'callout', kind: 'warn', title: 'Trap answers', text: "'Events make everything loosely coupled' without mentioning schema coupling. Publishing commands as events. 'We will just use Kafka' with no consumer idempotency or schema plan. Choreographing a 9-step payment flow with no visibility." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**CRUD events.** `OrderUpdated` with a whole row tells consumers nothing about intent; they must diff. Prefer meaningful domain events (`OrderShipped`, `AddressChanged`).",
          "**Hidden coupling through payload.** Exposing internal table structure as the event schema makes every column rename a breaking change. Publish a deliberate contract, not your ORM model.",
          "**Event chains and cycles.** A emits to B, B emits to C, C emits to A. Draw the graph; add hop counters or break cycles.",
          "**Dual write.** Updating the database and publishing separately drops or invents events ([[outbox-pattern]]).",
          "**Assuming order across topics** or relying on 'it always arrives in time'.",
          "**No idempotency**, so every redelivery or replay corrupts state.",
          "**Putting secrets or full PII in events** that are retained for weeks and readable by many consumers.",
          "**Using events where you need a transaction.** If you must read your own write or need atomicity, a synchronous call or local transaction is the right tool.",
          "**No owner for a topic.** Orphan topics accumulate subscribers and nobody dares change them."
        ] }
      ]
    }
  ],
  takeaways: [
    'Events are facts in the past tense that the publisher does not wait on; commands are intent addressed to one handler and can fail. Do not publish commands as events.',
    'EDA buys decoupling, failure isolation and extensibility; it costs eventual consistency, implicit flows, contract management and debugging effort.',
    'Event notification is thin and makes consumers call back; event-carried state transfer is fat and gives consumers autonomy but a stronger schema contract.',
    'Use choreography for independent reactions and orchestration for multi-step business transactions that need visibility, timeouts and compensation.',
    'Event schemas are public APIs with long memory: evolve additively, enforce compatibility in a registry, and version breaking changes as new types.',
    'Consumers must be idempotent and order-tolerant; key by aggregate id for ordering within an entity and carry entity versions.',
    'Publish reliably with the outbox pattern; debug with correlation ids, trace propagation through headers, lag dashboards and business monitors.'
  ],
  interviewQuestions: [
    { q: 'When would you choose events over direct service calls, and when not?', level: 'SDE-2', hint: 'Who needs the answer, and how many reactors?', answer: ['Events: many independent reactions, teams evolving independently, need buffering and failure isolation, replay.', 'Calls: caller needs the result, one strong transaction, small team, no async operations maturity.', 'Typical hybrid: synchronous critical path, asynchronous follow-ups.', 'State the costs: eventual consistency, debugging, contracts.'] },
    { q: 'Explain event notification vs event-carried state transfer and choose for a product catalogue feeding search, cache and recommendations.', level: 'SDE-2', hint: 'Callbacks versus local copies.', answer: ['Notification: ids only; consumers call back, creating runtime coupling and load.', 'Carried state: payload has the data and a version; consumers keep local copies, work during publisher outages.', 'For catalogue with many consumers, use carried state (medium event with version) and handle stale/out-of-order by version.', 'Mention PII and size limits.'] },
    { q: 'How do you evolve an event schema without breaking consumers?', level: 'SDE-2', hint: 'Compatibility modes and versioning.', answer: ['Use Avro/Protobuf with a schema registry enforcing backward (or full) compatibility.', 'Only add optional fields with defaults; never change types or reuse field numbers.', 'For breaking changes publish a new versioned type in parallel, migrate consumers, retire the old.', 'Consumers ignore unknown fields; add contract tests.'] },
    { q: 'A customer says the confirmation email never arrived. How do you investigate in an event-driven system, and what would you have built in advance?', level: 'SDE-2', hint: 'Follow the correlation id.', answer: ['Find the order event by correlation id, check it was published (outbox row relayed), then consumer lag, retries and DLQ for the email subscription.', 'Prebuilt: correlation ids, trace propagation in headers, lag and DLQ alerts, event catalogue, replay tooling.', 'Business monitor for orders without email after N minutes.'] }
  ],
  quiz: [
    { q: 'Which message is an event rather than a command?', options: ['ReserveStock{order 881}', 'ChargeCard{order 881}', 'OrderPlaced{order 881}', 'SendEmail{order 881}'], answer: 2, explain: 'Events are past-tense facts that cannot be rejected and have unknown subscribers. The others are imperatives addressed to a specific handler that can fail, so they are commands and belong on a queue to that handler.' },
    { q: 'Eight services subscribe to ProductChanged{productId} and each calls the catalogue API to fetch the product. During a flash sale the catalogue service melts down. What design choice caused the amplification?', options: ['Using Kafka', 'Using schema registry', 'Too many partitions', 'Event notification (thin events) forcing every consumer to call back'], answer: 3, explain: 'With thin events, every consumer reads the source on each event, multiplying load on the publisher exactly when change is frequent. Event-carried state transfer, or a medium event with the changed fields and a version, removes the callbacks.' },
    { q: 'A consumer reads OrderPlaced from one topic and PaymentCaptured from another and sometimes sees the payment first. What is the correct fix?', options: ['Make the consumer order-tolerant: park or buffer the early event, or use entity versions', 'Assume the broker guarantees global order and file a bug', 'Add sleep(2) before processing payments', 'Merge both topics into one partition'], answer: 0, explain: 'There is no ordering across topics. Sleeping is a race, and single-partition merging kills throughput. Tolerate reordering by parking events whose prerequisites have not arrived or applying them by version.' },
    { q: 'You rename the field total to amount in an Avro event under BACKWARD compatibility and register it. What happens?', options: ['It is accepted; Avro handles renames automatically', 'It is rejected unless an alias or default keeps old data readable', 'Old messages are rewritten automatically', 'Consumers continue unchanged'], answer: 1, explain: 'A rename looks like removing a required field and adding a new one without a default, so a new-schema reader cannot read old records. Use an alias, add the new optional field and deprecate the old one over time, or version the event.' },
    { q: 'A 9-step payment flow is implemented purely by services reacting to each other\'s events. Operations cannot tell why order 881 is stuck. What is the standard remedy?', options: ['Add more consumers', 'Switch to synchronous calls for everything', 'Introduce an orchestrator (saga) that holds the state and visibility for the money steps', 'Increase retention'], answer: 2, explain: 'Long flows with ordering, timeouts and compensation benefit from an orchestrated saga that records state and makes the flow explicit. Pure synchronous calls reintroduce coupling, and more consumers or retention do not address visibility.' },
    { q: 'Which statement about the cost of EDA is most accurate?', options: ['It removes the need for idempotency because the broker guarantees exactly-once', 'It trades call-stack visibility and immediate consistency for decoupling, so debugging and contracts need explicit investment', 'It always reduces latency for the user', 'It eliminates schema management'], answer: 1, explain: 'Brokers are at-least-once, so idempotency is still needed. Decoupling comes with eventual consistency, harder debugging and schema contracts. User latency can improve for the critical path but the end-to-end completion is later.' }
  ],
  flashcards: [
    { front: 'Event vs command', back: 'Event: past-tense fact, publisher does not wait, zero to many subscribers. Command: imperative request for one handler that may fail.' },
    { front: 'Event notification', back: 'Thin event (ids only) that tells consumers something changed; they call back for details. Low coupling in data, high runtime coupling.' },
    { front: 'Event-carried state transfer', back: 'Event includes the state consumers need so they keep local copies and never call back. Autonomy at the cost of a stronger schema contract and stale copies.' },
    { front: 'Choreography vs orchestration', back: 'Choreography: services react to events, no central brain. Orchestration: a coordinator drives the steps and holds state. Use orchestration for sagas.' },
    { front: 'Schema registry', back: 'Stores versioned event schemas, assigns ids carried in messages and enforces a compatibility mode (backward, forward, full) on new versions.' },
    { front: 'Backward compatibility', back: 'New schema can read old data (remove fields, add optional ones with defaults). Upgrade consumers first.' },
    { front: 'Correlation id vs causation id', back: 'Correlation id ties together everything triggered by one user action. Causation id points to the specific message that directly caused this one.' },
    { front: 'Why consumers must be order-tolerant', back: 'No ordering across topics or partitions; use aggregate ids for per-entity order, entity versions to ignore stale updates, and park events whose prerequisites are missing.' },
    { front: 'When not to use EDA', back: 'When the caller needs an immediate answer, a single atomic transaction is enough, the team is small with one deployable, or there is no capacity to operate and observe async flows.' }
  ],
  resources: [
    { title: 'What do you mean by "Event-Driven"?', url: 'https://martinfowler.com/articles/201701-event-driven.html', type: 'article', author: 'Martin Fowler', why: 'Clean separation of event notification, event-carried state transfer, event sourcing and CQRS.', free: true },
    { title: 'Confluent Schema Registry documentation', url: 'https://docs.confluent.io/platform/current/schema-registry/index.html', type: 'docs', author: 'Confluent', why: 'Compatibility modes and schema evolution rules you will be asked about.', free: true },
    { title: 'CloudEvents specification', url: 'https://cloudevents.io/', type: 'docs', author: 'CNCF CloudEvents', why: 'A vendor-neutral event envelope; useful vocabulary for ids, source, type and time.', free: true },
    { title: 'Pattern: Messaging and microservices', url: 'https://microservices.io/patterns/communication-style/messaging.html', type: 'article', author: 'Chris Richardson', why: 'Concise statement of asynchronous messaging for microservices and its drawbacks.', free: true },
    { title: 'Microservices', url: 'https://martinfowler.com/articles/microservices.html', type: 'article', author: 'James Lewis, Martin Fowler', why: 'Context on smart endpoints, dumb pipes and decentralised data that motivate events.', free: true }
  ]
});
