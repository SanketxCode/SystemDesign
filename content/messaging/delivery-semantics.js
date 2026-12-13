SDH.addTopic({
  id: 'delivery-semantics',
  track: 'messaging',
  kind: 'concept',
  title: 'Delivery Semantics: At-Most/Least/Exactly-Once',
  subtitle: 'What a messaging system really promises when networks drop acks and processes crash, and how to get "exactly once" as an effect rather than a delivery.',
  level: 2,
  minutes: 35,
  importance: 3,
  tags: ['at-least-once', 'at-most-once', 'exactly-once', 'idempotency', 'ack', 'deduplication', 'offsets'],
  prereqs: ['message-queues', 'pub-sub'],
  related: ['idempotency-exactly-once', 'kafka-deep-dive', 'outbox-pattern', 'dead-letter-backpressure', 'event-driven-architecture', 'saga-pattern', 'time-and-clocks', 'cs-payment-system'],
  summary: 'At-most-once may lose messages, at-least-once may duplicate them, and true exactly-once delivery is impossible across an unreliable network. What systems offer instead is at-least-once delivery plus idempotent processing, giving exactly-once effects. Where you place the ack relative to the side effect decides which failure you get, and Kafka transactions give exactly-once only inside Kafka.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the lost "got it"',
      blocks: [
        { t: 'p', text: "You send a friend a text: 'Transfer the 5,000 rupees?' Your phone shows no reply. Did the message never arrive? Did it arrive and the reply get lost? Did your friend see it and do the transfer, and the confirmation vanish? From your side these three worlds look identical: silence. You have two choices. **Send the text again**, risking that your friend transfers twice. **Do not send again**, risking that nothing happens at all. There is no third option that is free." },
        { t: 'p', text: "This is the core of messaging reliability. Between a sender and a receiver there is a network that can drop, delay and duplicate packets, and either side can crash at any moment. A sender that does not get an acknowledgement cannot tell **'the message was lost'** from **'the message was processed and the ack was lost'**. Every messaging system has to pick a policy for that moment, and the policies have names." },
        { t: 'table', head: ['Semantics', 'Policy on silence', 'Failure you accept', 'Plain meaning'], rows: [
          ['At-most-once', 'Do not retry', 'Message loss', 'Delivered zero or one times'],
          ['At-least-once', 'Retry until acked', 'Duplicates', 'Delivered one or more times'],
          ['Exactly-once', 'Retry, and make duplicates harmless', 'None visible, at the cost of machinery', 'Effect happens once']
        ] },
        { t: 'callout', kind: 'note', title: 'Why "exactly-once delivery" is a trap phrase', text: "It is a relative of the Two Generals problem: over an unreliable channel, two parties cannot be certain they agree that a message was received. A system can therefore guarantee that a message is *delivered* at most once or at least once, never exactly once. What you can get is **exactly-once processing effects**: duplicates may be delivered, but processing them changes nothing the second time. Vendors that advertise 'exactly-once' mean this, within a defined scope. Always ask 'exactly-once of what, between which components?'" }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: three failure timelines',
      blocks: [
        { t: 'p', text: "A consumer's life per message has three steps: **receive** the message, **do the work** (side effect: write a row, charge a card, send an email), and **ack** (tell the broker it is done so it is not redelivered). The order of the last two decides the semantics. Use a running example: an `OrderPaid` message must add a loyalty point to a user's account (`points = points + 1`)." },
        { t: 'h', text: 'At-most-once: ack first, then work' },
        { t: 'sequence', caption: 'Ack before processing. A crash between ack and the write loses the message forever, and nothing complains.', actors: [{ id: 'b', label: 'Broker' }, { id: 'c', label: 'Consumer' }, { id: 'd', label: 'Database' }], steps: [
          { from: 'b', to: 'c', text: 'deliver m-501 (OrderPaid user 9)' },
          { from: 'c', to: 'b', text: 'ack m-501', note: 'broker deletes m-501' },
          { from: 'c', to: 'c', text: 'CRASH before the write' },
          { from: 'c', to: 'd', text: 'points = points + 1 (never runs)', dashed: true },
          { from: 'b', to: 'c', text: 'next message m-502 (m-501 is gone)' }
        ] },
        { t: 'p', text: "Result: user 9 never gets the point. Cheap and fast, zero duplicates, possible loss. This is appropriate for data where loss is cheaper than duplicates or latency: metrics samples, click telemetry, live location pings where the next one supersedes the last, Redis Pub/Sub notifications. In Kafka it is committing offsets before processing (auto-commit can do this by accident if you hand records to another thread and keep polling)." },
        { t: 'h', text: 'At-least-once: work first, then ack' },
        { t: 'sequence', caption: 'Work before ack. A crash after the write but before the ack causes redelivery, so the write happens twice.', actors: [{ id: 'b', label: 'Broker' }, { id: 'c', label: 'Consumer' }, { id: 'd', label: 'Database' }], steps: [
          { from: 'b', to: 'c', text: 'deliver m-501 (OrderPaid user 9)' },
          { from: 'c', to: 'd', text: 'points = points + 1 (commit)' },
          { from: 'c', to: 'c', text: 'CRASH before ack' },
          { from: 'b', to: 'b', text: 'ack timeout / visibility timeout expires' },
          { from: 'b', to: 'c', text: 'redeliver m-501 to the restarted consumer' },
          { from: 'c', to: 'd', text: 'points = points + 1 (second time)', note: 'user 9 now has 2 points for one order' },
          { from: 'c', to: 'b', text: 'ack m-501' }
        ] },
        { t: 'p', text: "Result: nothing is lost, but the point was added twice. This is the **default** of SQS standard queues, RabbitMQ with manual ack, Google Pub/Sub, Kafka with commit-after-processing, and nearly every serious broker. Duplicates also come from the producer side: a producer sends, the broker stores, the ack is lost, the producer retries, and the broker now holds the message twice (Kafka's idempotent producer exists to stop this, [[kafka-deep-dive]]). They also come from rebalances, visibility timeouts that are shorter than the job, and operators replaying a queue." },
        { t: 'h', text: 'Exactly-once effect: at-least-once plus idempotence' },
        { t: 'p', text: "An operation is **idempotent** if running it twice has the same effect as running it once. `points = points + 1` is not. `INSERT ... ON CONFLICT DO NOTHING` keyed on the message id is. The trick is to make the **dedupe record and the side effect commit atomically** in one local database transaction, so there is no window where one exists without the other." },
        { t: 'code', lang: 'sql', caption: 'Idempotent consumer. processed_messages and the business write share one transaction.', code: "CREATE TABLE processed_messages (\n  consumer   text        NOT NULL,\n  message_id text        NOT NULL,\n  processed_at timestamptz NOT NULL DEFAULT now(),\n  PRIMARY KEY (consumer, message_id)\n);\n\nBEGIN;\n  INSERT INTO processed_messages (consumer, message_id)\n  VALUES ('loyalty', 'm-501')\n  ON CONFLICT DO NOTHING;\n  -- if 0 rows were inserted this message was already handled: ROLLBACK and ack\n  UPDATE users SET points = points + 1 WHERE id = 9;\nCOMMIT;\n-- then ack m-501 to the broker" },
        { t: 'sequence', caption: 'Redelivery is now harmless: the second attempt hits the primary key and does nothing.', actors: [{ id: 'b', label: 'Broker' }, { id: 'c', label: 'Consumer' }, { id: 'd', label: 'Database' }], steps: [
          { from: 'b', to: 'c', text: 'deliver m-501' },
          { from: 'c', to: 'd', text: 'TX: insert processed(m-501) + points+1, commit' },
          { from: 'c', to: 'c', text: 'CRASH before ack' },
          { from: 'b', to: 'c', text: 'redeliver m-501' },
          { from: 'c', to: 'd', text: 'TX: insert processed(m-501) -> conflict', note: 'already processed: skip business write' },
          { from: 'c', to: 'b', text: 'ack m-501' }
        ] },
        { t: 'p', text: "The system has delivered the message twice and processed it effectively once. This is what 'exactly-once' honestly means. Related topic: [[idempotency-exactly-once]] covers API-level idempotency keys; the consumer-side version here is sometimes called the **inbox pattern** or **idempotent receiver**." },
        { t: 'h', text: 'Where does the message id come from?' },
        { t: 'list', ordered: false, items: [
          "**A natural business key**: `order-881:payment-captured` is stable across producer retries. Best, because it also dedupes duplicate publishes.",
          "**A producer-assigned unique id** (UUID or ULID, [[id-generation]]) set once when the event is created and kept on every retry. Not a broker-assigned id: the broker may assign a new one to a re-sent copy.",
          "**Broker coordinates** (topic, partition, offset). Stable for redelivery of the same record, but not across a producer's duplicate publish, which lands at a new offset."
        ] },
        { t: 'p', text: "How long do you keep dedupe records? As long as a duplicate could possibly arrive: the broker retention plus replay allowance. Common choices are days to weeks, with a TTL cleanup job. A bounded window is a trade-off: a duplicate arriving after expiry slips through." }
      ]
    },
    {
      id: 'variants',
      title: 'Variants: how real systems provide each level',
      blocks: [
        { t: 'table', head: ['System', 'Default', 'Tools for stronger guarantees', 'Scope and limits'], rows: [
          ['Kafka', 'At-least-once with acks=all and commit-after', 'Idempotent producer (no producer-retry duplicates per partition and session); transactions with read_committed; Streams exactly_once_v2', 'Exactly-once covers Kafka-to-Kafka read-process-write. External sinks need idempotence.'],
          ['Amazon SQS standard', 'At-least-once, best-effort order', 'Your own dedupe', 'Occasional duplicates are documented behaviour.'],
          ['Amazon SQS FIFO', 'Exactly-once processing in the sense of deduplication', 'MessageDeduplicationId or content hash; dedup window of 5 minutes; message group id for order', 'Dedup only within the window; the consumer can still process twice after a visibility timeout expiry.'],
          ['RabbitMQ', 'At-least-once with manual ack and publisher confirms; at-most-once with auto-ack', 'Publisher confirms on the producer side; consumer dedupe', 'Redelivered flag helps but does not dedupe.'],
          ['Google Pub/Sub', 'At-least-once', 'Exactly-once delivery option for pull subscriptions (single region, uses ack ids)', 'Even then, processing side effects must be safe against rare reprocessing paths such as failed acks.'],
          ['Redis Pub/Sub, core NATS', 'At-most-once', 'Redis Streams, NATS JetStream for at-least-once; JetStream has a deduplication window by message id', 'Core modes lose messages to disconnected subscribers.'],
          ['Pulsar', 'At-least-once', 'Producer deduplication by sequence id; transactions', 'Scope similar to Kafka.']
        ] },
        { t: 'h', text: 'Kafka exactly-once in detail, and where it ends' },
        { t: 'p', text: "Kafka's story has two layers ([[kafka-deep-dive]]). The **idempotent producer** assigns a producer id and per-partition sequence numbers, so a retried batch is recognised and dropped by the broker. **Transactions** then let one atomic unit contain output records to several topics **and** the input offsets that were consumed: `sendOffsetsToTransaction` ties 'I have read up to offset 100' to 'and here is what I produced from it'. Consumers with `read_committed` never see output from aborted transactions. If the app crashes mid-way, the transaction aborts, the offset does not advance, the input is reread, and the output of the failed attempt is invisible. Net effect: consume-transform-produce happens exactly once." },
        { t: 'diagram', dir: 'LR', caption: 'Inside the dashed boundary Kafka can make read, process and write atomic. Anything outside it (database, HTTP, email) is not covered.', nodes: [
          { id: 'in', label: 'Topic: orders', kind: 'stream' },
          { id: 'app', label: 'Transactional processor', kind: 'service', sub: 'consume, transform, produce' },
          { id: 'out', label: 'Topic: enriched-orders', kind: 'stream' },
          { id: 'off', label: 'Offset commit', kind: 'stream', sub: '__consumer_offsets' },
          { id: 'db', label: 'External database', kind: 'db', sub: 'outside the transaction' },
          { id: 'api', label: 'Email API', kind: 'external', sub: 'outside the transaction' }
        ], edges: [
          { from: 'in', to: 'app', label: 'read' },
          { from: 'app', to: 'out', label: 'write (txn)' },
          { from: 'app', to: 'off', label: 'commit (txn)' },
          { from: 'app', to: 'db', label: 'write: may repeat', dashed: true },
          { from: 'app', to: 'api', label: 'call: may repeat', dashed: true }
        ], groups: [{ label: 'Kafka transaction boundary', nodes: ['in', 'app', 'out', 'off'] }] },
        { t: 'h', text: 'When the sink is a database' },
        { t: 'p', text: "There are three reliable patterns for external sinks, in rough order of preference." },
        { t: 'list', ordered: true, items: [
          "**Idempotent write.** Upsert by key (`INSERT ... ON CONFLICT DO UPDATE`), set absolute values instead of increments, or `UPDATE ... WHERE version = n`. No dedupe table needed because repeating is harmless by construction.",
          "**Dedupe table in the same transaction** as above. Works for any side effect that lives in that database.",
          "**Offsets stored with the data.** The consumer writes its Kafka offset into the same DB transaction as the result and, on start, seeks to the stored offset rather than the committed one. The database becomes the source of truth for progress, giving effective exactly-once even though Kafka never learns of it."
        ] },
        { t: 'p', text: "For side effects that are not in your database (charging a card via a third-party API, sending an SMS), pass an **idempotency key** to the downstream call so that the downstream deduplicates. Stripe-style APIs accept an `Idempotency-Key` header exactly for this. If the downstream offers nothing, you need to record intent before the call, check status after a timeout, and accept that some operations can only be made 'safe to repeat', not 'exactly once' (the saga world, [[saga-pattern]])." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: choosing the level and its cost',
      blocks: [
        { t: 'compare', title: 'Choosing semantics', items: [
          { name: 'At-most-once', pros: ['Lowest latency and simplest.', 'No duplicates, no dedupe state.', 'Fire-and-forget producers, no retries.'], cons: ['Loss is silent and unrecoverable.', 'Hard to audit what went missing.'], useWhen: 'High-volume telemetry, ephemeral signals, data that is quickly superseded, where a gap is cheaper than a duplicate.' },
          { name: 'At-least-once + idempotent consumer', pros: ['No loss and bounded duplicates that are neutralised.', 'Works with nearly every broker and any sink.', 'Easy to reason about and test (replay twice).'], cons: ['You must design idempotency per handler and manage dedupe storage and TTL.', 'Extra write per message (dedupe row).', 'Side effects outside your DB need downstream idempotency keys.'], useWhen: 'The default for business events: orders, payments, inventory, notifications with idempotent providers.' },
          { name: 'Broker-level exactly-once (Kafka transactions, SQS FIFO dedup)', pros: ['Removes the dedupe code for in-broker pipelines.', 'Atomic multi-topic outputs and offset commit.'], cons: ['Scope-limited to the broker (or a window); does not cover external effects.', 'Throughput and latency cost from transaction coordination; read_committed adds latency.', 'False sense of safety if the boundary is misunderstood.'], useWhen: 'Kafka-to-Kafka stream processing, aggregations where double counting is unacceptable ([[stream-processing]]).' }
        ] },
        { t: 'h', text: 'The ack placement decision, in one picture' },
        { t: 'table', head: ['Crash happens...', 'Ack before work', 'Ack after work', 'Ack after work + idempotent handler'], rows: [
          ['Before the ack and before the work (message just received)', 'Nothing acked yet, so redelivered, work done once', 'Redelivered, work done once', 'Redelivered, work done once'],
          ['After ack, before work (only ack-first)', 'Message lost', 'not applicable', 'not applicable'],
          ['After work, before ack (only ack-last)', 'not applicable', 'Redelivered, work done twice', 'Redelivered, second run is a no-op'],
          ['After ack and work', 'Fine', 'Fine', 'Fine']
        ], caption: 'The only cell that hurts data is "ack first, crash before work". The only cell that duplicates is "work first, crash before ack". Idempotence defuses the second.' },
        { t: 'callout', kind: 'warn', title: 'Duplicate scenarios people forget', text: "Consumer is slow and the visibility timeout or max.poll.interval expires while it is still working. A rebalance reassigns the partition while the old owner is mid-batch. The producer retries after a timeout that actually succeeded. An operator redrives a DLQ. A deploy kills pods mid-message. All produce duplicates with no bug and no crash in your code." },
        { t: 'h', text: 'Ordering interacts with duplicates' },
        { t: 'p', text: "A dedupe table solves exact duplicates but not reordering. Message A (set status SHIPPED) and message B (set status CANCELLED) can arrive swapped after retries. Defences: carry a **version or sequence number** per entity and apply only if it is newer (`UPDATE ... WHERE version < :v`), design events to be commutative, or key by entity so that one consumer sees them in order ([[kafka-deep-dive]], [[message-queues]])." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Payments.** Card processors and wallets accept idempotency keys so that a client or worker retry cannot double charge; internally, ledger entries carry a unique transaction id and a primary-key constraint ([[cs-payment-system]], [[cs-digital-wallet]]).",
          "**Order and inventory pipelines** use at-least-once queues with idempotent consumers keyed on order id, and compensations for the rest ([[saga-pattern]]).",
          "**Metrics and logging pipelines** commonly choose at-most-once or loosely at-least-once and tolerate gaps and a few duplicates, because aggregates are approximate anyway ([[cs-metrics-monitoring]]).",
          "**Stream aggregations** (click counts, ad billing) use Kafka transactions or Flink checkpoints with transactional sinks to avoid double counting ([[stream-processing]], [[cs-ad-click-aggregator]]).",
          "**Outbox and CDC pipelines** are at-least-once by construction; consumers must be idempotent ([[outbox-pattern]], [[change-data-capture]])."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "State the semantics out loud whenever a message crosses a boundary in your design. Interviewers listen for 'at-least-once with idempotent consumers'. The phrase 'exactly-once' without a qualifier tends to trigger a probing follow-up, so be ready." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "\"Exactly-once delivery is impossible over an unreliable network, because the sender cannot tell a lost message from a lost ack. So I use at-least-once delivery, ack after the work is durable, and make the consumer idempotent: a dedupe key in the same DB transaction as the side effect, or an upsert. That gives exactly-once effects. Kafka transactions give exactly-once inside Kafka only; for the database write I still use an idempotent sink. For external APIs I pass an idempotency key.\"" },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**'Where do you get the id for dedupe?'** A producer-assigned unique id or a business key that stays stable across retries; not the broker's delivery id.",
          "**'How long do you keep dedupe records?'** At least broker retention plus replay window; TTL cleanup; mention the late duplicate risk.",
          "**'What if the dedupe store and the side effect are different systems?'** Then you cannot make them atomic locally: use an idempotency key at the downstream, or outbox/saga with compensation.",
          "**'What does Kafka exactly-once cover?'** Read-process-write between Kafka topics via idempotent producer plus transactions and read_committed; not external effects.",
          "**'Which would you pick for metrics?'** At-most-once or relaxed at-least-once, since loss of a sample is cheaper than the dedupe machinery."
        ] },
        { t: 'callout', kind: 'warn', title: 'Trap answers', text: "'Kafka gives exactly-once so we do not need to worry about duplicates' (scope ignored). 'Use a distributed lock to make it exactly-once' (locks can expire and still duplicate). 'Retry with a random delay until it works' without any idempotence." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Non-idempotent increments** (`balance = balance + x`) driven by at-least-once messages. Prefer absolute values, versioned updates or a ledger of entries with unique ids.",
          "**Dedupe check outside the transaction.** 'SELECT then INSERT' races between two concurrent consumers; use a unique constraint and let the database arbitrate.",
          "**Dedupe on the wrong id.** Using a freshly generated UUID per attempt defeats dedupe; the id must be stable across retries.",
          "**Auto-ack, or auto-commit while work runs on other threads.** Offsets or acks advance before the side effect happens: silent loss on crash.",
          "**Assuming FIFO plus dedupe equals no duplicates.** SQS FIFO's window is 5 minutes and a visibility timeout expiry still reprocesses.",
          "**Idempotent handler, non-idempotent downstream.** Your database write is safe, but the email is sent twice. Put the email in the transaction as an outbox row and dedupe on send.",
          "**Dedupe store grows forever.** Add a TTL and an index; size it for your retention.",
          "**Treating 'effectively once' as free.** Each message costs a dedupe write and a transaction; measure it."
        ] }
      ]
    }
  ],
  takeaways: [
    'A sender that gets no ack cannot tell a lost message from a lost ack, so the system must choose between retrying (duplicates) and not retrying (loss).',
    'At-most-once acks before work and can lose messages; at-least-once acks after work and can duplicate; true exactly-once delivery is impossible.',
    'Exactly-once effect equals at-least-once delivery plus an idempotent consumer, with the dedupe record and side effect committed atomically.',
    'The dedupe id must be stable across retries: a business key or producer-assigned id, not a per-attempt value.',
    'Kafka transactions plus idempotent producers give exactly-once for Kafka-to-Kafka processing only; databases and APIs need idempotent writes or keys.',
    'Duplicates arise from consumer crashes, rebalances, expired visibility timeouts, producer retries and operator replays, not just bugs.',
    'Dedupe handles duplicates, not reordering; use per-entity versions or key-based ordering.'
  ],
  interviewQuestions: [
    { q: 'Is exactly-once delivery possible? How do real systems get "exactly-once"?', level: 'SDE-2', hint: 'Two Generals, then effects not delivery.', answer: ['Not as delivery: a sender cannot distinguish a lost message from a lost ack, so it must retry (duplicates) or not (loss).', 'Systems provide at-least-once delivery plus idempotent processing, giving exactly-once effects within a scope.', 'Examples: dedupe table in the same DB transaction, upserts, idempotency keys, Kafka transactions for Kafka-to-Kafka.', 'Always qualify the scope of the guarantee.'] },
    { q: 'Design an idempotent consumer that credits a wallet from a payment event.', level: 'SDE-2', hint: 'Atomic dedupe plus effect.', answer: ['Event carries a stable id (payment id).', 'In one DB transaction: insert into processed_events with a unique key on (consumer, event id); if it conflicts, skip; otherwise insert a ledger entry or update the balance.', 'Ack after commit; redelivery hits the unique key and is a no-op.', 'Mention version checks for reordering, TTL on dedupe rows, and ledger entries instead of mutable balances.'] },
    { q: 'What does Kafka exactly-once cover and where does it stop?', level: 'SDE-2', hint: 'Consume-transform-produce.', answer: ['Idempotent producer removes retry duplicates per partition and producer session.', 'Transactions atomically write outputs and commit input offsets; read_committed consumers hide aborted output.', 'Stops at the Kafka boundary: DB writes, HTTP calls and emails can repeat.', 'For those use idempotent sinks, dedupe tables, idempotency keys, or store offsets with the data.'] },
    { q: 'A consumer processes a message, writes to the DB, and crashes before acking. Walk through what happens under at-least-once and how you make the second delivery safe.', level: 'SDE-1', hint: 'Redelivery and idempotence.', answer: ['Broker times out (visibility timeout or session) and redelivers.', 'Without protection the write repeats; with a unique message id in the same transaction the repeat is detected and skipped.', 'Then ack so the message is removed.'] }
  ],
  quiz: [
    { q: 'A consumer commits its Kafka offset first, then writes to the database, then crashes during the write. What semantics did you get?', options: ['At-least-once', 'Exactly-once, because Kafka transactions cover it', 'Exactly-once, because the offset was committed', 'At-most-once: the record is not redelivered, so the write may never happen'], answer: 3, explain: 'Committing before the work means the broker considers the record done. A crash before the write loses the effect. Transactions do not cover external databases, and a committed offset says nothing about the write having happened.' },
    { q: 'You use SQS standard and your handler does UPDATE users SET points = points + 1. Which is the most likely production bug?', options: ['Users occasionally receive two points for a single event', 'Messages are silently dropped', 'Messages arrive encrypted', 'The queue blocks forever'], answer: 0, explain: 'SQS standard is at-least-once, so an occasional duplicate is expected, and increments are not idempotent. Fix with a dedupe key in the same transaction, a ledger with unique ids, or set-based updates.' },
    { q: 'Which message id is correct for deduplication?', options: ['A UUID generated fresh each time the producer retries', 'The broker-assigned offset of whichever copy arrived', 'A business key or id assigned once when the event is created and reused on retries', 'The consumer thread id'], answer: 2, explain: 'The id must be identical across every retry or duplicate publish, otherwise duplicates look like different messages. Offsets differ for each re-published copy, and thread ids are unrelated to the message.' },
    { q: 'A Kafka Streams app reads topic A, enriches, and writes to topic B with exactly_once_v2. It also calls a payment API per record. What can happen?', options: ['The payment is charged exactly once, guaranteed by Kafka', 'The payment API call may repeat after a failure and retry, since it is outside the Kafka transaction', 'The transaction refuses to start', 'The API call is automatically deduplicated by the broker'], answer: 1, explain: 'Kafka transactions only cover Kafka writes and offset commits. After an abort the record is reprocessed and the API call runs again unless the API accepts an idempotency key.' },
    { q: 'In an idempotent consumer, why must the dedupe insert and the business write be in the same transaction?', options: ['To make the code shorter', 'Because SQL requires it', 'To avoid needing an index', 'So that a crash cannot leave a dedupe row without the effect, or the effect without a dedupe row'], answer: 3, explain: 'If they were separate, a crash between them either marks the message processed without doing the work (loss) or does the work without recording it (duplicate on retry). One transaction makes the pair atomic.' },
    { q: 'SQS FIFO has a 5 minute deduplication window. The producer retries the same MessageDeduplicationId 20 minutes later. What happens?', options: ['SQS drops it as a duplicate', 'SQS rejects with an error', 'SQS accepts it as a new message; deduplication only applies inside the window', 'The message goes to the DLQ'], answer: 2, explain: 'Deduplication is bounded by the window. After 5 minutes the same id is treated as new, so end-to-end idempotency in the consumer is still needed for late retries.' }
  ],
  flashcards: [
    { front: 'At-most-once', back: 'Ack (or commit) before processing; never retry. May lose messages, never duplicates. Good for telemetry.' },
    { front: 'At-least-once', back: 'Process, then ack; retry until acked. No loss, possible duplicates. The default of most brokers.' },
    { front: 'Why is exactly-once delivery impossible?', back: 'Over an unreliable channel a sender cannot distinguish a lost message from a lost ack (Two Generals), so it must pick retry or not.' },
    { front: 'Exactly-once effect', back: 'At-least-once delivery plus idempotent processing: duplicates arrive but changing state a second time is prevented.' },
    { front: 'Idempotent receiver / inbox pattern', back: 'Record processed message ids in the same DB transaction as the side effect; skip messages whose id is already present.' },
    { front: 'Kafka EOS scope', back: 'Idempotent producer plus transactions (offsets and output atomic) for Kafka-to-Kafka only. External systems need their own idempotency.' },
    { front: 'Common sources of duplicates', back: 'Crash before ack, visibility timeout shorter than the job, rebalance, producer retry after lost ack, DLQ redrive, replay.' },
    { front: 'Dedupe window', back: 'How long you remember processed ids. Must exceed the maximum time a duplicate can arrive; bounded, so late duplicates can slip through.' },
    { front: 'How to handle reordering with dedupe?', back: 'Carry a per-entity version or sequence number and apply updates only if newer, or partition by entity key so one consumer sees them in order.' }
  ],
  resources: [
    { title: 'Exactly-once Semantics are Possible: Here is How Apache Kafka Does it', url: 'https://www.confluent.io/blog/exactly-once-semantics-are-possible-heres-how-apache-kafka-does-it/', type: 'article', author: 'Neha Narkhede (Confluent)', why: 'The authoritative explanation of what Kafka means by exactly-once and its boundaries.', free: true },
    { title: 'Kafka Documentation: Message Delivery Semantics', url: 'https://kafka.apache.org/documentation/#semantics', type: 'docs', author: 'Apache Kafka', why: 'Short, precise description of at-most, at-least and exactly-once in Kafka, including the consumer commit placement.', free: true },
    { title: 'Enterprise Integration Patterns: Idempotent Receiver', url: 'https://www.enterpriseintegrationpatterns.com/patterns/messaging/IdempotentReceiver.html', type: 'article', author: 'Gregor Hohpe, Bobby Woolf', why: 'The canonical name and shape of the consumer-side dedupe pattern.', free: true },
    { title: 'Amazon SQS FIFO queues', url: 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues.html', type: 'docs', author: 'AWS', why: 'Exactly how deduplication ids, the 5 minute window and message groups behave.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net/', type: 'book', author: 'Martin Kleppmann', why: 'Chapters 8 and 11 on unreliable networks, end-to-end idempotence and exactly-once in stream processing.', free: false }
  ]
});
