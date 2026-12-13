SDH.addTopic({
  id: 'stream-processing',
  track: 'messaging',
  kind: 'concept',
  title: 'Stream Processing (Windows, Watermarks, Flink)',
  subtitle: 'Compute continuously over unbounded data that arrives late, out of order and in bursts, without ever stopping.',
  level: 3,
  minutes: 40,
  importance: 2,
  tags: ['stream-processing', 'flink', 'kafka-streams', 'windowing', 'watermarks', 'event-time', 'checkpointing', 'exactly-once'],
  prereqs: ['kafka-deep-dive', 'delivery-semantics'],
  related: ['batch-processing', 'lambda-kappa', 'event-sourcing', 'change-data-capture', 'dead-letter-backpressure', 'idempotency-exactly-once', 'time-and-clocks', 'cs-leaderboard'],
  summary: 'Stream processors run continuous computations over unbounded event streams. The hard parts are time (event time versus processing time, windows, watermarks and late data), state (counters and joins that must survive failures), and correctness (checkpointing for exactly-once effects, backpressure). Flink, Kafka Streams and Spark Structured Streaming are the main systems.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: a river, not a lake',
      blocks: [
        { t: 'p', text: "A ride-hailing company wants a live dashboard: rides requested per city per minute, and an alert when a city's cancellation rate exceeds 20% over the last five minutes. Events arrive from millions of phones at a rate that never stops. Traditionally you would dump events into storage and run a nightly [[batch-processing]] job. That gives yesterday's answer. The alert is useless if it fires tomorrow." },
        { t: 'p', text: "**Stream processing** treats data as an **unbounded** sequence, a river with no end, and runs the computation continuously as events arrive. The program never 'finishes'; it holds running state (counts, sums, join buffers) and emits results as time passes." },
        { t: 'p', text: "Two things make this much harder than batch. First, you cannot wait until all the data is in, because it is never all in. Second, **real events do not arrive in the order they happened**. A phone in a tunnel sends a ride request stamped 12:00:58 that reaches your servers at 12:01:40. If you just count what arrives each minute, your numbers are wrong in ways that vary with network conditions." },
        { t: 'callout', kind: 'analogy', title: 'Mail sorted by postmark', text: "Think of a mail room that must report how many letters were written each day. Letters are postmarked (event time) but arrive days later in no fixed order (processing time). To give a daily count you must decide how long to wait for stragglers before declaring a day closed. That decision is a watermark, and it is the core idea of this topic." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: event time vs processing time',
      blocks: [
        { t: 'p', text: "**Event time** is when something actually happened, usually a timestamp inside the event, set by the producer. **Processing time** is when the stream processor happens to see it. The gap between them is the **skew**, and it is never constant: mobile clients buffer offline, partitions fall behind, a deploy pauses consumers for ten minutes." },
        { t: 'table', head: ['Aspect', 'Processing time', 'Event time'], rows: [
          ['Definition', 'Wall clock of the machine doing the work', 'Timestamp carried in the event'],
          ['Results', 'Depend on speed, load, restarts: not reproducible', 'Deterministic: replaying the same data gives the same answer'],
          ['Latency', 'Lowest; no waiting', 'Must wait for late events (watermark delay)'],
          ['Complexity', 'Trivial', 'Needs watermarks, late-data policy, buffering'],
          ['Use when', 'Monitoring of the pipeline itself, approximate dashboards', 'Billing, analytics, anything that must be correct or reproducible']
        ], caption: 'Default to event time for business logic. Processing time silently changes the answer when the system is slow.' },
        { t: 'p', text: "Event time is also what makes **reprocessing** sensible. If you rerun last week's data through a fixed job, event-time windows produce the weekly numbers; processing-time windows would put all of last week's events into whatever minute the replay happened to run in. This is why event time underpins [[lambda-kappa]]-style reprocessing and why [[time-and-clocks]] matters for correct stamping at the source (a device with a wrong clock sends wrong event times, and the pipeline needs a policy for implausible timestamps)." }
      ]
    },
    {
      id: 'windows',
      title: 'Windows, with a worked example',
      blocks: [
        { t: 'p', text: "To aggregate an infinite stream you slice it into finite pieces called **windows**. Three types cover most needs." },
        { t: 'table', head: ['Window', 'Definition', 'Overlap', 'Example'], rows: [
          ['Tumbling', 'Fixed-size, back-to-back, non-overlapping: [12:00, 12:01), [12:01, 12:02)', 'None; each event in exactly one window', 'Rides per minute per city'],
          ['Sliding (hopping)', 'Fixed size, advancing by a smaller slide: size 5 min, slide 1 min', 'Each event in size/slide windows (5 here)', 'Cancellation rate over the last 5 minutes, updated every minute'],
          ['Session', 'Windows of activity separated by an inactivity gap (e.g. 30 min); size is data-dependent and per key', 'None per key; windows can merge as late events bridge gaps', 'A user\'s browsing session; one ride-hailing trip']
        ] },
        { t: 'h', text: 'Tumbling window by hand' },
        { t: 'p', text: "Count ride requests per 1-minute event-time tumbling window. Events are listed in the **order they arrive** at the processor, with their event timestamps. Policy: **watermark = highest event time seen minus 10 seconds** (we tolerate up to 10 s of disorder). A window fires once the watermark passes its end." },
        { t: 'table', head: ['Arrival #', 'Event', 'Event time', 'Max event time so far', 'Watermark', 'What happens'], rows: [
          ['1', 'A', '12:00:10', '12:00:10', '12:00:00', 'A goes to window [12:00, 12:01)'],
          ['2', 'B', '12:00:50', '12:00:50', '12:00:40', 'B goes to [12:00, 12:01)'],
          ['3', 'C', '12:01:05', '12:01:05', '12:00:55', 'C goes to [12:01, 12:02). Window 1 not yet closed: watermark 12:00:55 is before 12:01:00'],
          ['4', 'D', '12:00:58', '12:01:05', '12:00:55', 'D is out of order but not late: it still belongs to the open window 1'],
          ['5', 'E', '12:01:20', '12:01:20', '12:01:10', 'Watermark passes 12:01:00: window 1 FIRES with A, B, D, count = 3'],
          ['6', 'F', '12:00:20', '12:01:20', '12:01:10', 'F belongs to window 1, which already fired: F is LATE']
        ], caption: 'With no watermark delay, window 1 would have fired at C with only A and B (count 2). The 10 s delay caught D (count 3) at the cost of ~10 s of latency; the true total is 4, because F arrived too late.' },
        { t: 'p', text: "What to do with F is a policy decision, and every serious engine lets you choose:" },
        { t: 'list', ordered: false, items: [
          "**Drop it** (cheapest, but your counts are permanently slightly low). Count how many you drop so you know the error.",
          "**Allowed lateness.** Keep window state for an extra period after firing; when a late event arrives, update the window and emit a corrected result (an **update/retraction**). Downstream must handle revisions, for example by upserting by window key.",
          "**Side output.** Route late events to a separate stream or topic, to be reconciled by a batch job later.",
          "**Choose a longer watermark delay.** More accurate, more latency. This is the fundamental trade-off: completeness versus latency."
        ] },
        { t: 'h', text: 'Watermarks, precisely' },
        { t: 'p', text: "A **watermark** is a heuristic assertion flowing through the pipeline: 'I do not expect any more events with event time earlier than T.' It is how event-time progress is measured, since there is no global clock. Operators advance their notion of time when watermarks arrive and trigger windows whose end is behind them. With several input partitions an operator uses the **minimum** of its inputs' watermarks, so one idle or slow partition can hold back the whole job. Engines provide idleness detection to exclude partitions that have gone quiet." },
        { t: 'callout', kind: 'warn', title: 'Watermarks are guesses', text: "A bounded-out-of-orderness watermark is a bet that stragglers are within N seconds. Late events will still occur; the system must have a policy for them. A single event with a timestamp far in the future can push the maximum event time forward and prematurely close windows, so validate or cap timestamps at ingestion." },
        { t: 'code', lang: 'java', caption: 'Flink DataStream API: event-time tumbling window with bounded out-of-orderness, allowed lateness and a late side output.', code: "OutputTag<RideEvent> late = new OutputTag<>(\"late\") {};\n\nWatermarkStrategy<RideEvent> wm = WatermarkStrategy\n    .<RideEvent>forBoundedOutOfOrderness(Duration.ofSeconds(10))\n    .withTimestampAssigner((e, ts) -> e.eventTimeMillis)\n    .withIdleness(Duration.ofMinutes(1));          // do not let a quiet partition stall time\n\nSingleOutputStreamOperator<CityCount> counts = env\n    .fromSource(kafkaSource, wm, \"rides\")\n    .keyBy(e -> e.city)\n    .window(TumblingEventTimeWindows.of(Duration.ofMinutes(1)))\n    .allowedLateness(Duration.ofMinutes(2))        // keep state, emit corrected results\n    .sideOutputLateData(late)                      // anything later still goes here\n    .aggregate(new CountAgg());" },
        { t: 'h', text: 'Sliding and session windows' },
        { t: 'p', text: "A sliding window of 5 minutes with a 1-minute slide assigns each event to five windows, so it multiplies state and compute by five. For high-cardinality keys prefer computing one-minute tumbling aggregates and combining the last five (pre-aggregation or panes). A **session window** has no fixed boundaries: windows open on the first event for a key and extend while events keep arriving within the gap. A late event can bridge two previously separate sessions and merge them, so the engine must support merging windows and revising earlier emitted results." }
      ]
    },
    {
      id: 'state-checkpoints',
      title: 'Stateful operators, checkpoints and exactly-once',
      blocks: [
        { t: 'p', text: "Stateless operators (map, filter) are easy: they look at one event and forget it. The interesting jobs are **stateful**: a count per key, a window buffer, a join table, a dedupe set, a machine-learning feature. State must be (a) fast to access per event, (b) partitioned by key so the job scales out, and (c) **recoverable** after a crash without losing or double-counting anything." },
        { t: 'h', text: 'Keyed state and scaling' },
        { t: 'p', text: "After `keyBy(city)`, all events for one city go to the same parallel task, and that task keeps state for its cities locally. State lives in memory or in an embedded store: Flink offers heap-based and RocksDB state backends (RocksDB spills to local disk, supporting state larger than memory at some CPU cost). Kafka Streams uses RocksDB-backed state stores with a **changelog topic** in Kafka for recovery. Scaling changes the number of tasks, and key groups (Flink) or partitions (Kafka Streams) are redistributed along with their state." },
        { t: 'h', text: 'Checkpointing in Flink' },
        { t: 'p', text: "Flink periodically takes a **consistent snapshot** of the entire job: the state of every operator plus the read offsets of the sources. It uses a variant of the Chandy-Lamport algorithm with **barriers**: the source injects a numbered barrier into each stream; as a barrier flows through, each operator snapshots its state when the barrier arrives on all of its inputs, then forwards the barrier. When every operator has acknowledged barrier n, checkpoint n is complete, stored in durable storage such as S3 or HDFS." },
        { t: 'sequence', caption: 'Barrier-based checkpoint (simplified) and recovery.',
          actors: [ { id: 'jm', label: 'Coordinator' }, { id: 'src', label: 'Source (Kafka)' }, { id: 'op', label: 'Stateful operator' }, { id: 'snk', label: 'Sink' }, { id: 'st', label: 'Durable storage' } ],
          steps: [
            { from: 'jm', to: 'src', text: 'trigger checkpoint n' },
            { from: 'src', to: 'st', text: 'save read offsets', note: 'records offsets at the barrier' },
            { from: 'src', to: 'op', text: 'barrier n flows with the data' },
            { from: 'op', to: 'st', text: 'snapshot keyed state' },
            { from: 'op', to: 'snk', text: 'barrier n' },
            { from: 'snk', to: 'jm', text: 'ack: pre-commit transaction', dashed: true },
            { from: 'jm', to: 'snk', text: 'checkpoint n complete: commit' },
            { from: 'jm', to: 'op', text: 'on failure: restore state n, rewind source to offsets n', dashed: true }
          ] },
        { t: 'p', text: "On failure, Flink restores all operators from the latest completed checkpoint and rewinds sources to the saved offsets, so events after the checkpoint are **reprocessed**. The state is consistent with the offsets, so internal state counts each event exactly once, even though some events are physically processed twice. This is **exactly-once state consistency**. The same machinery supports **savepoints**: manually triggered, portable snapshots used to upgrade code, change parallelism or migrate clusters." },
        { t: 'h', text: 'What about the outside world?' },
        { t: 'p', text: "Internal state is rewound, but a sink such as Kafka or a database may already have received output from the replayed segment. Exactly-once **end to end** needs the sink to participate. Flink's approach for Kafka is a **two-phase commit sink**: write output inside a Kafka transaction, pre-commit when the barrier reaches the sink, and commit only after the checkpoint completes everywhere. Consumers read with `read_committed` isolation and never see the aborted attempt. For databases the usual answer is **idempotent writes**: upserts keyed by (window, key), so a replay overwrites the same value ([[idempotency-exactly-once]], [[delivery-semantics]])." },
        { t: 'callout', kind: 'note', title: 'Kafka Streams in one paragraph', text: "Kafka Streams is a library, not a cluster: your app embeds it, reads from Kafka topics and scales by running more instances that share partitions. State is in local RocksDB with a compacted changelog topic for recovery. Setting its processing guarantee to the exactly-once mode wraps consume, process, state update and produce in a Kafka transaction. It is tightly coupled to Kafka as both input and output; Flink and Spark read many kinds of sources." },
        { t: 'table', head: ['Guarantee', 'Meaning', 'Cost'], rows: [
          ['At-most-once', 'Failures may drop events', 'Cheapest; rarely acceptable'],
          ['At-least-once', 'Replay after failure; duplicates possible in sinks', 'Fine with idempotent sinks or dedupe'],
          ['Exactly-once (state)', 'Each event affects internal state once', 'Checkpoint overhead, barrier alignment'],
          ['Exactly-once (end to end)', 'Output visible once', 'Transactional or idempotent sink; extra latency equal to checkpoint interval for committed output']
        ], caption: 'Exactly-once never means an event is physically processed once. It means the effects are as if it were.' },
        { t: 'h', text: 'Checkpoint tuning' },
        { t: 'list', ordered: false, items: [
          "**Interval** trades recovery time (how much to replay) against overhead. Seconds to a few minutes is typical.",
          "**Alignment.** A barrier makes a multi-input operator wait for the barrier on all inputs; slow inputs and backpressure make checkpoints slow. Newer Flink versions offer unaligned checkpoints and incremental RocksDB checkpoints to keep them cheap when state is large.",
          "**Checkpoint failures** are an early sign of trouble: state growing without bound, a stuck sink, or overloaded storage."
        ] }
      ]
    },
    {
      id: 'joins',
      title: 'Joins and enrichment',
      blocks: [
        { t: 'p', text: "Joining streams means holding state until the matching event shows up." },
        { t: 'list', ordered: false, items: [
          "**Stream-table (enrichment) join.** Attach a user's plan to each click event. The table side is a changelog stream materialized as keyed state ([[change-data-capture]] feeding a Kafka compacted topic is a common source). Beware of time: use the table version valid at the event's time if correctness matters (a temporal join), or accept the latest.",
          "**Stream-stream window join.** Match an ad impression with a click within 30 minutes. Both sides are buffered by key until the window passes. State is bounded by the window, so choose it carefully.",
          "**Interval join.** For each event A, match events B whose timestamp lies in [A - 5 s, A + 10 s]. Common for correlating payment and shipment events.",
          "**Broadcast join.** A small slow-changing dataset (a rule set or country table) is replicated to every task and joined locally with no shuffle."
        ] },
        { t: 'p', text: "Two failure patterns recur. **Unbounded join state**: a regular (non-windowed) join on two streams has to remember everything forever; give state a TTL or use windows. **Skew**: if one key (a celebrity user) gets most events, one task becomes the bottleneck regardless of cluster size; salt the key or pre-aggregate." }
      ]
    },
    {
      id: 'backpressure',
      title: 'Backpressure and operating a streaming job',
      blocks: [
        { t: 'p', text: "If the sink or one operator is slower than the incoming rate, buffers fill and the system must slow upstream or fall over. Flink uses bounded buffers with **credit-based flow control**: a task sends data only when the downstream task has granted credit, so pressure propagates back to the source, which simply reads from Kafka more slowly. The event backlog sits safely in Kafka rather than in the job's memory. Kafka Streams achieves the same effect by consuming at the pace it can process. This is automatic [[dead-letter-backpressure]] in practice: you see it as consumer lag growing." },
        { t: 'viz', id: 'consumer-lag-backpressure', caption: 'Slow down the consumer and watch lag grow. In streaming jobs, rising lag with healthy checkpoints means you need more parallelism or a faster operator, not a restart.' },
        { t: 'h', text: 'What to monitor' },
        { t: 'list', ordered: false, items: [
          "**Consumer lag** per partition: the primary health signal.",
          "**Watermark lag**: processing time minus current watermark. A stuck watermark means windows stop firing even though data flows.",
          "**Checkpoint duration and failure rate**, state size growth.",
          "**Backpressured and busy time** per operator to find the bottleneck.",
          "**Late-event count**, to see if the watermark delay is tuned correctly."
        ] },
        { t: 'h', text: 'Scaling' },
        { t: 'p', text: "Parallelism is bounded by input partitions (for Kafka sources) and by key-group counts. Increasing Kafka partitions later changes key-to-partition assignment, so plan partition counts generously. Rescaling a stateful Flink job means taking a savepoint, restarting with new parallelism, and restoring; state is redistributed by key group." }
      ]
    },
    {
      id: 'variants',
      title: 'Engines compared',
      blocks: [
        { t: 'compare', title: 'Flink vs Kafka Streams vs Spark Structured Streaming', items: [
          { name: 'Apache Flink', pros: ['True record-at-a-time streaming with low latency', 'Strong event-time support: watermarks, allowed lateness, side outputs, session windows', 'Large managed state with RocksDB, savepoints, exactly-once with two-phase-commit sinks', 'Streaming and batch under one API (SQL, Table API, DataStream)'], cons: ['Separate cluster to deploy and operate (or a managed service)', 'Steeper learning curve; tuning state and checkpoints takes skill'], useWhen: 'Complex event-time logic, large state, low latency, many sources and sinks.' },
          { name: 'Kafka Streams', pros: ['A plain library: no cluster, deploy like any service', 'Tight Kafka integration, exactly-once mode, local state with changelog', 'Great for per-service stream logic and enrichment'], cons: ['Kafka in, Kafka out only', 'Fewer window and time features than Flink; scaling tied to partition count'], useWhen: 'You already run Kafka and want moderate stateful processing inside a microservice.' },
          { name: 'Spark Structured Streaming', pros: ['Same DataFrame and SQL API as batch Spark, easy for teams already on Spark', 'Watermarks and event-time windows supported', 'Mature ecosystem and lakehouse integration'], cons: ['Micro-batch model by default, so latency is bounded below by batch interval (a continuous mode exists but is more limited)', 'State and low-latency story less rich than Flink'], useWhen: 'Teams invested in Spark, latency of seconds is fine, and batch/streaming code reuse matters.' }
        ] },
        { t: 'p', text: "Other names to recognize: **Apache Beam** (a portable model implementing the Dataflow model, runnable on Flink, Spark or Google Cloud Dataflow; the Dataflow paper introduced much of the modern event-time vocabulary), **ksqlDB** (SQL over Kafka streams), **Apache Samza**, and cloud services such as Amazon Managed Service for Apache Flink (formerly Kinesis Data Analytics) and Azure Stream Analytics." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and when NOT to use it',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**You do not need freshness.** If a nightly report satisfies the business, batch is dramatically simpler to build, test, debug, backfill and cost ([[batch-processing]]). Streaming is justified by a latency requirement, not by fashion.",
          "**Simple per-event reactions.** If each event just triggers an action with no windows or state, a queue consumer ([[message-queues]]) is enough.",
          "**Operational burden.** A streaming job is a 24/7 service with state, checkpoints, upgrades via savepoints, schema evolution of state, and on-call. Budget for it.",
          "**Correctness requires completeness.** Financial totals that must be exact are often better served by streaming for a fast approximate view plus a batch reconciliation. That is the idea behind [[lambda-kappa]].",
          "**Debuggability.** Reproducing a bug that depends on arrival order and timing is hard; keep events replayable and deterministic."
        ] },
        { t: 'table', head: ['Gain', 'Pay'], rows: [
          ['Seconds-level freshness and continuous alerts', 'Always-on infrastructure and on-call'],
          ['Incremental computation: cost proportional to new data', 'Event-time, watermark and late-data design'],
          ['Natural fit for CDC and Kafka-centered architectures', 'State management, checkpoint tuning, upgrades'],
          ['Same code can reprocess history (event time)', 'Backfills need care: ordering and state initialization']
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Stream processing appears in designs for real-time analytics, leaderboards ([[cs-leaderboard]]), fraud detection, ad click aggregation, ride surge pricing, monitoring and metrics pipelines, and anything described as 'near real time'. Show you know the three hard problems: time, state, failure." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "A stream processor like Flink consumes events from Kafka and keeps keyed state for running aggregates. I would window by event time, because processing time changes results under lag, using tumbling windows for per-minute counts and a watermark with a bounded delay, say 10 seconds, to tolerate disorder. Events later than that go to a side output or update the window within an allowed-lateness period. Flink checkpoints state and source offsets using barriers, so after a failure it restores and replays, giving exactly-once state; end-to-end exactly-once needs a transactional or idempotent sink. Backpressure shows up as consumer lag, and I would alert on lag, watermark delay and checkpoint duration." },
        { t: 'h', text: 'Likely follow-ups' },
        { t: 'list', ordered: false, items: [
          "**What is a watermark and what if it is wrong?** A heuristic bound on lateness; too tight drops data, too loose adds latency; use allowed lateness and side outputs.",
          "**How do you count unique users per hour at scale?** Keyed state with a HyperLogLog sketch instead of an exact set; document the error.",
          "**How do you avoid duplicates at the sink?** Transactional sink or upserts keyed by (window, key).",
          "**Why exactly-once if events are reprocessed?** State and offsets are restored together, so reprocessing yields the same state.",
          "**How do you backfill?** Run the same job on retained Kafka data or on files with event time; or run a batch job.",
          "**Flink or Spark or Kafka Streams?** Decide on latency, state size, event-time complexity and operational footprint."
        ] },
        { t: 'callout', kind: 'sde2', title: 'Quantify when you can', text: "Say something like '1 million events per second, 50-byte keys, one-minute windows, so state is bounded by active keys times window count, and I size partitions so each task handles tens of thousands of events per second'. Interviewers want to see that you tie the mechanism to capacity, not just name Flink." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Using processing time for business windows.** Results shift with load and restarts and cannot be reproduced.",
          "**No policy for late data.** Silently dropping is a decision; make it explicit and measure it.",
          "**One idle partition stalls the watermark.** Configure idleness detection.",
          "**Unbounded state.** Un-windowed joins, dedupe sets without TTL, or sessions keyed by unbounded ids grow until the job dies. Set TTLs.",
          "**Hot keys.** One key dominating a partition caps throughput. Salt keys or pre-aggregate.",
          "**Non-idempotent sinks with at-least-once.** Retries create duplicates. Use upserts or transactions.",
          "**Assuming exactly-once covers external side effects.** Calling an HTTP API or sending an email inside an operator can happen twice after recovery.",
          "**Changing operator topology without planning state compatibility.** Savepoints map state to operator ids; assign stable ids before the first production run.",
          "**Too-frequent or too-rare checkpoints.** Tune to recovery objectives and state size.",
          "**Forgetting skewed event times.** Device clocks can be wrong; validate and clamp timestamps."
        ] }
      ]
    }
  ],
  takeaways: [
    'Stream processing computes continuously over unbounded data; its hard problems are time, state and failure recovery.',
    'Use event time (timestamp in the event) for business logic; processing time gives different answers under lag and cannot be reproduced on replay.',
    'Windows slice a stream: tumbling (fixed, disjoint), sliding (overlapping), session (gap-based, mergeable). Sliding multiplies state by size/slide.',
    'A watermark is a heuristic bound on lateness that decides when a window fires. Tighter means lower latency and more dropped late data; looser means completeness at the price of delay. Handle late events with allowed lateness or a side output.',
    'Flink checkpoints state and source offsets together using barriers; after a crash it restores and replays, giving exactly-once state consistency. End-to-end exactly-once also requires a transactional or idempotent sink.',
    'Joins buffer state: stream-table enrichment, windowed stream-stream and interval joins. Bound join state with windows or TTLs, and watch for key skew.',
    'Backpressure propagates to the source, where backlog sits in Kafka; monitor consumer lag, watermark lag and checkpoint health.',
    'Choose batch unless freshness requirements justify an always-on, stateful system. Flink for rich event-time and large state, Kafka Streams for Kafka-centric services, Spark Structured Streaming when you live in Spark.'
  ],
  interviewQuestions: [
    { q: 'Design a system that shows the number of clicks per ad per minute in near real time, tolerating late and duplicate events.', level: 'SDE-2', hint: 'Event-time tumbling windows, watermark, dedupe, idempotent sink.',
      answer: ['Clicks to Kafka partitioned by ad id; Flink job keyed by ad id with 1-minute event-time tumbling windows.', 'Watermark with bounded out-of-orderness (say 10 s) plus allowed lateness; later events to a side output reconciled by batch.', 'Dedupe by click id using keyed state with TTL slightly longer than the lateness bound.', 'Sink: upsert by (ad, window start) into a store, so reprocessing and late updates overwrite; or a two-phase-commit Kafka sink.', 'Monitor lag, watermark delay, late count; periodic batch reconciliation for billing.'] },
    { q: 'What is the difference between event time and processing time, and why does it matter?', level: 'SDE-2', hint: 'Reproducibility and correctness.',
      answer: ['Event time is when the event happened (in the payload); processing time is when the engine sees it.', 'Processing-time windows change with load, restarts and replay, so results are not reproducible.', 'Event time needs watermarks to know when a window is complete and a late-data policy.', 'Use event time for anything that must be correct, such as billing and analytics.'] },
    { q: 'Explain how Flink achieves exactly-once, and what it does not cover.', level: 'SDE-3', hint: 'Barriers, state plus offsets, then the sink.',
      answer: ['Periodic barriers flow with the data; each operator snapshots state on barrier arrival; sources record offsets; a checkpoint is the consistent set.', 'On failure restore state and rewind sources, so state reflects each event exactly once even though events are replayed.', 'External effects need either transactional sinks (two-phase commit tied to checkpoint completion) or idempotent writes.', 'It does not cover arbitrary side effects (HTTP calls, emails) inside operators.'] },
    { q: 'When would you choose batch over streaming?', level: 'SDE-2', hint: 'Freshness requirement and cost of operating.',
      answer: ['If hours-old results are acceptable, batch is simpler to run, test, backfill and cost.', 'Streaming earns its keep with latency requirements: alerts, fraud, live dashboards.', 'Hybrid: streaming for fast approximate results plus batch for exact reconciliation.', 'Operational maturity matters; a 24/7 stateful service needs on-call.'] }
  ],
  quiz: [
    { q: 'A job counts events per one-minute processing-time window. After a 10-minute consumer outage the job catches up. What do the dashboards show for the outage period?', options: ['The correct per-minute counts, because Kafka retains order', 'A huge spike in the minutes after recovery and near-zero for the outage minutes', 'Nothing, because windows are discarded after an outage', 'The same counts as before the outage'], answer: 1, explain: 'Processing-time windows assign events by when they are processed, so the 10 minutes of backlog land in the catch-up minutes. Event-time windows would put each event in the minute it actually happened.' },
    { q: 'Using a watermark of (max event time seen - 10 s), an event with timestamp 12:00:20 arrives when the max seen is 12:01:20 and window [12:00, 12:01) has already fired. What is it?', options: ['Out of order but still on time', 'A duplicate that must be discarded', 'A late event; apply the lateness policy (drop, update within allowed lateness, or side output)', 'An error that crashes the job'], answer: 2, explain: 'The watermark (12:01:10) is already past the window end, so the window closed. The event is late and the configured policy decides its fate. Out-of-order events that arrive before the watermark passes are still on time.' },
    { q: 'A Flink job reads 8 Kafka partitions. Seven carry steady traffic; one has had no events for an hour. Windows stop firing although data flows. Most likely cause and fix?', options: ['Checkpointing is too frequent', 'RocksDB state is corrupted', 'The tumbling window size is too small', 'The idle partition holds back the minimum watermark; enable idleness detection on the source'], answer: 3, explain: 'An operator\'s watermark is the minimum across its inputs. A quiet partition emits no watermark progress, freezing event time. Marking idle sources lets the others advance time.' },
    { q: 'A job writes aggregates to PostgreSQL with INSERT per window result. After a failure and restart some windows have duplicate rows. Which change gives correct results with Flink\'s at-least-once sink behavior?', options: ['Make the write an upsert keyed by (window start, key), so a replay overwrites the same row', 'Disable checkpointing', 'Increase the checkpoint interval', 'Use processing time windows'], answer: 0, explain: 'After recovery, the replayed segment re-emits results. An idempotent upsert produces the same final state however many times it runs. Disabling checkpoints loses state, and the other options do not touch duplication.' },
    { q: 'A team needs a daily revenue report by 7 a.m. and proposes a 24/7 Flink cluster to produce it. What is the strongest response?', options: ['Agree; streaming is always more accurate', 'A scheduled batch job meets the requirement more simply and cheaply; use streaming only if freshness is required', 'Use Kafka Streams instead of Flink', 'Add Lambda architecture'], answer: 1, explain: 'Without a freshness requirement, the cost of always-on state, checkpoints and on-call is unjustified. Batch is easier to backfill and verify. Switching streaming engines or adding architecture layers only adds complexity.' },
    { q: 'A sliding window of 10 minutes with a 1-minute slide over a high-cardinality key set is exhausting memory. What is the cause and a standard mitigation?', options: ['Each event belongs to ten windows, multiplying state; pre-aggregate into 1-minute tumbling results and combine the last ten', 'Sliding windows cannot be used with keyed state', 'The watermark is too tight', 'Kafka partitions are too few'], answer: 0, explain: 'Size divided by slide gives ten overlapping windows per event, so state and compute grow tenfold. Computing one-minute partial aggregates and merging them keeps state proportional to the slide, not the overlap.' }
  ],
  flashcards: [
    { front: 'Stream processing', back: 'Continuous computation over unbounded event streams, keeping running state and emitting results as time passes.' },
    { front: 'Event time vs processing time', back: 'Event time: when it happened (timestamp in the event). Processing time: when the engine sees it. Use event time for correct, reproducible results.' },
    { front: 'Tumbling vs sliding vs session window', back: 'Tumbling: fixed, non-overlapping. Sliding: fixed size, advances by a slide, overlapping. Session: gap-based and per key, can merge.' },
    { front: 'Watermark', back: 'A heuristic claim that no more events earlier than T will arrive. It triggers windows ending before T. Tight: low latency, more late drops. Loose: more complete, more delay.' },
    { front: 'Options for late events', back: 'Drop (and count), allowed lateness with updated results, side output for reconciliation, or a larger watermark delay.' },
    { front: 'Flink checkpoint', back: 'A consistent snapshot of all operator state and source offsets taken with barriers. After failure, restore and replay for exactly-once state.' },
    { front: 'End-to-end exactly-once', back: 'Needs the sink to cooperate: two-phase-commit transactions committed on checkpoint completion, or idempotent upserts.' },
    { front: 'Savepoint', back: 'A manually triggered, portable snapshot used for upgrades, rescaling or migrating a job.' },
    { front: 'Kafka Streams vs Flink', back: 'Kafka Streams is an embedded library, Kafka in and out, state with changelog topics. Flink is a separate cluster with richer event-time features and many sources and sinks.' },
    { front: 'How backpressure appears', back: 'A slow operator fills bounded buffers and credit-based flow control slows upstream to the source, where lag accumulates in Kafka.' },
    { front: 'Unbounded join state', back: 'A regular stream-stream join must remember everything. Bound it with windows, interval joins or state TTL.' }
  ],
  resources: [
    { title: 'Flink: Timely Stream Processing (event time and watermarks)', url: 'https://nightlies.apache.org/flink/flink-docs-stable/docs/concepts/time/', type: 'docs', author: 'Apache Flink', why: 'Authoritative explanation of event time, processing time and watermarks.', free: true },
    { title: 'Flink: Learn Flink, Fault Tolerance via State Snapshots', url: 'https://nightlies.apache.org/flink/flink-docs-stable/docs/learn-flink/fault_tolerance/', type: 'docs', author: 'Apache Flink', why: 'Checkpoints, barriers, exactly-once and sinks in plain language.', free: true },
    { title: 'Flink: Event-Time and Watermarks (generating watermarks)', url: 'https://nightlies.apache.org/flink/flink-docs-stable/docs/dev/datastream/event-time/generating_watermarks/', type: 'docs', author: 'Apache Flink', why: 'Practical watermark strategies, idleness and out-of-orderness configuration.', free: true },
    { title: 'The Dataflow Model (VLDB 2015)', url: 'https://www.vldb.org/pvldb/vol8/p1792-Akidau.pdf', type: 'paper', author: 'Akidau et al.', why: 'The paper that defined windows, watermarks, triggers and late data as used by modern engines.', free: true },
    { title: 'Kafka Streams documentation', url: 'https://kafka.apache.org/documentation/streams/', type: 'docs', author: 'Apache Kafka', why: 'Library-based stream processing, state stores and exactly-once processing.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net/', type: 'book', author: 'Martin Kleppmann', why: 'Chapter 11 covers event time, windows, joins and fault tolerance conceptually.', free: false }
  ],
  viz: ['consumer-lag-backpressure']
});
