SDH.addTopic({
  id: 'outbox-pattern',
  track: 'messaging',
  kind: 'concept',
  title: 'Transactional Outbox',
  subtitle: 'Make "save my data" and "tell the world" one atomic step by writing the message into your own database first.',
  level: 3,
  minutes: 36,
  importance: 2,
  tags: ['outbox', 'dual-write', 'cdc', 'debezium', 'reliable-messaging', 'idempotency', 'microservices'],
  prereqs: ['message-queues', 'delivery-semantics'],
  related: ['change-data-capture', 'saga-pattern', 'event-driven-architecture', 'kafka-deep-dive', 'idempotency-exactly-once', 'distributed-transactions', 'transactions-acid', 'event-sourcing', 'cqrs', 'data-management-microservices'],
  summary: 'The dual-write problem is that a service cannot atomically update its database and publish a message to a broker, so a crash between the two loses or invents events. The transactional outbox writes the message into an outbox table in the same local transaction as the business change, and a separate relay (a poller or change data capture) publishes it afterwards. The result is at-least-once publishing with no lost events, which requires idempotent consumers.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the two-step that cannot be one step',
      blocks: [
        { t: 'p', text: "A service places an order. It must do two things: **(1)** save the order in its database, **(2)** publish `OrderPlaced` to Kafka so that payment, inventory and email can react ([[event-driven-architecture]]). These are two different systems with two different transaction managers. There is no single `BEGIN ... COMMIT` that spans a PostgreSQL row and a Kafka record. This is the **dual-write problem**." },
        { t: 'p', text: "Whichever order you pick, there is a crash window between the two writes, and each ordering fails differently." },
        { t: 'sequence', caption: 'Order A: commit the database first, then publish. A crash in the gap means the order exists but nobody ever hears about it.', actors: [{ id: 's', label: 'Order service' }, { id: 'db', label: 'Database' }, { id: 'k', label: 'Kafka' }, { id: 'p', label: 'Payment svc' }], steps: [
          { from: 's', to: 'db', text: 'BEGIN; INSERT order 881; COMMIT' },
          { from: 'db', to: 's', text: 'committed', dashed: true },
          { from: 's', to: 's', text: 'CRASH (pod killed, OOM, deploy)', note: 'the window' },
          { from: 's', to: 'k', text: 'publish OrderPlaced(881): never sent', dashed: true },
          { from: 'k', to: 'p', text: 'nothing arrives', dashed: true }
        ] },
        { t: 'p', text: "Result: order 881 sits in the database as PENDING forever. The customer is never charged and never notified. Nothing errors, so no alert fires. Silent inconsistency." },
        { t: 'sequence', caption: 'Order B: publish first, then commit. A failure in the gap means a ghost event about an order that does not exist.', actors: [{ id: 's', label: 'Order service' }, { id: 'k', label: 'Kafka' }, { id: 'p', label: 'Payment svc' }, { id: 'db', label: 'Database' }], steps: [
          { from: 's', to: 'k', text: 'publish OrderPlaced(881)' },
          { from: 'k', to: 'p', text: 'deliver OrderPlaced(881)' },
          { from: 'p', to: 'p', text: 'charge customer 1999' },
          { from: 's', to: 'db', text: 'INSERT order 881; COMMIT: fails (constraint, outage, crash)' },
          { from: 'db', to: 's', text: 'rolled back, order 881 does not exist', dashed: true }
        ] },
        { t: 'p', text: "Result: the customer is charged for an order that was never saved. This one is worse: money moved. Wrapping the publish inside the database transaction in code (`@Transactional` around `kafkaTemplate.send`) does not help, because the transaction does not cover Kafka; the send still happens before the commit decision is final. Retrying the publish in a loop after commit does not help if the process dies during the loop." },
        { t: 'callout', kind: 'note', title: 'Why not just use distributed transactions?', text: "Two-phase commit across the database and the broker ([[distributed-transactions]]) would make the pair atomic, but most message brokers (Kafka, SQS, RabbitMQ) do not offer XA participation in a way anyone wants to run, it adds latency, holds locks across systems, and ties availability to both. The outbox achieves the same safety with only a local transaction and a retry loop." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: outbox table and relay',
      blocks: [
        { t: 'p', text: "The idea: **make the only atomic write a local database transaction**. Since the order row and the outgoing message are written to the same database, one ACID transaction ([[transactions-acid]]) covers both. A separate process, the **relay** (also called message relay or publisher), later reads the stored messages and publishes them to the broker. If the service crashes, the transaction either committed both rows or neither; if the relay crashes, it resumes from the stored state and publishes what remains." },
        { t: 'diagram', dir: 'LR', caption: 'Transactional outbox. The business change and the outbox row commit together; the relay publishes asynchronously and consumers dedupe.', nodes: [
          { id: 'api', label: 'Order service', kind: 'service' },
          { id: 'db', label: 'Orders DB', kind: 'db', sub: 'orders + outbox tables' },
          { id: 'relay', label: 'Relay', kind: 'worker', sub: 'poller or CDC' },
          { id: 'k', label: 'Kafka topic: orders', kind: 'stream' },
          { id: 'c1', label: 'Payment consumer', kind: 'service' },
          { id: 'c2', label: 'Inventory consumer', kind: 'service' }
        ], edges: [
          { from: 'api', to: 'db', label: 'one local txn' },
          { from: 'relay', to: 'db', label: 'read new rows' },
          { from: 'relay', to: 'k', label: 'publish' },
          { from: 'k', to: 'c1', label: 'consume' },
          { from: 'k', to: 'c2', label: 'consume' }
        ] },
        { t: 'h', text: 'The schema' },
        { t: 'code', lang: 'sql', caption: 'PostgreSQL outbox table. The monotonically increasing seq gives the relay an order; event_id is the stable id for consumer dedupe.', code: "CREATE TABLE orders (\n  id          bigint PRIMARY KEY,\n  customer_id bigint      NOT NULL,\n  status      text        NOT NULL,\n  total_cents bigint      NOT NULL,\n  version     int         NOT NULL DEFAULT 1,\n  created_at  timestamptz NOT NULL DEFAULT now()\n);\n\nCREATE TABLE outbox (\n  seq            bigserial   PRIMARY KEY,           -- relay ordering\n  event_id       uuid        NOT NULL UNIQUE,       -- stable id for dedupe downstream\n  aggregate_type text        NOT NULL,              -- 'order' -> topic routing\n  aggregate_id   text        NOT NULL,              -- 'order-881' -> Kafka message key\n  event_type     text        NOT NULL,              -- 'OrderPlaced'\n  payload        jsonb       NOT NULL,\n  headers        jsonb       NOT NULL DEFAULT '{}', -- trace id, correlation id\n  created_at     timestamptz NOT NULL DEFAULT now(),\n  published_at   timestamptz                         -- NULL until the relay publishes\n);\n\nCREATE INDEX outbox_unpublished ON outbox (seq) WHERE published_at IS NULL;" },
        { t: 'code', lang: 'sql', caption: 'The service writes both rows in one transaction.', code: "BEGIN;\n  INSERT INTO orders (id, customer_id, status, total_cents)\n  VALUES (881, 7, 'PENDING', 199900);\n\n  INSERT INTO outbox (event_id, aggregate_type, aggregate_id, event_type, payload)\n  VALUES (gen_random_uuid(), 'order', 'order-881', 'OrderPlaced',\n          '{\"orderId\":881,\"customerId\":7,\"totalCents\":199900}');\nCOMMIT;   -- both rows exist, or neither does" },
        { t: 'h', text: 'Relay option 1: polling publisher' },
        { t: 'p', text: "A loop selects unpublished rows in order, publishes them, and marks them published. With several relay instances, `FOR UPDATE SKIP LOCKED` lets each take a disjoint batch without blocking." },
        { t: 'code', lang: 'sql', caption: 'One relay iteration. Run it in a loop every 100 to 500 ms, or until the batch is empty.', code: "BEGIN;\n  SELECT seq, event_id, aggregate_type, aggregate_id, event_type, payload\n  FROM outbox\n  WHERE published_at IS NULL\n  ORDER BY seq\n  LIMIT 100\n  FOR UPDATE SKIP LOCKED;\n\n  -- publish each row to Kafka (key = aggregate_id), wait for the broker acks\n\n  UPDATE outbox SET published_at = now() WHERE seq = ANY(:published_seqs);\nCOMMIT;" },
        { t: 'p', text: "The crash analysis: if the relay dies after publishing but before the UPDATE commits, the rows are still unpublished and are published again on restart. That is an **at-least-once** publisher, and the reason consumers must dedupe. If it dies before publishing, nothing was sent and the rows are retried. Nothing is ever lost." },
        { t: 'callout', kind: 'warn', title: 'The out-of-order commit trap', text: "A `bigserial` hands out seq numbers when the INSERT runs, not when the transaction commits. Transaction T1 gets seq 10 and is slow; T2 gets seq 11 and commits first. A relay that tracks 'last published seq = 11' and reads `WHERE seq > 11` will skip seq 10 forever when T1 later commits. The `published_at IS NULL` approach above avoids this, since the relay selects everything not yet marked published rather than relying on a high-water mark. If you do use a watermark, read only rows older than the longest transaction time, or use a CDC reader that follows the commit order of the log." },
        { t: 'h', text: 'Relay option 2: transaction log tailing (CDC)' },
        { t: 'p', text: "Instead of polling a table, a **change data capture** tool reads the database's own replication log (PostgreSQL write-ahead log via logical decoding, MySQL binlog) and turns each insert into a Kafka record ([[change-data-capture]]). **Debezium** is the common open-source choice, running on Kafka Connect. Its **Outbox Event Router** single message transform reads rows inserted into the outbox table and routes each to a topic based on the aggregate type, using the aggregate id as the key and the payload as the value, with the event id in a header. The service only ever inserts; Debezium does the rest." },
        { t: 'code', lang: 'json', caption: 'Debezium connector fragment: capture the outbox table and route with the outbox event router (the field mappings point Debezium at the column names above, since its defaults are aggregatetype, aggregateid and id; connection credentials and topic.prefix omitted).', code: "{\n  \"name\": \"orders-outbox\",\n  \"config\": {\n    \"connector.class\": \"io.debezium.connector.postgresql.PostgresConnector\",\n    \"database.hostname\": \"orders-db\",\n    \"database.dbname\": \"orders\",\n    \"table.include.list\": \"public.outbox\",\n    \"plugin.name\": \"pgoutput\",\n    \"transforms\": \"outbox\",\n    \"transforms.outbox.type\": \"io.debezium.transforms.outbox.EventRouter\",\n    \"transforms.outbox.route.by.field\": \"aggregate_type\",\n    \"transforms.outbox.table.field.event.key\": \"aggregate_id\",\n    \"transforms.outbox.table.field.event.id\": \"event_id\"\n  }\n}" },
        { t: 'compare', title: 'Polling publisher vs log tailing', items: [
          { name: 'Polling publisher', pros: ['No extra infrastructure; a small loop in your service or a worker.', 'Works on any database; easy to reason about and debug.', 'Full control over batching and routing in code.'], cons: ['Extra read load and a polling delay (typically 100 ms to a second).', 'Needs careful ordering logic (see the out-of-order commit trap).', 'The table must be indexed and cleaned or polling gets slower.'], useWhen: 'Moderate volume (hundreds to low thousands of events per second), small team, no Kafka Connect in the platform.' },
          { name: 'Log tailing (CDC, Debezium)', pros: ['Low latency and no polling load on tables; reads the commit order of the log.', 'High throughput; the app only inserts.', 'Standard connectors and monitoring in Kafka ecosystems.'], cons: ['More moving parts: Kafka Connect, connector config, replication slots, permissions.', 'A stuck connector or abandoned replication slot makes the database retain WAL and can fill the disk.', 'Tied to database specifics and versions; schema changes need care.'], useWhen: 'High volume, low latency, existing Kafka and CDC platform, many services adopting the pattern.' }
        ] }
      ]
    },
    {
      id: 'guarantees',
      title: 'Guarantees: ordering, duplicates and cleanup',
      blocks: [
        { t: 'h', text: 'Duplicates: the price of safety' },
        { t: 'p', text: "The outbox converts a problem of **possible loss** into one of **possible duplicates**, which is the trade [[delivery-semantics]] recommends. A relay can crash after publishing and before marking, a CDC connector can restart from an earlier log position, and Kafka producer retries can duplicate (use the idempotent producer, [[kafka-deep-dive]]). So consumers must be idempotent. The outbox gives each event a stable `event_id`; the consumer records processed ids in the same transaction as its own change (the **inbox** table, mirror image of the outbox)." },
        { t: 'code', lang: 'sql', caption: 'Consumer side: inbox for deduplication, committed together with the effect.', code: "BEGIN;\n  INSERT INTO inbox (consumer, event_id) VALUES ('payment', :event_id)\n  ON CONFLICT DO NOTHING;\n  -- if no row inserted: duplicate, COMMIT and ack without doing anything\n  INSERT INTO payments (order_id, amount_cents, status)\n  VALUES (881, 199900, 'AUTHORIZED');\nCOMMIT;" },
        { t: 'h', text: 'Ordering' },
        { t: 'list', ordered: false, items: [
          "**Per aggregate order is the realistic goal.** Use the aggregate id as the Kafka key so that OrderPlaced, OrderPaid, OrderShipped of order 881 land in one partition in the order they were written.",
          "**Single relay per key range.** If two relay instances publish events for the same aggregate concurrently (one slower), they can swap. Either shard relays by aggregate hash, run one active relay, or publish events for one aggregate serially. Polling with `SKIP LOCKED` and several workers trades strict ordering for throughput; if you need order, do not use it naively, or partition the outbox by key.",
          "**Order follows commit order only if the reader follows commit order.** Log-based CDC does; polling by sequence does not (see the trap above).",
          "**Global order across aggregates is not provided** and rarely needed.",
          "**Stale events in carried-state messages.** Include the aggregate version so a consumer can ignore an older state that arrives late ([[event-driven-architecture]])."
        ] },
        { t: 'h', text: 'Cleanup' },
        { t: 'p', text: "An outbox grows forever if left alone. Options, from simple to scalable:" },
        { t: 'list', ordered: false, items: [
          "**Delete after publish.** With polling, delete the row (or the batch) once the broker acked. Simple, keeps the table tiny. You lose the audit trail.",
          "**Delete after a retention period.** Keep published rows for a few days for debugging and replay, then purge with a batch job `DELETE ... WHERE published_at < now() - interval '3 days'` in small chunks to avoid long locks and bloat.",
          "**Partition by time and drop partitions.** Range-partition the table by day, then drop old partitions: instant, no vacuum pressure ([[sharding-partitioning]]).",
          "**With CDC, delete immediately** in the same transaction as the insert. The log has already recorded the insert, so the row need not remain. Debezium documentation describes this pattern: the table stays empty and only the log carries the data."
        ] },
        { t: 'h', text: 'Failure walk-through' },
        { t: 'table', head: ['Crash or failure point', 'State afterwards', 'Recovery'], rows: [
          ['Service dies before COMMIT', 'Neither order nor outbox row exists', 'Client retries; nothing leaked'],
          ['Service dies after COMMIT, before returning to client', 'Order and outbox row exist; client saw an error', 'Client retry with idempotency key returns the existing order ([[idempotency-exactly-once]]); relay publishes in the background'],
          ['Relay dies before publish', 'Row unpublished', 'Restart reads it and publishes'],
          ['Relay dies after publish, before marking', 'Row unpublished but event already in Kafka', 'Republished: duplicate; consumers dedupe by event_id'],
          ['Kafka unavailable for an hour', 'Outbox rows accumulate; business writes still succeed', 'Relay drains the backlog after recovery; watch outbox age'],
          ['Consumer dies mid-processing', 'Offset not committed', 'Redelivery; inbox prevents double effect'],
          ['CDC connector down, replication slot retained', 'WAL accumulates on the primary', 'Alert on slot lag; disk can fill, which is a production incident']
        ] },
        { t: 'calc', title: 'Sizing a polling relay', lines: [
          { label: 'Peak business writes producing events', expr: 'assumption', result: '800 events/s' },
          { label: 'Batch size per poll', expr: 'choice', result: '200 rows' },
          { label: 'Polls per second to keep up', expr: '800 / 200', result: '4 polls/s (each under 250 ms)' },
          { label: 'Added delivery latency from poll interval', expr: 'poll every 100 ms', result: 'about 50 ms average' },
          { label: 'Outbox rows per day with 3-day retention', expr: '800 x 86,400 x 3 (worst case, flat out)', result: 'about 207M rows: purge or partition' },
          { label: 'Realistic average (about 10 percent of peak)', expr: '80 x 86,400 x 3', result: 'about 21M rows' }
        ], note: 'Assumed numbers, to show the method. Past a few thousand events per second, or when polling latency matters, move to CDC. Either way watch the age of the oldest unpublished row.' }
      ]
    },
    {
      id: 'variants',
      title: 'Variants and alternatives',
      blocks: [
        { t: 'h', text: 'Listen to yourself' },
        { t: 'p', text: "A different approach: the service **publishes the event first**, then consumes its own event from the broker and writes its own database from that. The event is the source of truth and the local database is just another consumer. This also removes the dual write, because there is only one write (to the broker)." },
        { t: 'compare', title: 'Outbox vs listen-to-yourself', items: [
          { name: 'Transactional outbox', pros: ['The database is the source of truth; the service can validate and read its own writes immediately.', 'The write path is synchronous and simple to reason about, with constraints and transactions.', 'Works with any broker; mature tooling (Debezium).'], cons: ['Extra table, relay and cleanup.', 'At-least-once publishing, so consumers must dedupe.', 'Slight delay before others see the event.'], useWhen: 'Default for services that own a relational store and need read-your-writes and constraints.' },
          { name: 'Listen to yourself', pros: ['Single write; the log is the truth, so replay rebuilds state.', 'No relay component.'], cons: ['The service cannot read its own write until it processes the event (eventual consistency inside the service).', 'Validation and uniqueness checks cannot rely on database constraints at write time.', 'If the event is accepted but your consumer is behind, the API response is ambiguous.', 'Needs event sourcing style thinking ([[event-sourcing]]).'], useWhen: 'Event-sourced systems, or flows where internal eventual consistency is acceptable.' }
        ] },
        { t: 'h', text: 'Other options' },
        { t: 'list', ordered: false, items: [
          "**Event sourcing** stores events as the primary state, so the event store write is the only write, and publishing is a relay from the store ([[event-sourcing]]). The outbox is the lightweight cousin for state-stored systems.",
          "**Change data capture of the business tables directly** (without a dedicated outbox) publishes row changes as events. It is fast to adopt, but it leaks your table schema as the event contract; the outbox lets you publish a deliberate domain event.",
          "**Transaction log tailing of the outbox** is the high-throughput variant described above.",
          "**Send-after-commit hooks** (`afterCommit` callbacks, Spring `TransactionSynchronization`) shrink the window but do not close it. A crash after commit still loses the message. Fine for best-effort telemetry, not for money.",
          "**Distributed transaction (XA / 2PC)** is the theoretical alternative, rarely used with modern brokers ([[distributed-transactions]]).",
          "**Brokers with transactions inside the database**, such as using the database itself as the queue (a jobs table consumed with `SKIP LOCKED`) remove the second system when scale is small ([[message-queues]])."
        ] },
        { t: 'callout', kind: 'tip', title: 'Where the outbox shows up', text: "The saga pattern depends on it: each saga step updates local state and sends the next command or event atomically, and the orchestrator persists its state and its outgoing commands together ([[saga-pattern]]). The same holds for CQRS read-model feeds ([[cqrs]]) and for any service publishing domain events." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs',
      blocks: [
        { t: 'table', head: ['Benefit', 'Cost'], rows: [
          ['No lost events and no ghost events: business change and event are atomic', 'At-least-once publishing; every consumer must be idempotent'],
          ['Business writes keep working when the broker is down', 'Event delivery is delayed during an outage; an outbox backlog needs monitoring'],
          ['Only a local transaction, no 2PC', 'Extra table, extra writes (every business change writes twice) and extra storage'],
          ['Explicit, deliberate event contract in the payload', 'You maintain mapping from domain changes to events, and schema versioning ([[event-driven-architecture]])'],
          ['Ordering per aggregate is achievable', 'Strict ordering needs a single or sharded relay and key discipline'],
          ['Works with any broker and database that has transactions', 'Needs a relay component (poller or CDC connector) to build, run and monitor']
        ] },
        { t: 'h', text: 'When it is not needed' },
        { t: 'list', ordered: false, items: [
          "**Best-effort events**, such as analytics clicks where an occasional lost event is acceptable.",
          "**Your database is already the queue.** If consumers read the same database, the transaction is already the atomic unit.",
          "**A single consumer of an event sourced log**, where there is no second write.",
          "**Message is sent before any state change** (a pure command with no local state)."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Debezium Outbox Event Router** is the widely used implementation on top of Kafka Connect. Red Hat's Debezium project documents the pattern and the event router transform.",
          "**Microservices frameworks**: Axon, MassTransit (transactional outbox support), NServiceBus (outbox feature), Spring Modulith (event publication registry), Eventuate Tram (Chris Richardson's framework, which popularised the pattern in the microservices literature) all ship an outbox implementation.",
          "**Cloud-native variants**: DynamoDB Streams or a table with a stream triggers a function that publishes, using the stream as the log-tailing relay; Cosmos DB change feed plays the same role.",
          "**Payments and order systems** use outbox plus idempotent consumers as the backbone for sagas, ledgers and notifications ([[cs-payment-system]], [[cs-digital-wallet]], [[cs-ticket-booking]], [[cs-food-delivery]])."
        ] },
        { t: 'p', text: "Companies with large event platforms generally describe a variant of this pattern internally, either via CDC from service databases or via an in-library outbox; do not attribute a specific design to a named company in an interview unless you have read their write-up." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Raise the outbox the moment your design says 'update the DB and publish an event'. It signals that you have seen the failure in production. It belongs in [[cs-payment-system]], [[cs-ticket-booking]], [[cs-notification-system]], [[cs-food-delivery]] and anywhere a saga appears." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "\"We have a dual-write problem: the order row and the Kafka publish are in different systems, so a crash between them loses or invents events. I write an outbox row in the same local transaction as the order, with a stable event id and the aggregate id as key. A relay, either a poller with SKIP LOCKED or Debezium reading the WAL, publishes outbox rows to Kafka and marks or deletes them. That is at-least-once, so consumers dedupe on event id in an inbox table. Ordering per aggregate comes from keying by aggregate id and a single relay path, and we purge old rows or partition the table, and alert on the age of the oldest unpublished row.\"" },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**'Why not just publish after commit?'** The crash window remains; you lose the event with no trace.",
          "**'Why not 2PC?'** Brokers rarely support it well; blocking, latency, availability coupling.",
          "**'How do you keep order?'** Key by aggregate id; single relay per key or shard relays; use log order via CDC; add aggregate version.",
          "**'How do you handle duplicates?'** Stable event id plus inbox table in the consumer's transaction.",
          "**'Polling or CDC?'** Polling for simplicity at moderate scale; CDC for latency, throughput and no table scanning, at the cost of operating Connect and replication slots.",
          "**'What if the outbox grows huge?'** Alert on oldest unpublished age, purge, partition by time, check relay throughput.",
          "**'Outbox vs event sourcing?'** Outbox keeps state-based storage plus events; event sourcing makes events the state ([[event-sourcing]])."
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Writing the outbox row in a different transaction** (or a different database) from the business change. Then it is not atomic at all.",
          "**Polling by `seq > last_seen`** and losing rows committed out of order.",
          "**Marking published before the broker ack.** A crash then loses the event. Mark only after the ack.",
          "**Several relays without partitioning**, reordering events for the same aggregate.",
          "**Forgetting consumer idempotency**, so each duplicate publish becomes a duplicate charge.",
          "**Unbounded outbox table** that slows polling and bloats storage. Purge or partition from day one.",
          "**Abandoned Debezium replication slot** retaining WAL until the primary's disk fills.",
          "**Publishing the entire row or internal schema** as the payload and creating a hidden public API.",
          "**Large payloads in the outbox.** Keep events small; reference blobs by id.",
          "**No monitoring of outbox age.** A stuck relay is silent until downstream teams complain."
        ] }
      ]
    }
  ],
  takeaways: [
    'The dual-write problem: a database commit and a broker publish cannot be atomic, so a crash between them either loses the event or publishes a ghost.',
    'The outbox writes the event into a table in the same local transaction as the business change; a relay publishes it afterwards, so nothing is lost.',
    'Relays are either polling publishers (simple, needs care with ordering and cleanup) or CDC log tailers such as Debezium (low latency, more infrastructure, watch replication slots).',
    'The result is at-least-once publishing, so consumers must dedupe on a stable event id, ideally with an inbox table in the same transaction as their effect.',
    'Ordering per aggregate comes from keying by aggregate id and a single or sharded relay; polling by a sequence high-water mark can skip out-of-order commits.',
    'Clean up the outbox by deleting after publish, purging after a retention period, or partitioning by time; alert on the age of the oldest unpublished row.',
    'Alternatives: listen-to-yourself and event sourcing make the log the source of truth; send-after-commit and 2PC do not solve the problem in practice.'
  ],
  interviewQuestions: [
    { q: 'Explain the dual-write problem and how the transactional outbox solves it.', level: 'SDE-2', hint: 'Draw the crash window in both orderings.', answer: ['Two systems (DB and broker), no shared transaction; commit-then-publish loses events, publish-then-commit invents events.', 'Outbox: write event to an outbox table in the same local transaction; relay publishes later and marks or deletes.', 'At-least-once publishing, so consumers must be idempotent.', 'No 2PC needed; business writes survive broker outages.'] },
    { q: 'Compare polling publisher and CDC log tailing for the relay. Which would you choose?', level: 'SDE-2', hint: 'Scale, latency, operations.', answer: ['Polling: simple, any database, adds read load and latency, needs ordering care and cleanup.', 'CDC (Debezium): low latency, high throughput, follows commit order, but Kafka Connect, replication slot and WAL retention to operate.', 'Choose polling for moderate scale and small teams, CDC at high volume or where Kafka Connect exists.', 'Monitor oldest unpublished age in both.'] },
    { q: 'How do you preserve ordering of events for one order and handle duplicates?', level: 'SDE-2', hint: 'Key, single path, event id.', answer: ['Key by aggregate id so events for an order land in one partition.', 'Ensure one relay path per key (single relay or sharded by key hash); CDC follows commit order.', 'Include aggregate version for stale detection.', 'Stable event id in the outbox row; consumer inbox table in the same transaction ignores duplicates.'] },
    { q: 'Compare the outbox pattern with listening to your own events.', level: 'SDE-2', hint: 'Source of truth and read-your-writes.', answer: ['Outbox: DB is source of truth, constraints and immediate reads work, relay needed.', 'Listen-to-yourself: publish first and apply to own DB from the log; single write, but internal eventual consistency and no write-time constraints.', 'Pick outbox as default for relational services; listen-to-yourself fits event-sourced designs.'] }
  ],
  quiz: [
    { q: 'A service commits the order to the database and then calls kafka.send(). The pod is OOM-killed between them. What is the outcome?', options: ['Kafka rolls back the order', 'The event is published twice', 'The order exists but no event is ever published, and nothing alerts', 'The database transaction is undone on restart'], answer: 2, explain: 'The commit already happened and is durable, and the publish never ran. There is no retry state, so the event is silently lost. The outbox removes the gap by making the event part of the committed data.' },
    { q: 'A polling relay uses a bigserial seq and reads WHERE seq > last_seen. T1 gets seq 10 and commits late; T2 gets seq 11 and commits first. What happens?', options: ['Seq 10 can be skipped permanently after the relay advances past 11', 'Both are published in order', 'Seq 11 is lost', 'The database rejects T1'], answer: 0, explain: 'Sequence values are assigned at insert time, not commit time, so rows can become visible out of order. A high-water-mark reader can pass over a row that commits later. Select unpublished rows by a published flag, or use log-based CDC that follows commit order.' },
    { q: 'The relay publishes a batch to Kafka, then crashes before marking rows as published. What is the result on restart?', options: ['The events are lost', 'The events are published again, so consumers may see duplicates', 'Kafka deduplicates them automatically across relay restarts', 'The rows are deleted by the database'], answer: 1, explain: 'Rows still look unpublished, so the relay re-sends them. The outbox offers at-least-once publishing; a stable event id and an idempotent consumer neutralise the duplicates. The idempotent Kafka producer does not span restarts of a new process.' },
    { q: 'What risk is specific to using Debezium on PostgreSQL to read the outbox?', options: ['Outbox rows cannot be deleted', 'Debezium reorders events within a transaction', 'It requires two-phase commit', 'A stuck connector or abandoned replication slot makes the database retain WAL and can fill the disk'], answer: 3, explain: 'Replication slots hold WAL until the consumer confirms it. If the connector stops and the slot is not removed, WAL accumulates on the primary. Monitor slot lag and alert on it.' },
    { q: 'Why is registering an afterCommit callback that publishes to the broker not equivalent to the outbox?', options: ['Callbacks run before the commit', 'Callbacks always publish twice', 'A crash after the commit and before or during the callback loses the event with no persistent record to retry', 'Callbacks cannot call Kafka'], answer: 2, explain: 'The callback shrinks the window but does not close it, since nothing durable records the intent to publish. The outbox stores that intent inside the same transaction.' },
    { q: 'Order 881 events OrderPlaced, OrderPaid and OrderShipped must stay ordered but different orders may interleave. Which design supports that?', options: ['Key by customer country and use 50 relay instances', 'Key by aggregate id and publish each aggregate through a single relay path', 'Use random keys for even distribution', 'Publish to separate topics per event type'], answer: 1, explain: 'Keying by aggregate id sends one order to one partition, and a single relay path per aggregate prevents concurrent publishers from swapping events. Random keys and separate topics lose per-order ordering, and country keys do not isolate orders.' }
  ],
  flashcards: [
    { front: 'Dual-write problem', back: 'Updating a database and publishing a message are two systems with no shared transaction, so a crash between them loses or invents events.' },
    { front: 'Transactional outbox', back: 'Write the event to an outbox table in the same local transaction as the business change; a relay publishes it later. At-least-once, no lost events.' },
    { front: 'Polling publisher', back: 'A loop selects unpublished outbox rows (often with FOR UPDATE SKIP LOCKED), publishes them, then marks or deletes them.' },
    { front: 'Log tailing relay', back: 'CDC (for example Debezium) reads the database WAL or binlog and emits outbox inserts as broker messages with low latency and commit order.' },
    { front: 'Why consumers must dedupe', back: 'The relay can publish a row twice (crash after publish, before mark). Consumers use a stable event id and an inbox table in their own transaction.' },
    { front: 'Out-of-order commit trap', back: 'Sequence ids are assigned at insert, not commit, so reading WHERE seq > last can skip a late-committing row. Use a published flag or log-based CDC.' },
    { front: 'Outbox cleanup strategies', back: 'Delete after publish, purge after a retention window in small batches, or partition by time and drop old partitions; with CDC rows can be deleted immediately.' },
    { front: 'Outbox vs listen-to-yourself', back: 'Outbox keeps the DB as truth with read-your-writes; listen-to-yourself makes the broker the truth and applies events to your own DB, giving internal eventual consistency.' },
    { front: 'Abandoned replication slot', back: 'In PostgreSQL CDC an unconsumed slot makes the primary retain WAL indefinitely, which can fill the disk. Monitor slot lag.' }
  ],
  resources: [
    { title: 'Pattern: Transactional outbox', url: 'https://microservices.io/patterns/data/transactional-outbox.html', type: 'article', author: 'Chris Richardson', why: 'The canonical short description of the problem, forces and the two relay styles.', free: true },
    { title: 'Debezium Outbox Event Router', url: 'https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html', type: 'docs', author: 'Debezium', why: 'Exact table columns, routing options and configuration for a CDC-based outbox.', free: true },
    { title: 'Debezium connector for PostgreSQL', url: 'https://debezium.io/documentation/reference/stable/connectors/postgresql.html', type: 'docs', author: 'Debezium', why: 'Replication slots, WAL retention and operational caveats you must know before running CDC.', free: true },
    { title: 'Pattern: Messaging', url: 'https://microservices.io/patterns/communication-style/messaging.html', type: 'article', author: 'Chris Richardson', why: 'Context: why services exchange messages and the reliability issues the outbox addresses.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net/', type: 'book', author: 'Martin Kleppmann', why: 'Chapters 11 and 12 on keeping systems in sync with logs and the limits of dual writes.', free: false }
  ]
});
