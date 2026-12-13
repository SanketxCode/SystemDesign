SDH.addTopic({
  id: 'saga-pattern',
  track: 'distributed',
  kind: 'concept',
  title: 'Saga Pattern',
  subtitle: 'Replace one big atomic transaction with a chain of small ones, and an undo for each step.',
  level: 3,
  minutes: 35,
  importance: 3,
  tags: ['saga', 'compensation', 'orchestration', 'choreography', 'microservices', 'workflow'],
  prereqs: ['distributed-transactions', 'outbox-pattern'],
  related: ['idempotency-exactly-once', 'event-driven-architecture', 'data-management-microservices', 'task-scheduling-workflows', 'retries-backoff-jitter', 'observability', 'message-queues', 'event-sourcing'],
  summary: 'A saga splits a business transaction that spans services into a sequence of local transactions. If a step fails, previously completed steps are undone by compensating transactions. Sagas keep services autonomous and available, at the price of no isolation, eventual consistency, and the need to design every action as idempotent with a meaningful undo.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: booking a trip',
      blocks: [
        { t: 'p', text: "You plan a trip. You book the flight, then the hotel, then a rental car. The car company has nothing available. You cannot make the flight and hotel bookings 'never have happened', because those companies already confirmed them, charged your card and sent emails. What you do is **cancel the hotel and cancel the flight**, accepting that a cancellation is not time travel: you may lose a booking fee, and the airline's records show both a booking and a cancellation. The trip as a whole did not happen, but the **steps along the way were real**." },
        { t: 'p', text: "That is a **saga**. The term comes from a 1987 paper by Hector Garcia-Molina and Kenneth Salem about long-lived database transactions: instead of holding locks for the whole duration, break the work into a sequence of smaller transactions T1, T2, ..., Tn, each of which commits on its own, and for each step define a **compensating transaction** C1, C2, ... that semantically undoes its effects. If Tk fails, run C(k-1), ..., C1 in reverse order." },
        { t: 'h', text: 'Why we need it' },
        { t: 'p', text: "In a monolith with one database, placing an order is one transaction: insert the order, decrement stock, record the payment, and commit. In a microservice architecture each of these belongs to a different service with its own database ([[data-management-microservices]]). You can no longer wrap them in a single ACID transaction, and [[distributed-transactions]] (2PC) are usually the wrong tool: payment gateways cannot take part, locks cross the network, and every service must be up. Without any coordination you get the worst of both worlds: the order is created, the payment succeeds, and the inventory call times out. Now what?" },
        { t: 'callout', kind: 'note', title: 'Saga vs ACID in one line', text: "A database transaction guarantees *atomicity and isolation*: all or nothing, and nobody sees the middle. A saga guarantees only *eventual atomicity*: either all steps complete or the compensations eventually run. During execution other requests **can see the intermediate state**. This lack of isolation is the central design challenge." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: forward steps, compensations, and a log',
      blocks: [
        { t: 'p', text: "A saga is defined by an ordered list of steps. Each step has a **forward action** (a local transaction in one service) and, if needed, a **compensation**. A coordinator, either a dedicated orchestrator or the chain of services themselves, advances the saga step by step and records progress." },
        { t: 'h', text: 'Running example: placing an order' },
        { t: 'p', text: "Order 881: customer buys 2 units of SKU-9 for 1,999 rupees. Four services take part: **Order**, **Inventory**, **Payment** and **Shipping**." },
        { t: 'table', head: ['Step', 'Service', 'Forward action (local transaction)', 'Compensation', 'Kind'], rows: [
          ['T1', 'Order', 'Create order 881 with status PENDING', 'Set status CANCELLED', 'Compensable'],
          ['T2', 'Inventory', 'Reserve 2 x SKU-9 for order 881', 'Release the reservation', 'Compensable'],
          ['T3', 'Payment', 'Capture 1,999 on the customer card', 'Refund 1,999', 'Pivot'],
          ['T4', 'Shipping', 'Create shipment for order 881', 'none: retried until it succeeds', 'Retriable'],
          ['T5', 'Order', 'Set status CONFIRMED and emit OrderConfirmed', 'none: retried until it succeeds', 'Retriable']
        ], caption: 'Order matters. Steps that can fail for business reasons come early; steps that cannot be undone come late.' },
        { t: 'h', text: 'Three kinds of step' },
        { t: 'list', ordered: false, items: [
          "**Compensable steps** can be undone by a compensating transaction. They come first. Reserving stock is compensable by releasing it.",
          "**The pivot step** is the point of no return. If it succeeds, the saga will run to completion; if it fails, the saga compensates everything before it. Here we treat capturing the payment as the pivot: once the customer has paid, the business commits to fulfilling the order. Pivots are a design choice, often the step that is expensive or impossible to reverse.",
          "**Retriable steps** come after the pivot. They must be able to succeed eventually, so they are retried forever (with [[retries-backoff-jitter]]) rather than compensated. Creating a shipment and flipping the order to CONFIRMED are of this kind: they must be idempotent and must not have business-level reasons to fail."
        ] },
        { t: 'callout', kind: 'tip', title: 'Ordering heuristic', text: "Put the steps most likely to fail first and the hardest to undo last. Validate cheaply (does the product exist, is the user eligible), reserve resources (stock hold with expiry), then do the irreversible thing (charge), then do things that only need to be repeated until they work (ship, notify). Sending an email cannot be un-sent, so it belongs after the pivot." },
        { t: 'h', text: 'Compensation is not rollback' },
        { t: 'p', text: "A database rollback erases uncommitted changes as if they never happened. A compensation runs *after commit*, and other things may already have happened. The refund of a captured payment does not erase the charge; the customer sees both lines on the statement and a processor fee may remain. A released inventory reservation might arrive after another order took the last unit. So compensations must be designed per step, in business terms, and they can themselves fail and must be retried until they succeed." },
        { t: 'viz', id: 'saga-flow', caption: 'Inject a failure at any step and watch the compensations run in reverse order. Try failing the pivot, then failing a compensation.' },
        { t: 'h', text: 'Failure at each step' },
        { t: 'table', head: ['Failure', 'What the saga does', 'Final state'], rows: [
          ['T1 fails (cannot create order)', 'Nothing to compensate. Return an error.', 'No order'],
          ['T2 fails (out of stock)', 'Run C1: mark order CANCELLED. Notify customer.', 'Order CANCELLED, no stock held, no charge'],
          ['T3 fails (card declined)', 'Run C2 (release stock) then C1 (cancel order).', 'Order CANCELLED, stock free'],
          ['T3 times out (outcome unknown)', 'Query the payment service by idempotency key (see below) to learn if it captured; then continue or compensate.', 'Depends on the answer, never double-charged'],
          ['T4 fails transiently (shipping API down)', 'Past the pivot: retry with backoff. Customer is already charged; order stays PAID until shipment exists.', 'Eventually SHIPPED'],
          ['T4 fails permanently (address unservicable)', 'Should have been validated before the pivot, since retriable steps are meant not to fail for business reasons. If it happens anyway: a separate, designed exception branch refunds through C3 and cancels.', 'Refunded and cancelled'],
          ['Orchestrator crashes mid-saga', 'On restart it reads persisted saga state and resumes at the last unfinished step; re-sent commands are deduplicated.', 'Same as no crash'],
          ['A compensation fails (refund API down)', 'Retry indefinitely with backoff, then alert a human or park in a manual queue.', 'Stuck but visible']
        ], caption: 'A good saga design has a documented answer for every row.' }
      ]
    },
    {
      id: 'variants',
      title: 'Orchestration vs choreography',
      blocks: [
        { t: 'p', text: "Two ways to drive a saga forward. They differ in who knows the whole flow." },
        { t: 'h', text: 'Orchestration: a conductor holds the script' },
        { t: 'p', text: "A **saga orchestrator** (a service or a workflow engine) owns the state machine. It sends a command to each participant, waits for the reply or event, persists the new state, then sends the next command or the compensations. Participants know nothing about the saga; they just handle commands such as ReserveStock and ReleaseStock." },
        { t: 'diagram', dir: 'LR', caption: 'Orchestration: the orchestrator is the only component that knows the full sequence and keeps the saga state.', nodes: [
          { id: 'api', label: 'Checkout API', kind: 'gateway' },
          { id: 'orch', label: 'Saga orchestrator', kind: 'service', sub: 'state machine + saga log' },
          { id: 'order', label: 'Order service', kind: 'service' },
          { id: 'inv', label: 'Inventory service', kind: 'service' },
          { id: 'pay', label: 'Payment service', kind: 'service' },
          { id: 'ship', label: 'Shipping service', kind: 'service' }
        ], edges: [
          { from: 'api', to: 'orch', label: 'start saga' },
          { from: 'orch', to: 'order', label: 'commands', bidir: true },
          { from: 'orch', to: 'inv', label: 'commands', bidir: true },
          { from: 'orch', to: 'pay', label: 'commands', bidir: true },
          { from: 'orch', to: 'ship', label: 'commands', bidir: true }
        ] },
        { t: 'h', text: 'Choreography: services react to each other events' },
        { t: 'p', text: "There is no central brain. Each service publishes an event when it finishes its local transaction, and the next service subscribes to it. The flow is implicit in the subscriptions." },
        { t: 'diagram', dir: 'LR', caption: 'Choreography: events on a broker drive each step; failure events trigger compensations in upstream services.', nodes: [
          { id: 'order', label: 'Order service', kind: 'service' },
          { id: 'bus', label: 'Event bus (Kafka)', kind: 'stream' },
          { id: 'inv', label: 'Inventory service', kind: 'service' },
          { id: 'pay', label: 'Payment service', kind: 'service' },
          { id: 'ship', label: 'Shipping service', kind: 'service' }
        ], edges: [
          { from: 'order', to: 'bus', label: 'OrderCreated' },
          { from: 'bus', to: 'inv', label: 'consume' },
          { from: 'inv', to: 'bus', label: 'StockReserved / StockFailed' },
          { from: 'bus', to: 'pay', label: 'consume' },
          { from: 'pay', to: 'bus', label: 'PaymentCaptured / PaymentFailed' },
          { from: 'bus', to: 'ship', label: 'consume' }
        ] },
        { t: 'compare', title: 'Orchestration vs choreography', items: [
          { name: 'Orchestration', pros: ['The whole flow is visible in one place; easy to read, change and test.', 'Central state makes monitoring, timeouts and "where is saga 881?" trivial.', 'No cyclic dependencies between services; participants stay simple.', 'Adding steps changes one component.'], cons: ['The orchestrator is a critical component and a coupling point: it knows about every participant.', 'Risk of turning it into a "god service" with business logic that belongs to participants.', 'Needs to be durable and highly available.'], useWhen: 'More than 3 steps, branching logic, compensation order matters, or you need strong observability. This is the default for non-trivial sagas.' },
          { name: 'Choreography', pros: ['No central component; services are loosely coupled and independently deployable.', 'Natural fit for an existing event-driven system ([[event-driven-architecture]]).', 'Simple for 2 or 3 steps.'], cons: ['The flow is spread across many services; nobody can see it end to end.', 'Cyclic event dependencies and surprising emergent behaviour as it grows.', 'Hard to answer "which sagas are stuck?" and to evolve safely.'], useWhen: 'Short flows of a few services where all are already publishing domain events.' }
        ] },
        { t: 'p', text: "In practice the orchestrator is usually implemented either as a hand-written state machine persisted in a database plus a message broker, or on top of a **durable workflow engine**: Temporal (descended from Uber Cadence), AWS Step Functions, Netflix Conductor, Camunda, or the saga support in frameworks such as Axon and MassTransit. A durable engine keeps the saga history, retries activities, handles timers and resumes after crashes; you write the steps and compensations. See [[task-scheduling-workflows]]." }
      ]
    },
    {
      id: 'correctness',
      title: 'Making it correct: idempotency, atomic messaging, and isolation',
      blocks: [
        { t: 'h', text: 'Every step and every compensation must be idempotent' },
        { t: 'p', text: "Messaging between saga participants is at-least-once: commands are retried after timeouts, and the orchestrator may crash after sending a command but before recording that it did. So a participant will eventually receive the same command twice. ReleaseStock for order 881 must be safe to run twice. The standard technique is a **deduplication key** made of saga id and step (`881:T2`) stored in the participant's database in the same local transaction as the business change. A repeated command finds the key and returns the original result. Details in [[idempotency-exactly-once]]." },
        { t: 'callout', kind: 'warn', title: 'Compensation can arrive before the action', text: "A timeout fires, the orchestrator decides to compensate T2 and sends ReleaseStock, but the original ReserveStock message is still in flight or retrying and arrives afterwards. If the participant processes the release first (nothing to release, ignore) and then the late reserve, stock is reserved forever. Defence: when a compensation arrives for an unknown step, **record it as a tombstone** (saga 881 step T2 is cancelled) so that a late forward action is rejected." },
        { t: 'h', text: 'Update the database and send the message atomically' },
        { t: 'p', text: "Each step is 'change my data, then tell the next party'. If you commit the database and the process dies before publishing, the saga stalls silently. If you publish and the commit fails, the saga proceeds on a lie. This **dual write** problem is solved with the transactional outbox: write the outgoing message to an outbox table in the same local transaction and let a relay publish it ([[outbox-pattern]], and [[change-data-capture]] for the relay). The orchestrator uses the same trick to persist its state and its next command together." },
        { t: 'sequence', caption: 'Orchestrated saga with a payment failure. The orchestrator persists state with every transition, so a crash anywhere resumes cleanly.', actors: [{ id: 'o', label: 'Orchestrator' }, { id: 'oc', label: 'Order' }, { id: 'i', label: 'Inventory' }, { id: 'p', label: 'Payment' }], steps: [
          { from: 'o', to: 'oc', text: 'CreateOrder(881)' },
          { from: 'oc', to: 'o', text: 'OrderCreated (PENDING)', dashed: true },
          { from: 'o', to: 'i', text: 'ReserveStock(881, SKU-9 x2)' },
          { from: 'i', to: 'o', text: 'StockReserved', dashed: true },
          { from: 'o', to: 'p', text: 'CapturePayment(881, 1999)', note: 'saga state: PAYMENT_REQUESTED, persisted first' },
          { from: 'p', to: 'o', text: 'PaymentDeclined', dashed: true },
          { from: 'o', to: 'i', text: 'ReleaseStock(881)', note: 'compensation, reverse order' },
          { from: 'i', to: 'o', text: 'StockReleased', dashed: true },
          { from: 'o', to: 'oc', text: 'CancelOrder(881)' },
          { from: 'oc', to: 'o', text: 'OrderCancelled', dashed: true }
        ] },
        { t: 'h', text: 'Sagas lack isolation: anomalies and countermeasures' },
        { t: 'p', text: "Between T2 and T3, order 881 exists, 2 units are reserved, and nothing is paid. Other transactions can read or modify this half-finished state, because there is no cross-service lock. The anomalies are the familiar ones from [[isolation-levels-mvcc]]: **dirty reads** (a dashboard shows a stock level that will be rolled back), **lost updates** (a compensation overwrites a change made by someone else in between), **non-repeatable reads** (a step reads a value that another saga changed since the first read). Chris Richardson catalogues practical countermeasures:" },
        { t: 'table', head: ['Countermeasure', 'Idea', 'Example'], rows: [
          ['Semantic lock', 'The first step marks the record with a flag that says "a saga is in progress"; others either wait, fail or treat it specially. The flag is cleared by the last step or a compensation.', 'Order has status PENDING; cancel and edit operations are rejected while PENDING.'],
          ['Commutative updates', 'Design operations so order does not matter, so interleaving cannot corrupt state.', 'Credit and debit balance deltas instead of "set balance to X".'],
          ['Pessimistic view', 'Reorder steps so the riskiest anomaly cannot occur.', 'Reserve stock before charging so you never charge for goods you cannot supply.'],
          ['Reread value', 'Before overwriting, re-read and verify nothing changed (optimistic concurrency check), otherwise abort the saga.', 'Compare the record version before applying a compensation.'],
          ['Version file', 'Record the operations and apply them in the right order later.', 'Process cancel and purchase commands in order of intent, not arrival.'],
          ['By value', 'Pick the concurrency mechanism by business risk: low-risk operations use sagas; high-risk ones use stricter protocol or single transactions.', 'Small orders run as sagas; a million-dollar trade uses a single-DB transaction.']
        ] },
        { t: 'p', text: "The semantic lock is the one you will use most. Real examples: a ride is in `MATCHING`, a hotel room is `HELD` for 10 minutes, a ticket is `RESERVED`, an order is `PENDING`. These states are not UI decoration; they are the isolation mechanism." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: saga vs 2PC, and when sagas hurt',
      blocks: [
        { t: 'table', head: ['Property', '2PC / distributed transaction', 'Saga'], rows: [
          ['Atomicity', 'Immediate: all commit or all abort.', 'Eventual: compensations run after the fact.'],
          ['Isolation', 'Yes, via held locks.', 'No: intermediate states are visible. You build semantic locks.'],
          ['Availability', 'Product of all participants. Blocks on coordinator failure.', 'Each service commits independently; progress continues if services recover later.'],
          ['Latency of a step', 'Prepare and commit round trips plus lock holding.', 'Local commit plus a message hop.'],
          ['Locks', 'Held across network until the end.', 'Only local, short transactions.'],
          ['Participants', 'Must support prepare (XA).', 'Any service with an API; compensations are business logic.'],
          ['Developer effort', 'Low: the infrastructure does it.', 'High: you design compensations, idempotency, anomalies and failure paths.'],
          ['Long-running workflows', 'Poor (locks for hours).', 'Natural (days-long steps and timers).']
        ] },
        { t: 'list', ordered: false, items: [
          "**Compensation is business logic.** Some actions have no real undo (sending an SMS, calling a third party, shipping a package). Reorder them after the pivot, or accept apologies as the compensation.",
          "**Complexity grows quickly.** A saga with five steps has many failure paths (a failure at each step, plus a failure during each compensation). Testing needs fault injection at every step.",
          "**Users see intermediate states.** UX must handle PENDING, and customer-facing copy must handle refunds and cancellations.",
          "**Eventual consistency must be acceptable.** If the business rule truly says 'never visible in a half state', use a single database transaction (redraw service boundaries) rather than a saga.",
          "**Cost of compensation can be real money.** Payment processors can charge fees on refunds; hotels charge cancellation fees. Order steps to minimise needless compensation."
        ] },
        { t: 'callout', kind: 'sde2', title: 'Decision rule', text: "If the data must change atomically and you control all participants, keep it in one database. If the steps cross service or company boundaries, take a saga, orchestrated when there are more than a few steps, and invest in idempotency, outbox and a pending state. Reach for 2PC only within a distributed database product." }
      ]
    },
    {
      id: 'observability',
      title: 'Operating sagas: timeouts, observability, human fallback',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Saga id everywhere.** Generate a saga id at the start; carry it in every command, event, log line and trace as a correlation id ([[observability]]). 'What happened to order 881?' must be answerable in one query.",
          "**Persist a saga log.** One row per saga with current state and a history of transitions with timestamps. This powers dashboards (how many sagas are in COMPENSATING, how old is the oldest in PAYMENT_REQUESTED) and recovery after a crash.",
          "**Timeouts per step and per saga.** A step that does not answer within its deadline is either retried or compensated; the whole saga also has a maximum lifetime after which it escalates. Use reservations with expiry (a stock hold that auto-releases after 15 minutes) as a safety net for lost compensations.",
          "**Retries with backoff and jitter** for retriable steps and for compensations ([[retries-backoff-jitter]]), plus a dead-letter queue for poison messages ([[dead-letter-backpressure]]).",
          "**Manual intervention path.** Some failures need a human: a refund that keeps failing, a data conflict. Provide an admin view to inspect, retry or force-complete a saga with an audit trail.",
          "**Alerts on stuck sagas, not on single errors.** A saga that has been in the same non-terminal state longer than its SLO is the signal. Tie it to your SLOs ([[slo-sla-sli]])."
        ] },
        { t: 'callout', kind: 'tip', title: 'Sagas and event sourcing fit together', text: "An event-sourced saga stores every transition as an immutable event, which gives the audit trail and replayability for free ([[event-sourcing]]). But you do not need event sourcing to use sagas; a simple saga table is enough." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world use',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**E-commerce checkout** (order, inventory, payment, shipping) is the canonical example, and what most companies build in some form.",
          "**Travel booking:** flight, hotel and car reservations at different providers, with cancellation as compensation. Hotel rooms are placed on hold for a few minutes (a semantic lock with expiry).",
          "**Ride hailing and food delivery:** a trip or order moves through matching, driver acceptance, payment authorisation and fulfilment; each failure maps to cancel, reassign or refund. Uber publicly built Cadence (from which Temporal was later forked) for exactly this kind of long-running workflow.",
          "**Payments and fintech:** authorisation then capture then settlement, where each phase is a step and reversals are compensations. Ledger entries are append-only: a reversal is a new entry, not a deletion.",
          "**Cloud provisioning:** creating a VPC, subnet, instance and DNS record as a workflow that tears down partial infrastructure on failure (AWS CloudFormation rollback resembles a compensating process).",
          "**Tooling:** Temporal, AWS Step Functions, Netflix Conductor, Camunda, Axon, MassTransit, Eventuate Tram, and Microsoft's documentation describing the pattern for Azure."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "The saga pattern is the expected answer to 'how do you keep things consistent across microservices without distributed transactions?'. It appears in the designs of an e-commerce checkout, a ticket-booking or hotel reservation system, a payment system, a food delivery platform and any workflow with money. Choose a concrete saga on the whiteboard and walk one failure." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "A saga breaks a cross-service business transaction into local transactions, each with a compensating action. If a step fails, the compensations of the completed steps run in reverse. I would use an orchestrator that persists the saga state, so recovery is easy and the flow is visible, with every step idempotent using a saga-id key, and an outbox so database updates and messages are atomic. Sagas give eventual consistency and no isolation, so I add semantic locks like a PENDING status. I order steps so risky ones come first and the pivot, the irreversible step, comes late, with retriable steps after it." },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**'What if the compensation fails?'** Retry with backoff indefinitely, because compensations must be retriable; alert and provide a manual path if it persists.",
          "**'What if the orchestrator crashes?'** State is persisted with an outbox; after restart it resumes and re-sends commands, which participants deduplicate.",
          "**'Orchestration or choreography?'** Orchestration for anything beyond a few steps: visibility, central timeouts, no cyclic dependencies. Choreography for tiny flows in an event-driven system.",
          "**'How do you handle isolation?'** Semantic locks, reordering steps, commutative operations, version checks.",
          "**'How is it different from 2PC?'** Eventual versus immediate atomicity, no locks held across services, and compensation is business logic rather than rollback.",
          "**'Can a saga be exactly-once?'** Delivery is at-least-once; correctness comes from idempotent handlers ([[idempotency-exactly-once]])."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What distinguishes a strong answer', text: "Being concrete: naming the pivot and the retriable steps, explaining why compensation arriving before the action must be handled, mentioning the dual-write/outbox problem and the missing isolation with a specific mitigation. Weak answers say 'we call a rollback endpoint' without discussing idempotency or failure of the compensation itself." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Non-idempotent handlers.** Duplicate commands cause double charges and double refunds. Persist dedup keys with the business change.",
          "**Compensation that cannot be retried.** A compensation must be safe to repeat and must not depend on the state of the world having stayed the same.",
          "**Dual writes.** Updating the database then publishing without an outbox loses messages on crash and stalls sagas.",
          "**No timeouts.** A participant that never replies leaves the saga in limbo forever; every wait needs a deadline and an escalation.",
          "**Forgetting out-of-order delivery.** Cancel before reserve, duplicate events, late events. Use state checks and tombstones.",
          "**A god orchestrator.** Putting domain rules (pricing, eligibility) in the orchestrator couples everything. It sequences, participants decide.",
          "**Distributed monolith.** Choreographed sagas with many cyclic event dependencies are as coupled as a monolith but harder to see.",
          "**Treating it as ACID.** Reading data mid-saga and acting on it as if final. Expose states like PENDING and make consumers aware.",
          "**Compensating the uncompensable.** Sending emails or calling irreversible external APIs early. Move them after the pivot or accept a follow-up correction.",
          "**No observability.** Without saga ids, a saga log and stuck-saga alerts, you will find failures from customer complaints."
        ] }
      ]
    }
  ],
  takeaways: [
    "A saga is a sequence of local transactions with compensating actions that run in reverse if a later step fails; it replaces atomic commit with eventual atomicity.",
    "Classify steps as compensable, pivot (point of no return) and retriable; place risky steps first and irreversible ones late.",
    "Compensation is a business-level undo after commit, not a rollback; it can itself fail and must be idempotent and retried until it succeeds.",
    "Orchestration centralises the flow in a durable state machine (default for non-trivial flows); choreography uses events and suits only short flows.",
    "Every step and compensation must be idempotent (saga id plus step key), and database change plus message must be atomic via the transactional outbox.",
    "Sagas have no isolation: use semantic locks (PENDING status), commutative updates, step reordering and version checks.",
    "Operate sagas with a correlation id, a persisted saga log, per-step timeouts, retries with backoff and a human fallback."
  ],
  interviewQuestions: [
    { q: 'Design the checkout flow across Order, Inventory, Payment and Shipping services without distributed transactions.', level: 'SDE-2', hint: 'Steps, compensations, who coordinates.', answer: [
      'Orchestrated saga: create order PENDING, reserve stock (with expiry), capture payment (the pivot), then create shipment and confirm order as retriable steps.',
      'Compensations: release stock, then cancel order, run in reverse for failures up to and including the pivot; a refund is needed only for a designed exception after the pivot.',
      'Idempotency keys (saga id + step) on every command; outbox for atomic state change plus message; orchestrator persists state to resume after crash.',
      'Expose PENDING as a semantic lock and set timeouts and reservation expiry as a safety net.'
    ] },
    { q: 'What if the payment succeeds but the response is lost and the orchestrator times out?', level: 'SDE-2', hint: 'Do not blindly compensate or blindly retry.', answer: [
      'The outcome is unknown. Retry the same command with the same idempotency key so the payment service returns the original result instead of charging twice.',
      'Alternatively query payment status by saga id, then continue or compensate.',
      'Never issue a refund purely on timeout: you might refund a charge that did not happen, or race with a late success.',
      'Reconcile periodically with the payment provider as a backstop.'
    ] },
    { q: 'Compare orchestration and choreography. Which would you choose for a 6-step workflow and why?', level: 'SDE-2', hint: 'Visibility, coupling, failure handling.', answer: [
      'Orchestration: a durable state machine sends commands and tracks state; flow visible in one place, timeouts and compensation ordering are easy, participants remain simple.',
      'Choreography: services react to events; low coupling for tiny flows, but at six steps the flow is implicit, cycles creep in and it is hard to see stuck sagas.',
      'Choose orchestration for six steps, ideally on a durable workflow engine (Temporal, Step Functions) to get retries, timers and history.',
      'Keep domain rules in participants; the orchestrator only sequences.'
    ] },
    { q: 'A customer cancels the order while the saga is between inventory reservation and payment. What can go wrong and how do you handle it?', level: 'SDE-3', hint: 'No isolation.', answer: [
      'Concurrent cancellation interleaves with the saga because there is no isolation: the saga might proceed to charge a cancelled order.',
      'Use a semantic lock: while the order is PENDING the cancel request is either queued or sets a CANCEL_REQUESTED flag that the saga checks before the pivot.',
      'Version check before charging so the saga aborts if the order changed; compensate reservation.',
      'After the pivot, cancellation becomes a refund and return flow, a separate saga.'
    ] }
  ],
  quiz: [
    { q: 'A saga has steps: reserve stock, charge card, send confirmation email, create shipment. Which ordering is the most sensible?', options: ['Reserve stock, charge card, then create shipment and send email as retriable steps', 'Send email, charge card, reserve stock, create shipment', 'Charge card, send email, reserve stock, create shipment', 'Create shipment, reserve stock, charge card, send email'], answer: 0, explain: 'Risky and reversible steps first (reservation), then the pivot (charge), then steps that only need retrying. An email cannot be recalled, so it should not precede steps that might fail and force a cancellation.' },
    { q: 'The orchestrator sends ReleaseStock, but the original ReserveStock command is delayed in the network and arrives after the release. What is the worst outcome without protection?', options: ['The release is processed twice', 'Stock is reserved permanently for a cancelled order', 'The saga completes successfully', 'The orchestrator deadlocks'], answer: 1, explain: 'The release finds nothing to release and is ignored, then the late reserve takes the stock and nobody ever releases it. Recording the compensation as a tombstone, so a late forward action is rejected, prevents it. Expiring reservations is a second safety net.' },
    { q: 'Which statement about saga compensations is true?', options: ['They roll back the database transaction of the failed step', 'They are only needed for the first step', 'They run after earlier steps committed, may themselves fail and must be idempotent and retried', 'They guarantee that nobody ever observed the intermediate state'], answer: 2, explain: 'Compensations are new transactions that semantically reverse committed effects. They cannot hide the intermediate state from observers, can fail, and thus need retry and idempotency.' },
    { q: 'Your choreographed saga now has 7 services, events cycle between three of them, and no one can say where order 123 is stuck. What is the most appropriate response?', options: ['Add more events for visibility', 'Move to an orchestrated saga with a persisted state machine', 'Switch to 2PC across all seven services', 'Remove timeouts to reduce noise'], answer: 1, explain: 'This is the classic failure mode of large choreographies: implicit flow and cyclic dependencies. An orchestrator gives a single place that knows the flow and state. 2PC would couple availability of all seven services.' },
    { q: 'The payment step has already succeeded (the pivot). The shipping service is down for 20 minutes. What should the saga do?', options: ['Immediately refund the payment and cancel the order', 'Roll back the payment database transaction', 'Mark the order CONFIRMED without a shipment', 'Retry shipment creation with backoff until it succeeds, keeping the order in a PAID state'], answer: 3, explain: 'After the pivot the saga commits to going forward. Shipment creation is a retriable step; a transient outage should be retried with backoff. Refund only if a designed business exception determines the order can never ship.' },
    { q: 'Why does a saga need an outbox or equivalent when each step updates its database and publishes a message?', options: ['To encrypt messages', 'So the state change and the message are committed atomically, avoiding lost or phantom messages after a crash', 'To make the broker faster', 'To order messages globally'], answer: 1, explain: 'Without an atomic pairing, a crash between the database commit and the publish leaves the saga stuck, while publishing first risks announcing a change that then fails to commit. The outbox makes both one local transaction.' }
  ],
  flashcards: [
    { front: 'Saga', back: 'A sequence of local transactions across services, each with a compensating action. On failure the completed steps are compensated in reverse. Eventual atomicity, no isolation.' },
    { front: 'Pivot step', back: 'The point of no return in a saga. If it succeeds the saga runs to completion; steps before it are compensable, steps after it are retriable.' },
    { front: 'Compensating transaction', back: 'A new transaction that semantically undoes a committed step (refund, release, cancel). Not a rollback; must be idempotent and retried until it succeeds.' },
    { front: 'Orchestration vs choreography', back: 'Orchestration: a central state machine sends commands and tracks state. Choreography: services react to each other events with no central brain. Orchestrate non-trivial flows.' },
    { front: 'Semantic lock', back: 'A status flag such as PENDING that marks a record as being in an unfinished saga, giving isolation by convention (others wait, reject or treat it specially).' },
    { front: 'Saga anomalies', back: 'Because there is no isolation: dirty reads, lost updates, non-repeatable reads. Mitigate with semantic locks, commutative updates, reordering, version checks.' },
    { front: 'Why idempotency in sagas?', back: 'Messaging is at-least-once, so commands and compensations may be delivered twice. Store a dedup key (saga id + step) in the same local transaction as the change.' },
    { front: 'Late action after compensation', back: 'A forward command arriving after its compensation can re-apply the effect. Record a tombstone for the cancelled step and reject late arrivals.' },
    { front: 'Saga vs 2PC', back: '2PC: atomic and isolated but blocking, coupled and needs prepare support. Saga: available and decoupled but eventually consistent, with compensations and no isolation.' }
  ],
  resources: [
    { title: 'Sagas (original paper)', url: 'https://www.cs.cornell.edu/andru/cs711/2002fa/reading/sagas.pdf', type: 'paper', author: 'Hector Garcia-Molina, Kenneth Salem', why: 'The 1987 origin of compensating transactions for long-lived work.', free: true },
    { title: 'Pattern: Saga', url: 'https://microservices.io/patterns/data/saga.html', type: 'article', author: 'Chris Richardson', why: 'Clear description of orchestration, choreography and the countermeasures for lack of isolation.', free: true },
    { title: 'Saga distributed transactions pattern (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/saga', type: 'docs', author: 'Microsoft', why: 'Good discussion of failure handling, idempotency and when not to use sagas.', free: true },
    { title: 'AWS Prescriptive Guidance: Saga choreography', url: 'https://docs.aws.amazon.com/prescriptive-guidance/latest/modernization-data-persistence/saga-choreography.html', type: 'docs', author: 'AWS', why: 'Concrete event-driven saga on AWS services with trade-offs.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net', type: 'book', author: 'Martin Kleppmann', why: 'Chapters 9 and 11: why atomic commit across systems is hard and how event logs help.', free: false }
  ],
  viz: ['saga-flow']
});
