SDH.addTopic({
  id: 'event-sourcing',
  track: 'messaging',
  kind: 'concept',
  title: 'Event Sourcing',
  subtitle: 'Store the facts that happened, not the state they produced, and derive everything else by replay.',
  level: 3,
  minutes: 35,
  importance: 2,
  tags: ['event-sourcing', 'event-store', 'aggregate', 'snapshot', 'projection', 'upcasting', 'gdpr', 'audit'],
  prereqs: ['cqrs', 'event-driven-architecture'],
  related: ['outbox-pattern', 'change-data-capture', 'kafka-deep-dive', 'saga-pattern', 'domain-driven-design', 'idempotency-exactly-once', 'lambda-kappa', 'stream-processing'],
  summary: 'Event sourcing persists an entity as an append-only sequence of immutable events instead of overwriting its current state. Current state, read models and audit trails are all derived by replaying events. It gives a perfect history and easy rebuilds, but costs event versioning, snapshots, harder deletion and a steep learning curve, so it suits ledger-like domains and not general CRUD.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: a bank statement, not a balance',
      blocks: [
        { t: 'p', text: "Open any bank's app. The balance is 4,200. How did it get there? A normal CRUD design stores `accounts(id=42, balance=4200)` and every deposit or withdrawal runs `UPDATE accounts SET balance = ...`. The previous values are gone. If the balance is wrong, you cannot say when it went wrong or why, unless someone remembered to build an audit table, and then you have two sources of truth that can disagree." },
        { t: 'p', text: "Accountants solved this centuries ago: the **ledger**. You never erase an entry. You append `+5000 salary`, `-300 groceries`, `-500 rent`. The balance is not stored; it is the sum of the entries. A mistake is fixed by appending a correcting entry, never by erasing, so the history is complete and trustworthy." },
        { t: 'p', text: "**Event sourcing** applies that idea to software state. Instead of storing the current state of an entity, store the sequence of **events** (facts that happened, named in the past tense) that led to it. Current state is a left fold over the events: start from empty and apply each in order." },
        { t: 'callout', kind: 'analogy', title: 'Git, not a file share', text: "A shared folder keeps only the latest version of each file. Git keeps every commit and the current checkout is derived from them. Event sourcing is Git for your domain entities: the log is the truth, the working copy is a convenience you can always recompute." },
        { t: 'h', text: 'What goes wrong without it' },
        { t: 'list', ordered: false, items: [
          "**Lost intent.** `status = CANCELLED` does not say whether the customer cancelled, fraud detection did, or a timeout did. The event `OrderCancelled{reason: PAYMENT_TIMEOUT}` does.",
          "**Audit as an afterthought.** Compliance asks who changed this address and when. With CRUD you search logs; with an event log the answer is the data.",
          "**Dual writes.** You update state and also publish a notification; one succeeds and the other fails. In event sourcing the event is the write, and everything else is derived from it.",
          "**No time travel.** 'What did this customer's cart look like before the bug at 14:03?' is unanswerable once overwritten."
        ] }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: events, aggregates, the event store',
      blocks: [
        { t: 'p', text: "The vocabulary, each term defined once:" },
        { t: 'list', ordered: false, items: [
          "**Event**: an immutable record of something that already happened, past tense, with a type, a payload, a timestamp and metadata (who, correlation id). `MoneyDeposited{amount: 5000}`. Events are never edited or deleted in the normal course of operation.",
          "**Aggregate**: the consistency boundary from [[domain-driven-design]]: a cluster of objects, such as one `Account`, that is always changed as a unit and whose invariants (balance may not go below zero) are enforced together. In event sourcing, each aggregate instance owns one **stream** of events.",
          "**Event store**: a database specialized for appending events to streams and reading a stream back in order. Its key operation is *append with an expected version*.",
          "**Command**: a request to do something, which may be rejected. A command handler loads the aggregate, decides, and on success emits new events.",
          "**Projection** (read model): a view derived by folding events, often into a separate store for querying ([[cqrs]])."
        ] },
        { t: 'h', text: 'Running example: a bank account' },
        { t: 'p', text: "Account 42 has this event stream. Versions are positions within the stream:" },
        { t: 'table', head: ['Version', 'Event', 'Payload', 'Balance after'], rows: [
          ['1', 'AccountOpened', 'owner=Asha, currency=INR', '0'],
          ['2', 'MoneyDeposited', 'amount=5000', '5000'],
          ['3', 'MoneyWithdrawn', 'amount=300', '4700'],
          ['4', 'MoneyWithdrawn', 'amount=500', '4200'],
          ['5', 'WithdrawalRejected', 'amount=9000, reason=INSUFFICIENT_FUNDS', '4200']
        ], caption: 'The balance column is not stored anywhere. It is recomputed by folding versions 1..N.' },
        { t: 'p', text: "Note version 5. A rejected withdrawal is itself a fact and might matter for fraud analysis, so recording it is a modelling choice. Rejections of invalid commands are often not stored; failed business outcomes that matter are." },
        { t: 'code', lang: 'js', caption: 'Rehydrating an aggregate and handling a command. The state is private; only events change it.', code: "class Account {\n  constructor() { this.balance = 0; this.version = 0; this.open = false; }\n\n  // Fold: pure, no I/O, no clock, no randomness. Replay depends on this.\n  apply(ev) {\n    switch (ev.type) {\n      case 'AccountOpened':  this.open = true; break;\n      case 'MoneyDeposited': this.balance += ev.amount; break;\n      case 'MoneyWithdrawn': this.balance -= ev.amount; break;\n    }\n    this.version++;\n  }\n\n  // Decide: validate against current state, return NEW events (do not mutate).\n  withdraw(amount) {\n    if (!this.open) throw new Error('closed');\n    if (amount > this.balance) return [{ type: 'WithdrawalRejected', amount, reason: 'INSUFFICIENT_FUNDS' }];\n    return [{ type: 'MoneyWithdrawn', amount }];\n  }\n}\n\nasync function handleWithdraw(store, id, amount) {\n  const events = await store.readStream(id);        // [e1..eN]\n  const acc = new Account();\n  events.forEach(e => acc.apply(e));                // rehydrate\n  const fresh = acc.withdraw(amount);               // decide\n  // Optimistic concurrency: fails if someone appended after version N.\n  await store.append(id, fresh, { expectedVersion: acc.version });\n}" },
        { t: 'p', text: "The `expectedVersion` argument is the heart of concurrency control. Two withdrawals of 4000 race against balance 4200. Both read version 4, both decide they are fine, both try to append at expected version 4. The store accepts the first and rejects the second with a version conflict; the loser reloads, sees the balance is 200, and now rejects the withdrawal. No locks, no lost update." },
        { t: 'sequence', caption: 'Command handling with optimistic concurrency on a stream.',
          actors: [ { id: 'c', label: 'Client' }, { id: 'h', label: 'Command handler' }, { id: 's', label: 'Event store' }, { id: 'p', label: 'Projector' } ],
          steps: [
            { from: 'c', to: 'h', text: 'Withdraw(account 42, 500)' },
            { from: 'h', to: 's', text: 'read stream "account-42"', note: 'returns versions 1..3' },
            { from: 'h', to: 'h', text: 'fold events -> balance 4700; decide', note: 'validates the invariant' },
            { from: 'h', to: 's', text: 'append MoneyWithdrawn, expectedVersion=3' },
            { from: 's', to: 'h', text: 'ok, new version 4', dashed: true },
            { from: 'h', to: 'c', text: 'accepted', dashed: true },
            { from: 's', to: 'p', text: 'new event delivered (async)' },
            { from: 'p', to: 'p', text: 'update balance view / emit notifications' }
          ] },
        { t: 'diagram', dir: 'LR', caption: 'Write path appends to the event store; everything else is derived and rebuildable.',
          nodes: [
            { id: 'cmd', label: 'Command handler', kind: 'service' },
            { id: 'es', label: 'Event store', kind: 'db', sub: 'append-only streams' },
            { id: 'snap', label: 'Snapshot store', kind: 'storage', sub: 'optional' },
            { id: 'bus', label: 'Event bus', kind: 'stream' },
            { id: 'p1', label: 'Balance projection', kind: 'worker' },
            { id: 'p2', label: 'Search projection', kind: 'worker' },
            { id: 'q', label: 'Query API', kind: 'service' },
            { id: 'rd', label: 'Read stores', kind: 'db' }
          ],
          edges: [
            { from: 'cmd', to: 'es', label: 'append' },
            { from: 'es', to: 'snap', label: 'every N events', dashed: true },
            { from: 'es', to: 'bus', label: 'publish' },
            { from: 'bus', to: 'p1' },
            { from: 'bus', to: 'p2' },
            { from: 'p1', to: 'rd' },
            { from: 'p2', to: 'rd' },
            { from: 'q', to: 'rd' }
          ] }
      ]
    },
    {
      id: 'replay-snapshots',
      title: 'Replay, snapshots and projections',
      blocks: [
        { t: 'h', text: 'Replay' },
        { t: 'p', text: "Because state is a pure fold over events, you can **replay** the log to answer new questions. Want a new report of average deposit size by month? Write a new projection and run it from event 1. Found a bug in the balance projection? Fix the code, drop the view, replay. Want to debug a customer's problem? Replay their stream up to the moment before the bug into a test environment. This is the single most valuable property of the pattern and the reason teams adopt it." },
        { t: 'h', text: 'Snapshots' },
        { t: 'p', text: "Rehydrating by reading the whole stream is fine for an account with 200 events and absurd for an entity with 2 million. A **snapshot** is a saved copy of the aggregate state at some version. To load, read the latest snapshot (say, at version 1000) and fold only the events after it. Typical policy: snapshot every N events (say every 100 to 1000) or when a stream exceeds some length, written asynchronously by a background job." },
        { t: 'compare', title: 'Rehydration strategies', items: [
          { name: 'Replay from event 1', pros: ['Simplest; no snapshot code or schema', 'Always reflects current fold logic'], cons: ['Load time grows linearly with stream length', 'Every event ever must still be foldable'], useWhen: 'Streams stay short by design (accounts, orders, bookings with tens to hundreds of events).' },
          { name: 'Snapshot + tail', pros: ['Bounded load time', 'Old events can be archived from the hot store'], cons: ['Snapshot schema must be versioned too', 'A buggy snapshot silently persists wrong state; keep the ability to discard and rebuild'], useWhen: 'Long-lived aggregates, or load latency matters.' }
        ] },
        { t: 'callout', kind: 'tip', title: 'Short streams are a design choice', text: "Most event-sourcing pain with long streams comes from modelling a whole customer or a whole warehouse as one aggregate. Model small aggregates (one order, one cart, one shipment). A good rule: if a stream routinely exceeds a few thousand events, reconsider the boundary before adding snapshots." },
        { t: 'h', text: 'Projections' },
        { t: 'p', text: "A projection subscribes to the event stream (a per-stream subscription, the global log, or a Kafka topic) and maintains a read model. Two flavors matter. A **catch-up** projection reads from a stored checkpoint position and moves forward; it must persist the checkpoint **atomically with the read-model update**, or a crash will skip or double-apply events. A **live** projection (in-memory, for the process only) is derived at startup. Almost every real system uses catch-up projections with idempotent updates, exactly as in [[cqrs]]." },
        { t: 'code', lang: 'sql', caption: 'Checkpoint and view updated in one transaction: exactly-once effect from at-least-once delivery.', code: "BEGIN;\n  -- apply MoneyWithdrawn(42, 500) at global position 9171\n  UPDATE balance_view SET balance = balance - 500 WHERE account_id = 42;\n  UPDATE projection_checkpoint SET position = 9171 WHERE name = 'balance_view';\nCOMMIT;\n-- On restart, resume from position 9171. If the txn rolled back, neither change is visible." },
        { t: 'h', text: 'Ordering and the global log' },
        { t: 'p', text: "Within one stream (one aggregate), order is total: version 4 follows version 3. Across streams, ordering is looser. Some event stores offer a global position, which is convenient but becomes a single serialization point at scale. Kafka gives per-partition order, so key events by aggregate id and ensure each stream lives in one partition ([[kafka-deep-dive]]). Design projections so they depend on per-entity order only." },
        { t: 'viz', id: 'kafka-partitions', caption: 'Events keyed by aggregate id land on one partition, which is how per-stream ordering is preserved at scale.' }
      ]
    },
    {
      id: 'schema-evolution',
      title: 'Schema evolution, upcasting and the deletion problem',
      blocks: [
        { t: 'p', text: "Here is the part that surprises teams in year two. Events are immutable, but your understanding of the domain is not. A year from now you will want `MoneyDeposited` to carry a `currency` and a `channel`. The old events lack them and you cannot rewrite history, because the history is the source of truth." },
        { t: 'h', text: 'Strategies for changing events' },
        { t: 'list', ordered: false, items: [
          "**Weak schema + defaults.** Add optional fields; code treats missing fields as defaults. Works for additive changes. Use a format that supports evolution (Avro or Protobuf with a schema registry, or tolerant JSON).",
          "**Upcasting.** On read, a chain of small functions converts `MoneyDeposited v1` to `v2` to `v3` in memory before the aggregate or projection sees it. The store is untouched; only the current version of the event exists in domain code. This is the standard answer.",
          "**New event type.** Instead of mutating the meaning of `AddressChanged`, introduce `AddressCorrected` or `AddressChangedV2` and handle both. Cheap and explicit for semantic changes.",
          "**Copy-and-transform migration.** Stream the whole log through a transformer into a new store, then switch. Powerful (it can split or merge events) but heavy, and it effectively rewrites history, so keep the original until verified.",
          "**Never edit in place.** Mutating stored events breaks audit guarantees, invalidates snapshots and projections' checkpoints, and defeats the reason for the pattern."
        ] },
        { t: 'code', lang: 'js', caption: 'An upcaster chain: old events are lifted to the current shape on read.', code: "const upcasters = {\n  'MoneyDeposited:1': e => ({ ...e, v: 2, currency: 'INR' }),         // v1 had no currency\n  'MoneyDeposited:2': e => ({ ...e, v: 3, channel: e.channel ?? 'UNKNOWN' })\n};\nfunction upcast(e) {\n  let cur = e;\n  while (upcasters[`${cur.type}:${cur.v ?? 1}`]) cur = upcasters[`${cur.type}:${cur.v ?? 1}`](cur);\n  return cur;\n}" },
        { t: 'p', text: "Treat event schemas like a public API: they are consumed by projections, other services, and your future self. Name events as business facts (`OrderPlaced`), not data diffs (`OrderTableRowInserted`), because the former survives refactors of storage and the latter does not." },
        { t: 'h', text: 'The GDPR deletion problem' },
        { t: 'p', text: "Privacy law such as GDPR gives people a right to erasure of personal data. An append-only immutable log is in direct tension with that. You cannot simply delete a user's events, because aggregate state, projections and downstream consumers depend on them. Established techniques, none perfect:" },
        { t: 'table', head: ['Technique', 'How it works', 'Costs'], rows: [
          ['Crypto-shredding', 'Encrypt personal fields per data subject with a key stored outside the log. To erase, delete the key; the ciphertext remains but is unreadable.', 'Key management; need reads to cope with missing keys; legal acceptance of "unreadable" should be confirmed by counsel; derived stores must be handled too'],
          ['Keep PII out of events', 'Events carry only a `customerId` reference; personal data lives in a normal mutable store you can delete from.', 'Requires discipline; some events inherently contain PII (addresses, names); loses self-containedness of the log'],
          ['Tombstone + rewrite', 'Append a `PersonalDataErased` event; a compaction job rewrites old events, blanking the fields.', 'Violates immutability, breaks snapshots/checksums, and replicas/backups must be rewritten too'],
          ['Short retention + archive streams', 'Close and delete whole streams after the legal retention window, using a start-new-stream-with-carry-forward pattern.', 'Needs aggregate design that supports it; not all data can be dropped']
        ], caption: 'Prefer references over embedded PII, and crypto-shredding where embedding is unavoidable. Plan this on day one; retrofitting is miserable.' },
        { t: 'callout', kind: 'warn', title: 'Backups and copies', text: "Erasure is not finished until downstream read models, search indexes, Kafka topics, data-lake copies and backups are handled. With crypto-shredding, destroying the key makes every encrypted copy (log, topics, backups) unreadable at once, which is the main reason it is popular. Read models and search indexes that stored the decrypted values still have to be purged or rebuilt." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and when NOT to use it',
      blocks: [
        { t: 'table', head: ['Advantage', 'Cost'], rows: [
          ['Complete, trustworthy audit trail by construction', 'You must design events carefully; bad event design is permanent'],
          ['Temporal queries and time-travel debugging', 'Event versioning and upcasting forever'],
          ['New read models can be built from history', 'Eventual consistency between events and projections (see [[cqrs]])'],
          ['Natural integration: the events are the integration contract', 'Events leak internal model if you publish them raw; use separate integration events'],
          ['Avoids dual writes: the append is the one write', 'GDPR deletion is hard'],
          ['Optimistic concurrency gives lock-free writes per aggregate', 'Ad-hoc queries ("all accounts with balance > 1000") need projections; no SQL on current state'],
          ['Pairs with domain modelling that captures intent', 'Steep learning curve; tooling and talent are rarer than for CRUD']
        ] },
        { t: 'h', text: 'Do not use event sourcing when' },
        { t: 'list', ordered: false, items: [
          "**The domain is CRUD.** User profiles, settings, product catalogs: nobody asks what the profile looked like in March. Store state.",
          "**You only want an audit log.** An append-only audit table or CDC into a log ([[change-data-capture]]) gives most of that value without making events the source of truth.",
          "**You only want to publish events.** That is [[event-driven-architecture]] plus an [[outbox-pattern]]. You can emit events from a state-based system.",
          "**Strong cross-aggregate transactions dominate.** Event sourcing makes single-aggregate consistency cheap and everything across aggregates [[saga-pattern]]-like and eventual.",
          "**Heavy PII and deletion needs** with no appetite for crypto-shredding.",
          "**The team cannot yet operate async pipelines** with replay, lag monitoring and idempotent consumers.",
          "**The whole company is told to adopt it.** Apply it to the aggregates where history is the product (ledger, order lifecycle, claims, shipments), not everywhere."
        ] },
        { t: 'callout', kind: 'sde2', title: 'Event sourcing is not event-driven architecture', text: "Event-driven architecture is how services communicate (publish and subscribe to events). Event sourcing is how one service stores its own state (as a log of events). You can have either without the other. Confusing them is the most common mistake in interviews." },
        { t: 'h', text: 'Failure modes' },
        { t: 'list', ordered: false, items: [
          "**Version conflict storms** on hot aggregates: many writers to one stream retry in a loop. Shard the aggregate or batch commands.",
          "**Poison event** that a projector cannot apply blocks the stream. Needs retry limits and dead-lettering ([[dead-letter-backpressure]]).",
          "**Fold logic changes** that silently alter old state. Folding code must stay backward compatible with every historical event, forever, or be versioned.",
          "**Huge streams** that make rehydration slow: fix with smaller aggregates, then snapshots.",
          "**Event store as a queue.** Using a store as a general-purpose message broker leads to custom consumer tracking and scaling headaches."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**EventStoreDB** (now branded Kurrent): a database built for event sourcing, with streams, optimistic concurrency via expected revision, projections and catch-up subscriptions.",
          "**Axon Framework / Axon Server** (Java): command bus, event store and projection tooling for DDD-style event-sourced systems.",
          "**Marten** (.NET) uses PostgreSQL as an event store; **Akka Persistence** and Lagom use the pattern for actors.",
          "**Kafka as an event log.** Many teams use Kafka topics with long or unlimited retention as the event backbone (not log compaction, which keeps only the latest record per key and would destroy an event history). It handles ordering per partition and fan-out well; it lacks per-stream optimistic concurrency, so teams often keep authoritative append in a database and use Kafka for distribution ([[kafka-deep-dive]]).",
          "**Relational databases as event stores.** A table `events(stream_id, version, type, payload, ...)` with a unique constraint on `(stream_id, version)` gives optimistic concurrency for free. This is a common pragmatic start.",
          "**Ledger-like systems everywhere.** Double-entry accounting, payment processors' transaction logs, and databases' own write-ahead logs are event sourcing in spirit: the log is truth, tables are derived views. Version control (Git) is the same idea in another domain."
        ] },
        { t: 'code', lang: 'sql', caption: 'A minimal relational event store. The unique key is the concurrency guard.', code: "CREATE TABLE events (\n  global_pos  BIGSERIAL PRIMARY KEY,\n  stream_id   TEXT        NOT NULL,\n  version     INT         NOT NULL,\n  type        TEXT        NOT NULL,\n  payload     JSONB       NOT NULL,\n  meta        JSONB       NOT NULL DEFAULT '{}',\n  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),\n  UNIQUE (stream_id, version)      -- second writer at the same version fails\n);\n-- Append: INSERT ... (stream 'account-42', version 4, ...). Conflict => retry from reload." },
        { t: 'p', text: "One caveat for this design: `BIGSERIAL` values can be assigned out of commit order, so a projector that reads 'everything after position N' can skip a row that commits late. Careful implementations handle gaps (for example by waiting or tracking transaction visibility). It is a real source of subtle projection bugs." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Bring up event sourcing sparingly, when the problem is a ledger, an audit-critical workflow, or requires reconstructing past state: payments, wallets, order lifecycle, trading, inventory movements. Interviewers like candidates who propose it for the right part of the design and say 'plain state for everything else'." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "Instead of storing current state, event sourcing stores an append-only log of immutable events per aggregate, like a bank ledger. State is a fold over events; read models are projections built by consumers, which makes audit, time travel and rebuilds easy. Writes use optimistic concurrency on an expected stream version. I would add snapshots for long streams, version events with upcasters, keep PII out of events or crypto-shred it for GDPR, and pair it with CQRS for queries. The cost is complexity and eventual consistency, so I would use it for ledger-like domains and keep ordinary CRUD as plain state." },
        { t: 'h', text: 'Likely follow-ups' },
        { t: 'list', ordered: false, items: [
          "**Two concurrent withdrawals on one account?** Expected-version append; loser retries after reload.",
          "**Stream has 5 million events?** Wrong aggregate boundary first; then snapshots.",
          "**How do you fix a wrong event?** Append a compensating or correcting event; never edit.",
          "**Event format changed?** Upcasting chain, new event types, schema registry.",
          "**GDPR?** References instead of PII, crypto-shredding, handle downstream copies.",
          "**How do other services learn of changes?** Publish integration events through an outbox or from the store's subscription; do not expose raw internal events as the public contract.",
          "**Why not just an audit table?** Audit tables are written alongside state and can disagree with it; the log being the state removes that class of bug, but if you only need audit, a table or CDC is cheaper."
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Treating events as CRUD diffs.** `AccountUpdated{balance: 4200}` throws away intent. Events should be business facts.",
          "**Impure fold.** Calling a clock, random generator or an external service inside `apply` makes replay non-deterministic. Take timestamps and ids from the event.",
          "**Putting decisions in the fold.** `apply` only records what happened. Validation belongs in the decide step, before the event exists.",
          "**Publishing internal events as the public API.** Consumers couple to your internals. Map to stable integration events.",
          "**Large aggregates.** A single stream for a whole tenant causes long rehydration and write contention.",
          "**Reading from a projection to make a write decision** without accepting staleness. Decide on the aggregate, not a view.",
          "**No plan for schema change or deletion** before the first production event. Both are far cheaper to design in than to retrofit.",
          "**Assuming exactly-once.** Subscriptions are at-least-once; make projections and side effects idempotent ([[idempotency-exactly-once]])."
        ] }
      ]
    }
  ],
  takeaways: [
    'Event sourcing stores an entity as an append-only sequence of immutable, past-tense business events; current state is a fold over them, and read models are projections.',
    'Concurrency is handled by appending with an expected stream version: the second of two racing writers gets a conflict and must reload and re-decide.',
    'Replay is the superpower: rebuild or add read models, debug historical state, and fix projection bugs by re-running the log.',
    'Keep aggregates small so streams stay short; add snapshots (state at version N plus the tail) only when rehydration actually gets slow.',
    'Events live forever, so plan versioning: additive fields, upcasting on read, new event types, and a schema registry. Never mutate stored events.',
    'GDPR erasure conflicts with immutability; use references instead of PII in events, or crypto-shred per-subject keys, and remember downstream copies.',
    'Event sourcing is not event-driven architecture and not CQRS. It is a storage choice, justified only when history is a first-class requirement.',
    'For plain CRUD or just an audit trail, store state and use an audit table or CDC; event sourcing adds large permanent complexity.'
  ],
  interviewQuestions: [
    { q: 'Design the persistence for a digital wallet using event sourcing. How do you handle concurrent debits?', level: 'SDE-2', hint: 'Stream per wallet, expected version, invariant on balance.',
      answer: ['One stream per wallet; events WalletOpened, Credited, Debited, DebitRejected; balance is a fold.', 'Command handler loads stream (snapshot + tail), checks balance >= amount, appends with expectedVersion.', 'Racing debits: unique (stream, version) makes one fail; it reloads and re-decides, so overdraft is impossible without locks.', 'Idempotency key in event metadata to dedupe client retries.', 'Balance view and statements are projections; hot wallets (merchant) may need sharded sub-ledgers.'] },
    { q: 'What problems does event sourcing introduce that CRUD does not?', level: 'SDE-3', hint: 'Think about time: the log outlives your code.',
      answer: ['Schema evolution of immutable events: upcasting, versioned types, registry.', 'Deleting personal data (GDPR): references, crypto-shredding, downstream copies.', 'Eventual consistency of projections; read-after-write UX handling.', 'Rehydration cost: small aggregates, snapshots.', 'Fold logic must stay compatible with all history; operational skill gap, tooling, ad-hoc querying.'] },
    { q: 'How would you add event sourcing to just the order lifecycle while the rest of the system stays relational?', level: 'SDE-2', hint: 'Apply per bounded context and publish integration events.',
      answer: ['Order aggregate stream in a relational event table or a dedicated store; other contexts remain CRUD.', 'Outbox/subscription publishes stable integration events (OrderPlaced, OrderShipped) to Kafka for other services.', 'Order list and search are projections; customer profile stays plain state.', 'Cross-context workflows use sagas.', 'Justify: order history, cancellation reasons and disputes are product features.'] },
    { q: 'Explain the difference between event sourcing, CQRS and event-driven architecture.', level: 'SDE-2', hint: 'Storage vs model split vs communication.',
      answer: ['Event sourcing: how one service persists state (log of events).', 'CQRS: separate write and read models; can use any write store.', 'EDA: services communicate by publishing and reacting to events; works with any storage.', 'They combine well but are independent; adopt each only for its own reason.'] }
  ],
  quiz: [
    { q: 'Two clients each withdraw 4,000 from account 42 (balance 4,200, stream at version 4) at the same instant. Both handlers read version 4 and decide the withdrawal is valid. What prevents an overdraft?', options: ['A distributed lock held for the duration of the request', 'The append with expectedVersion=4: the second append fails with a conflict and its handler reloads and re-decides', 'The projection that updates the balance view rejects negative balances', 'Events are idempotent so the second one is ignored'], answer: 1, explain: 'Optimistic concurrency on the stream version guarantees only one of the two appends succeeds. The loser re-reads, sees balance 200, and rejects. Projections are downstream and too late; events are not automatically idempotent.' },
    { q: 'Your aggregate stream holds 3 million events and loading an order takes seconds. What is the best first diagnosis?', options: ['The event store needs more shards', 'The aggregate boundary is probably too large; consider smaller aggregates, then snapshots', 'Switch to storing current state and delete the events', 'Replay on a faster CPU'], answer: 1, explain: 'Huge streams usually signal a modelling error such as one stream per tenant. Fixing the boundary is the root cause; snapshots help but treat the symptom. Dropping events gives up the pattern, and hardware does not fix linear growth.' },
    { q: 'A year in, `MoneyDeposited` must gain a mandatory `currency` field, but ten million old events lack it. What is the standard approach?', options: ['Run an UPDATE over all stored events to add currency', 'Delete old events and regenerate them from the balance', 'Write an upcaster that adds a default currency to v1 events when they are read', 'Make the projection ignore events without currency'], answer: 2, explain: 'Upcasting converts old versions to the current shape on read, leaving history untouched. Rewriting in place breaks immutability, audit guarantees and checkpoints; ignoring events produces wrong balances.' },
    { q: 'A user exercises the right to erasure but their name and address are embedded in thousands of immutable events across several streams, Kafka topics and search indexes. Which design would have made this tractable?', options: ['Storing personal fields encrypted with a per-user key, then deleting the key (crypto-shredding)', 'Marking the user inactive with a flag in the latest event', 'Keeping Kafka retention at seven days only', 'Relying on database backups to restore a clean copy'], answer: 0, explain: 'Destroying a per-subject key renders every encrypted copy unreadable at once, including copies in topics and backups. Projections and search indexes that hold decrypted plaintext must still be purged or rebuilt. A flag does not erase anything and short retention only covers one copy. Better still is keeping PII out of events entirely.' },
    { q: 'A team wants to use event sourcing for its user-profile service so it can publish ProfileChanged events to other services. What is the most accurate response?', options: ['Good fit; any service that publishes events must be event sourced', 'Publishing events does not require event sourcing; an outbox from a normal database does that with far less complexity', 'Event sourcing is required to use Kafka', 'Use CQRS instead, because it publishes events natively'], answer: 1, explain: 'Event-driven communication and event-sourced storage are independent. A state-based service can emit events reliably through an outbox or CDC. Profiles rarely need history as a feature, so the cost is not justified.' },
    { q: 'A projector that builds a balance view crashes after updating the view but before saving its checkpoint, then restarts. What prevents the last event from being applied twice?', options: ['Nothing; applying twice is harmless for balances', 'The view update and checkpoint are written in one transaction, or the update is idempotent via per-entity version checks', 'The event store deletes events after delivery', 'Kafka exactly-once makes the second delivery impossible'], answer: 1, explain: 'Balances are not naturally idempotent, so double application corrupts them. Atomic commit of view plus checkpoint, or version checks, makes the effect exactly-once on top of at-least-once delivery. Event stores keep events, and broker guarantees do not cover the view database.' }
  ],
  flashcards: [
    { front: 'Event sourcing', back: 'Persist state as an append-only sequence of immutable events; derive current state by folding them. The log is the source of truth.' },
    { front: 'Aggregate', back: 'A consistency boundary (e.g. one Account) whose invariants are enforced together; in ES each aggregate instance owns one event stream.' },
    { front: 'Expected version', back: 'The stream version a writer last saw. The store rejects an append if the stream has advanced, giving lock-free optimistic concurrency.' },
    { front: 'Snapshot', back: 'A saved copy of aggregate state at version N so rehydration loads the snapshot plus only later events. An optimization, not the source of truth.' },
    { front: 'Projection', back: 'A read model built by folding events, with a checkpoint saved atomically with the view update. Rebuildable by replay.' },
    { front: 'Upcasting', back: 'Converting old event versions to the current shape in memory when reading, via a chain of small transforms; stored events stay untouched.' },
    { front: 'Crypto-shredding', back: 'Encrypt personal data per subject and delete the key to erase; all copies of the ciphertext become unreadable. Common answer to GDPR in immutable logs.' },
    { front: 'Event vs command', back: 'A command is a request that may be rejected (WithdrawMoney). An event is a fact that already happened (MoneyWithdrawn).' },
    { front: 'ES vs EDA vs CQRS', back: 'ES: how one service stores state. EDA: how services communicate via events. CQRS: separate read and write models. Independent, often combined.' },
    { front: 'When not to use ES', back: 'CRUD domains, when you only need an audit log or to publish events, heavy PII with no erasure plan, or teams not ready for async operations.' }
  ],
  resources: [
    { title: 'Event Sourcing', url: 'https://martinfowler.com/eaaDev/EventSourcing.html', type: 'article', author: 'Martin Fowler', why: 'The classic short definition, with the idea of rebuilding state from events and its trade-offs.', free: true },
    { title: 'Event Sourcing pattern (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing', type: 'docs', author: 'Microsoft', why: 'Covers snapshots, idempotency, consistency issues and when not to use it.', free: true },
    { title: 'Pattern: Event sourcing', url: 'https://microservices.io/patterns/data/event-sourcing.html', type: 'article', author: 'Chris Richardson', why: 'Event sourcing in microservices, including the relation to sagas and publishing events.', free: true },
    { title: 'Turning the database inside-out with Apache Samza', url: 'https://www.confluent.io/blog/turning-the-database-inside-out-with-apache-samza/', type: 'article', author: 'Martin Kleppmann', why: 'Explains why the log is the primary record and tables and caches are derived views.', free: true },
    { title: 'Kurrent (EventStoreDB): event sourcing', url: 'https://www.kurrent.io/event-sourcing', type: 'docs', author: 'Kurrent', why: 'Vendor view of streams, projections and subscriptions from a purpose-built event store.', free: true }
  ],
  viz: ['kafka-partitions']
});
