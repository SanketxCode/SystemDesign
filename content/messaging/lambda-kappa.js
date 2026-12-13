SDH.addTopic({
  id: 'lambda-kappa',
  track: 'messaging',
  kind: 'concept',
  title: 'Lambda & Kappa Architectures',
  subtitle: 'Two answers to "how do I get both fresh and correct results": run batch and stream side by side, or make the stream do everything.',
  level: 3,
  minutes: 25,
  importance: 1,
  tags: ['lambda-architecture', 'kappa-architecture', 'batch-layer', 'speed-layer', 'reprocessing', 'lakehouse', 'data-pipeline'],
  prereqs: ['batch-processing', 'stream-processing'],
  related: ['event-sourcing', 'kafka-deep-dive', 'change-data-capture', 'olap-data-warehouse', 'task-scheduling-workflows', 'event-driven-architecture'],
  summary: 'Lambda architecture runs a slow, accurate batch layer and a fast, approximate speed layer over the same data and merges their results in a serving layer, at the cost of writing the logic twice. Kappa architecture removes the batch layer: one stream-processing codebase over a replayable log, with reprocessing done by replaying history. Modern lakehouse table formats blur the two, but the trade-offs still guide the design.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: fast and right are not the same job',
      blocks: [
        { t: 'p', text: "An ad platform must show advertisers how many clicks their campaign got, and bill them accurately. Billing must be exactly right: every click counted once, fraudulent clicks removed after analysis, late data included. The dashboard must be fresh: advertisers want to see the last five minutes." },
        { t: 'p', text: "Around 2011, large-scale tools forced a choice. Batch systems (Hadoop, [[batch-processing]]) were accurate, could recompute from all history, and were easy to reason about, but results were hours old. Stream systems of that era were fast, but weaker on guarantees and hard to reprocess, so their numbers were approximate. You needed both properties, and no single system gave them." },
        { t: 'p', text: "The two architectures in this topic are the two famous responses. **Lambda** says: run both, and reconcile. **Kappa** says: that is twice the work, so make the streaming system good enough to do the whole job. Both are about one question: where does the authoritative computation live, and how do you correct it when logic or data changes?" },
        { t: 'callout', kind: 'analogy', title: 'Newsroom', text: "A newspaper runs a live blog (fast, may contain errors) and publishes a fact-checked print edition next morning (slow, authoritative). Lambda is both desks working in parallel, with readers shown the live blog until print replaces it. Kappa is one desk that publishes live and, when it finds an error, reruns the story from the notes and swaps in the corrected version." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'Lambda architecture: three layers',
      blocks: [
        { t: 'p', text: "Nathan Marz, who created Apache Storm, described Lambda architecture and later wrote it up in his book *Big Data*. The design rests on the idea that raw data is an **immutable, append-only master dataset** and that any query is a function of all data. It has three layers." },
        { t: 'list', ordered: false, items: [
          "**Batch layer.** Stores the immutable master dataset (in HDFS or object storage) and periodically recomputes **batch views** from scratch over everything. Slow (hours) but simple and accurate. Because it recomputes from raw data, bugs are fixed by fixing code and rerunning, with no complex migration.",
          "**Speed layer.** A stream processor that computes **real-time views** over only the data that arrived since the last batch run. Fast and approximate, because it often uses incremental algorithms and cannot always see late data.",
          "**Serving layer.** A store (a key-value or OLAP database) that exposes the batch views, with a query-time merge: answer = batch view + real-time view for the not-yet-batched window."
        ] },
        { t: 'diagram', dir: 'LR', caption: 'Lambda architecture. The same events feed two paths; queries merge them.',
          nodes: [
            { id: 'src', label: 'Event source', kind: 'service', sub: 'clicks, orders' },
            { id: 'log', label: 'Log / queue', kind: 'stream', sub: 'Kafka' },
            { id: 'lake', label: 'Master dataset', kind: 'storage', sub: 'immutable, append-only' },
            { id: 'batch', label: 'Batch layer', kind: 'worker', sub: 'Spark, hourly or daily' },
            { id: 'speed', label: 'Speed layer', kind: 'worker', sub: 'Flink, seconds' },
            { id: 'bv', label: 'Batch views', kind: 'db' },
            { id: 'rv', label: 'Real-time views', kind: 'cache' },
            { id: 'q', label: 'Serving / query', kind: 'service', sub: 'merge batch + recent' }
          ],
          edges: [
            { from: 'src', to: 'log' },
            { from: 'log', to: 'lake', label: 'archive' },
            { from: 'log', to: 'speed' },
            { from: 'lake', to: 'batch' },
            { from: 'batch', to: 'bv' },
            { from: 'speed', to: 'rv' },
            { from: 'bv', to: 'q' },
            { from: 'rv', to: 'q' }
          ] },
        { t: 'h', text: 'Worked example: clicks per campaign' },
        { t: 'p', text: "It is 15:20. The batch job last ran at 15:00 over all data up to 14:00 (batch latency of an hour is typical: the run takes time, and inputs are cut off a bit earlier). Query: total clicks for campaign 7 today." },
        { t: 'table', head: ['Source', 'Covers', 'Clicks for campaign 7'], rows: [
          ['Batch view', '00:00 to 14:00, exact, deduplicated, fraud-filtered', '12,480'],
          ['Real-time view', '14:00 to now, approximate, may miss late events', '1,310'],
          ['Serving layer answer', 'Sum of both', '13,790']
        ], caption: 'When the 16:00 batch run completes and covers up to 15:00, the real-time view for that range is discarded, so approximations are continually replaced by exact numbers.' },
        { t: 'h', text: 'Why Lambda was popular' },
        { t: 'list', ordered: false, items: [
          "Human-fault tolerance: if the code is wrong, fix it and recompute everything from raw data.",
          "It matched the tools: reliable batch engines plus fast but less-trusted stream engines.",
          "Clear separation: accuracy lives in one place, latency in another."
        ] },
        { t: 'h', text: 'The problem: two codebases' },
        { t: 'p', text: "The central criticism, famously raised by Jay Kreps in 2014, is that you must implement **the same business logic twice**, in two frameworks with different semantics: say, SQL or Spark in the batch layer and Storm or Flink code in the speed layer. They must produce the same numbers, but they have different windowing, different null handling, different time semantics and different bugs. Reconciliation discrepancies ('the dashboard says 1,310 and after the batch run it says 1,276') become a permanent source of work, and two pipelines must be operated, monitored and kept in sync through every product change." }
      ]
    },
    {
      id: 'kappa',
      title: 'Kappa architecture: one pipeline, replayable log',
      blocks: [
        { t: 'p', text: "Jay Kreps (then at LinkedIn, a creator of Kafka) argued that if the stream processor can be made correct, and the input is a **durable, replayable log**, the batch layer is redundant. Reprocessing is just a stream job that starts from the beginning of the log. The idea was nicknamed Kappa (a letter chosen to follow lambda, not an official standard)." },
        { t: 'steps', title: 'How Kappa handles a logic change', items: [
          { title: 'Log with long retention', text: 'All events are kept in Kafka for as long as needed (days to forever, for example with tiered storage), or can be rehydrated from a lake into a topic. A compacted topic only helps if the latest value per key is all the job needs, because older events are discarded.' },
          { title: 'Deploy version 2 alongside version 1', text: 'Start a new stream job instance reading from the earliest offset, writing to a new output table or topic (v2). Version 1 keeps serving live traffic.' },
          { title: 'Catch up', text: 'v2 replays history at full speed, then keeps pace with live data.' },
          { title: 'Switch', text: 'When v2 has caught up and been validated, point the serving layer at v2 and retire v1 and its output.' }
        ] },
        { t: 'diagram', dir: 'LR', caption: 'Kappa architecture: one logic path, reprocessing by replay into a new output.',
          nodes: [
            { id: 'src', label: 'Event source', kind: 'service' },
            { id: 'log', label: 'Replayable log', kind: 'stream', sub: 'long retention' },
            { id: 'v1', label: 'Stream job v1', kind: 'worker', sub: 'serving now' },
            { id: 'v2', label: 'Stream job v2', kind: 'worker', sub: 'replaying from offset 0' },
            { id: 't1', label: 'Output table v1', kind: 'db' },
            { id: 't2', label: 'Output table v2', kind: 'db' },
            { id: 'q', label: 'Serving / query', kind: 'service' }
          ],
          edges: [
            { from: 'src', to: 'log' },
            { from: 'log', to: 'v1' },
            { from: 'log', to: 'v2', label: 'from earliest', dashed: true },
            { from: 'v1', to: 't1' },
            { from: 'v2', to: 't2', dashed: true },
            { from: 't1', to: 'q' },
            { from: 't2', to: 'q', label: 'switch when caught up', dashed: true }
          ] },
        { t: 'diagram', dir: 'LR', caption: 'When the log no longer holds all of history: backfill the new output from the lake up to a cutoff T, then let the v2 stream job continue from the log. Both sides must agree on which events fall before T, so none is counted twice or dropped, and the log must still retain everything from T when the stream job starts.',
          nodes: [
            { id: 'lake', label: 'Data lake', kind: 'storage', sub: 'full history' },
            { id: 'bf', label: 'Backfill job', kind: 'worker', sub: 'v2 logic, batch mode' },
            { id: 'log', label: 'Replayable log', kind: 'stream', sub: 'recent events only' },
            { id: 'sj', label: 'Stream job v2', kind: 'worker', sub: 'same v2 logic' },
            { id: 'out', label: 'Output table v2', kind: 'db' },
            { id: 'q', label: 'Serving / query', kind: 'service' }
          ],
          edges: [
            { from: 'lake', to: 'bf', label: 'events before T' },
            { from: 'bf', to: 'out', label: 'bulk load' },
            { from: 'log', to: 'sj', label: 'events from T' },
            { from: 'sj', to: 'out', label: 'upsert' },
            { from: 'out', to: 'q', label: 'switch after validation', dashed: true }
          ] },
        { t: 'p', text: "This only works if event-time processing is solid ([[stream-processing]]), so replayed data lands in the right windows regardless of the speed of replay, and if state and sinks are idempotent. The relationship to [[event-sourcing]] is direct: both treat an immutable log as the source of truth and everything else as a derived view you can rebuild. The idea is also what [[change-data-capture]] feeds into." },
        { t: 'compare', title: 'Lambda vs Kappa', items: [
          { name: 'Lambda', pros: ['Batch layer gives a simple, authoritative recompute from raw data', 'Works with a weaker or approximate streaming engine', 'Mature batch tooling for huge historical joins and heavy algorithms'], cons: ['Two codebases with subtly different semantics', 'Double the infrastructure and operational load', 'Merge logic and reconciliation discrepancies'], useWhen: 'Batch-only computations are essential (huge-history ML, full re-joins), or the streaming engine cannot give you the accuracy you need.' },
          { name: 'Kappa', pros: ['One codebase and one set of semantics', 'Reprocessing is a replay; same code for live and history', 'Simpler to operate and reason about'], cons: ['Needs a log with long retention (cost) and fast replay', 'Replaying years of data through a stream job can be slow and expensive', 'Some computations (huge joins or iterative algorithms) fit batch better', 'Needs mature event-time and state handling'], useWhen: 'Logic is expressible as stream processing, and history fits a replayable log.' }
        ] }
      ]
    },
    {
      id: 'modern',
      title: 'The modern picture: lakehouse and unified engines',
      blocks: [
        { t: 'p', text: "Both architectures were reactions to tool limits that have partly lifted. Three trends reduce the pressure to choose:" },
        { t: 'list', ordered: false, items: [
          "**Unified engines.** Flink and Spark both run the same SQL or DataFrame logic in batch and streaming modes, which attacks Lambda's duplicate-code problem directly. You still need to verify semantics match, but one codebase becomes feasible.",
          "**Exactly-once stream processing** with checkpointing makes streaming results trustworthy enough that the streaming path is no longer 'approximate' by nature.",
          "**Lakehouse table formats.** Open formats such as Apache Iceberg, Delta Lake and Apache Hudi add ACID transactions, schema evolution, time travel and incremental reads on top of Parquet files in object storage. A streaming job can append to a table while batch jobs read consistent snapshots, and corrections can be applied with upserts and merges. In many designs the lake table is the single serving and history layer, and streaming and batch jobs are just two writers or readers. Treat this as a trend rather than a settled recipe: capabilities vary by format and engine, and freshness is typically in the seconds-to-minutes range, not milliseconds."
        ] },
        { t: 'table', head: ['Need', 'Reasonable modern choice'], rows: [
          ['Dashboards fresh to seconds, full history reproducible', 'Kappa-style: Kafka plus Flink writing to a lakehouse or OLAP store; reprocess by replay'],
          ['Hours-fresh reports, heavy historical joins', 'Plain batch with Spark or warehouse SQL ([[batch-processing]]); no stream layer'],
          ['Exact monthly billing and a live estimate', 'Streaming for live estimate, scheduled batch reconciliation as the authoritative number (Lambda in spirit)'],
          ['Continuously updated warehouse from OLTP', 'CDC into Kafka into lakehouse tables ([[change-data-capture]], [[olap-data-warehouse]])']
        ] },
        { t: 'callout', kind: 'note', title: 'Names matter less than the questions', text: "Interviewers rarely want a recital of Lambda's three layers. They want to see that you can ask: how fresh must results be, how will we fix bad data or bad logic after the fact, and how many codebases are we committing to? Lambda and Kappa are two labelled answers to those questions." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and when NOT to use either',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**If hours-old is fine, use only batch.** Both Lambda and Kappa exist because freshness matters. Without that requirement, you are paying for complexity you do not need.",
          "**If you never recompute, you do not need either.** A simple streaming job with correct checkpointing and a small reconciliation job is enough for many systems.",
          "**Avoid Lambda unless you can justify two codebases.** Share logic through libraries or a unified engine and have automated comparisons of batch and stream outputs to catch drift.",
          "**Avoid Kappa if replay is impractical.** Ten years of raw events replayed through a stateful job may take days and cost a lot; consider a hybrid where batch bulk-loads history into the new view and streaming takes over from a recorded offset.",
          "**Reprocessing does not fix non-determinism or external side effects.** Jobs that call outside services or depend on wall-clock time give different answers on replay."
        ] },
        { t: 'table', head: ['Concern', 'Lambda', 'Kappa'], rows: [
          ['Codebases', 'Two (batch + stream) unless unified engine', 'One'],
          ['Reprocessing', 'Rerun batch layer', 'Replay log into a new output'],
          ['Storage', 'Master dataset + views + log', 'Long-retention log + views'],
          ['Operational burden', 'High', 'Medium'],
          ['Accuracy source', 'Batch overrides speed layer', 'Stream job must be correct itself'],
          ['Latency', 'Speed layer: seconds; batch: hours', 'Seconds']
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Marz's Lambda** originated from experience at BackType and Twitter with Storm and Hadoop.",
          "**Kappa** emerged from LinkedIn's Kafka and Samza experience and Kreps's 2014 article.",
          "**Twitter and others** have publicly described migrating from Lambda-style pipelines toward streaming-first designs to cut duplicated logic. Details differ per company, so rely on their engineering posts rather than summaries.",
          "**Flink and Spark** both advertise unified batch and streaming APIs, the practical tool for reducing Lambda's duplicate logic.",
          "**Iceberg, Delta Lake and Hudi** are the lakehouse formats at the center of many modern designs.",
          "**Kafka tiered storage** and long-retention topics make replay-based reprocessing more economical than it once was."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "It surfaces in analytics and metrics designs: ad click aggregation, real-time dashboards, fraud scoring, recommendation features. Use it as a vocabulary tool: state the freshness and accuracy requirements, then choose." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "Lambda runs a batch layer that recomputes accurate views from the immutable master dataset, a speed layer that gives approximate real-time views for recent data, and a serving layer merging them. Its weakness is writing and operating the logic twice. Kappa drops the batch layer: everything is a stream job over a replayable log like Kafka, and reprocessing means replaying the log into a new output and switching over. Today I would default to a single streaming-capable engine writing to a lakehouse or OLAP store, with batch reconciliation only for numbers that must be exact, like billing." },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**How do you fix a bug in the logic after a week of wrong data?** Lambda: rerun batch. Kappa: deploy v2, replay, switch.",
          "**What if the log retention is seven days?** Bootstrap from the lake: bulk-load history, then continue from the log offset.",
          "**How do you avoid drift between batch and stream results?** Share code or use a unified engine, and run automated diffs.",
          "**Late events?** Event-time windows, allowed lateness, and the batch layer correcting later in Lambda.",
          "**Why not just batch every five minutes?** Micro-batching is valid; it may be the simplest approach if minutes of freshness are fine."
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Adopting Lambda by reflex** when a single streaming or batch system would do.",
          "**Different semantics in two layers.** Windows, time zones, null handling and dedupe rules diverge and nobody notices until finance does.",
          "**Merge bugs.** Double-counting the overlap between the last batch cutoff and the start of the real-time view, or dropping it.",
          "**Declaring Kappa without retention.** If the log has seven days of data and history is gone, you cannot replay.",
          "**Non-idempotent output on replay.** Writing to the same sink as v1 corrupts live results; write to a new output and switch.",
          "**Replay slams downstream systems** because history is processed at full speed; throttle or isolate.",
          "**Treating lakehouse as magic.** Table formats give transactions and time travel but not free low-latency serving."
        ] }
      ]
    }
  ],
  takeaways: [
    'Lambda = batch layer (accurate, slow, recomputes from the immutable master dataset) + speed layer (fast, approximate, recent data) + serving layer that merges the two.',
    'Lambda\'s core cost is implementing and operating the same logic twice with subtly different semantics, and reconciling their outputs.',
    'Kappa = one stream-processing codebase over a durable replayable log; reprocessing is replaying from the start into a new output and switching when caught up.',
    'Kappa needs long log retention, solid event-time handling and idempotent sinks; replaying a huge history can be slow and costly.',
    'Unified batch/stream engines, exactly-once streaming and lakehouse table formats (Iceberg, Delta, Hudi) have reduced the need for strict Lambda, though capabilities vary and freshness is seconds to minutes.',
    'If hours-old data is acceptable, skip both and run plain batch; if you never recompute, a single stream job suffices.',
    'In interviews, lead with requirements: freshness, correction path, number of codebases; then name Lambda or Kappa as the trade-off you chose.'
  ],
  interviewQuestions: [
    { q: 'Explain Lambda architecture and its main drawback. How would you modernize it?', level: 'SDE-2', hint: 'Three layers, then duplicated logic.',
      answer: ['Batch layer recomputes accurate views from immutable master data; speed layer provides recent approximate views; serving layer merges.', 'Drawback: two implementations of the same logic with divergent semantics, plus double operational burden and reconciliation.', 'Modernize: a unified engine (Flink or Spark) with shared logic, or Kappa-style replay; lake tables as the serving layer; keep batch reconciliation only for exact figures.'] },
    { q: 'You find a bug in a streaming aggregation and must correct three weeks of results. How do you do it in a Kappa design?', level: 'SDE-3', hint: 'Replay into a new output.',
      answer: ['Fix the code and deploy v2 reading from the earliest retained offset, writing to a new table or topic.', 'v1 continues serving; v2 catches up using event-time windows, which give deterministic results regardless of replay speed.', 'Validate v2 against v1 and known totals; switch the serving layer; retire v1.', 'If retention is shorter than three weeks, bulk-load history from the lake, then switch to the log at a recorded offset.'] },
    { q: 'Design an ad click dashboard that is fresh within seconds and a billing number that is exactly right.', level: 'SDE-2', hint: 'Two products with two correctness bars.',
      answer: ['Clicks to Kafka; Flink aggregates per campaign per minute with event-time windows for the live dashboard.', 'Late and fraudulent clicks are handled by a scheduled batch reconciliation over the raw data; billing uses the batch number.', 'Dashboard may show approximate numbers with a "finalizing" marker; compare streaming and batch totals to detect drift.', 'Idempotent upserts keyed by (campaign, window) for sinks.'] }
  ],
  quiz: [
    { q: 'In a Lambda architecture the dashboard says 1,310 clicks for the last hour, but after the next batch run it says 1,276. Which is the most plausible explanation?', options: ['The batch layer lost data', 'The serving layer cached an old value', 'Kafka replayed events twice', 'The batch view is exact (deduplicated, fraud-filtered, late data included), replacing the speed layer\'s approximation'], answer: 3, explain: 'By design the batch layer recomputes from the full immutable dataset and overrides the approximate real-time view. Differences are expected; large ones signal logic drift between the two code paths.' },
    { q: 'A team replays three years of events through a Kappa job to produce a new output. The job finishes in hours, but the live dashboard briefly shows wrong totals. What probably went wrong?', options: ['Replay is impossible in Kappa', 'The replay wrote into the same sink as the live job instead of a separate v2 output', 'Event time was disabled', 'Kafka partitions were too large'], answer: 1, explain: 'The replay should target a new output and the serving layer should switch only when it has caught up and been validated. Writing into the live sink mixes partial history with live results.' },
    { q: 'Which requirement most clearly argues for adding a batch layer rather than going pure streaming?', options: ['Dashboards must update every second', 'The team uses Kafka', 'Exact monthly billing must incorporate late corrections and fraud analysis over all history', 'Events are small'], answer: 2, explain: 'Authoritative numbers over complete history with late corrections suit scheduled recomputation. Freshness and Kafka usage point toward streaming, and event size is irrelevant.' },
    { q: 'A company with 5 years of clickstream and seven-day Kafka retention wants Kappa-style reprocessing. What is the pragmatic approach?', options: ['Bulk-load history from the lake into the new view with the same logic, then continue from the Kafka offset at the handover point', 'Impossible; they must adopt Lambda', 'Increase the consumer group size', 'Ignore history older than seven days'], answer: 0, explain: 'Replay needs the data to exist in a replayable form. Reading history from the lake and then switching to the log at a recorded offset reconstructs the full view, a hybrid of batch and stream.' },
    { q: 'An engineer says: "Kappa means we no longer need batch jobs ever." What is the best correction?', options: ['Correct: Kappa forbids batch', 'Kappa avoids a separate batch layer for the same logic, but reconciliation, heavy historical joins or ML training may still run as batch; streaming engines can also process history', 'Kappa only works with Spark', 'Kappa needs two codebases'], answer: 1, explain: 'Kappa is about having one logic path and reprocessing by replay, not about banning batch workloads. Some computations remain better as batch.' }
  ],
  flashcards: [
    { front: 'Lambda architecture', back: 'Batch layer (accurate, slow) plus speed layer (fast, approximate) over the same data, with a serving layer merging results.' },
    { front: 'Lambda\'s main drawback', back: 'Duplicate logic in two frameworks with different semantics, doubling development and operations and causing reconciliation drift.' },
    { front: 'Kappa architecture', back: 'Single stream-processing path over a replayable log; reprocess by replaying history into a new output, then switch.' },
    { front: 'Who proposed Kappa and when?', back: 'Jay Kreps, in his 2014 article "Questioning the Lambda Architecture".' },
    { front: 'Master dataset', back: 'In Lambda, the immutable append-only store of raw events from which all views can be recomputed.' },
    { front: 'Serving layer', back: 'The store and query layer that merges batch views and real-time views to answer queries.' },
    { front: 'Kappa reprocessing steps', back: 'Deploy v2 reading from the earliest offset to a new output; let it catch up; validate; switch serving to v2; retire v1.' },
    { front: 'What does Kappa require?', back: 'Durable replayable log with enough retention, solid event-time semantics and idempotent or isolated outputs.' },
    { front: 'How lakehouse formats help', back: 'Iceberg, Delta and Hudi add ACID transactions, time travel and incremental reads on files in object storage, so streaming and batch share tables.' },
    { front: 'When to skip both', back: 'If hours-old results suffice, run plain batch; if you never need to recompute, one stream job is enough.' }
  ],
  resources: [
    { title: 'Turning the database inside-out with Apache Samza', url: 'https://www.confluent.io/blog/turning-the-database-inside-out-with-apache-samza/', type: 'article', author: 'Martin Kleppmann', why: 'The log-centric worldview that Kappa builds on: derived views you can rebuild by replay.', free: true },
    { title: 'How to beat the CAP theorem', url: 'http://nathanmarz.com/blog/how-to-beat-the-cap-theorem.html', type: 'article', author: 'Nathan Marz', why: 'An early statement of the ideas behind Lambda: immutable data and recomputation.', free: true },
    { title: 'Using logs to build a solid data infrastructure', url: 'https://martin.kleppmann.com/2015/05/27/logs-for-data-infrastructure.html', type: 'article', author: 'Martin Kleppmann', why: 'Why logs are the right backbone for data infrastructure and replay.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net/', type: 'book', author: 'Martin Kleppmann', why: 'Chapter 11 discusses Lambda, unifying batch and stream, and reprocessing.', free: false }
  ]
});
