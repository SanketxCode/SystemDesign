SDH.addTopic({
  id: 'idempotency-exactly-once',
  track: 'distributed',
  kind: 'concept',
  title: 'Idempotency & Exactly-Once Illusions',
  subtitle: 'You cannot deliver a message exactly once, but you can make its effect happen exactly once.',
  level: 2,
  minutes: 30,
  importance: 3,
  tags: ['idempotency', 'exactly-once', 'deduplication', 'retries', 'idempotency-key', 'kafka', 'stripe'],
  prereqs: ['distributed-fundamentals', 'retries-backoff-jitter'],
  related: ['delivery-semantics', 'outbox-pattern', 'saga-pattern', 'api-design-best-practices', 'message-queues', 'kafka-deep-dive', 'distributed-locks', 'dead-letter-backpressure', 'circuit-breaker-bulkhead'],
  summary: 'Networks lose messages and acknowledgements, so a sender must choose between possibly losing a request (at-most-once) or possibly repeating it (at-least-once). Exactly-once delivery is impossible, but exactly-once effect is achievable by combining at-least-once delivery with idempotent processing: idempotency keys, deduplication tables and transactional commits of results together with progress.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the lift button and the double charge',
      blocks: [
        { t: 'p', text: "You press the lift button and the light does not come on. Did the press register? You press again. If the system is **idempotent**, the second press is harmless: the lift is called once regardless of how many times you pressed. If it were not, you would summon two lifts. Pressing again is the natural thing to do when you are unsure, and any system that is operated by unreliable communication needs to make 'press again' safe." },
        { t: 'p', text: "Now the same story with money. A mobile app sends `POST /payments {amount: 500}`. The server charges the card and writes the row. The response packet is dropped by a flaky network. The app waits, times out, and retries. From the app's side there are only two possibilities: the server never got the first request, or the server processed it and the reply got lost. The two cases look identical, yet the correct action differs. Retry in the second case and the customer is charged twice. Give up in the first and the order is never paid for." },
        { t: 'callout', kind: 'note', title: 'Why the client cannot know', text: "This is the **Two Generals problem**: with an unreliable channel, no finite exchange of messages and acknowledgements lets both sides be certain the other received the last one. The sender of the last message can never be sure it arrived. A timeout is only a suspicion ([[failure-detection]]), never proof the request was not executed." },
        { t: 'h', text: 'Three delivery guarantees' },
        { t: 'table', head: ['Guarantee', 'Sender behaviour', 'What can go wrong', 'Typical use'], rows: [
          ['At-most-once', 'Send once, never retry.', 'Message may be lost; no duplicates.', 'Metrics, logs where loss is tolerable; UDP.'],
          ['At-least-once', 'Retry until acknowledged.', 'Message may be processed more than once.', 'The default for reliable messaging: queues, webhooks, RPC retries.'],
          ['Exactly-once', 'Every message has its effect exactly once.', 'Impossible as a delivery property over a lossy network. Achievable as an effect.', 'Payments, ledgers, inventory, billing.']
        ] },
        { t: 'p', text: "The practical resolution is a slogan worth memorising: **exactly-once effect = at-least-once delivery + idempotent processing**. Let the transport retry freely (so nothing is lost), and make the receiver tolerate duplicates (so nothing is applied twice). For the transport view of the same topic, see [[delivery-semantics]]." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: idempotent operations and idempotency keys',
      blocks: [
        { t: 'p', text: "An operation is **idempotent** if performing it many times has the same effect as performing it once: f(f(x)) = f(x). Note that this is about the *effect on state*, not the response (a second delete may return 404 instead of 200, but the state is the same)." },
        { t: 'h', text: 'Naturally idempotent vs naturally dangerous' },
        { t: 'table', head: ['Idempotent by nature', 'Not idempotent', 'Make it idempotent by'], rows: [
          ['`PUT /users/7 {name: "Asha"}` (set to a value)', '`POST /users` (create)', 'Client-chosen id, or an idempotency key'],
          ['`DELETE /orders/9`', '`POST /orders/9/cancel` that also refunds', 'Check state: cancel only if not already cancelled'],
          ['`SET balance = 900`', '`balance = balance - 100`', 'Record the transaction id; apply each id once'],
          ['Add element to a set; max(a, b)', 'Append to a list; counter++', 'Use a unique key per element; or a CRDT counter keyed by actor ([[crdts]])'],
          ['`INSERT ... ON CONFLICT DO NOTHING` with a natural key', 'Send an email; charge a card; enqueue a job', 'Dedup table consulted before the side effect']
        ], caption: 'Converting a delta into an absolute, or a blind insert into a keyed insert, often yields idempotency for free.' },
        { t: 'p', text: "HTTP codifies part of this: `GET`, `PUT`, `DELETE`, `HEAD` and `OPTIONS` are defined as idempotent, while `POST` is not. That is why retry libraries automatically retry the former but are cautious about the latter. The trouble is that the interesting operations (charge, book, send) are all `POST`." },
        { t: 'h', text: 'The idempotency key pattern (Stripe style)' },
        { t: 'p', text: "Make a non-idempotent operation idempotent by letting the **client name the attempt**. The client generates a unique key (a random UUID) for each logical operation and sends it with every attempt of that operation, typically in an `Idempotency-Key` header. The server records the key and the outcome of the first execution, and for any later request with the same key it returns the recorded outcome instead of executing again. Stripe popularised this for its payments API, and it has been proposed as an IETF HTTP header standard." },
        { t: 'steps', title: 'Server algorithm', items: [
          { title: 'Look up or claim the key', text: 'In one atomic operation (an INSERT guarded by a unique constraint on (account, key)), try to create a row with status IN_PROGRESS and a hash of the request body. If the row already exists, you are a retry.' },
          { title: 'Validate a retry', text: 'If the stored request hash differs from this request, the client reused a key for a different operation: reject with an error (a 4xx). If status is COMPLETED, return the stored status code and body without re-executing. If IN_PROGRESS, the first attempt is still running: return 409 Conflict or make the retry wait.' },
          { title: 'Execute exactly the business effect', text: 'Run the business logic. The write of the business effect and the update of the key row to COMPLETED with the saved response happen in the **same database transaction**, so either both persist or neither does.' },
          { title: 'Respond and keep the key', text: 'Return the response. Retain the key for a window long enough to cover every plausible retry (Stripe documents 24 hours), then purge.' }
        ] },
        { t: 'code', lang: 'sql', code: "CREATE TABLE idempotency_keys (\n  account_id     BIGINT      NOT NULL,\n  idem_key       TEXT        NOT NULL,           -- client UUID\n  request_hash   BYTEA       NOT NULL,           -- SHA-256 of method+path+body\n  status         TEXT        NOT NULL,           -- IN_PROGRESS | COMPLETED\n  response_code  INT,\n  response_body  JSONB,\n  locked_until   TIMESTAMPTZ,                    -- crash recovery for IN_PROGRESS\n  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),\n  PRIMARY KEY (account_id, idem_key)             -- the uniqueness that makes it work\n);\nCREATE INDEX ON idempotency_keys (created_at);   -- for the TTL purge job", caption: 'Scope keys per account so one tenant cannot collide with or probe another.' },
        { t: 'sequence', caption: 'A payment with a lost response. The retry carries the same key and receives the stored result, with no second charge.', actors: [{ id: 'c', label: 'Client' }, { id: 's', label: 'API server' }, { id: 'd', label: 'Database' }, { id: 'p', label: 'Card network' }], steps: [
          { from: 'c', to: 's', text: 'POST /charges, Idempotency-Key: 9b2f..., amount 500' },
          { from: 's', to: 'd', text: 'INSERT key (IN_PROGRESS, hash) -> inserted' },
          { from: 's', to: 'p', text: 'charge 500 (derived key: 9b2f...-charge)' },
          { from: 'p', to: 's', text: 'approved', dashed: true },
          { from: 's', to: 'd', text: 'TX: insert payment row + key COMPLETED (200, body)', note: 'one local transaction' },
          { from: 's', to: 'c', text: '200 OK (response LOST in the network)', dashed: true },
          { from: 'c', to: 'c', text: 'timeout; retry with the SAME key after backoff', dashed: true },
          { from: 'c', to: 's', text: 'POST /charges, Idempotency-Key: 9b2f..., amount 500' },
          { from: 's', to: 'd', text: 'lookup key -> COMPLETED, hash matches' },
          { from: 's', to: 'c', text: '200 OK (stored response, no second charge)', dashed: true }
        ] },
        { t: 'callout', kind: 'warn', title: 'The hard part: external side effects', text: "Calling the card network happens **outside** your database transaction. If you crash after the network call approved the charge but before committing your COMPLETED row, a retry will find IN_PROGRESS (or nothing) and may charge again. Two defences: (1) pass a deterministic idempotency key to the downstream (the card processor dedups) and (2) structure the handler into **recovery points**: record 'about to call processor' before, 'processor returned X' after, so a retry resumes from the last durable point instead of starting over. Whenever the downstream has no idempotency support, you need reconciliation (compare your records with theirs periodically)." },
        { t: 'viz', id: 'retry-backoff', caption: 'Retries are what make idempotency necessary. Watch how backoff and jitter shape the retry traffic; every one of these retries can hit a server that already did the work.' }
      ]
    },
    {
      id: 'consumers',
      title: 'Exactly-once effects in messaging',
      blocks: [
        { t: 'p', text: "Message brokers deliver at-least-once: if a consumer processes a message and crashes before acknowledging it, the broker redelivers. The consumer therefore sees duplicates and must be idempotent. There are two classic ways to achieve this, both based on storing progress atomically with the effect." },
        { t: 'h', text: 'Pattern 1: dedup table in the same transaction' },
        { t: 'p', text: "Every message carries a unique id (assigned by the producer, or derived from the topic, partition and offset). The consumer, in a single database transaction, inserts the message id into a `processed_messages` table (unique constraint) and applies the effect. A redelivered message hits the unique constraint, the insert fails, and the consumer skips it and acknowledges. Because the dedup row and the effect commit together, there is no window in which one exists without the other." },
        { t: 'code', lang: 'sql', code: "BEGIN;\n  INSERT INTO processed_messages (consumer, message_id) VALUES ('billing', 'evt_8f31')\n    ON CONFLICT DO NOTHING;           -- 0 rows inserted means duplicate\n  -- only if 1 row was inserted:\n  UPDATE accounts SET balance = balance - 500 WHERE id = 42;\nCOMMIT;\n-- then ack the message to the broker", caption: 'Dedup and effect in one transaction. If the ack is lost and the message is redelivered, the INSERT does nothing.' },
        { t: 'h', text: 'Pattern 2: store the offset with the result' },
        { t: 'p', text: "For a log-based source such as Kafka, instead of acknowledging to the broker, the consumer stores its **offset in the same transactional store as its output**. After a crash it reads the last offset from that store and resumes from there. Processing is repeated at most from the last committed point, and the output reflects each message once. This is the idea behind many exactly-once stream processors." },
        { t: 'h', text: 'Kafka: idempotent producer and transactions' },
        { t: 'list', ordered: false, items: [
          "**Idempotent producer:** the broker assigns each producer a producer id, and the producer numbers messages per partition with sequence numbers. If a send is retried after a lost ack, the broker sees the repeated sequence number and drops the duplicate. This removes duplicates caused by producer retries within a producer session.",
          "**Transactions:** a producer can write to several partitions and commit consumer offsets atomically, using a transaction coordinator and a transaction log. Consumers with `isolation.level=read_committed` see only committed messages. The classic read-process-write loop (consume from topic A, produce to topic B, commit offsets) becomes atomic, which is the basis of exactly-once processing in Kafka Streams.",
          "**The boundary:** these guarantees cover state inside Kafka. Once your consumer sends an email, calls an HTTP API or writes to an external database outside the transaction, you are back to at-least-once and need idempotency at that edge. See [[kafka-deep-dive]]."
        ] },
        { t: 'h', text: 'Producer side: the transactional outbox' },
        { t: 'p', text: "How does a service publish an event reliably when it updates its database? If it writes the row and then publishes, a crash in between loses the event; the reverse order may publish an event for a change that never committed. The **transactional outbox** writes the event to an outbox table in the same transaction as the business row; a relay process (polling or change data capture) publishes the outbox rows at-least-once, and consumers dedup. See [[outbox-pattern]] and [[change-data-capture]]." },
        { t: 'diagram', dir: 'LR', caption: 'End to end exactly-once effect from at-least-once pieces: atomic write plus outbox, at-least-once relay and broker, idempotent consumer.', nodes: [
          { id: 'svc', label: 'Service A', kind: 'service' },
          { id: 'db', label: 'DB: row + outbox', kind: 'db', sub: 'one local transaction' },
          { id: 'rel', label: 'Relay / CDC', kind: 'worker', sub: 'at-least-once' },
          { id: 'br', label: 'Broker', kind: 'stream', sub: 'at-least-once' },
          { id: 'con', label: 'Consumer B', kind: 'worker', sub: 'dedup by message id' },
          { id: 'db2', label: 'DB B: effect + dedup row', kind: 'db', sub: 'one local transaction' }
        ], edges: [
          { from: 'svc', to: 'db', label: 'write' },
          { from: 'db', to: 'rel', label: 'read outbox' },
          { from: 'rel', to: 'br', label: 'publish' },
          { from: 'br', to: 'con', label: 'deliver (maybe twice)' },
          { from: 'con', to: 'db2', label: 'apply once' }
        ] }
      ]
    },
    {
      id: 'variants',
      title: 'Variants, windows and design choices',
      blocks: [
        { t: 'compare', title: 'Where to dedup', items: [
          { name: 'Idempotency key at the API edge', pros: ['Protects every retry from clients, SDKs, proxies and load balancers.', 'Stores a replayable response, so retries look identical to clients.'], cons: ['Needs a durable key store with strong uniqueness.', 'Clients must generate and persist keys correctly.'], useWhen: 'Public or partner APIs with non-idempotent operations: payments, orders, bookings.' },
          { name: 'Dedup in the consumer by message id', pros: ['Works for any at-least-once queue.', 'Atomic with the effect when sharing a database.'], cons: ['Dedup table grows; needs retention.', 'The consumer must share a transaction with the effect.'], useWhen: 'Event-driven pipelines and sagas ([[saga-pattern]]).' },
          { name: 'Broker-level dedup', pros: ['No application code (SQS FIFO deduplication id, Kafka idempotent producer).'], cons: ['Limited window or scope; does not cover your downstream side effects.'], useWhen: 'As a first layer, never the only one.' },
          { name: 'Naturally idempotent design', pros: ['No extra storage; simplest and most robust.'], cons: ['Not always possible; requires rethinking operations as absolute set operations.'], useWhen: 'Whenever you can: prefer PUT with an id, set not increment, upsert by key.' }
        ] },
        { t: 'h', text: 'How long do you remember a key?' },
        { t: 'p', text: "A dedup store cannot grow forever, so every system has a **dedup window**. Stripe documents that idempotency keys can be removed after 24 hours. Amazon SQS FIFO queues deduplicate messages with the same deduplication id for a 5-minute interval. Kafka's idempotent producer dedups by sequence number per partition within a producer session rather than by time. The window must exceed the **longest plausible retry horizon**: client retry schedule, queue redelivery delays, dead-letter replay ([[dead-letter-backpressure]]), and manual re-drive. A message replayed from a DLQ three days later, past a 24 hour window, will be processed again." },
        { t: 'calc', title: 'Back-of-envelope: sizing an idempotency table', lines: [
          { label: 'Write requests needing keys', expr: '1,000 per second', result: '1000/s' },
          { label: 'Retention window', expr: '24 h = 86,400 s', result: '86400 s' },
          { label: 'Rows in the window', expr: '1,000 x 86,400', result: '~86 million' },
          { label: 'Bytes per row (key, hash, status, 1 KB response)', expr: '~1.2 KB', result: '1.2 KB' },
          { label: 'Table size', expr: '86.4M x 1.2 KB', result: '~100 GB' },
          { label: 'Mitigation', expr: 'partition by day, drop old partitions; store only a response hash or a reference', result: 'cheap purge' }
        ], note: 'Illustrative. Time-partitioning turns expiry into dropping a partition instead of a massive DELETE. Many teams store the response in the business table and keep only a pointer in the key table.' },
        { t: 'h', text: 'What should a retry return?' },
        { t: 'p', text: "Return the **same response** as the first attempt, including error responses that were final (for example, a card decline), so the client logic is simple and deterministic. Do not cache transient server failures that happened before any effect was committed; the client should be able to retry them for real. Stripe, for instance, replays the stored result of the first completed request, and returns an error if a retry arrives with different parameters than the original." },
        { t: 'callout', kind: 'tip', title: 'Who generates the key?', text: "The **client** (or the earliest component that creates the intent, such as the checkout page when the user presses Pay). A key generated by the server per request is useless: the retry will get a new one. Persist the key with the intent before the first attempt, so a client crash and restart still reuses it. For message pipelines, derive the id from stable facts (order id plus event type plus version) rather than random values." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Storage and a hot dependency.** Idempotency requires a durable, strongly consistent key store on the write path. Its latency adds to every protected request, and its availability bounds yours. Co-locate it with the business data so one transaction covers both.",
          "**Concurrency.** Two simultaneous requests with the same key race. The unique insert guarantees exactly one wins; the loser must wait or fail fast with 409. Never implement 'check, then insert' as two steps.",
          "**Complexity of recovery.** Crashes between external side effects and local commit need recovery points or downstream idempotency. The simple version is not enough for multi-step flows.",
          "**Replays hide bugs.** A client that reuses keys incorrectly (same key for different payloads) can cause silent skipped operations. Validate the request fingerprint and return a clear error.",
          "**It is not a lock.** An idempotency key prevents repeating one logical operation. It does not serialise different operations on the same entity; for that see [[distributed-locks]] and optimistic concurrency.",
          "**Retention versus memory.** Short windows are cheap but unsafe for long retry horizons; long windows cost storage."
        ] },
        { t: 'callout', kind: 'sde2', title: 'The honest vocabulary', text: "Say 'effectively-once' or 'exactly-once processing' rather than 'exactly-once delivery'. Interviewers listen for this. The delivery is at-least-once; the idempotent consumer makes the *effect* exactly once. Kafka's 'exactly-once semantics' is about its internal read-process-write cycle, not about the outside world." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Stripe API:** `Idempotency-Key` header on POST requests; the first result (success or failure) is stored and replayed on retries with the same key; mismatched parameters are rejected; keys can be pruned after 24 hours. The pattern was described in Stripe's engineering writing, and Brandur Leach's detailed posts on recovery points are the usual reference.",
          "**Payments in general:** PSPs such as Adyen and PayPal accept idempotency keys or merchant reference ids; banking rails use unique transaction ids and reconciliation files as the backstop.",
          "**AWS:** many APIs accept a client token (for example EC2 RunInstances `ClientToken`); SQS FIFO has deduplication ids with a 5-minute window; the Builders' Library documents making retries safe with idempotent APIs.",
          "**Kafka:** idempotent producers, transactions and `read_committed` consumers; Kafka Streams exactly-once processing built on these.",
          "**Webhooks:** providers deliver at-least-once with an event id; receivers must store processed event ids ([[webhooks]]).",
          "**Ride and food delivery apps:** a request id per trip or order so a flaky mobile connection does not create duplicate bookings.",
          "**Databases:** `INSERT ... ON CONFLICT`, upserts, conditional writes (DynamoDB `ConditionExpression`) are building blocks."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Idempotency is expected in every question that moves money, creates orders, books resources, sends notifications or consumes from a queue: payment systems, e-commerce, ticket booking, notification services, wallet, ride sharing. Bring it up proactively when you introduce retries or a message queue." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "Exactly-once delivery is impossible over an unreliable network, because a sender cannot tell a lost request from a lost acknowledgement. So I use at-least-once delivery with retries, and make processing idempotent: the client sends an idempotency key, and the server atomically records the key with the result in the same transaction as the business change, returning the stored result on retries. For queues, consumers store processed message ids in the same transaction as their effect, and producers use a transactional outbox. The effect then happens exactly once." },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**'What if two requests with the same key arrive concurrently?'** A unique insert lets one proceed; the other gets 409 or waits for the stored result.",
          "**'What if the server crashes after charging the card but before saving?'** Pass a deterministic key to the processor, use recovery points, and reconcile.",
          "**'How long do you keep keys?'** Longer than the maximum retry horizon, for example 24 hours or more; partition by time to purge cheaply.",
          "**'Is Kafka exactly-once?'** Within Kafka (idempotent producer, transactions, read_committed) yes; external effects need their own idempotency.",
          "**'What is idempotent in HTTP?'** GET, PUT, DELETE, HEAD, OPTIONS; POST is not, so add keys.",
          "**'What if the same key arrives with a different body?'** Reject: the client has a bug."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What distinguishes a strong answer', text: "Explaining the Two Generals reason, presenting the key flow with a unique-constraint claim and a single transaction, handling the external side-effect gap, and sizing the dedup window. Mentioning that idempotency belongs at every retrying hop, not only the edge." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Check-then-insert race.** SELECT to see if the key exists, then INSERT. Two concurrent requests both see 'absent'. Use the unique constraint as the arbiter.",
          "**Key row and business effect in different transactions.** A crash between them gives a charge without a key (double execution on retry) or a key without a charge (retries return success for nothing). Commit them together.",
          "**Server-generated keys.** They cannot identify the retry of the same client intent.",
          "**Retry with a new key.** SDKs or UI code that regenerate the key on each attempt defeat the mechanism. Create the key once per user intent and persist it.",
          "**Not validating the payload hash.** The same key reused for a different amount silently returns the old result.",
          "**Dedup window shorter than the retry horizon.** Replays from a dead-letter queue or a cron backfill days later duplicate effects.",
          "**Assuming the broker did the work.** Broker dedup does not cover your emails, HTTP calls or downstream databases.",
          "**Idempotent in name only.** A handler that appends a log row or increments a metric on each call is not idempotent in effect. Audit every side effect.",
          "**Caching transient failures.** Replaying a stored 503 forever forbids a legitimate retry. Store only definitive outcomes.",
          "**Skipping idempotent compensations.** In a saga, refunds and cancellations are retried too ([[saga-pattern]]).",
          "**Confusing idempotency with concurrency control.** Two different updates to the same row still need locking or version checks."
        ] }
      ]
    }
  ],
  takeaways: [
    "Over a lossy network a sender cannot tell a lost request from a lost reply, so reliable systems retry; this makes duplicates inevitable and exactly-once delivery impossible.",
    "Exactly-once effect = at-least-once delivery + idempotent processing.",
    "Idempotent means repeating has the same effect on state as doing once; prefer naturally idempotent designs (PUT, absolute values, upserts by key).",
    "An idempotency key from the client plus a unique-constraint claim, with the stored response written in the same transaction as the business effect, makes POST safe to retry.",
    "Consumers dedup by message id in the same transaction as their effect, or store offsets atomically with outputs; producers use the transactional outbox.",
    "Kafka's idempotent producer and transactions give exactly-once within Kafka; external side effects still need their own idempotency.",
    "Keep keys longer than the maximum retry horizon, validate the request fingerprint, and never cache transient failures."
  ],
  interviewQuestions: [
    { q: 'Design idempotency for a POST /payments API.', level: 'SDE-2', hint: 'Key, storage, atomicity, concurrency.', answer: [
      'Client generates a UUID Idempotency-Key per intent, persists it, and reuses it on every retry.',
      'Server inserts (account, key, request hash, IN_PROGRESS) guarded by a unique constraint; a duplicate means retry: return the stored response if COMPLETED, 409 if IN_PROGRESS, error if the hash differs.',
      'The business write and the COMPLETED update with the stored response commit in one transaction.',
      'For the external card call, pass a derived key to the processor and use recovery points; retain keys for about 24 hours and purge by partition.'
    ] },
    { q: 'Why is exactly-once delivery impossible, and what do systems like Kafka mean by exactly-once?', level: 'SDE-2', hint: 'Two Generals; scope of the guarantee.', answer: [
      'An acknowledgement can be lost, so a sender cannot distinguish "not received" from "received, ack lost"; it must retry (duplicates) or not retry (loss).',
      'Kafka exactly-once combines the idempotent producer (sequence numbers), transactions (atomic writes and offset commits) and read_committed consumers.',
      'It guarantees each input is reflected once in the output topics and state, within Kafka.',
      'Side effects outside Kafka are at-least-once unless made idempotent.'
    ] },
    { q: 'A consumer reads an order event, debits inventory, and acks. It crashes after the debit but before the ack. What happens, and how do you stop a double debit?', level: 'SDE-2', hint: 'Redelivery, atomic dedup.', answer: [
      'The broker redelivers the message, so the debit would apply twice without protection.',
      'Store the message id in a processed table with a unique constraint inside the same transaction as the inventory update; the redelivery fails the insert and is skipped and acked.',
      'Alternatively make the update idempotent by order id (inventory reservation keyed by order id).',
      'Choose the dedup retention to exceed redelivery and DLQ replay horizons.'
    ] },
    { q: 'How do you handle a crash between calling a third-party payment API and committing your local state?', level: 'SDE-3', hint: 'Downstream idempotency and recovery points.', answer: [
      'Send a deterministic idempotency key to the third party so a repeated call returns the same result instead of charging again.',
      'Persist intent before the call ("about to charge") and result after; on retry, resume from the last durable point or query the provider by key.',
      'Run a reconciliation job comparing local records with the provider reports.',
      'If the provider has no idempotency support, use an outbox plus status lookup and manual review for ambiguous cases.'
    ] }
  ],
  quiz: [
    { q: 'A client times out on POST /charges and retries with a new random Idempotency-Key. What is the result?', options: ['The server treats it as a new operation, and the customer may be charged twice', 'The server detects the duplicate by amount and card', 'The first request is cancelled automatically', 'The retry returns the original response'], answer: 0, explain: 'Idempotency keys identify the logical operation. A fresh key on each attempt is indistinguishable from a new purchase, so the server executes it again. The key must be created once per user intent and reused on retries.' },
    { q: 'Where should the idempotency key row be updated to COMPLETED relative to the business write?', options: ['After the response is sent, in a background job', 'In the same database transaction as the business write', 'Before the business write, in a separate transaction', 'Only in Redis for speed'], answer: 1, explain: 'Committing them together removes any window where the effect exists without the key (a retry would repeat it) or the key exists without the effect (a retry would claim success). A separate store breaks that atomicity.' },
    { q: 'A Kafka consumer with exactly-once processing inside Kafka also calls an external SMS API for every record. After a consumer crash and restart, what is true?', options: ['Each SMS is sent exactly once because Kafka transactions cover it', 'No SMS will be sent again', 'Kafka rolls back the SMS provider', 'Some SMS messages may be sent twice unless the SMS call is idempotent or deduplicated'], answer: 3, explain: 'Kafka transactions atomically cover reads, writes and offsets inside Kafka. An HTTP call to an SMS provider is outside that boundary, so replayed records can re-trigger it. Use a dedup key or provider idempotency.' },
    { q: 'Which operation is naturally idempotent?', options: ['POST /orders creating a new row', 'UPDATE accounts SET balance = balance - 100', 'PUT /users/7 with the full profile body', 'Appending a line to a log file'], answer: 2, explain: 'PUT sets the resource to a given state, so repeating it leaves the same state. The others create a new row, subtract again or append again on every repetition.' },
    { q: 'An idempotency table retains keys for 24 hours. A failed message is replayed from a dead-letter queue 3 days later. What can happen?', options: ['The key store rejects it as expired and nothing happens', 'The old key is gone, so the replay is treated as new and the effect may repeat', 'The replay is deduplicated by the broker', 'The message is silently dropped'], answer: 1, explain: 'Dedup only works within its retention window. Beyond it the system has no memory of the earlier success, so the effect can repeat. Windows must exceed the maximum replay horizon, or replays need another guard such as business-level uniqueness.' },
    { q: 'Two identical requests with the same key arrive at the same millisecond on two servers. What mechanism guarantees only one executes?', options: ['A unique constraint on (account, key) so only one INSERT succeeds', 'A SELECT to check for the key followed by an INSERT', 'Server-side clocks ordering the requests', 'Client-side rate limiting'], answer: 0, explain: 'A check followed by an insert is a race: both can see no row. The database unique constraint is atomic, so one insert wins and the other fails, which then returns the stored result or a 409.' }
  ],
  flashcards: [
    { front: 'Why is exactly-once delivery impossible?', back: 'Two Generals: the sender cannot distinguish a lost request from a lost acknowledgement, so it must either retry (duplicates) or not (loss).' },
    { front: 'Exactly-once effect formula', back: 'At-least-once delivery (retries) plus idempotent processing (dedup) gives each effect applied exactly once.' },
    { front: 'Idempotent operation', back: 'Repeating it has the same effect on state as running it once. PUT, DELETE, set-to-value and upsert-by-key are; POST create, increment and send-email are not.' },
    { front: 'Idempotency key pattern', back: 'Client sends a unique key with every attempt of one intent. Server atomically records key and result with the business effect; retries get the stored result.' },
    { front: 'Idempotency key table essentials', back: 'Primary key (account, key); request hash; status IN_PROGRESS/COMPLETED; stored response; created_at for TTL purge.' },
    { front: 'Consumer-side dedup', back: 'Insert the message id into a processed table with a unique constraint in the same transaction as the effect; duplicates fail the insert and are skipped.' },
    { front: 'Kafka exactly-once ingredients', back: 'Idempotent producer (producer id + sequence numbers), transactions (atomic multi-partition writes plus offset commits), read_committed consumers. Scope: inside Kafka.' },
    { front: 'Transactional outbox', back: 'Write the outgoing event to an outbox table in the same transaction as the business change; a relay publishes it at-least-once.' },
    { front: 'Dedup window', back: 'How long keys are remembered (Stripe about 24 h, SQS FIFO 5 min). It must exceed the maximum retry and replay horizon.' }
  ],
  resources: [
    { title: 'Designing robust and predictable APIs with idempotency', url: 'https://stripe.com/blog/idempotency', type: 'article', author: 'Stripe', why: 'The canonical write-up of idempotency keys, retries and why they matter for payments.', free: true },
    { title: 'Idempotent requests (Stripe API reference)', url: 'https://docs.stripe.com/api/idempotent_requests', type: 'docs', author: 'Stripe', why: 'Concrete semantics: key lifetime, replayed results, parameter mismatch errors.', free: true },
    { title: 'Making retries safe with idempotent APIs', url: 'https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/', type: 'article', author: 'AWS Builders Library', why: 'Client tokens, semantic equivalence of responses and testing idempotency.', free: true },
    { title: 'Exactly-once Semantics are Possible: Here is How Kafka Does it', url: 'https://www.confluent.io/blog/exactly-once-semantics-are-possible-heres-how-apache-kafka-does-it/', type: 'article', author: 'Neha Narkhede', why: 'Idempotent producer and transactions explained by the people who built them.', free: true },
    { title: 'You Cannot Have Exactly-Once Delivery', url: 'https://bravenewgeek.com/you-cannot-have-exactly-once-delivery/', type: 'article', author: 'Tyler Treat', why: 'Clear argument for why delivery cannot be exactly-once and what to do instead.', free: true }
  ],
  viz: ['retry-backoff']
});
