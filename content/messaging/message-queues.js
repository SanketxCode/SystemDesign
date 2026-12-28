SDH.addTopic({
  id: 'message-queues',
  track: 'messaging',
  kind: 'concept',
  title: 'Message Queues',
  subtitle: 'A durable buffer between a producer and a worker, so a slow or dead consumer never takes the caller down with it.',
  level: 1,
  minutes: 30,
  importance: 3,
  tags: ['queue', 'sqs', 'rabbitmq', 'decoupling', 'competing-consumers', 'visibility-timeout', 'async'],
  prereqs: ['core-concepts'],
  related: ['pub-sub', 'kafka-deep-dive', 'delivery-semantics', 'dead-letter-backpressure', 'event-driven-architecture', 'idempotency-exactly-once', 'cs-message-queue', 'task-scheduling-workflows'],
  summary: 'A message queue stores messages from producers until consumers are ready to process them, so the two sides no longer have to be up, fast or scaled together. Each message goes to one consumer, is hidden while being worked on, and is deleted only after an acknowledgement. Queues smooth traffic spikes and isolate failures, and they cost you latency, ordering guarantees and simplicity.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the restaurant order rail',
      blocks: [
        { t: 'p', text: "Picture a restaurant where the waiter walks every order straight to the chef and stands there until the dish is cooked. On a quiet Tuesday this works. On Saturday night ten waiters queue at the chef, tables wait, and when the chef steps out for two minutes the whole floor freezes. Now add the **order rail**: waiters clip a ticket to a rail and go back to their tables. The chef pulls tickets when ready. If three chefs are on shift, they pull from the same rail. If the chef is slow for ten minutes, tickets pile up, but waiters keep taking orders." },
        { t: 'p', text: "That rail is a **message queue**: a durable buffer that sits between a **producer** (the party that creates work) and a **consumer** (the party that does it). The thing clipped to the rail is a **message**: a small blob of bytes (usually JSON or Protobuf) plus some metadata, describing a job to do or a fact that happened." },
        { t: 'h', text: 'What breaks without it' },
        { t: 'p', text: "Take a photo-upload API. After the upload, the server must generate three thumbnails, run a virus scan, and send a push notification. Do it inline and the user waits 4 seconds for a request that should take 200 ms. Worse, the request now fails if the thumbnail service is down, even though the upload itself was fine. Worse still, during a traffic spike every request drives the downstream services at full speed at once, and the slowest one collapses under load." },
        { t: 'list', ordered: false, items: [
          "**Temporal coupling.** Caller and callee must both be alive at the same moment. With a queue, the caller only needs the queue to be alive.",
          "**Rate coupling.** The caller sets the pace. With a queue the consumer sets its own pace, and the queue absorbs the difference (this is called **load leveling**).",
          "**Failure coupling.** A slow or crashing downstream turns into timeouts upstream. With a queue the failure becomes a growing backlog, which is visible, measurable and recoverable.",
          "**Scale coupling.** You must size the downstream for the peak. With a queue, you size it for the average and let the backlog drain after the peak."
        ] },
        { t: 'callout', kind: 'analogy', title: 'Post box vs phone call', text: "A synchronous call ([[client-server-model]]) is a phone call: both must be present, and a busy line means failure. A queue is a post box: drop the letter, walk away, and the recipient reads it when they can. You gain independence. You lose the instant answer." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: send, lease, process, acknowledge',
      blocks: [
        { t: 'p', text: "The core contract is small. A producer **sends** a message. The broker (the server that stores queues) persists it, often on disk and replicated, and acknowledges the producer. A consumer **receives** a message, processes it, and **acknowledges** (acks) it. Only then does the broker delete it. Everything interesting happens in the gap between receive and ack." },
        { t: 'diagram', dir: 'LR', caption: 'Point-to-point with competing consumers. Each message goes to exactly one worker; adding workers raises throughput.', nodes: [
          { id: 'p1', label: 'Upload API', kind: 'service', sub: 'producer' },
          { id: 'p2', label: 'Admin tool', kind: 'service', sub: 'producer' },
          { id: 'q', label: 'Queue: thumbnails', kind: 'queue', sub: 'durable, replicated' },
          { id: 'w1', label: 'Worker 1', kind: 'worker' },
          { id: 'w2', label: 'Worker 2', kind: 'worker' },
          { id: 'w3', label: 'Worker 3', kind: 'worker' },
          { id: 's3', label: 'Object storage', kind: 'storage' }
        ], edges: [
          { from: 'p1', to: 'q', label: 'send' },
          { from: 'p2', to: 'q', label: 'send' },
          { from: 'q', to: 'w1', label: 'deliver' },
          { from: 'q', to: 'w2', label: 'deliver' },
          { from: 'q', to: 'w3', label: 'deliver' },
          { from: 'w1', to: 's3', label: 'write thumb' }
        ] },
        { t: 'h', text: 'Point-to-point and competing consumers' },
        { t: 'p', text: "In the classic queue model each message is delivered to **one** consumer, not all of them. This is **point-to-point**. When many workers read from the same queue they **compete** for messages, which is the **competing consumers** pattern: it is how you scale a queue horizontally. If one worker handles 20 messages per second and the producers send 100 per second, run 5 workers (plus headroom) and the backlog stays flat. Compare with [[pub-sub]], where every subscriber gets its own copy." },
        { t: 'h', text: 'Acknowledgement and the visibility timeout' },
        { t: 'p', text: "What if a worker takes a message and then crashes? If the broker had already deleted it, the work is lost. So brokers hand out messages on a **lease**: the message stays in the queue but becomes invisible to other consumers for a while. If the consumer acks, the message is deleted. If the lease expires first, the message reappears and another consumer gets it." },
        { t: 'p', text: "Amazon SQS calls the lease the **visibility timeout** (default 30 seconds, configurable up to 12 hours). RabbitMQ does it with connection state: a message delivered but unacked is returned to the queue if the consumer's channel closes. Google Pub/Sub calls it the **ack deadline**. Different names, same idea." },
        { t: 'sequence', caption: 'A worker crashes mid-job. The lease expires, the message reappears, a second worker finishes it. Note the message is processed twice from the broker perspective.', actors: [{ id: 'p', label: 'Producer' }, { id: 'q', label: 'Queue' }, { id: 'a', label: 'Worker A' }, { id: 'b', label: 'Worker B' }], steps: [
          { from: 'p', to: 'q', text: 'send(msg m-4017: resize img-91)' },
          { from: 'q', to: 'p', text: 'stored, ack', dashed: true },
          { from: 'q', to: 'a', text: 'deliver m-4017', note: 'visibility timeout 30 s starts; m-4017 hidden from others' },
          { from: 'a', to: 'a', text: 'processing... crash at t=12 s' },
          { from: 'q', to: 'q', text: 't=30 s: lease expires, m-4017 visible again' },
          { from: 'q', to: 'b', text: 'deliver m-4017 (attempt 2)' },
          { from: 'b', to: 'q', text: 'ack m-4017', note: 'message deleted for good' }
        ] },
        { t: 'callout', kind: 'warn', title: 'Set the timeout from the job, not from habit', text: "If the job takes up to 60 s and the visibility timeout is 30 s, the message reappears while worker A is still busy, a second worker starts the same job, and you do the work twice with no failure at all. Set the timeout to comfortably above your p99 processing time, and for long jobs extend the lease while working (SQS `ChangeMessageVisibility`, or a heartbeat)." },
        { t: 'h', text: 'A tiny worked example with real numbers' },
        { t: 'p', text: "Queue `thumbnails`, 3 workers, each handles one message per 200 ms (5/s), so 15/s total. A burst of 3,000 uploads arrives in one minute (50/s)." },
        { t: 'calc', title: 'Backlog during a burst', lines: [
          { label: 'Arrival rate during burst', expr: '3000 msgs / 60 s', result: '50 msg/s' },
          { label: 'Drain rate (3 workers x 5/s)', expr: '3 x 5', result: '15 msg/s' },
          { label: 'Backlog growth', expr: '50 - 15', result: '35 msg/s' },
          { label: 'Backlog at end of burst', expr: '35 x 60', result: '2,100 msgs' },
          { label: 'Time to drain after burst (arrival back to 2/s)', expr: '2100 / (15 - 2)', result: 'about 162 s' },
          { label: 'Wait for the last message of the burst', expr: '2100 / 15', result: 'about 140 s' }
        ], note: 'Without the queue, 35 of every 50 requests per second would have failed or timed out during the burst. With it, nothing failed; users waited a couple of minutes for thumbnails. With 6 workers from the start, the backlog would peak at 1,200 and drain in about 43 s. This is the whole value proposition.' },
        { t: 'viz', id: 'pubsub-fanout', caption: 'Switch between one shared queue and per-subscriber copies, and watch which consumers see each message.' }
      ]
    },
    {
      id: 'ordering-and-guarantees',
      title: 'Ordering, duplicates and what the broker promises',
      blocks: [
        { t: 'p', text: "Queues look like a FIFO line, but competing consumers break the illusion. Messages m1, m2, m3 leave the queue in order, but worker A may take m1 and be slow while worker B finishes m2 and m3 first. **The broker delivers in order; the system processes out of order.** Retries make it worse: m1 fails, comes back later, and is processed after m2." },
        { t: 'table', head: ['Guarantee', 'What it means', 'Typical broker behaviour'], rows: [
          ['Delivery', 'At-least-once is the default: a message may be delivered more than once (lost ack, expired lease). See [[delivery-semantics]].', 'SQS standard, RabbitMQ with manual ack, Pub/Sub'],
          ['Ordering', 'Best-effort FIFO or none, unless you ask for strict ordering within a key.', 'SQS standard: best effort. SQS FIFO: strict per message group. RabbitMQ: FIFO per queue with one consumer; reordering with requeues.'],
          ['Durability', 'Message survives broker restart because it is persisted and (ideally) replicated.', 'RabbitMQ needs durable queues, persistent messages and publisher confirms. SQS stores across multiple availability zones.'],
          ['Dedup', 'Broker may suppress duplicates within a window.', 'SQS FIFO deduplicates by deduplication id for a 5 minute window.']
        ], caption: 'Read the table as defaults. Every broker lets you trade throughput for stronger guarantees.' },
        { t: 'p', text: "When order matters (all events for one bank account, one chat room, one order), the standard trick is to **partition by key**: route every message with the same key to the same single consumer, and let different keys run in parallel. SQS FIFO calls this the **message group id**; Kafka calls it the partition key ([[kafka-deep-dive]]); RabbitMQ has the consistent-hash exchange plugin and single-active-consumer queues. Global ordering across all messages and parallelism are in direct conflict: you get one or the other." },
        { t: 'h', text: 'Duplicates are normal, so consumers must be idempotent' },
        { t: 'p', text: "Because a lost ack looks identical to a lost message, a broker that wants to never lose anything has to redeliver when in doubt. The consequence: **your consumer will occasionally see the same message twice.** The fix lives in the consumer, not the broker: make processing **idempotent**. Store the processed message id (or a business key such as `order-881:charge`) in the same database transaction as the side effect, and skip it if present. Details in [[idempotency-exactly-once]]." },
        { t: 'callout', kind: 'tip', title: 'Rule of thumb', text: "Assume at-least-once and unordered unless you have deliberately configured otherwise and read the fine print. Design the consumer so that running a message twice, or out of order with its neighbours, is harmless." }
      ]
    },
    {
      id: 'variants',
      title: 'Variants: queue, log and broker styles',
      blocks: [
        { t: 'p', text: "Two storage models hide behind the word 'queue'. A **traditional queue** deletes a message once it is acked; the queue is a to-do list. A **log** (Kafka, Pulsar's storage layer, Redis Streams, Kinesis) appends messages to a durable ordered file and **keeps them**; consumers track their own position (offset) and can rewind. The log model is explored in [[kafka-deep-dive]]." },
        { t: 'table', head: ['Aspect', 'Traditional queue (SQS, RabbitMQ, ActiveMQ)', 'Log (Kafka, Pulsar, Kinesis, Redis Streams)'], rows: [
          ['After consumption', 'Message deleted on ack', 'Message retained until retention expires'],
          ['Who tracks progress', 'Broker tracks per-message state (in flight, acked)', 'Consumer (or its group) stores an offset'],
          ['Replay old data', 'Not possible once acked (unless you keep a copy)', 'Rewind the offset; reprocess days of history'],
          ['Fan-out to many apps', 'Needs one queue per consumer app (SNS to SQS, exchanges in RabbitMQ)', 'Many groups read the same log independently'],
          ['Per-message features', 'Per-message delay, priority, TTL, dead-lettering, selective ack', 'Mostly none: you process in partition order'],
          ['Ordering', 'Per queue, weakened by competing consumers and retries', 'Strict within a partition'],
          ['Slow message in the middle', 'Others keep flowing; one message retries alone', 'Blocks that partition unless you design a retry path ([[dead-letter-backpressure]])'],
          ['Parallelism limit', 'Add as many consumers as you like', 'Bounded by partition count'],
          ['Best at', 'Job and task distribution, work queues, request buffering', 'Event streams, pipelines, many consumers, replay, high throughput']
        ] },
        { t: 'h', text: 'Real brokers, briefly' },
        { t: 'list', ordered: false, items: [
          "**Amazon SQS.** Fully managed, effectively unlimited scale for the standard queue (at-least-once, best-effort ordering). FIFO queues add exactly-once processing semantics via deduplication and strict ordering per message group, at lower throughput limits. Messages historically up to 256 KiB (AWS has raised this limit since, so check the current figure); retention 1 minute to 14 days. No servers to run.",
          "**RabbitMQ.** An AMQP broker with rich routing: producers publish to an **exchange** (direct, topic, fanout, headers) which routes to **queues** by binding rules. Strong on per-message acks, priorities, TTLs, dead letter exchanges. Classic queues are single-leader; quorum queues (Raft-based) replicate for safety. Streams add a log-like type.",
          "**ActiveMQ, IBM MQ.** Older JMS-era brokers; still common in enterprises, same concepts.",
          "**Google Cloud Pub/Sub.** Despite the name, a subscription behaves like a managed queue with competing consumers ([[pub-sub]]).",
          "**Redis lists and Streams.** Cheap in-memory queues. A Redis list used with `LPUSH`/`BRPOP` is a quick work queue with weak durability; Streams with consumer groups are closer to a log with acks. Libraries such as Sidekiq, BullMQ and Celery's Redis backend sit on these.",
          "**Database as a queue.** A `jobs` table with `SELECT ... FOR UPDATE SKIP LOCKED` works well to a few thousand jobs per second, and gives you transactional enqueue with your business write for free (see [[outbox-pattern]]). Reach for it first when the system is small."
        ] },
        { t: 'h', text: 'Other features you will meet' },
        { t: 'list', ordered: false, items: [
          "**Delay queues and scheduled delivery**: hold a message for N seconds (SQS up to 15 minutes; RabbitMQ via plugins or TTL plus dead letter tricks). Useful for retries, reminders.",
          "**Priority**: RabbitMQ supports priority queues. SQS does not; use two queues and poll the high-priority one first.",
          "**Long polling**: the consumer asks for messages and the broker waits up to 20 s for one to arrive, cutting empty responses and cost.",
          "**Batching**: send and receive up to 10 messages per SQS call. Batching is the biggest cost and throughput lever.",
          "**Dead letter queues**: park messages that keep failing. Covered in [[dead-letter-backpressure]]."
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: what a queue costs you, and when not to use one',
      blocks: [
        { t: 'compare', title: 'Synchronous call vs queue', items: [
          { name: 'Synchronous call (HTTP or gRPC)', pros: ['Simple mental model and easy debugging: one stack trace.', 'The caller gets the result immediately and knows success or failure.', 'No extra infrastructure to run or pay for.'], cons: ['Caller is coupled in time, rate and failure to the callee.', 'Latency of the slowest dependency is added to every request.', 'Retries by callers during an outage can amplify it into a retry storm.'], useWhen: 'The user needs the answer to proceed (login, price lookup, balance check), the work is fast, and the dependency is reliable enough.' },
          { name: 'Queue (asynchronous)', pros: ['Absorbs bursts and lets you size workers for average load.', 'Producer survives consumer outages; backlog is a clear health signal.', 'Independent scaling, deployment and retry policy per consumer.', 'Natural place for retries, delays and dead-lettering.'], cons: ['Result is not immediate; you need status polling, a callback or a push to tell the user ([[webhooks]], [[realtime-comms]]).', 'Duplicates and reordering force idempotent consumers.', 'A new component to operate, monitor, secure and capacity-plan.', 'Harder to debug: one request becomes several hops across time.'], useWhen: 'The work can complete later, is bursty, slow, flaky or fan-out heavy: emails, image and video processing, webhooks delivery, billing runs, indexing, notifications.' }
        ] },
        { t: 'h', text: 'When NOT to use a queue' },
        { t: 'list', ordered: false, items: [
          "**The caller needs the result to continue.** Wrapping a request/response call in a queue with a reply queue gives you the same latency plus extra complexity. Use a direct call.",
          "**You need a strictly ordered global sequence at high throughput.** A single queue consumer is a bottleneck; reconsider the requirement or partition by key.",
          "**The work is cheap and the system is small.** A background thread or a `jobs` table may be enough. Every broker is another thing that pages you at 3 a.m.",
          "**You use the queue to hide a capacity problem.** If the average arrival rate exceeds the average processing rate, the backlog grows forever. A queue shifts load in time; it does not create capacity. See [[dead-letter-backpressure]].",
          "**You need to query the data.** A queue is not a database. You cannot ask 'show me all messages for user 7'. Use a table or a log."
        ] },
        { t: 'callout', kind: 'sde2', title: 'The seniority signal', text: "A junior says 'add Kafka to decouple'. An SDE-2 says what is being decoupled (time, rate, failure), what guarantee is needed (loss tolerance, ordering key, duplicate handling), what the consumer does on failure, and what the user sees while the message is in flight." },
        { t: 'h', text: 'Failure modes to name' },
        { t: 'list', ordered: false, items: [
          "**Poison message**: a message that always crashes the consumer is retried forever and blocks capacity. Fix with max receive count and a DLQ.",
          "**Unbounded backlog**: arrival rate exceeds drain rate for long enough that messages exceed retention and are silently dropped, or latency becomes useless. Monitor queue age, not only depth.",
          "**Redelivery storm**: a slow downstream makes visibility timeouts expire, messages reappear, more concurrent work hits the already slow downstream. Back off and cap concurrency.",
          "**Lost message on publish**: the producer crashed between its database commit and its send. That is the dual-write problem, solved by [[outbox-pattern]]."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Task queues in web frameworks.** Celery (Python), Sidekiq (Ruby), BullMQ (Node) and Spring with RabbitMQ or SQS listeners all follow the same model: the web process enqueues a job and returns; a worker pool executes it. Email sending, report generation and image processing are the usual jobs.",
          "**Amazon SQS in AWS architectures.** The default decoupling primitive between services and a common buffer in front of Lambda: S3 event to SQS to Lambda is a standard pattern, with a DLQ to catch failures. SNS to many SQS queues gives fan-out with independent retry per consumer ([[pub-sub]]).",
          "**RabbitMQ for routing-heavy workloads.** Order routing by region, priority lanes, RPC-style request/reply and per-message TTL are natural fits for its exchange model.",
          "**Payment and ticketing systems** put a queue between the user-facing API and the slow, rate-limited downstream (card network, seat inventory) so spikes show up as queue depth rather than errors. This is the heart of flash-sale designs such as [[cs-flash-sale]] and of [[cs-notification-system]].",
          "**Webhook delivery** is a queue plus retries with exponential backoff per destination ([[webhooks]], [[retries-backoff-jitter]])."
        ] },
        { t: 'p', text: "If an interviewer asks you to design the queue itself, that is [[cs-message-queue]]: storage layout, replication, consumer tracking, and delivery semantics, which build directly on this page and on [[kafka-deep-dive]]." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Bring up a queue whenever you hear: spikes, slow downstream, 'do it in the background', fan-out to many systems, third-party API with rate limits, or a requirement that the write path stay fast. Most case studies use at least one: [[cs-notification-system]], [[cs-web-crawler]], [[cs-ticket-booking]], [[cs-food-delivery]], [[cs-ad-click-aggregator]]." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "\"I would put a queue between the upload API and the thumbnail workers. The API stores the file, writes a message and returns 202 in 200 ms. Workers compete for messages and ack after the thumbnail is written; if a worker dies, the visibility timeout expires and another one retries. Delivery is at-least-once, so the worker is idempotent, keyed on image id. A DLQ catches poison messages after five attempts. I scale workers on queue age, and the queue turns a traffic spike into a backlog instead of an outage.\"" },
        { t: 'h', text: 'Follow-ups to be ready for' },
        { t: 'list', ordered: false, items: [
          "**'What if the worker crashes after finishing but before acking?'** Message reappears, work runs again, so idempotency or a dedupe key makes the second run a no-op.",
          "**'How do you keep order?'** Partition by entity key to a single consumer per key; accept that global order is not available at scale.",
          "**'What if the queue is down?'** Producer buffers locally, or writes to the database first and relays with the [[outbox-pattern]]; choose fail-open or fail-closed per feature.",
          "**'Queue or Kafka?'** Work distribution with per-message retry: queue. Event stream with many readers and replay: log. See [[kafka-deep-dive]] and the table above.",
          "**'How do you know it is healthy?'** Queue depth, age of oldest message, consumer lag, DLQ size, processing error rate ([[observability]])."
        ] },
        { t: 'callout', kind: 'warn', title: 'Trap answers', text: "'Exactly-once delivery' offered casually. 'Queues guarantee order' without mentioning competing consumers. 'Just add more workers' when the real bottleneck is a database all workers write to." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Acking before processing.** Ack at receive time and a crash loses the message. Ack after the work is durably done (see [[delivery-semantics]]).",
          "**Visibility timeout shorter than the job.** Duplicate concurrent processing with no error anywhere.",
          "**Big payloads in messages.** SQS has a size cap (256 KiB for a long time; check the current limit). Put the blob in object storage and send a reference (the claim-check pattern).",
          "**Retrying instantly forever.** A transient outage turns into a hot loop. Use exponential backoff with jitter, a max attempts count and a DLQ ([[dead-letter-backpressure]]).",
          "**Alerting only on queue depth.** A queue of 1 million messages draining fast is healthy; a queue of 50 whose oldest message is 6 hours old is broken. Alert on age.",
          "**Treating the queue as the source of truth.** Retention expires, messages are deleted on ack. The database holds truth; the queue carries intent.",
          "**One queue for everything.** A slow job type starves quick ones. Separate queues per workload class, with their own concurrency.",
          "**Producer commits then sends, with no safety net.** A crash between the two loses the event forever. Use the [[outbox-pattern]]."
        ] }
      ]
    }
  ],
  takeaways: [
    'A queue decouples producer and consumer in time, rate and failure; it turns a spike or an outage into a backlog you can see and drain.',
    'Messages are leased, not given: the broker hides a received message until ack or timeout, and redelivers if the consumer vanishes. That is why delivery is at-least-once.',
    'Competing consumers scale a queue horizontally, but processing order is no longer delivery order. For ordering, partition by key.',
    'Consumers must be idempotent; the broker cannot make duplicates impossible.',
    'Traditional queues delete on ack and suit task distribution; logs retain and suit event streams and replay.',
    'A queue moves load in time and does not add capacity; if arrival exceeds drain rate the backlog grows without bound.',
    'Monitor age of the oldest message and DLQ size, not just depth.'
  ],
  interviewQuestions: [
    { q: 'Why would you put a queue between your API and a background worker, and what do you give up?', level: 'SDE-2', hint: 'Name the three couplings it removes, then the costs.', answer: ['Removes temporal, rate and failure coupling; API returns fast and survives a dead consumer; spikes become backlog.', 'Gives up immediate results (need status polling or push), strict ordering, and simplicity; adds an operational component.', 'Consumers must be idempotent because delivery is at-least-once.', 'Alert on queue age and DLQ size, scale workers on backlog.'] },
    { q: 'A worker takes a message, processes it, but crashes before acking. What happens and how do you keep the system correct?', level: 'SDE-2', hint: 'Think visibility timeout and side effects.', answer: ['Lease (visibility timeout or channel close) expires and the message is redelivered to another worker.', 'The side effect may already have happened, so the second run must be a no-op: dedupe by message id or business key in the same transaction as the effect.', 'Alternative is to make the effect naturally idempotent (upsert, set status) rather than increment.', 'Tune the timeout above p99 job time and extend it for long jobs.'] },
    { q: 'How would you preserve per-user ordering of messages while still processing in parallel?', level: 'SDE-2', hint: 'Partition by key.', answer: ['Route all messages with the same user id to the same partition or message group; one consumer handles a group at a time.', 'SQS FIFO message group id, Kafka partition key, RabbitMQ consistent-hash exchange or single-active-consumer.', 'Parallelism is bounded by number of distinct keys and partitions; a hot key serialises.', 'Retries can still reorder unless a failed message blocks its group.'] },
    { q: 'When would you choose a log like Kafka over a traditional queue like SQS?', level: 'SDE-2', hint: 'Retention, replay, number of consumer apps.', answer: ['Many independent consumers of the same stream, replay and reprocessing, very high throughput, strict per-partition order: log.', 'Simple work distribution, per-message retry and delay, no ordering needs, minimal ops: queue.', 'Cost of log: parallelism bounded by partitions, head-of-line blocking within a partition, more operational weight.'] }
  ],
  quiz: [
    { q: 'Your SQS visibility timeout is 30 seconds. A job usually takes 10 seconds but occasionally 90. What is the most likely symptom?', options: ['Messages are lost when the job takes longer than 30 seconds', 'The queue blocks until the slow job finishes', 'Slow jobs are picked up by a second worker while the first still runs, so work happens twice', 'SQS automatically extends the timeout to match the job'], answer: 2, explain: 'When the lease expires the message becomes visible again and another worker receives it, so the job runs concurrently twice. Nothing is lost and SQS does not auto-extend; you must raise the timeout or call ChangeMessageVisibility. The queue does not block because other messages continue to flow.' },
    { q: 'Three workers consume one queue holding m1, m2, m3 in that order. Which statement is true?', options: ['Messages are always processed in order m1, m2, m3', 'Messages are delivered in order but may finish processing out of order', 'Each message is delivered to all three workers', 'The broker waits for m1 to be acked before delivering m2'], answer: 1, explain: 'Competing consumers process in parallel, so a slow m1 can finish after m2 and m3. Point-to-point means one worker per message, not all three. Waiting for each ack would serialise the queue, which standard queues do not do.' },
    { q: 'Arrival rate is 100 msg/s on average, workers drain 80 msg/s total, and traffic is steady. What does the queue do?', options: ['Absorbs the difference indefinitely at no cost', 'Grows by about 20 msg/s until retention drops messages or latency becomes useless', 'Automatically rejects 20 msg/s to match capacity', 'Stays flat because queues buffer peaks only'], answer: 1, explain: 'A queue shifts load in time; it adds no capacity. With a persistent deficit the backlog grows without bound until it hits retention or limits. You need more consumers, less input or deliberate load shedding.' },
    { q: 'You need to run a user-visible checkout step and show the result on the same page immediately. What is the best fit?', options: ['Put the step on a queue and block the HTTP request on a reply queue', 'Use a delay queue so the step happens a few seconds later', 'Use a log with replay enabled', 'Call the service directly and keep the queue for follow-up work like emails'], answer: 3, explain: 'When the caller needs the answer to proceed, a queue with a reply path only adds latency and moving parts. Use a synchronous call for the critical path and queue the non-critical follow-ups.' },
    { q: 'A consumer acks each message as soon as it is received, then writes to the database. The process is killed mid-write. What happens?', options: ['The message is redelivered and processed again', 'The message is lost; the write never happens', 'The broker rolls back the database write', 'The message moves to the dead letter queue'], answer: 1, explain: 'Acking first gives at-most-once behaviour: the broker has already deleted the message, so nothing will retry. Ack after the work is durable to get at-least-once, and make the work idempotent.' },
    { q: 'You need messages for the same customer processed in order, with many customers in parallel. Which design works?', options: ['One queue and as many consumers as possible', 'A queue partitioned or grouped by customer id so one consumer handles each customer at a time', 'A priority queue with the customer id as priority', 'A fanout exchange to all consumers'], answer: 1, explain: 'Keyed partitioning (SQS FIFO message group id, Kafka key) serialises within a key and parallelises across keys. Plain competing consumers break order, priority is unrelated, and fanout would duplicate each message to every consumer.' }
  ],
  flashcards: [
    { front: 'Point-to-point vs publish-subscribe', back: 'Point-to-point: each message goes to exactly one consumer (work distribution). Pub-sub: every subscription gets its own copy of each message.' },
    { front: 'Competing consumers', back: 'Several workers read from the same queue and each message goes to one of them. It is how you scale queue processing horizontally.' },
    { front: 'Visibility timeout', back: 'A lease on a received message: it is hidden from other consumers for N seconds and reappears if not acked in time. Redelivery after a crash is built on it.' },
    { front: 'Ack before vs after processing', back: 'Ack before: crash loses the message (at-most-once). Ack after: crash redelivers (at-least-once). Prefer after plus an idempotent consumer.' },
    { front: 'Queue vs log', back: 'Queue deletes on ack and is a to-do list. Log keeps messages for a retention period, consumers track offsets and can replay.' },
    { front: 'Load leveling', back: 'A queue absorbs a burst and lets consumers drain it at their own steady rate, so downstream is sized for average, not peak.' },
    { front: 'Why can queues reorder messages?', back: 'Parallel consumers finish at different speeds and failed messages are redelivered later. Delivery order is not processing order. Partition by key to keep per-key order.' },
    { front: 'Claim-check pattern', back: 'Store the large payload in object storage and put only a reference in the message, staying under the broker size limit (256 KiB on SQS historically).' },
    { front: 'Which metric tells you a queue is unhealthy?', back: 'Age of the oldest message (and DLQ size). Depth alone can be large and fine, or small and stuck.' },
    { front: 'When not to use a queue', back: 'When the caller needs the result now, when the work is trivial, or when arrival rate permanently exceeds processing capacity (a queue adds no capacity).' }
  ],
  resources: [
    { title: 'takeUforward: Synchronous vs asynchronous communication', url: 'https://takeuforward.org/blogs/system-design/synchronous-vs-asynchronous-communication-in-system-design', type: 'article', author: 'takeUforward', why: 'Separates the transmission meaning from the service-communication meaning, then lists strengths and limits of each style.', free: true },
    { title: 'Amazon SQS Developer Guide: visibility timeout', url: 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html', type: 'docs', author: 'AWS', why: 'The authoritative description of the lease mechanism and how to tune and extend it.', free: true },
    { title: 'RabbitMQ Tutorials', url: 'https://www.rabbitmq.com/tutorials', type: 'docs', author: 'Broadcom / RabbitMQ team', why: 'Hands-on work queues, pub-sub, routing and RPC in six short lessons; best beginner path.', free: true },
    { title: 'RabbitMQ: Consumer Acknowledgements and Publisher Confirms', url: 'https://www.rabbitmq.com/docs/confirms', type: 'docs', author: 'RabbitMQ team', why: 'Exact semantics of ack, nack, requeue and confirms, including the failure cases.', free: true },
    { title: 'Enterprise Integration Patterns', url: 'https://www.enterpriseintegrationpatterns.com/', type: 'book', author: 'Gregor Hohpe, Bobby Woolf', why: 'The vocabulary (competing consumers, idempotent receiver, dead letter channel) that everyone in messaging uses.', free: true },
    { title: 'Avoiding insurmountable queue backlogs', url: 'https://aws.amazon.com/builders-library/avoiding-insurmountable-queue-backlogs/', type: 'article', author: 'Amazon Builders Library', why: 'Deep, practical view of backlog behaviour, retries and why queue age matters.', free: true }
  ],
  viz: ['pubsub-fanout']
});
