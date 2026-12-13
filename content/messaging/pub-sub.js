SDH.addTopic({
  id: 'pub-sub',
  track: 'messaging',
  kind: 'concept',
  title: 'Publish-Subscribe',
  subtitle: 'Publish a fact once and let any number of independent consumers react, without the publisher knowing who they are.',
  level: 1,
  minutes: 28,
  importance: 3,
  tags: ['pub-sub', 'topic', 'subscription', 'fan-out', 'sns', 'google-pubsub', 'filtering'],
  prereqs: ['message-queues'],
  related: ['kafka-deep-dive', 'event-driven-architecture', 'delivery-semantics', 'dead-letter-backpressure', 'webhooks', 'realtime-comms', 'cs-notification-system', 'cs-news-feed'],
  summary: 'In publish-subscribe a producer publishes a message to a topic and every subscription on that topic receives its own copy. The publisher is decoupled from the number and identity of consumers, so new consumers can be added without touching it. Within one subscription, workers still compete for messages, so pub-sub and queues are layered, not opposed.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the newsletter and the group chat',
      blocks: [
        { t: 'p', text: "A user signs up. What has to happen? Send a welcome email. Create a billing profile. Add them to the analytics pipeline. Notify the fraud service. Start the onboarding drip campaign. Next quarter, the growth team wants a sixth reaction. The signup service started life with one line of code, and now it calls five services in sequence, knows all their URLs and retry policies, fails the signup when the email provider is down, and needs a deploy every time a team wants something new." },
        { t: 'p', text: "The fix is to flip the direction of knowledge. The signup service stops saying 'do this, then this' (a **command**) and instead announces one **fact**: `UserSignedUp{user: 5521}`. It posts it to a **topic** and is done. Each interested service holds a **subscription** to that topic and gets its own copy. Adding the sixth reaction means creating a sixth subscription; the signup service is not touched, tested or redeployed. This is **publish-subscribe**." },
        { t: 'callout', kind: 'analogy', title: 'Newsletter vs letter', text: "A queue ([[message-queues]]) is a letter addressed to one person: exactly one recipient opens it. Pub-sub is a newsletter: the publisher writes once, and every subscriber gets a copy in their own inbox, read at their own speed. Unsubscribing does not affect anyone else." },
        { t: 'h', text: 'What breaks without it' },
        { t: 'list', ordered: false, items: [
          "**The publisher knows its consumers.** Every new reaction is a code change in the producing service, which becomes a change magnet owned by everyone.",
          "**Availability multiplies.** If the signup call waits on five services, signup is as reliable as the five together.",
          "**Fan-out in a loop is slow.** Sending to 200 downstream endpoints in a for-loop makes the request as slow as the sum of them.",
          "**Cross-team coordination.** A queue shared by several teams forces them to split messages by hand, since a queue gives each message to only one reader."
        ] }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: topics, subscriptions and fan-out',
      blocks: [
        { t: 'p', text: "Three nouns carry the whole model. A **topic** is a named channel that publishers write to. A **subscription** is a consumer's registered interest in a topic, with its own delivery state: the broker remembers which messages that subscription has received and acknowledged. A **subscriber** is the process (or pool of processes) that reads from a subscription." },
        { t: 'diagram', dir: 'LR', caption: 'One publish, four independent copies. Each subscription has its own backlog and its own pace, and the email outage does not touch the others.', nodes: [
          { id: 'pub', label: 'Signup service', kind: 'service', sub: 'publisher' },
          { id: 't', label: 'Topic: user-signed-up', kind: 'stream' },
          { id: 's1', label: 'Sub: email', kind: 'queue' },
          { id: 's2', label: 'Sub: billing', kind: 'queue' },
          { id: 's3', label: 'Sub: analytics', kind: 'queue' },
          { id: 's4', label: 'Sub: fraud', kind: 'queue' },
          { id: 'w1', label: 'Email workers x3', kind: 'worker' },
          { id: 'w2', label: 'Billing workers x2', kind: 'worker' },
          { id: 'w3', label: 'Analytics loader', kind: 'worker' },
          { id: 'w4', label: 'Fraud scorer', kind: 'worker' }
        ], edges: [
          { from: 'pub', to: 't', label: 'publish once' },
          { from: 't', to: 's1', label: 'copy' },
          { from: 't', to: 's2', label: 'copy' },
          { from: 't', to: 's3', label: 'copy' },
          { from: 't', to: 's4', label: 'copy' },
          { from: 's1', to: 'w1' },
          { from: 's2', to: 'w2' },
          { from: 's3', to: 'w3' },
          { from: 's4', to: 'w4' }
        ] },
        { t: 'p', text: "Look at the diagram as two layers. Between the topic and the subscriptions is **fan-out**: each message is copied once per subscription. Between a subscription and its workers it is an ordinary queue with **competing consumers**: the three email workers share the email subscription's backlog, each message goes to one of them. That composition, topic fan-out then queue per consumer group, is the single most useful picture in this topic." },
        { t: 'viz', id: 'pubsub-fanout', caption: 'Add a subscriber, then a second worker to one subscription. Notice that new subscriptions get copies while new workers in a subscription share them.' },
        { t: 'h', text: 'A tiny worked example' },
        { t: 'p', text: "Topic `user-signed-up` has 4 subscriptions. A publisher sends messages u-101, u-102, u-103. Email has three workers, billing two, analytics one, fraud one." },
        { t: 'table', head: ['Subscription', 'Workers', 'Messages delivered', 'Possible assignment'], rows: [
          ['email', '3', 'u-101, u-102, u-103 (all three)', 'W1 gets u-101, W2 gets u-102, W3 gets u-103'],
          ['billing', '2', 'u-101, u-102, u-103 (all three)', 'W1 gets u-101 and u-103, W2 gets u-102'],
          ['analytics', '1', 'all three', 'The single worker sees all three'],
          ['fraud', '1', 'all three', 'The single worker sees all three']
        ], caption: 'Total broker deliveries: 3 messages x 4 subscriptions = 12. Total publishes: 3. This ratio is the fan-out factor, and it is what you capacity-plan for.' },
        { t: 'h', text: 'Message flow with failure isolation' },
        { t: 'sequence', caption: 'Subscription state is independent. The email consumer is down but billing keeps working, and email catches up when it returns.', actors: [{ id: 'p', label: 'Publisher' }, { id: 't', label: 'Topic / broker' }, { id: 'e', label: 'Email sub' }, { id: 'b', label: 'Billing sub' }], steps: [
          { from: 'p', to: 't', text: 'publish UserSignedUp u-101' },
          { from: 't', to: 'p', text: 'persisted, ack', dashed: true, note: 'publisher is finished here' },
          { from: 't', to: 'b', text: 'deliver u-101' },
          { from: 'b', to: 't', text: 'ack u-101', dashed: true },
          { from: 't', to: 'e', text: 'deliver u-101 (consumer down)', note: 'no ack: message stays in the email subscription backlog' },
          { from: 'e', to: 't', text: 'consumer back, pull again', dashed: true },
          { from: 't', to: 'e', text: 'redeliver u-101' },
          { from: 'e', to: 't', text: 'ack u-101', dashed: true }
        ] },
        { t: 'h', text: 'Push and pull delivery' },
        { t: 'p', text: "A subscription can deliver in two ways. In **pull** the consumer asks the broker for messages (Kafka consumers, SQS, Pub/Sub pull). The consumer controls its own rate, so it cannot be overwhelmed, and it works behind firewalls with no public endpoint. In **push** the broker calls the subscriber, usually an HTTPS endpoint or a function (SNS to HTTP, Pub/Sub push, EventBridge targets). Push has lower latency and no polling loop, but the broker must hold retry state, endpoints must be reachable and authenticated, and flow control becomes the broker's job: Pub/Sub push uses the subscriber's HTTP status codes and adapts its rate on success and failure." },
        { t: 'compare', title: 'Push vs pull', items: [
          { name: 'Push', pros: ['Low latency, nothing to poll.', 'Natural fit for serverless targets (Lambda, Cloud Run).', 'Consumer needs no broker client library or long-lived connection.'], cons: ['Consumer needs a stable, authenticated public endpoint.', 'Broker owns flow control and retry; a slow endpoint gets throttled or flooded.', 'Ordering and batching are limited.'], useWhen: 'Serverless handlers, webhooks to external parties, low-volume event reactions.' },
          { name: 'Pull', pros: ['Consumer sets its own pace and batch size, so backpressure is natural ([[dead-letter-backpressure]]).', 'Works inside private networks with outbound-only access.', 'Best for high throughput and worker pools.'], cons: ['Consumer runs a polling loop and must handle leases, acks and shutdown.', 'Needs a client library and connection management.'], useWhen: 'Long-running workers, high volume, data pipelines, anything where load control matters.' }
        ] }
      ]
    },
    {
      id: 'variants',
      title: 'Variants: filtering, routing, ordering and retention',
      blocks: [
        { t: 'h', text: 'Who sees which messages' },
        { t: 'p', text: "Most systems let a subscriber narrow what it receives, so a billing consumer is not woken by every analytics click. There are three common mechanisms." },
        { t: 'list', ordered: false, items: [
          "**Topic per event type.** `orders.created`, `orders.cancelled`. Simple and explicit. The cost is topic sprawl and consumers that need several event types subscribing to several topics.",
          "**Attribute filtering on the subscription.** The publisher sets attributes (`region=eu`, `type=refund`) and each subscription declares a filter. Amazon SNS filter policies and Google Pub/Sub subscription filters work this way; with SNS the filtering happens inside SNS, so non-matching messages are never delivered to that subscriber.",
          "**Routing keys and wildcards.** RabbitMQ topic exchanges route by a dotted key such as `order.eu.created` against bindings like `order.*.created` or `order.#`. NATS subjects use `*` for one token and `>` for the rest, e.g. `orders.eu.*` or `orders.>`."
        ] },
        { t: 'h', text: 'How the major systems model it' },
        { t: 'table', head: ['System', 'Topic and subscription model', 'Notable properties'], rows: [
          ['Amazon SNS + SQS', 'SNS topic; subscribers are SQS queues, Lambda, HTTP, email, SMS. The "SNS to SQS fan-out" gives each consumer a durable queue.', 'SNS alone does not keep messages for slow consumers beyond its delivery retry policy; pairing with SQS provides durability. FIFO topics add ordering.'],
          ['Google Cloud Pub/Sub', 'Topic plus named subscriptions (pull, push, BigQuery, Cloud Storage). Unacked messages are retained per subscription (7 days by default, configurable up to 31).', 'Optional ordering keys, filters, dead letter topics, and exactly-once delivery for pull subscriptions in a single region. Global, managed, no partitions to manage.'],
          ['Kafka', 'Topic split into partitions; a **consumer group** acts as a subscription. Different groups read the same log independently.', 'Messages are kept by retention, so a new group can start from the beginning ([[kafka-deep-dive]]).'],
          ['RabbitMQ', 'Publishers send to an exchange (fanout, direct, topic, headers); each consumer app binds its own queue.', 'Rich routing; queue per subscriber is explicit. Messages are deleted on ack.'],
          ['Apache Pulsar', 'Topic with named subscriptions of type exclusive, failover, shared or key_shared.', 'Storage is separate from brokers (BookKeeper); a subscription cursor is kept per subscription. Supports multi-tenancy and geo-replication.'],
          ['Redis Pub/Sub', 'Channels with pattern subscriptions. Fire and forget.', 'No persistence and no ack: if a subscriber is disconnected it misses the message. Fine for ephemeral notifications such as presence; wrong for anything that must not be lost. Redis Streams are the durable alternative.'],
          ['NATS', 'Subject based. Core NATS is at-most-once and in memory; JetStream adds persistence, consumers and replay.', 'Very low latency. Queue groups give competing consumers on a subject.']
        ] },
        { t: 'h', text: 'Queue vs pub-sub vs log: the comparison you need' },
        { t: 'table', head: ['Dimension', 'Queue (SQS, RabbitMQ queue)', 'Pub-sub topic (SNS, Pub/Sub, RabbitMQ fanout)', 'Log (Kafka, Pulsar, Kinesis)'], rows: [
          ['Who gets a message', 'One consumer', 'Every subscription, one worker within each', 'Every consumer group, one consumer per partition within each'],
          ['Add a new consumer app', 'New queue and re-publish', 'New subscription, sees only future messages (usually)', 'New group; can read history up to retention'],
          ['Retention after delivery', 'Deleted on ack', 'Per-subscription backlog, deleted on ack; Pub/Sub can additionally retain acked messages for replay', 'Kept by time or size, independent of consumers'],
          ['Replay', 'No', 'Limited (Pub/Sub seek, SNS archive and replay for FIFO topics)', 'Yes, by offset or timestamp'],
          ['Ordering', 'Best effort or per group', 'Best effort, optional ordering key', 'Per partition'],
          ['Typical use', 'Task distribution', 'Notifications, event fan-out, integration', 'Event backbone, pipelines, stream processing, CDC'],
          ['Throughput ceiling', 'Very high (managed)', 'Very high (managed)', 'Very high, scaled by partitions']
        ], caption: 'Real products blur the lines. Pub/Sub subscriptions are queue-like, Kafka groups are subscription-like. Choose by the semantics you need, not the product label.' }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and failure modes',
      blocks: [
        { t: 'compare', title: 'Direct calls vs pub-sub', items: [
          { name: 'Direct calls (orchestrated by the producer)', pros: ['Flow is explicit and readable in one place.', 'Easy to reason about success and failure of the whole.', 'Immediate feedback to the caller.'], cons: ['Producer knows every consumer; every addition is a producer change.', 'Latency and availability of the slowest consumer leak into the producer.'], useWhen: 'The workflow is a single business transaction and the caller needs the outcome ([[saga-pattern]] with an orchestrator).' },
          { name: 'Pub-sub', pros: ['Producer ignorant of consumers; add or remove subscribers freely.', 'Failure isolation: each subscription has its own backlog and retry.', 'Parallel fan-out without a loop in the producer.'], cons: ['Implicit flow: "who reacts to this event?" is no longer answerable from the code of the publisher.', 'Eventual consistency between reactions; no single success or failure.', 'Duplicates, reordering and schema compatibility become shared problems ([[event-driven-architecture]]).'], useWhen: 'Many independent reactions to one fact, teams that must evolve independently, notifications, cache invalidation, search indexing.' }
        ] },
        { t: 'h', text: 'Delivery guarantees per subscriber' },
        { t: 'p', text: "Pub-sub says nothing about guarantees by itself; each product chooses. SNS-to-SQS, Pub/Sub, Kafka and JetStream are at-least-once. Redis Pub/Sub and core NATS are at-most-once. Always treat subscriber delivery as at-least-once for design purposes and make handlers idempotent ([[delivery-semantics]], [[idempotency-exactly-once]]). Ordering is similarly opt-in: keep per-key ordering with an ordering key or a partition key and accept the throughput limit on a hot key." },
        { t: 'h', text: 'Failure modes' },
        { t: 'list', ordered: false, items: [
          "**Slow subscriber backlog.** One consumer lags; its subscription grows while others are fine. With a log this costs nothing until retention is crossed; with a managed topic it is the subscription's retention (7 days by default on Pub/Sub). Alert on subscription age ([[dead-letter-backpressure]]).",
          "**Poison message in one subscription.** It blocks or loops only that subscription. Configure max delivery attempts and a dead letter topic per subscription.",
          "**Late subscribers miss history.** A new subscription usually sees only messages published after it was created. If a new consumer must bootstrap from history, use a log with retention, a snapshot, or a replay feature.",
          "**Fan-out amplification.** 5,000 publishes per second to a topic with 40 subscriptions is 200,000 deliveries per second. Capacity, cost and downstream limits scale with fan-out, not with publish rate.",
          "**Schema coupling.** The publisher no longer knows consumers, so it can break them without noticing by renaming a field. Version events and use a schema registry ([[event-driven-architecture]])."
        ] },
        { t: 'callout', kind: 'warn', title: 'Pub-sub is not a command channel', text: "If a message means 'please do X, and tell me if it failed', you want a queue and a reply, or a workflow. Publishing a command to a topic invites two services to both act on it, or none." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**SNS to SQS fan-out on AWS.** The standard pattern: one SNS topic, one SQS queue per consumer service, each with its own DLQ. An order service publishes `OrderPlaced`; inventory, email and analytics each consume at their own pace. Filter policies keep a refunds queue from seeing orders.",
          "**Google Pub/Sub as an ingestion front door.** Many producers publish to a topic; a Dataflow or BigQuery subscription consumes it. Teams use ordering keys when per-entity order matters.",
          "**Kafka as the company event bus.** Domain events (`order-events`, `payment-events`) are published once and read by services, search indexers, data lake loaders and stream processors, each as its own consumer group ([[kafka-deep-dive]], [[change-data-capture]]).",
          "**Real-time fan-out to clients.** Chat, presence and live scores use Redis Pub/Sub, NATS or a pub-sub layer behind WebSocket gateways: a server holds the sockets, subscribes to channels, and forwards. Loss tolerance is high because clients can resync ([[realtime-comms]], [[cs-chat-system]]).",
          "**Cache invalidation.** Publish `ProductChanged{id}`; every cache node subscribes and evicts the key ([[cache-pitfalls]]).",
          "**Notification systems.** A single event fans out to push, email and SMS channels, each with its own rate limits ([[cs-notification-system]])."
        ] },
        { t: 'p', text: "Feed systems ([[cs-news-feed]], [[cs-twitter]]) use a similar shape internally: a post event is published and fan-out workers append to followers' timelines. The topic is the same idea at a different layer." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Say 'pub-sub' when you hear: one event, many reactions; teams should not coordinate deploys; adding a consumer must not change the producer; notification or analytics side effects of a core action. Say 'queue' when exactly one worker should do the job. Say 'log' when you need replay or very high throughput with several readers." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "\"The order service publishes an OrderPlaced event to a topic and does not know who listens. Inventory, email and analytics each have their own subscription, so each gets every event, and within a subscription workers compete. A slow email service only grows its own backlog. Delivery is at-least-once, so handlers are idempotent on the order id. On AWS that is SNS fanning out to one SQS queue per consumer with DLQs; on Kafka it is one consumer group per service.\"" },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**'How is that different from a queue?'** Queue: one consumer per message. Topic: one copy per subscription, queue semantics inside each subscription.",
          "**'A new service starts next month. How does it get old events?'** Not from a plain topic. Use a log with retention, a snapshot plus replay, or a backfill job ([[kafka-deep-dive]]).",
          "**'How do you stop duplicate side effects?'** Idempotent consumers keyed on event id ([[delivery-semantics]]).",
          "**'How do you keep order?'** Key by entity id; per-key order only.",
          "**'What if the publisher crashes after the DB commit but before publishing?'** The dual-write problem; use the [[outbox-pattern]].",
          "**'How do you debug a flow nobody owns?'** Correlation ids in event metadata, distributed tracing across the broker, an event catalogue ([[observability]])."
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**One shared queue instead of subscriptions.** Two services reading one queue split the messages; neither sees all of them. If both need every event, each needs its own subscription or queue.",
          "**Assuming a topic stores messages.** SNS and Redis Pub/Sub do not hold messages for absent subscribers. Create the durable queue (or subscription) first.",
          "**Fat events and thin events chosen by accident.** Sending only an id forces every consumer to call back to the publisher; sending the whole entity couples consumers to its shape. Decide on purpose ([[event-driven-architecture]]).",
          "**No dead letter configuration per subscription.** One bad message loops forever and burns money.",
          "**Subscribing to wildcard topics without filtering.** The consumer pays for traffic it ignores. Filter at the broker.",
          "**Using pub-sub for request/response.** You end up building a worse RPC. If you need an answer, call the service.",
          "**Forgetting the fan-out multiplier in capacity plans.** Publish rate is not delivery rate."
        ] }
      ]
    }
  ],
  takeaways: [
    'Pub-sub flips knowledge: the publisher announces a fact to a topic and does not know the consumers; each subscription receives its own copy.',
    'Fan-out happens between the topic and subscriptions; inside a subscription, workers compete like a queue. Compose both.',
    'Subscriptions isolate failures: a slow or broken consumer grows only its own backlog.',
    'Pull gives the consumer flow control; push gives low latency and serverless fit but moves flow control to the broker.',
    'A plain topic does not give a new subscriber history; use a log with retention or replay when that matters.',
    'Capacity scales with deliveries (publishes x subscriptions), not with publishes.',
    'Treat delivery as at-least-once and unordered unless an ordering key says otherwise; make handlers idempotent.'
  ],
  interviewQuestions: [
    { q: 'Explain the difference between a queue and a pub-sub topic, and show how they combine.', level: 'SDE-2', hint: 'Count the copies of each message.', answer: ['Queue: one consumer gets each message; topic: every subscription gets a copy.', 'Combine: topic fans out to a queue per consumer service, each queue with competing workers (SNS to SQS, Pub/Sub subscription, Kafka consumer group).', 'Benefits: independent scaling, retry, DLQ and backlog per consumer.', 'Cost: fan-out multiplier on delivery volume and cost.'] },
    { q: 'You add a new analytics service that needs all events from the last 30 days. How?', level: 'SDE-2', hint: 'What does a topic remember?', answer: ['A classic topic only delivers future messages to a new subscription.', 'Use a log with 30+ days retention (Kafka new consumer group from earliest), or Pub/Sub replay with retained acked messages.', 'Alternatively backfill from the source database or data lake, then switch to the live subscription with an overlap and dedupe on event id.', 'Mention schema compatibility of old events.'] },
    { q: 'When would you choose push delivery over pull?', level: 'SDE-2', hint: 'Who controls the pace?', answer: ['Push for serverless handlers, external webhook receivers, low volume, minimal client code.', 'Pull for high throughput worker pools where the consumer must control batch size and concurrency and apply backpressure.', 'Push needs an authenticated, reachable endpoint and relies on HTTP status codes for acks and retries.'] },
    { q: 'What goes wrong if two different services read from the same queue instead of each having its own subscription?', level: 'SDE-1', hint: 'Competing consumers.', answer: ['They compete: each message is processed by only one of them, so each service sees a random subset.', 'Fix by giving each service its own subscription or queue fed from a topic.', 'Explain fan-out, then competing consumers inside each subscription.'] }
  ],
  quiz: [
    { q: 'Topic orders has subscriptions for email (3 workers), billing (2 workers) and analytics (1 worker). 100 messages are published. How many deliveries does the broker make, assuming no retries?', options: ['100', '200', '300', '600'], answer: 2, explain: 'Each of the 3 subscriptions gets its own copy of every message, so 3 x 100 = 300 deliveries. Workers within a subscription share those copies and do not multiply them. 600 wrongly multiplies by the total worker count.' },
    { q: 'A new service subscribes to an SNS topic today. What does it receive?', options: ['All messages published in the past 7 days', 'Only messages marked as retained', 'Everything ever published, replayed from the beginning', 'Messages published after its subscription was created'], answer: 3, explain: 'SNS does not store history for new subscribers; they receive new publishes only. To get history you need a log with retention (Kafka new group from earliest) or a replay feature, or a separate backfill.' },
    { q: 'Your email consumer has been down for 3 hours. What happens to the billing consumer on the same topic?', options: ['It stalls, because the topic waits for all subscribers to ack', 'It keeps processing; only the email subscription accumulates a backlog', 'Messages are dropped for both until email returns', 'Billing receives duplicates of every message'], answer: 1, explain: 'Subscriptions have independent delivery state, which is the point of pub-sub. The broker does not wait for slow subscribers. The email backlog is bounded by its retention, so alert on its age.' },
    { q: 'You use Redis Pub/Sub for order events. A subscriber restarts for 20 seconds. What is the consequence?', options: ['Redis buffers and delivers the missed events on reconnect', 'Redis blocks publishers until it returns', 'The missed events are lost to that subscriber', 'Events move to a dead letter channel'], answer: 2, explain: 'Redis Pub/Sub is fire-and-forget and keeps nothing for disconnected subscribers. For durable delivery use Redis Streams, Kafka, SNS to SQS or JetStream.' },
    { q: 'Which design best lets a billing team add a new event consumer without the order team changing code?', options: ['Order service calls the billing API directly after each order', 'Order service publishes OrderPlaced to a topic and billing creates a subscription', 'Billing polls the orders database every second', 'Billing and order share one queue'], answer: 1, explain: 'Publishing a fact to a topic decouples the order service from consumers. Direct calls couple it; polling the other team database couples schemas and wastes load; a shared queue splits messages between the two rather than copying them.' },
    { q: 'Publishes to a topic average 2,000 per second and there are 25 subscriptions. What should you capacity-plan for?', options: ['2,000 messages per second', 'About 80 messages per second', '25 messages per second per subscription', 'About 50,000 deliveries per second'], answer: 3, explain: 'Fan-out multiplies deliveries: 2,000 x 25 = 50,000 per second across the system, about 2,000 per second per subscription. Cost and downstream load follow deliveries, not publishes.' }
  ],
  flashcards: [
    { front: 'Topic vs subscription', back: 'A topic is the named channel publishers write to. A subscription is a consumer interest with its own delivery state and backlog; each subscription receives its own copy.' },
    { front: 'Fan-out', back: 'Copying one published message to every subscription. Deliveries = publishes x subscriptions.' },
    { front: 'SNS to SQS fan-out', back: 'An SNS topic delivers to one SQS queue per consumer service. You get durable per-consumer buffering, retry and DLQs.' },
    { front: 'Push vs pull subscription', back: 'Push: broker calls the consumer endpoint (low latency, serverless). Pull: consumer fetches (consumer controls rate, best for high volume).' },
    { front: 'Does a new subscriber get old messages?', back: 'Usually not for a plain topic. A log with retention (Kafka) or a replay feature lets a new consumer read history.' },
    { front: 'Filtering in pub-sub', back: 'Subscriptions declare filters on message attributes (SNS filter policy, Pub/Sub filter) or routing keys (RabbitMQ topic exchange, NATS wildcards) so consumers see only what they need.' },
    { front: 'Redis Pub/Sub delivery guarantee', back: 'At-most-once, no persistence. A disconnected subscriber misses messages. Use Streams for durability.' },
    { front: 'Pulsar subscription types', back: 'Exclusive, failover, shared and key_shared; they control whether one or many consumers share a subscription and how keys are assigned.' },
    { front: 'Why is pub-sub harder to debug than direct calls?', back: 'The flow is implicit: the publisher code does not show who reacts. You need event catalogues, correlation ids and distributed tracing across the broker.' }
  ],
  resources: [
    { title: 'Google Cloud Pub/Sub: Subscription overview', url: 'https://cloud.google.com/pubsub/docs/subscription-overview', type: 'docs', author: 'Google Cloud', why: 'Clear treatment of pull vs push, ack deadlines, retention, filters, ordering and dead letter topics in one product.', free: true },
    { title: 'Amazon SNS: What is Amazon SNS?', url: 'https://docs.aws.amazon.com/sns/latest/dg/welcome.html', type: 'docs', author: 'AWS', why: 'Topics, subscriptions, filter policies and the SNS to SQS fan-out pattern.', free: true },
    { title: 'RabbitMQ: Exchanges', url: 'https://www.rabbitmq.com/docs/exchanges', type: 'docs', author: 'RabbitMQ team', why: 'How fanout, direct, topic and headers exchanges route to queues.', free: true },
    { title: 'Apache Pulsar: Concepts overview', url: 'https://pulsar.apache.org/docs/next/concepts-overview/', type: 'docs', author: 'Apache Pulsar', why: 'Subscription types and the separation of compute and storage, a useful contrast to Kafka.', free: true },
    { title: 'Enterprise Integration Patterns: Publish-Subscribe Channel', url: 'https://www.enterpriseintegrationpatterns.com/', type: 'book', author: 'Gregor Hohpe, Bobby Woolf', why: 'Canonical pattern vocabulary for channels, routers and filters.', free: true }
  ],
  viz: ['pubsub-fanout']
});
