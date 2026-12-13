SDH.addTopic({
  id: 'dead-letter-backpressure',
  track: 'messaging',
  kind: 'concept',
  title: 'Dead Letter Queues, Retries & Backpressure',
  subtitle: 'What to do with the message that always fails, the downstream that is slow, and the producer that is faster than everyone.',
  level: 2,
  minutes: 38,
  importance: 2,
  tags: ['dlq', 'retries', 'backpressure', 'poison-message', 'load-shedding', 'consumer-lag', 'autoscaling'],
  prereqs: ['message-queues', 'delivery-semantics'],
  related: ['kafka-deep-dive', 'pub-sub', 'retries-backoff-jitter', 'circuit-breaker-bulkhead', 'timeouts-load-shedding', 'rate-limiting-algorithms', 'auto-scaling', 'observability', 'idempotency-exactly-once'],
  summary: 'Asynchronous pipelines fail in two characteristic ways: a single bad message that is retried forever, and a sustained mismatch between arrival and processing speed that grows a backlog without limit. Retries with delay, dead letter queues with a redrive process, bounded queues, backpressure, load shedding and lag-based autoscaling are the standard toolkit for both.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the stuck parcel and the flooded conveyor',
      blocks: [
        { t: 'p', text: "Imagine a parcel-sorting line. Most parcels slide through. One day a parcel arrives with a smudged address that no worker can read. A naive line keeps handing it to workers, who keep failing and putting it back at the front. Soon every worker is busy with that one parcel and the belt backs up behind it. That is a **poison message**. The fix is an **exception bin**: after a few failed tries, move the parcel aside, keep the line moving, and let a human or a script deal with it later. That bin is a **dead letter queue (DLQ)**." },
        { t: 'p', text: "A different day, the warehouse upstream doubles its output. The conveyor fills, parcels fall off the end, and the sorting hall is buried. Nobody told the upstream to slow down. The remedy is **backpressure**: a signal that travels backward from the slow stage to the fast one, saying 'wait', so that the system degrades in a controlled way instead of collapsing." },
        { t: 'p', text: "These two problems appear in every queue-based system ([[message-queues]], [[kafka-deep-dive]]). The first is about **individual items** that cannot be processed. The second is about the **aggregate rate**. Mixing them up leads to wrong fixes: more retries do not help a rate problem, and more consumers do not help a poison message." },
        { t: 'h', text: 'What breaks without these tools' },
        { t: 'list', ordered: false, items: [
          "**Infinite retry loop.** A message with malformed JSON throws on every attempt. In a log such as Kafka it blocks its partition; in a queue it burns capacity forever and hides real work.",
          "**Retry storm.** A downstream API is down for 30 seconds. All consumers retry instantly in a tight loop, hammering it the moment it recovers and keeping it down.",
          "**Unbounded memory or disk.** A producer faster than the consumer grows the in-process buffer until the JVM runs out of heap, or the broker out of disk.",
          "**Meaningless latency.** A queue holding two hours of backlog serves each new message after two hours: technically correct, practically a failure for a 'send my OTP' request."
        ] }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: retries, delay tiers and the DLQ',
      blocks: [
        { t: 'h', text: 'First, classify the failure' },
        { t: 'p', text: "Retrying only helps when the failure is **transient**: a timeout, a 503, a deadlock, a throttled API. It never helps when the failure is **permanent**: a message that fails validation, references a user that does not exist, or hits a bug in your code. The cheapest improvement to any consumer is to distinguish them." },
        { t: 'table', head: ['Failure kind', 'Example', 'Right response'], rows: [
          ['Transient', 'HTTP 503, connection reset, DB deadlock, rate limit', 'Retry later with exponential backoff and jitter ([[retries-backoff-jitter]]), up to a limit'],
          ['Permanent (data)', 'Invalid schema, missing required field, unknown enum value', 'Do not retry; send straight to DLQ with the error reason'],
          ['Permanent (logic)', 'Bug in handler throwing NullPointerException', 'Retries are futile; DLQ, fix the code, redrive'],
          ['Dependent-state', 'Event for order 881 arrives before OrderCreated 881', 'Short delayed retry (the dependency may arrive), then DLQ'],
          ['Overload', 'Downstream returns 429 or latency spikes', 'Slow down (backpressure, circuit breaker), do not just retry harder']
        ] },
        { t: 'h', text: 'Where do retries wait?' },
        { t: 'p', text: "Retrying immediately is usually wrong, since the cause is likely still there. You want a **delay**. Different brokers give different tools." },
        { t: 'list', ordered: false, items: [
          "**SQS**: the message returns to the queue when its visibility timeout expires, so by changing the timeout per failure (`ChangeMessageVisibility`) you implement backoff: 30 s, then 2 min, then 10 min. SQS also tracks `ApproximateReceiveCount`, and a **redrive policy** moves a message to a DLQ after `maxReceiveCount` receives.",
          "**RabbitMQ**: use a **dead letter exchange (DLX)** plus per-queue message TTL. A failing message is published to a 'retry-30s' queue with a 30 s TTL and no consumers; when the TTL expires, it is dead-lettered back to the main exchange. Chain tiers for longer backoff.",
          "**Kafka**: there is no per-message delay or per-message ack, so retries are built from topics. A failed record is produced to `orders.retry.1m`, then `orders.retry.10m`, then `orders.dlq`. A retry consumer reads each tier, waits until the record's due time (by pausing the partition, not by sleeping inside poll) and republishes it to the main topic. This keeps the main topic flowing at the price of **losing per-key order** for retried records. Frameworks such as Spring Kafka's retryable topics implement this pattern.",
          "**Google Pub/Sub**: subscriptions have retry policy with exponential backoff, and a **dead letter topic** with max delivery attempts (5 by default when enabled, adjustable)."
        ] },
        { t: 'diagram', dir: 'LR', caption: 'Retry tiers on Kafka. Failures leave the main topic flow immediately, wait in delay topics, and end in the DLQ after the final attempt.', nodes: [
          { id: 'main', label: 'orders (main)', kind: 'stream' },
          { id: 'cons', label: 'Order consumer', kind: 'worker' },
          { id: 'r1', label: 'orders.retry.1m', kind: 'stream', sub: 'wait 1 minute' },
          { id: 'r2', label: 'orders.retry.10m', kind: 'stream', sub: 'wait 10 minutes' },
          { id: 'dlq', label: 'orders.dlq', kind: 'queue', sub: 'park + alert' },
          { id: 'db', label: 'Downstream API/DB', kind: 'db' },
          { id: 'ops', label: 'Operator / redrive job', kind: 'user' }
        ], edges: [
          { from: 'main', to: 'cons', label: 'poll' },
          { from: 'cons', to: 'db', label: 'process' },
          { from: 'cons', to: 'r1', label: 'transient failure' },
          { from: 'r1', to: 'r2', label: 'fails again' },
          { from: 'r2', to: 'dlq', label: 'attempts exhausted' },
          { from: 'cons', to: 'dlq', label: 'permanent failure', dashed: true },
          { from: 'dlq', to: 'ops', label: 'inspect' },
          { from: 'ops', to: 'main', label: 'redrive after fix', dashed: true }
        ] },
        { t: 'viz', id: 'retry-backoff', caption: 'Compare fixed, exponential and jittered retry schedules, and see how many clients hit a recovering service at the same moment.' },
        { t: 'h', text: 'A worked timeline: one poison message among healthy ones' },
        { t: 'sequence', caption: 'Message m-77 has invalid JSON. After 3 receives SQS moves it to the DLQ and the queue continues. Healthy messages are never delayed beyond the failed attempts.', actors: [{ id: 'q', label: 'Main queue' }, { id: 'c', label: 'Consumer' }, { id: 'd', label: 'DLQ' }, { id: 'o', label: 'On-call engineer' }], steps: [
          { from: 'q', to: 'c', text: 'receive m-77 (receiveCount 1)' },
          { from: 'c', to: 'c', text: 'parse error: not retryable?', note: 'a smart consumer would DLQ immediately here' },
          { from: 'q', to: 'c', text: 'visibility expires, receive m-77 (count 2)' },
          { from: 'q', to: 'c', text: 'receive m-77 (count 3)' },
          { from: 'q', to: 'd', text: 'count > maxReceiveCount(3): move m-77', note: 'redrive policy; DLQ retention should exceed source retention' },
          { from: 'd', to: 'o', text: 'alarm: DLQ depth > 0', dashed: true },
          { from: 'o', to: 'q', text: 'fix bug, redrive m-77 to main queue', dashed: true }
        ] },
        { t: 'h', text: 'Handling the DLQ' },
        { t: 'p', text: "A DLQ is a place where messages wait for a decision, not a trash can. An unwatched DLQ is silent data loss with extra steps. A healthy practice has four parts." },
        { t: 'list', ordered: true, items: [
          "**Capture context.** Keep the original payload, headers, source topic/partition/offset, attempt count, exception class and message, stack trace summary and timestamps. Kafka libraries put these in record headers. Without context the DLQ message is a puzzle.",
          "**Alert on DLQ arrival.** An alarm on DLQ depth greater than zero (or rate over a threshold). Treat the DLQ as an incident signal, because it means a bug, a data issue or an outage.",
          "**Diagnose and fix.** Decide: is it a code bug (fix and deploy), bad data (repair or discard), or a missing dependency (wait)? Triage tooling groups by error class so one bug does not mean 4,000 separate investigations.",
          "**Redrive.** Move messages back to the source after the fix. SQS offers a console and API redrive (to the source queue or a custom destination); Kafka needs a small job that reads the DLQ and republishes. Redrive throttled, and the consumer must be **idempotent**, because some of these messages may have been partially processed ([[delivery-semantics]]). Discard what is truly invalid, with an audit record."
        ] },
        { t: 'callout', kind: 'warn', title: 'DLQ retention must outlive the source', text: "In SQS standard queues a message that moves to a DLQ keeps its original enqueue timestamp, so the retention clock keeps ticking (AWS documents that FIFO queues behave differently, so check the docs for your queue type). If the source queue retains for 4 days and the DLQ for 4 days, a message that fails on day 3 has one day left to be fixed. Set the DLQ retention to the maximum (14 days) so you have time to react. Also remember that a DLQ for a FIFO queue must itself be FIFO." }
      ]
    },
    {
      id: 'backpressure',
      title: 'Backpressure: when producers outrun consumers',
      blocks: [
        { t: 'p', text: "Retries and DLQs deal with bad messages. **Backpressure** deals with a mismatch between the rate in and the rate out. The foundational relation is **Little's Law**: the average number of items in a system equals arrival rate times average time in the system, `L = lambda x W`. If lambda exceeds the service rate mu for long, the queue length grows without bound. A queue is a shock absorber, not a capacity creator ([[message-queues]])." },
        { t: 'calc', title: 'Backlog arithmetic for a payment-notification queue', lines: [
          { label: 'Normal arrival rate', expr: 'assumption', result: '400 msg/s' },
          { label: 'Peak arrival (campaign) for 10 min', expr: 'assumption', result: '1,500 msg/s' },
          { label: 'Consumer fleet capacity (20 pods x 50 msg/s)', expr: '20 x 50', result: '1,000 msg/s' },
          { label: 'Backlog growth during the peak', expr: '1500 - 1000', result: '500 msg/s' },
          { label: 'Backlog at end of peak', expr: '500 x 600', result: '300,000 msgs' },
          { label: 'Drain time once arrival is back to 400/s', expr: '300000 / (1000 - 400)', result: '500 s (about 8.3 min)' },
          { label: 'Wait of the last message of the peak', expr: '300000 / 1000', result: '300 s' }
        ], note: 'If the OTP messages share this queue, users wait up to 5 minutes for a code that expires in 2: the system is up and the feature is broken. Separate queues per urgency class and a latency SLO on queue age fix this, not more retries.' },
        { t: 'viz', id: 'consumer-lag-backpressure', caption: 'Raise the producer rate above consumer capacity and watch lag grow; then try bounded buffers, shedding and autoscaling and see what each one trades away.' },
        { t: 'h', text: 'The backpressure toolbox' },
        { t: 'p', text: "There are only a few things a system can do when input exceeds capacity. Every strategy is a choice among them, and each sacrifices something." },
        { t: 'compare', title: 'Strategies when load exceeds capacity', items: [
          { name: 'Buffer (grow the queue)', pros: ['Absorbs short bursts with zero loss.', 'Simple; the broker does it for you.'], cons: ['Latency grows with the backlog; at some depth it becomes useless.', 'Hides the problem until retention or disk is exceeded.', 'Large backlogs make recovery slow.'], useWhen: 'Bursts are short relative to drain time and results are not time critical (reports, indexing, emails).' },
          { name: 'Slow the producer (backpressure proper)', pros: ['Keeps memory and latency bounded.', 'Pushes the decision to whoever can act: the caller can retry, queue, or give up.'], cons: ['Producers must handle rejection (429, blocking, timeouts).', 'Propagation across many hops is fiddly.'], useWhen: 'Producer is under your control or can honour 429/Retry-After; streaming pipelines with bounded buffers.' },
          { name: 'Shed load (drop)', pros: ['Protects the system and the important work.', 'Constant latency for what you do accept.'], cons: ['Data or requests are lost; needs a priority policy.', 'Dropping silently is dangerous.'], useWhen: 'Freshness matters more than completeness (live metrics, location pings), or protecting critical flows during overload ([[timeouts-load-shedding]]).' },
          { name: 'Scale consumers', pros: ['Raises real capacity, so nothing is lost or delayed.'], cons: ['Not instant (cold start, partitions limit), costs money.', 'Bottleneck may be the shared downstream, so scaling consumers just moves the overload.', 'Kafka groups cap at partition count.'], useWhen: 'Sustained growth and the downstream can take it ([[auto-scaling]]).' }
        ] },
        { t: 'h', text: 'Bounded queues and where backpressure lives' },
        { t: 'p', text: "The most important rule is **bound everything**. An unbounded in-memory queue between two threads is a delayed out-of-memory error. Give each buffer a size and decide what happens when it is full: block the producer (bounded `BlockingQueue.put`), reject with an error the caller can see (`offer` returns false, HTTP 429 or 503 with `Retry-After`), or drop with a metric (drop oldest or drop newest)." },
        { t: 'list', ordered: false, items: [
          "**In-process.** Java `ArrayBlockingQueue` or a semaphore around the thread pool; Go bounded channels; Node streams with `highWaterMark` and `pipeline`. Reactive Streams and libraries built on it (Reactor, RxJava, Akka Streams) standardise **demand signalling**: the subscriber requests N items, and the publisher may not send more.",
          "**Pull-based consumers are naturally backpressured.** A Kafka consumer or an SQS poller takes only what it can handle (`max.poll.records`, batch size, number of in-flight messages). The broker holds the rest. This is a strong argument for pull over push ([[pub-sub]]).",
          "**TCP flow control and HTTP/2 flow control** do the same at the network layer; gRPC streaming exposes it as readiness and window sizes ([[grpc-protobuf]]).",
          "**At the edge**: [[rate-limiting-algorithms]] and an [[api-gateway]] reject excess before it enters the pipeline. Return 429 with `Retry-After` so well-behaved clients slow down.",
          "**Between services**: concurrency limits and bulkheads ([[circuit-breaker-bulkhead]]) so one slow dependency cannot consume all workers."
        ] },
        { t: 'h', text: 'Load shedding with priorities' },
        { t: 'p', text: "When capacity is truly exceeded, deliberately choose what to lose. Use separate queues by class (OTP and payment confirmations in a high-priority queue with reserved workers; marketing emails in a bulk queue that may be dropped or delayed), set a **TTL** on messages whose value decays (a 'your driver is arriving' push is worthless after 2 minutes), and drop expired messages at the consumer rather than process them. Amazon's Builders' Library essay on avoiding insurmountable queue backlogs describes the same ideas for large systems: prioritise new work, and skip or sideline old backlog so recovery is fast." },
        { t: 'h', text: 'Lag-based autoscaling' },
        { t: 'p', text: "The right scaling signal for a queue consumer is the **backlog**, not CPU. A consumer waiting on IO can be idle at 10 percent CPU while the queue grows. Use consumer lag in Kafka (records behind the log end, per partition) or, in SQS, `ApproximateNumberOfMessagesVisible` and `ApproximateAgeOfOldestMessage`. A common target: desired replicas = ceil(backlog / (per-consumer throughput x acceptable drain time)). Tools such as KEDA scale Kubernetes deployments on Kafka lag or SQS depth; AWS Lambda scales its pollers on SQS automatically with limits you can set." },
        { t: 'calc', title: 'Autoscaling target', lines: [
          { label: 'Backlog', expr: 'observed', result: '120,000 msgs' },
          { label: 'Per-consumer throughput', expr: 'assumption', result: '50 msg/s' },
          { label: 'Desired drain time', expr: 'SLO', result: '120 s' },
          { label: 'Replicas for the backlog alone', expr: '120000 / (50 x 120)', result: '20 pods' },
          { label: 'Add steady-state need (400 msg/s)', expr: '400 / 50', result: '+8 pods' },
          { label: 'Total desired', expr: '20 + 8', result: '28 pods (cap at partition count and downstream capacity)' }
        ], note: 'Always cap by something real: partitions in Kafka, the connection limit of the database, the downstream rate limit. Scaling consumers beyond what the shared dependency can take converts a backlog into an outage.' }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and failure modes',
      blocks: [
        { t: 'table', head: ['Decision', 'Gain', 'Cost'], rows: [
          ['Few retries then DLQ', 'Poison messages stop quickly; capacity stays free', 'A transient outage longer than the retry window floods the DLQ and needs a mass redrive'],
          ['Many retries with long backoff', 'Rides out long outages automatically', 'Failed messages are delayed for hours; ordering is lost; a real poison message takes long to surface'],
          ['Non-blocking retry topics', 'Main flow continues at full speed', 'Per-key ordering is broken for retried messages; more topics and consumers to run'],
          ['Blocking retry (stay on the message)', 'Preserves order', 'One bad message blocks the partition; needs a short, bounded retry and a DLQ exit'],
          ['Drop under overload', 'Bounded latency, protects critical work', 'Data loss; requires a priority and a metric so loss is visible'],
          ['Autoscale on lag', 'Meets latency SLO with fewer idle resources', 'Scale lag, partition limits, thrash; can overload the downstream']
        ] },
        { t: 'callout', kind: 'sde2', title: 'Order versus availability', text: "A strictly ordered consumer facing a failing message has two options: stop (block the key or partition until fixed) or skip (park it and continue, accepting out-of-order). Pick per use case. Ledger updates for one account may justify blocking and paging a human; a notification feed would rather skip and continue. Say which you chose and why." },
        { t: 'h', text: 'Failure modes' },
        { t: 'list', ordered: false, items: [
          "**DLQ as a graveyard.** Nobody looks, so bugs surface weeks later as angry customers. Alarm and own it.",
          "**Retry amplification.** Three layers each making 3 attempts means up to 27 calls hammering the dependency. Retry at one layer, and use a retry budget ([[retries-backoff-jitter]]).",
          "**Synchronised retries** without jitter hit a recovering dependency in waves. Always add jitter.",
          "**Breaker blindness.** Consumers keep pulling and failing while a dependency is down, filling the DLQ with perfectly good messages. Put a circuit breaker in front of the dependency and **pause consumption** while it is open ([[circuit-breaker-bulkhead]]).",
          "**Redrive stampede.** Dumping 500,000 DLQ messages back at full speed re-overloads the system. Redrive at a controlled rate.",
          "**Visibility timeout shorter than backoff plus processing**, so the same message is handled by two workers at once."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Amazon SQS** has first-class DLQ support: a redrive policy with `maxReceiveCount`, a console and API for redrive back to the source, and CloudWatch metrics for depth and age. Lambda event source mappings for SQS retry batches and rely on the queue's DLQ for the final failures.",
          "**RabbitMQ** uses dead letter exchanges: a message is dead-lettered when it is rejected without requeue, expires by TTL, or overflows a length limit. DLX plus TTL queues are the standard way to build delayed retries.",
          "**Kafka** has no built-in DLQ for consumers. Libraries and platforms fill the gap: Spring Kafka's `DeadLetterPublishingRecoverer` and non-blocking retry topics, Kafka Connect's `errors.deadletterqueue.topic.name` for sink connectors, and Uber's engineering writeups of retry and dead-letter topic hierarchies for reliable reprocessing.",
          "**Google Cloud Pub/Sub** supports dead letter topics with max delivery attempts and exponential backoff retry policies on subscriptions.",
          "**Reactive Streams** (Java 9 `Flow`, Reactor, Akka Streams) make backpressure part of the programming model; Netflix and others adopted these ideas for internal pipelines.",
          "**Webhook senders** such as payment platforms retry with increasing delays for days and then disable or flag endpoints that keep failing ([[webhooks]])."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Whenever you introduce a queue or consumer, expect: 'what if processing fails?' and 'what if producers are faster than consumers?'. Answer both without being asked and you stand out. These appear in [[cs-notification-system]], [[cs-web-crawler]], [[cs-ad-click-aggregator]], [[cs-message-queue]] and [[cs-flash-sale]]." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "\"Transient failures get retried with exponential backoff and jitter, up to a few attempts, via a delay queue or retry topics so the main flow is not blocked. Permanent failures and exhausted retries go to a DLQ with the error context, an alarm fires, and after the fix we redrive at a throttled rate; the consumer is idempotent so redrives are safe. For overload I bound every buffer, return 429 at the edge, use pull-based consumers so they set their own pace, shed low-priority traffic with TTLs, and autoscale consumers on queue age or lag, capped by partitions and downstream capacity.\"" },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**'One message keeps failing in Kafka. What happens?'** It blocks that partition if you keep retrying in place; use bounded retries then a DLQ topic, accepting that order for that key is relaxed.",
          "**'How do you retry with a delay in Kafka?'** Retry topics per delay tier with a consumer that waits until the due time and republishes; or a scheduler store ([[task-scheduling-workflows]]).",
          "**'Autoscaling did not help.'** Check partitions cap, downstream bottleneck, per-message cost, lock contention.",
          "**'How do you know the system is overloaded?'** Queue age, lag trend, utilisation, error rate; alert on trend, not just a threshold ([[observability]]).",
          "**'What gets dropped under overload?'** Lowest priority and oldest, announced by a metric."
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Retrying permanent errors.** Validation failures retried five times with backoff just delay the DLQ by an hour. Classify errors.",
          "**DLQ without alerting or ownership.** It will fill unnoticed.",
          "**Losing context when dead-lettering.** Preserve original payload, headers, and failure reason.",
          "**Sleeping inside the poll loop** to implement delay in Kafka. It triggers rebalances. Pause partitions or use delay topics.",
          "**Unbounded buffers** in consumers (an in-memory list or executor queue). Bound them and stop polling when full.",
          "**Autoscaling on CPU** for IO-bound consumers. Scale on lag or age.",
          "**Scaling the consumer when the database is the bottleneck.** More workers means more failing queries.",
          "**Redriving into a still-broken consumer.** Verify the fix on a few messages first.",
          "**Mixing urgent and bulk traffic in one queue**, so OTPs wait behind a newsletter."
        ] }
      ]
    }
  ],
  takeaways: [
    'Separate two problems: a bad message (retry then park it in a DLQ) and a bad rate (backpressure, shedding or scaling).',
    'Classify failures: retry only transient ones with exponential backoff and jitter; send permanent ones straight to the DLQ.',
    'A DLQ needs context on each message, an alarm, an owner, long retention and a throttled, idempotent redrive process.',
    'Kafka has no per-message retry, so build delay tiers with retry topics, at the cost of per-key ordering for retried records.',
    'Little\'s Law: if arrival exceeds service rate for long enough, a queue grows without limit; a queue absorbs bursts and creates no capacity.',
    'Bound every buffer and decide what happens when it is full: block, reject with 429, or drop with a metric. Pull-based consumers get backpressure for free.',
    'Autoscale consumers on lag or queue age, not CPU, and cap by partitions and the downstream limit.',
    'Retry at one layer only; pause consumption when a circuit breaker is open to avoid filling the DLQ with good messages.'
  ],
  interviewQuestions: [
    { q: 'Design the failure handling for a consumer that calls a flaky third-party API.', level: 'SDE-2', hint: 'Classify, delay, bound, park, redrive.', answer: ['Classify errors; retry only transient ones with exponential backoff and jitter, 3 to 5 attempts, via delay queue or retry topics.', 'Circuit breaker in front of the API; pause consumption when open.', 'After attempts exhaust, DLQ with context and an alarm; throttled idempotent redrive after the fix.', 'Idempotency key to the API so retries do not double-act.'] },
    { q: 'Producers are sending 3x more than consumers can process for 30 minutes. What do you do?', level: 'SDE-2', hint: 'Buffer, slow, shed, scale, and say which.', answer: ['Short term the queue absorbs it; compute the backlog and drain time to decide if latency is acceptable.', 'Scale consumers on lag up to partition and downstream caps.', 'Shed or delay low-priority work via TTL and separate queues; return 429 at the edge.', 'Alert on queue age; plan capacity for the peak or accept degraded freshness.'] },
    { q: 'How do you implement retry with delay in Kafka without blocking the partition?', level: 'SDE-2', hint: 'There is no per-message delay.', answer: ['Publish failures to tiered retry topics (1m, 10m, 1h), each with a consumer that waits until the due time by pausing, then republishes to the main topic.', 'Final tier is a DLQ topic with error headers.', 'Trade-off: order for the retried key is lost; for strict order block and page instead.', 'Never sleep inside poll; it triggers rebalances.'] },
    { q: 'Why should DLQ retention be longer than the source queue retention?', level: 'SDE-2', hint: 'SQS keeps the original enqueue time.', answer: ['The retention clock keeps ticking from the original enqueue time in SQS, so a message dead-lettered late has little time left.', 'Set the DLQ to maximum retention and alert quickly.', 'Redrive before expiry or the message is lost.'] }
  ],
  quiz: [
    { q: 'One consumer thread in a Kafka group keeps failing on offset 4120 of partition 3 and retries in place forever. What is the effect?', options: ['Partition 3 is blocked for that consumer, so everything behind offset 4120 waits', 'Only that message is delayed; the partition continues', 'Kafka moves the message to a DLQ automatically', 'Kafka rebalances the partition to another consumer, which succeeds'], answer: 0, explain: 'Kafka consumers read a partition sequentially and commit a position, so a message retried in place blocks all later records in that partition. There is no built-in DLQ, and another consumer would hit the same poison message. Use bounded retries then a DLQ topic.' },
    { q: 'A downstream payment API is down for 10 minutes. Your consumers retry every 100 ms with no jitter, up to 5 times, then dead-letter. What is the most likely outcome?', options: ['All messages succeed after the API recovers', 'The queue stops accepting messages', 'Nothing, since retries always help', 'Thousands of good messages land in the DLQ within seconds, and the retries add load as the API recovers'], answer: 3, explain: 'Five quick retries exhaust in half a second, far shorter than the outage, so valid messages are dead-lettered. Add backoff measured in minutes, jitter, and a circuit breaker that pauses consumption while the dependency is down.' },
    { q: 'Arrival is 600 msg/s, consumers handle 500 msg/s for 20 minutes. What is the approximate backlog at the end?', options: ['12,000 messages', '60,000 messages', '120,000 messages', '720,000 messages'], answer: 2, explain: 'Net growth is 100 msg/s for 1,200 seconds, which is 120,000 messages. 12,000 uses 120 seconds; 720,000 forgets to subtract the consumed 500/s.' },
    { q: 'Your IO-bound consumers sit at 15 percent CPU while the queue age is 40 minutes. What scaling signal should you use?', options: ['CPU utilisation', 'Memory usage', 'Consumer lag or age of the oldest message', 'Number of producers'], answer: 2, explain: 'IO-bound workers wait on the network, so CPU stays low even when overloaded. Backlog and age measure the actual unmet demand. Cap replicas by partitions and by what the downstream can handle.' },
    { q: 'Which is a true backpressure mechanism?', options: ['A bounded buffer that blocks or rejects producers when full', 'Increasing the queue size so it never fills', 'Retrying failed messages faster', 'Logging a warning when lag is high'], answer: 0, explain: 'Backpressure sends the limit back to the producer: block, reject (429) or demand-based signalling. A bigger queue only postpones the failure, faster retries add load, and logging does not change behaviour.' },
    { q: 'You redrive 400,000 messages from a DLQ back to the main queue right after deploying the fix. Production latency spikes. Why?', options: ['The DLQ messages are larger', 'The redrive re-offered a huge burst at full speed on top of live traffic', 'SQS throttles all queues after a redrive', 'The fix was incorrect'], answer: 1, explain: 'A mass redrive is a sudden spike of load. Redrive gradually with a rate limit, ideally to a lower-priority path, and make sure the consumer is idempotent for partially processed items.' }
  ],
  flashcards: [
    { front: 'Poison message', back: 'A message that fails every time it is processed. Without a retry limit it blocks a partition or burns worker capacity forever.' },
    { front: 'Dead letter queue', back: 'A parking queue for messages that exhausted retries or failed permanently, kept with error context for diagnosis and redrive.' },
    { front: 'Transient vs permanent failure', back: 'Transient (timeout, 503): retry with backoff. Permanent (bad schema, logic bug): DLQ immediately, since retries cannot help.' },
    { front: 'Kafka retry topics', back: 'Failed records go to tiered topics (orders.retry.1m, .10m) then a DLQ topic. Keeps the main flow moving but breaks per-key order for retried records.' },
    { front: 'RabbitMQ delayed retry', back: 'Dead letter exchange plus a queue with a message TTL and no consumers; on expiry messages dead-letter back to the main exchange.' },
    { front: 'SQS redrive policy', back: 'Configures maxReceiveCount and a DLQ: after that many receives without delete, the message moves to the DLQ. Console/API redrive moves them back.' },
    { front: "Little's Law", back: 'L = lambda x W: average items in system equals arrival rate times time in system. If arrivals exceed service rate the queue grows unboundedly.' },
    { front: 'Backpressure', back: 'A feedback signal from slow consumers to fast producers (block, 429, demand-based request(n)) that keeps buffers and latency bounded.' },
    { front: 'Load shedding', back: 'Deliberately dropping or delaying low-priority or stale work under overload to protect critical work. Use TTLs, priorities and a visible metric.' },
    { front: 'What to autoscale queue consumers on', back: 'Backlog or age of the oldest message (Kafka lag, SQS ApproximateAgeOfOldestMessage), capped by partitions and downstream capacity, not CPU.' }
  ],
  resources: [
    { title: 'Amazon SQS dead-letter queues', url: 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html', type: 'docs', author: 'AWS', why: 'Concrete redrive policy, maxReceiveCount, retention and redrive behaviour to copy.', free: true },
    { title: 'Avoiding insurmountable queue backlogs', url: 'https://aws.amazon.com/builders-library/avoiding-insurmountable-queue-backlogs/', type: 'article', author: 'David Yanacek (Amazon Builders Library)', why: 'How real systems keep latency bounded when a backlog forms: priority, shedding, separate queues.', free: true },
    { title: 'Timeouts, retries and backoff with jitter', url: 'https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/', type: 'article', author: 'Marc Brooker (Amazon Builders Library)', why: 'The case for jitter and bounded retries, with the retry amplification problem.', free: true },
    { title: 'Using load shedding to avoid overload', url: 'https://aws.amazon.com/builders-library/using-load-shedding-to-avoid-overload/', type: 'article', author: 'David Yanacek (Amazon Builders Library)', why: 'Practical load shedding and prioritisation, including what to measure.', free: true },
    { title: 'Enterprise Integration Patterns: Dead Letter Channel', url: 'https://www.enterpriseintegrationpatterns.com/patterns/messaging/DeadLetterChannel.html', type: 'article', author: 'Gregor Hohpe, Bobby Woolf', why: 'The original pattern definition and its relation to invalid message channels.', free: true }
  ],
  viz: ['consumer-lag-backpressure', 'retry-backoff']
});
