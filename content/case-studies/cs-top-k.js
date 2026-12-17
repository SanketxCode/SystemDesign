SDH.addTopic({
  id: 'cs-top-k',
  track: 'case-studies',
  kind: 'case-study',
  title: 'Design Top-K Trending and Distributed Counters',
  subtitle: 'Find the most viewed items in the last minute, hour and day out of billions of events, and keep a like counter correct under a hot item.',
  level: 3,
  minutes: 50,
  importance: 3,
  tags: ['top-k', 'heavy-hitters', 'count-min-sketch', 'space-saving', 'hyperloglog', 'stream-processing', 'hot-key', 'counters', 'windowing'],
  prereqs: ['probabilistic-structures', 'stream-processing', 'sharding-partitioning'],
  related: ['kafka-deep-dive', 'consistent-hashing', 'resharding-hotspots', 'lambda-kappa', 'caching-fundamentals', 'cdn', 'cache-pitfalls', 'idempotency-exactly-once', 'delivery-semantics', 'time-series-dbs', 'cs-leaderboard', 'cs-metrics-monitoring', 'cs-ad-click-aggregator', 'cs-typeahead'],
  summary: 'A top-K system turns a firehose of view, search or click events into small ranked lists per window, and a counter service keeps a per-item number that millions of users increment. This walkthrough partitions events by item so each count lives on one machine, merges per-partition top lists, bounds memory with Space-Saving and Count-Min sketches, spreads hot keys with two-stage aggregation, and uses a batch pass for exact long windows.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "A video site wants a 'Trending now' shelf, a 'Most viewed today' page and a live view counter under every video. Behind those three features sit two related problems. The first is **top-K**: given a stream of events (a view, a search term, a hashtag use), return the K items with the highest counts over a window such as the last minute, hour or day. The second is a **counter**: maintain one number per item (views, likes) that very many clients increment at the same time, and read it cheaply." },
        { t: 'p', text: "Both look trivial on one machine. A hash map from item to count, and a sort at the end. They stop being trivial for three reasons. The event rate is higher than one machine can ingest. The number of distinct items is larger than one machine can hold in memory. And traffic is wildly uneven: on a big event, one item can receive more traffic than the thousand items below it combined, which turns a clean shard-by-item design into a single overloaded node." },
        { t: 'callout', kind: 'interview', title: 'Why interviewers like this problem', text: "It forces a candidate to choose between exact and approximate answers, to reason about how a global ranking can be assembled from local pieces, and to deal with a hot key. A weak answer sorts everything in a database. A strong answer says which partitioning makes local top lists mergeable and states the error bound it accepts." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements',
      blocks: [
        { t: 'table', head: ['Area', 'Requirement'], rows: [
          ['Functional', 'Ingest item events (view, search, hashtag use) with an item id, an optional category and region, and a timestamp.'],
          ['Functional', 'Return the top K (K up to 100) items for windows of 1 minute, 1 hour and 24 hours, globally and per category or region.'],
          ['Functional', 'Return a per-item counter (views, likes) and a count of unique viewers.'],
          ['Non-functional', 'Top lists are fresh within about 10 seconds for the 1-minute window and a minute for longer windows.'],
          ['Non-functional', 'Reads are cheap and highly available: the trending page is read far more often than it changes.'],
          ['Non-functional', 'Short-window ranking may be approximate with a stated error bound. The 24-hour list and billing-relevant counts must be exact or reconcilable.'],
          ['Non-functional', 'No single hot item may be able to overload one machine.'],
          ['Out of scope', 'Personalized recommendations, spam and bot detection beyond a hook for filtering, and the video player itself.']
        ], caption: 'Requirements and what we are explicitly not building.' },
        { t: 'p', text: "State the exact-versus-approximate decision out loud early. It is the main lever in this design. Telling the interviewer that a 1-minute trending shelf can tolerate a small overcount, while a daily chart that creators are paid on cannot, justifies two different pipelines later." }
      ]
    },
    {
      id: 'estimation',
      title: 'Estimation',
      blocks: [
        { t: 'calc', title: 'Back-of-envelope: event rate, storage and sketch memory', lines: [
          { label: 'View events per day (assumption)', expr: '20 billion', result: '2e10' },
          { label: 'Average event rate', expr: '2e10 / 86,400 s', result: '~231,000 events/s' },
          { label: 'Peak rate (3x average)', expr: '231,000 x 3', result: '~700,000 events/s' },
          { label: 'Raw event log per day', expr: '2e10 x 100 bytes', result: '~2 TB/day' },
          { label: 'Events in one 1-minute window (average)', expr: '231,481 x 60', result: '~13.9 million' },
          { label: 'Kafka partitions (assumption)', expr: '64', result: '64 partitions' },
          { label: 'Events per partition per minute', expr: '13.9M / 64', result: '~217,000' },
          { label: 'Exact counts per partition per minute', expr: '50M distinct items cluster-wide / 64 x 16 bytes', result: '~12.5 MB' },
          { label: 'Space-Saving, k = 10,000 counters', expr: '10,000 x ~24 bytes', result: '~240 KB' },
          { label: 'Space-Saving error bound per partition', expr: 'N / k = 217,000 / 10,000', result: 'at most ~22 events' },
          { label: 'Count-Min width and depth', expr: 'w = e / 0.0001, d = ln(1 / 0.01)', result: 'w = 27,183, d = 5' },
          { label: 'Count-Min memory', expr: '27,183 x 5 x 4 bytes', result: '~0.54 MB' }
        ], note: "Assumptions: 20 billion events a day, 50 million distinct items touched in a minute, 64 partitions. The takeaway is that exact counting per partition is actually affordable (about 12.5 MB per minute window), so approximation is chosen for longer windows and for per-dimension fan-out, not because one minute does not fit in memory. A sketch that costs a quarter of a megabyte is useful when the same job must run for thousands of category and region scopes." },
        { t: 'viz', id: 'estimation-calculator', caption: 'Change the daily event count and the number of partitions and watch the per-partition load and the sketch error move.' },
        { t: 'p', text: "Read traffic is a different shape. The trending list for a scope is a few kilobytes and identical for every user. If 50,000 requests a second ask for it, those are 50,000 requests for roughly a handful of cache keys, which is a job for a cache and a CDN, not for the aggregation tier ([[caching-fundamentals]], [[cdn]])." }
      ]
    },
    {
      id: 'api',
      title: 'API',
      blocks: [
        { t: 'code', lang: 'text', caption: 'Ingest and read APIs', code: "POST /v1/events            (batched, from clients and edge collectors)\n  [{ \"event_id\": \"01J9...\", \"type\": \"view\", \"item_id\": \"v_8f3\",\n     \"category\": \"music\", \"region\": \"IN\", \"ts\": 1766000000123 }, ...]\n  -> 202 Accepted        (durable in the log, not yet counted)\n\nGET /v1/top?window=1h&scope=global&k=50\nGET /v1/top?window=1m&scope=category:music&k=20\n  -> { \"window\": \"1h\", \"as_of\": 1766000010000, \"approximate\": true,\n       \"items\": [{ \"item_id\": \"v_8f3\", \"count\": 981234 }, ...] }\n\nGET /v1/items/{id}/counters\n  -> { \"views\": 1204331, \"likes\": 20411, \"unique_viewers\": 987001 }\n\nPUT /v1/items/{id}/likes/me     (idempotent: like is a set membership)\nDELETE /v1/items/{id}/likes/me" },
        { t: 'list', ordered: false, items: [
          "**Batched, asynchronous ingest.** Clients and edge collectors send events in batches and get 202. Counting is not on the request path, so a slow aggregator never slows playback.",
          "**An event id on every event.** It lets the pipeline drop duplicates produced by retries ([[idempotency-exactly-once]]).",
          "**The response says whether it is approximate** and when it was computed. Honest labelling costs nothing and avoids support tickets about a count that differs by 20.",
          "**Like is PUT and DELETE on a resource,** not a POST that increments. Replaying a PUT leaves the system unchanged, which is what makes retries safe."
        ] }
      ]
    },
    {
      id: 'data-model',
      title: 'Data model',
      blocks: [
        { t: 'table', head: ['Store', 'Key and value', 'Why'], rows: [
          ['Event log (Kafka)', 'topic item-events, key = item_id, value = event', 'Durable, replayable source of truth. Keying by item id puts every event of one item on one partition ([[kafka-deep-dive]]).'],
          ['Window results (Redis or a key-value store)', 'key top:{window}:{scope}:{bucket}, value = list of (item, count)', 'Tiny, read-heavy, replaceable. Rebuildable from the log.'],
          ['Counters (sharded key-value or SQL)', 'item_id -> views (sum of sub-counters), likes', 'Needs durable increments and cheap reads.'],
          ['Likes relation (SQL or wide-column)', '(item_id, user_id) primary key, created_at', 'Set membership gives idempotent likes and an exact recount.'],
          ['Unique viewers', 'HyperLogLog per item (about 12 KB in Redis)', 'Approximate distinct count at a fixed small size ([[probabilistic-structures]]).'],
          ['Archive (object store plus columnar)', 'hourly Parquet files of events', 'Feeds the exact daily batch job.']
        ], caption: 'Each store has one job. Everything except the log and the likes relation can be rebuilt.' },
        { t: 'p', text: "The central modelling choice is the Kafka partition key. **Keying by item id means that all events for an item are processed by the same aggregator.** That makes every count local and exact within a partition, and it makes the global top-K a merge of per-partition top-K lists. Choosing a random key would spread load evenly but would scatter one item's count across every partition, and then no local list is enough to build the global ranking." }
      ]
    },
    {
      id: 'high-level-design',
      title: 'High-level design',
      blocks: [
        { t: 'diagram', caption: 'Ingest, count per partition, merge, serve, and an exact batch path for long windows.', dir: 'LR',
          nodes: [
            { id: 'cl', label: 'Clients', kind: 'client' },
            { id: 'col', label: 'Edge collectors', kind: 'service', sub: 'validate, pre-aggregate 1 s' },
            { id: 'log', label: 'Event log', kind: 'stream', sub: 'key = item_id, 64 partitions' },
            { id: 'agg', label: 'Aggregators', kind: 'worker', sub: 'one per partition, 1-min buckets' },
            { id: 'mrg', label: 'Merger', kind: 'worker', sub: 'merge partition top lists' },
            { id: 'res', label: 'Result store', kind: 'cache', sub: 'top lists per window and scope' },
            { id: 'api', label: 'Read API', kind: 'service' },
            { id: 'cdn', label: 'CDN', kind: 'cdn', sub: '5-10 s TTL' },
            { id: 'arc', label: 'Event archive', kind: 'storage', sub: 'hourly Parquet' },
            { id: 'bat', label: 'Batch job', kind: 'cron', sub: 'exact daily top-K' }
          ],
          edges: [
            { from: 'cl', to: 'col', label: 'batched events' },
            { from: 'col', to: 'log', label: 'combined counts' },
            { from: 'log', to: 'agg' },
            { from: 'agg', to: 'mrg', label: 'partial top lists' },
            { from: 'mrg', to: 'res' },
            { from: 'res', to: 'api' },
            { from: 'api', to: 'cdn' },
            { from: 'log', to: 'arc', dashed: true },
            { from: 'arc', to: 'bat', dashed: true },
            { from: 'bat', to: 'res', label: 'overwrite 24h list', dashed: true }
          ] },
        { t: 'sequence', caption: 'One minute of life for a view event, from a click to the trending shelf.', actors: [
            { id: 'c', label: 'Client' },
            { id: 'e', label: 'Edge collector' },
            { id: 'k', label: 'Event log' },
            { id: 'a', label: 'Aggregator p17' },
            { id: 'm', label: 'Merger' },
            { id: 'r', label: 'Result store' }
          ],
          steps: [
            { from: 'c', to: 'e', text: 'POST /v1/events (batch)', note: 'returns 202 after the log write' },
            { from: 'e', to: 'k', text: 'append (item, count, window second)', note: 'one second of counts per item per collector' },
            { from: 'k', to: 'a', text: 'poll partition 17' },
            { from: 'a', to: 'a', text: 'add to the open 1-minute bucket', note: 'in-memory map or Space-Saving summary' },
            { from: 'a', to: 'm', text: 'every 5 s: top 100 of partition 17 plus bucket watermark' },
            { from: 'm', to: 'm', text: 'merge the 64 lists, keep the top K', note: 'valid because items never span partitions' },
            { from: 'm', to: 'r', text: 'SET top:1m:global with as_of' }
          ] },
        { t: 'steps', title: 'The write path in words', items: [
          { title: 'Collect and combine', text: 'Edge collectors accept batches, validate them and combine events for the same item within a one-second tick, so a viral item contributes one record per collector per second instead of thousands.' },
          { title: 'Append to the log', text: 'The combined records go to Kafka keyed by item id. The log is the durable record and the replay source.' },
          { title: 'Count per partition', text: 'Each aggregator owns one partition. It keeps counts for the open 1-minute bucket in memory and closes buckets as the watermark passes them.' },
          { title: 'Emit partial lists', text: 'Every few seconds the aggregator emits its top 100 for the current bucket and for the rolling windows built from recent buckets.' },
          { title: 'Merge and publish', text: 'The merger combines the lists, keeps the global top K and writes one small value per window and scope. Readers only ever see that value.' }
        ] }
      ]
    },
    {
      id: 'deep-dive-1',
      title: 'Deep dive 1: counting in bounded memory and merging partial results',
      blocks: [
        { t: 'p', text: "Why can the merger trust per-partition top-100 lists? Because of the partition key. Let item x have its whole count in partition p. If x is in the global top 50, then fewer than 50 items beat it globally, so fewer than 50 items in p beat it, so it is in p's top 50 and therefore inside p's top 100. The union of the 64 local lists therefore always contains the global top 50. The merge is exact for keyed partitions. This argument fails the moment one item's count is split across partitions, which is why the hot-key fix in the next section needs a second stage rather than a second key." },
        { t: 'h', text: 'Exact counting versus sketches' },
        { t: 'compare', title: 'How an aggregator keeps its counts', items: [
          { name: 'Exact hash map', pros: ['Exact counts and a simple implementation.', 'About 12.5 MB per partition per minute in our numbers, which fits easily.'], cons: ['Memory grows with the number of distinct items. A day-long window or a wide scope (every region and category pair) multiplies it.'], useWhen: 'The window is short and keyed by item, which is the main trending case.' },
          { name: 'Space-Saving (top-k summary)', pros: ['Keeps only k counters, so memory is fixed.', 'Any item whose frequency is above N / k is guaranteed to be in the summary, and each reported count overshoots by at most the error stored with it.'], cons: ['Counts of tail items are meaningless, and a replaced item inherits the minimum count as its error.'], useWhen: 'You only need the heavy hitters, and the distinct item count is unbounded or the number of scopes is large.' },
          { name: 'Count-Min sketch plus a small heap', pros: ['Fixed memory and sketches from different machines merge by adding the tables cell by cell.', 'Supports a point query for any item.'], cons: ['Never underestimates but can overestimate by up to epsilon x N, with a probability of at least 1 - delta that the bound holds.', 'Needs a separate heap of candidate items because the sketch cannot list its heavy items.'], useWhen: 'Counts from many workers must be combined, or the same stream is counted across many scopes.' }
        ] },
        { t: 'p', text: "A Count-Min sketch is a table of d rows and w columns of counters. To add an item, hash it with d different hash functions and increment one cell in each row. To estimate an item, take the minimum of its d cells. Collisions can only add to a cell, so every cell is at least the true count and the minimum is the least inflated. Choosing width w = ceil(e / epsilon) and depth d = ceil(ln(1 / delta)) gives an estimate that is at most epsilon x N above the truth with probability at least 1 - delta, where N is the total number of events counted. With epsilon = 0.0001 and delta = 0.01 that is a 27,183 by 5 table, roughly 0.54 MB." },
        { t: 'p', text: "Space-Saving is easier to reason about by hand. It keeps at most k (item, count, error) entries. On an event for a tracked item, increment its count. On an event for an untracked item when there is room, add it with count 1 and error 0. When the table is full, evict the entry with the smallest count m and give the new item count m + 1 and error m. The new item may have really occurred only once, but it could have been the evicted one's equal, so the error records the uncertainty." },
        { t: 'table', head: ['Event', 'Summary after the event (k = 2)', 'Note'], rows: [
          ['a', 'a:1', ''],
          ['a', 'a:2', ''],
          ['a', 'a:3', ''],
          ['b', 'a:3, b:1', 'room available'],
          ['c', 'a:3, c:2 (error 1)', 'b evicted, c inherits its count plus one'],
          ['b', 'a:3, b:3 (error 2)', 'c evicted at count 2; b is reported as 3, true count is 2']
        ], caption: 'True counts after six events: a 3, b 2, c 1. N = 6, k = 2, so any item above N / k = 3 would be certain to be tracked, and no reported count is wrong by more than its stored error.' },
        { t: 'code', lang: 'js', caption: 'Space-Saving with a linear scan for the minimum (production code uses a bucketed structure to make this O(1))', code: "class SpaceSaving {\n  constructor(k) { this.k = k; this.m = new Map(); } // item -> { count, err }\n  add(item, by = 1) {\n    const e = this.m.get(item);\n    if (e) { e.count += by; return; }\n    if (this.m.size < this.k) { this.m.set(item, { count: by, err: 0 }); return; }\n    let minItem = null, min = Infinity;\n    for (const [it, v] of this.m) if (v.count < min) { min = v.count; minItem = it; }\n    this.m.delete(minItem);\n    this.m.set(item, { count: min + by, err: min });\n  }\n  top(n) {\n    return [...this.m].map(([item, v]) => ({ item, count: v.count, err: v.err }))\n      .sort((a, b) => b.count - a.count).slice(0, n);\n  }\n}" },
        { t: 'callout', kind: 'tip', title: 'Weighted adds matter', text: "Because edge collectors send one record per item per second with a count, the aggregator adds by a weight, not by one. The same code handles both. This is also why the combiner at the edge is not just an optimization: it turns thousands of identical events into one record." }
      ]
    },
    {
      id: 'deep-dive-2',
      title: 'Deep dive 2: hot items, windows and exact long ranges',
      blocks: [
        { t: 'h', text: 'The hot item' },
        { t: 'p', text: "Keying by item id guarantees that the most popular item lands on exactly one partition, and it is also the item that sends the most traffic. On a big live event the top item can receive a large share of all events. One partition and one aggregator cannot absorb that, and Kafka partitions cannot be split by key later without breaking ordering and counts ([[resharding-hotspots]])." },
        { t: 'p', text: "Two measures, used together, remove the problem. The first is the **combiner** already in the design: edge collectors fold a second of events into a single record, so the hot item costs one record per collector per second regardless of its raw rate. The second is **two-stage aggregation with salting** for items that are still too hot. Stage one keys the record by (item id, salt) where salt is a small random number in [0, S). The item's traffic now spreads over S partitions and each aggregator holds a partial count. Stage two re-keys the partial counts by item id alone and adds them. Stage two sees only S records per item per interval, so it is cheap." },
        { t: 'diagram', caption: 'Two-stage aggregation spreads a hot item over S partitions and then collapses it.', dir: 'LR',
          nodes: [
            { id: 'ev', label: 'Hot item events', kind: 'client', sub: 'for example 300k/s' },
            { id: 's1', label: 'Stage 1 log', kind: 'stream', sub: 'key = (item, salt 0..S-1)' },
            { id: 'p1', label: 'Partial counters', kind: 'worker', sub: 'S aggregators, 1 s partials' },
            { id: 's2', label: 'Stage 2 log', kind: 'stream', sub: 'key = item' },
            { id: 'p2', label: 'Final counter', kind: 'worker', sub: 'adds S partials' },
            { id: 'rs', label: 'Result store', kind: 'cache' }
          ],
          edges: [
            { from: 'ev', to: 's1', label: 'random salt' },
            { from: 's1', to: 'p1' },
            { from: 'p1', to: 's2', label: 'partial sums' },
            { from: 's2', to: 'p2' },
            { from: 'p2', to: 'rs' }
          ] },
        { t: 'p', text: "Detecting which items need salting can be automatic. Space-Saving already tells each aggregator which items are heavy. When one item's rate passes a threshold, the collectors are told through a small control topic to salt that item. The cost is one extra hop of latency, around a second, only for items that deserve it." },
        { t: 'h', text: 'Windows' },
        { t: 'p', text: "A rolling one-hour window is built from sixty 1-minute buckets rather than a continuously sliding structure. Each aggregator keeps a Space-Saving summary per bucket. The one-hour list for a partition is the sum of the last sixty buckets' counts for the candidate items, taken from the union of their top lists. When a bucket expires it is dropped as a whole, which makes expiry cheap and avoids per-event timers. The price is that the window edge is rounded to a minute. Say so; it is the correct trade for a trending page." },
        { t: 'list', ordered: false, items: [
          "**Event time versus processing time.** Count by the event's own timestamp, not arrival time, or a mobile client that reconnects after a tunnel will inflate the wrong minute ([[stream-processing]]).",
          "**Watermark and allowed lateness.** A bucket closes when the watermark passes its end plus an allowed lateness such as 30 seconds. Later events either update the exact batch path only or are dropped from the live path with a metric counting them.",
          "**Tumbling for the live view, batch for the truth.** Do not keep the 24-hour live window forever. It is the largest sum and the most error-prone."
        ] },
        { t: 'h', text: 'Exact long windows' },
        { t: 'p', text: "The 24-hour list and anything that affects payouts is produced by a batch job over the archived event log, which is the speed-layer and batch-layer split described in [[lambda-kappa]]. The streaming layer publishes an approximate list within seconds. Once the batch job finishes it overwrites that list with the exact one and sets approximate to false. Because the log is the source of truth, a bug in the aggregator is fixed by deploying the fix and replaying, not by hand-editing counts. A single set of code for both layers (Kappa) is attractive, but at 2 TB a day the replay time and cost of one pass is a real consideration." }
      ]
    },
    {
      id: 'deep-dive-3',
      title: 'Deep dive 3: distributed counters and unique viewers',
      blocks: [
        { t: 'p', text: "The live view counter and the like counter have a different problem. They are not about ranking, they are about one number that very many writers update. If every increment is an UPDATE on one row, that row becomes a lock queue, and the hot video is the one that suffers." },
        { t: 'compare', title: 'Ways to count a hot item', items: [
          { name: 'Single row increment', pros: ['Simplest. Exact and transactional.'], cons: ['Serializes all writers on one row lock or one partition. Throughput of a single key is limited to what one node can do.'], useWhen: 'Low traffic, or counts that must be exactly consistent with another write in one transaction.' },
          { name: 'Sharded counter', pros: ['Spread an item over N sub-counters and add a random one per write, so writers hit different rows.', 'Read is a sum of N values, which is cacheable.'], cons: ['Reads cost N lookups. Resizing N later needs care. A read can lag behind concurrent writes.'], useWhen: 'A known set of hot items, with reads that tolerate being a second behind.' },
          { name: 'Buffered increments (write-behind)', pros: ['Increment in Redis or in memory, flush the total to the database every few seconds.', 'Turns a million writes into one write per flush.'], cons: ['A crash can lose the unflushed increments unless the same events are in the durable log. Needs a rebuild path.'], useWhen: 'Views and impressions where small loss is tolerable and the log can repair it.' },
          { name: 'Derive from the log', pros: ['The count is the result of the pipeline above, so there is one source of truth.', 'Replays fix bugs.'], cons: ['Freshness is seconds, not milliseconds. Users who like something expect to see their own like immediately.'], useWhen: 'Everything shown to the public. Pair it with a read-your-writes overlay for the acting user.' }
        ] },
        { t: 'p', text: "A like is different from a view because it has an identity. The likes relation has the primary key (item id, user id), so a duplicated request or a double-tap cannot produce two likes, and the count can always be recomputed exactly from the relation. The displayed counter is a cache of that relation and may lag. The acting user's own app adds one locally, which gives an instant response without making the counter strongly consistent." },
        { t: 'h', text: 'Unique viewers' },
        { t: 'p', text: "Counting distinct viewers exactly needs a set of user ids per item, which for a popular item is millions of entries. A HyperLogLog gives a distinct count in a few kilobytes with a standard error under one percent. Redis documents a standard error of about 0.81 percent and a maximum of about 12 KB per key. Two HyperLogLogs merge by taking the maximum of each register, so per-partition or per-hour estimates can be unioned without double counting a user who appears in both ([[probabilistic-structures]])." }
      ]
    },
    {
      id: 'scaling-bottlenecks',
      title: 'Scaling and bottlenecks',
      blocks: [
        { t: 'table', head: ['Pressure', 'What breaks', 'Mitigation'], rows: [
          ['10x event rate', 'Collectors and the log run out of partitions or bandwidth', 'Add collectors (stateless). Raise partitions, accepting that the item to partition mapping changes once and counts restart cleanly at a bucket boundary.'],
          ['One item goes viral', 'One partition and one aggregator are overloaded', 'Edge combiner, then two-stage salting for items marked hot by the aggregator.'],
          ['Many scopes (region x category x window)', 'Memory multiplies with the number of scopes', 'Space-Saving or Count-Min per scope, compute only scopes that are displayed, and drop empty ones.'],
          ['Aggregator crash', 'Open buckets in memory are lost', 'Consume from the last committed offset and rebuild the open bucket by replaying the minute from the log. Checkpoint summaries periodically to shorten recovery.'],
          ['Read spike on the trending page', 'The result store takes every request', 'Cache the few keys at the CDN with a 5 to 10 second TTL and add request coalescing so a cache expiry does not stampede ([[cache-pitfalls]]).'],
          ['Consumer lag', 'The shelf gets stale', 'Alert on lag per partition. Degrade by serving the last good list with an older as_of rather than an empty page.'],
          ['Bots inflate a count', 'The ranking can be gamed', 'Filter at the collector using signals such as rate per client and an allow-list of valid sessions. Keep the raw event so a later batch run can exclude them.']
        ], caption: 'What breaks first and what to do about it.' },
        { t: 'callout', kind: 'warn', title: 'Delivery semantics change the count', text: "A Kafka consumer that crashes after processing and before committing reprocesses events, and an at-least-once pipeline therefore counts some events twice. For trending this is noise. For anything billed it is not, so billing counts must carry the event id and be deduplicated, or be produced by the exact batch path ([[delivery-semantics]])." }
      ]
    },
    {
      id: 'tradeoffs-alternatives',
      title: 'Trade-offs and alternatives',
      blocks: [
        { t: 'compare', title: 'Alternatives we did not choose', items: [
          { name: 'Sort in the database', pros: ['One query: GROUP BY item, ORDER BY count LIMIT K.', 'Fine for a prototype or a small site.'], cons: ['Scanning billions of rows per query is far too slow and the write rate would overload any single table.'], useWhen: 'Fewer than a few million events a day.' },
          { name: 'Redis sorted set updated per event', pros: ['ZINCRBY keeps a live ranking and ZREVRANGE reads the top K.', 'Very simple to build.'], cons: ['One sorted set per window is one hot key at 700k writes a second. Expiring old buckets needs extra work. Memory scales with distinct items.'], useWhen: 'Moderate rates, or as the final result store, which this design does use.' },
          { name: 'Random partitioning plus sketch merging', pros: ['Perfectly even load without hot partitions.'], cons: ['Local top lists are no longer enough, so every partition ships a full sketch, and the heavy-hitter list must be reconstructed with extra candidates. Error is added from every sketch.'], useWhen: 'Counts cannot be keyed, for example a metric computed by many sources with no stable key.' },
          { name: 'Use a stream processing framework with windows', pros: ['Flink or Kafka Streams provide windows, watermarks and state backends out of the box.'], cons: ['Heavy operational dependence. The ideas above are what you configure, so you still need to explain them.'], useWhen: 'Your organization already runs one. In an interview, say it implements the same design.' }
        ] }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**How is 'trending' different from 'most viewed'?** Most viewed is a sum over a window and favours always popular items. Trending favours acceleration. Compute the ratio or difference between the current window count and a baseline such as the same hour yesterday or the previous hour, with a minimum count so a jump from 2 to 20 does not win.",
          "**How do you decay old activity without buckets?** Keep one score per item as an exponentially decayed sum. On each event, score = score x e^(-lambda x dt) + 1. It needs one number per item and gives a smooth recency-weighted ranking, at the price of a window that has no sharp edge.",
          "**How do you serve a per-category or per-region top list?** Count each event once under every scope it belongs to (global, its category, its region, the pair), then merge per scope. Cardinality is the problem, so only maintain scopes that are actually displayed.",
          "**What if the aggregator is wrong for an hour?** Deploy the fix, replay the affected hours from the log into the live path, and let the batch job overwrite the daily list. Because every number is derived, no manual edit is needed.",
          "**How would you make the trending shelf personal?** Run the global top candidates through a ranking model per user. The counting system remains the candidate generator, and the personalization is a separate service."
        ] }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'The SDE-2 bar',
      blocks: [
        { t: 'callout', kind: 'sde2', title: 'What a strong answer contains', text: "Names the partition key and explains why it makes local top lists mergeable and exact. States an error bound for each approximate structure it uses and where the bound comes from. Handles the hot key with a combiner plus two-stage aggregation instead of saying just add more shards. Separates the approximate live path from the exact batch path. Treats likes as set membership for idempotency and the counter as a cache of it. Talks about late events and replays after a bug." },
        { t: 'callout', kind: 'note', title: 'What is merely adequate', text: "A design that streams events into Kafka and then a Redis sorted set is acceptable for a mid-level answer. It becomes weak if the candidate cannot say what happens to a single viral item, why the counts survive an aggregator crash, or why the result may differ from an exact count." },
        { t: 'callout', kind: 'interview', title: 'The 30-second version', text: "Events go to a log keyed by item. Each partition counts its items in one-minute buckets with an exact map or a Space-Saving summary, and emits its top 100. A merger combines those lists, which is exact because an item never spans partitions. Hot items are combined at the edge and salted in a two-stage aggregation. The result is a tiny value cached at the CDN. Long windows are recomputed exactly by a batch job from the archived log." }
      ]
    }
  ],
  takeaways: [
    'Partition events by item id so each count is local, and the global top-K becomes a merge of per-partition top lists.',
    'Memory per window is bounded either with an exact map when it fits or a Space-Saving or Count-Min structure with a stated error of at most N / k or epsilon x N.',
    'A hot item defeats key-based partitioning. Fix it with an edge combiner first and two-stage salted aggregation second.',
    'Use short tumbling buckets for live windows and an exact batch recompute from the archived log for long windows and anything billed.',
    'A distributed counter is a cache of something more durable, such as a likes relation keyed by (item, user), and a distinct-viewer count belongs in a HyperLogLog.',
    'Serve the result as a few tiny cached values, because reads are identical for every user.'
  ],
  interviewQuestions: [
    { q: 'Why does partitioning by item id let you merge per-partition top-K lists exactly?', level: 'SDE-2', hint: 'Think about whether an item can appear in two partitions.',
      answer: ['All events of an item land in one partition, so its count is complete there.', 'If an item is in the global top K, fewer than K items beat it globally, so fewer than K beat it in its own partition and it appears in that partition top K.', 'So the union of per-partition top K lists contains the global top K. Merge them and sort.', 'This breaks when one item is split across partitions, as with salting, which needs a second aggregation stage.'] },
    { q: 'One video receives a large share of all traffic. What breaks and how do you fix it?', level: 'SDE-2', hint: 'The partition key that makes counts local also concentrates load.',
      answer: ['The partition for that item and its aggregator are overloaded, and splitting partitions later breaks counts.', 'Combine events for the same item at the edge for a second so it costs one record per collector per second.', 'If still too hot, key by (item, random salt) for stage one, then re-key partial sums by item for stage two.', 'Let the aggregator detect heavy items with Space-Saving and signal the collectors to salt them.'] },
    { q: 'How do you get an exact 24-hour top list while keeping the live shelf fast?', level: 'SDE-2', hint: 'Two layers with different guarantees.',
      answer: ['The streaming layer publishes an approximate list within seconds and marks it approximate.', 'A batch job over archived events computes the exact list and overwrites it.', 'The log is the source of truth, so bugs are fixed by replay.', 'Mention the cost of replaying 2 TB a day versus a single-pipeline design.'] },
    { q: 'Design a like counter for a very popular post.', level: 'SDE-2', hint: 'Separate the relation from the displayed number.',
      answer: ['Likes are rows keyed by (post, user), which makes PUT idempotent and allows an exact recount.', 'The displayed count is an aggregate: sharded counters or buffered increments flushed periodically.', 'The acting user sees their own like immediately through a client-side overlay.', 'Reconcile the aggregate against the relation periodically.'] },
    { q: 'What guarantee does Space-Saving give and what does it not?', level: 'SDE-2', hint: 'It is about heavy items, not the tail.',
      answer: ['With k counters over N events, any item with frequency above N / k is in the summary.', 'Each count overestimates by at most its stored error, which is at most the minimum count.', 'It says nothing useful about rare items, so it ranks heavy hitters, not the long tail.'] }
  ],
  quiz: [
    { q: 'Events are sent to Kafka with a random key to balance load. Each of 64 aggregators keeps its local top 100. Why is the merged result wrong?', options: ['Kafka loses ordering with random keys', 'An item\'s count is spread across partitions, so an item that is globally large can be small in every local list and get cut', 'The merger cannot sort 6,400 items', 'Random keys duplicate every event'], answer: 1, explain: 'With random keys the same item appears in many partitions with a fraction of its count each. It can be missing from every local top 100 yet be globally top. Keying by item id makes counts complete per partition.' },
    { q: 'A Count-Min sketch is configured with epsilon = 0.0001 and processes N = 217,000 events. What is the largest overcount you should expect with high probability?', options: ['About 0', 'About 217', 'About 2,170', 'About 21.7'], answer: 3, explain: 'The bound is epsilon x N = 0.0001 x 217,000 = 21.7, holding with probability at least 1 - delta. It never undercounts. 2,170 would correspond to epsilon = 0.01.' },
    { q: 'You run salted stage-one aggregation for a hot item over S = 8 partitions. What must stage two do?', options: ['Re-key partial counts by item id alone and add them', 'Pick the largest of the 8 partials', 'Average the 8 partials', 'Discard partials older than one second'], answer: 0, explain: 'Each partial holds a share of the item\'s events. The true count is their sum, so stage two groups by item id and adds. Taking max or the average would undercount by a factor of S.' },
    { q: 'The aggregator crashes after processing 40 seconds of a minute bucket and was not checkpointed. What is the cleanest recovery?', options: ['Ignore the minute and start the next one', 'Restore from the CDN', 'Resume from the last committed offset and replay the minute from the log to rebuild the bucket', 'Ask clients to resend the events'], answer: 2, explain: 'The log is durable and replayable, so the open bucket can be rebuilt. With at-least-once delivery some events may be counted twice, which is acceptable for trending but not billing.' },
    { q: 'For which number is it acceptable to use a HyperLogLog?', options: ['Number of times a user has paid an invoice', 'Unique viewers of a video shown on a page', 'The balance of a wallet', 'Number of seats left for a flight'], answer: 1, explain: 'A HyperLogLog gives an approximate distinct count with small error in a few KB. Unique viewers tolerates about one percent error. Money and inventory need exact answers.' }
  ],
  flashcards: [
    { front: 'Why partition top-K events by item id?', back: 'All events for an item reach one partition, so counts are complete locally and the global top K is the merge of per-partition top lists.' },
    { front: 'Space-Saving eviction rule', back: 'When full, replace the entry with the smallest count m: the new item gets count m + 1 and error m.' },
    { front: 'Space-Saving guarantee', back: 'With k counters over N events, any item with frequency above N / k is tracked, and each count is too high by at most its stored error.' },
    { front: 'Count-Min sketch error', back: 'Estimate is never below the truth and at most epsilon x N above it with probability at least 1 - delta. Width e / epsilon, depth ln(1 / delta).' },
    { front: 'How do Count-Min sketches merge?', back: 'Add the tables cell by cell, as long as they use the same dimensions and hash functions.' },
    { front: 'Fix for a hot item', back: 'Combine events at the edge for a second, then two-stage aggregation: stage one keyed by (item, salt), stage two keyed by item to add partials.' },
    { front: 'Why a batch path for the 24-hour list?', back: 'It computes an exact result from the archived log and overwrites the approximate live list, and fixes any streaming bug by replay.' },
    { front: 'Making a like idempotent', back: 'Model it as a relation with primary key (item, user). PUT inserts if missing. The displayed count is a cache of the relation.' },
    { front: 'HyperLogLog use', back: 'Approximate distinct counts in a few KB, with standard error under 1 percent in Redis. Merge by taking per-register maxima.' },
    { front: 'Trending versus most viewed', back: 'Most viewed is a window sum. Trending compares current activity with a baseline, with a minimum count to avoid tiny jumps winning.' }
  ],
  resources: [
    { title: 'Count-Min Sketch (reference page)', url: 'https://sites.google.com/site/countminsketch/', type: 'paper', author: 'Cormode and Muthukrishnan', why: 'The original sketch, its bounds and applications, from the authors.', free: true },
    { title: 'Redis HyperLogLog', url: 'https://redis.io/docs/latest/develop/data-types/probabilistic/hyperloglogs/', type: 'docs', author: 'Redis', why: 'Documented error rate and memory for approximate distinct counts.', free: true },
    { title: 'Apache Flink: Windows', url: 'https://nightlies.apache.org/flink/flink-docs-stable/docs/dev/datastream/operators/windows/', type: 'docs', author: 'Apache Flink', why: 'Tumbling and sliding windows, watermarks and allowed lateness explained precisely.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net/', type: 'book', author: 'Martin Kleppmann', why: 'Chapter on stream processing covers event time, windows and reprocessing.', free: false }
  ]
});
