SDH.addTopic({
  id: 'cs-stock-price-alerts',
  track: 'case-studies',
  kind: 'case-study',
  title: 'Design Stock Price Alerts',
  subtitle: 'Match a million price ticks a second against a hundred million user rules, and tell each person once.',
  level: 2,
  minutes: 45,
  importance: 2,
  tags: ['alerts', 'stream-processing', 'kafka', 'sliding-window', 'heap', 'idempotency', 'thundering-herd', 'time-series'],
  prereqs: ['pub-sub', 'message-queues', 'back-of-envelope'],
  related: ['cs-notification-system', 'kafka-deep-dive', 'stream-processing', 'time-series-dbs', 'delivery-semantics', 'idempotency-exactly-once', 'cs-stock-exchange', 'cs-leaderboard', 'change-data-capture', 'outbox-pattern', 'retries-backoff-jitter', 'sharding-partitioning'],
  summary: 'A stock alert system holds a very large set of user rules and a very fast stream of prices, and must fire each rule once when its condition becomes true. This walkthrough indexes rules per symbol in sorted structures so a tick touches only rules that fire, conflates ticks to bound the work, evaluates percentage moves from the previous close and over a rolling window, makes notification effectively once with a compare-and-set state change and idempotent delivery, absorbs the herd when a popular stock crosses a round number, compares Kafka with RabbitMQ, and computes top-K movers.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "Users create alert rules on stocks: tell me when ACME goes above 150, when it falls below 120, when it moves 5 percent from yesterday's close, or when it rises 3 percent within an hour. When the condition becomes true the user gets a push notification or an email, once. A market-data feed delivers every trade and quote update, which at busy moments is hundreds of thousands to a million messages per second." },
        { t: 'p', text: "The naive design is a loop that, for every tick, scans every rule. With a hundred million rules and a million ticks a second that is far beyond any machine. The whole case study is about making the work per tick proportional to the number of alerts that actually fire, not the number of alerts that exist, and then making sure those firings are delivered once even though every component in the chain can fail and retry." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements',
      blocks: [
        { t: 'table', head: ['Area', 'Requirement'], rows: [
          ['Functional', 'Create, list, edit and delete alert rules per user and symbol.'],
          ['Functional', 'Rule types: price above or below a target; percentage move versus the previous close; percentage move within a rolling window (for example 5 minutes, 1 hour, 1 day).'],
          ['Functional', 'Notify when the condition first becomes true, through push, email or SMS, exactly one logical notification per rule (one-shot). Optional re-arm is a separate rule.'],
          ['Functional', 'Show a list of top movers (gainers and losers) over a chosen window.'],
          ['Non-functional: latency', 'Alert within a couple of seconds of the crossing tick (assumption, to be agreed with product). Alerts are not trading signals, so milliseconds are not required.'],
          ['Non-functional: correctness', 'Never miss a crossing, even if the price touches the target for an instant and returns. Never send the same alert twice to a user.'],
          ['Non-functional: scale', 'Millions of users, on the order of 100 million active rules, thousands of symbols, up to about a million ticks per second at peak.'],
          ['Non-functional: availability', 'Evaluator failure or restart must not lose rules or silently skip a crossing. A short delay is acceptable.'],
          ['Out of scope', 'Order placement, the feed handler internals, charting, and the notification channels themselves, which are covered by [[cs-notification-system]].']
        ], caption: 'Clarify the exact definitions early: which price counts (last trade or mid quote), which session (regular hours or extended) and what previous close means after a split.' },
        { t: 'callout', kind: 'interview', title: 'Questions to ask', text: 'Is delay of a few seconds acceptable? Are rules one-shot or recurring? Which price source and does it include pre-market? How many rules per user and per symbol? Are there rules on derived values such as portfolio value (out of scope here)?' }
      ]
    },
    {
      id: 'estimation',
      title: 'Capacity estimation',
      blocks: [
        { t: 'p', text: "Every figure follows from the assumptions listed. They are plausible planning numbers, not measurements of any real market or product. In an interview, state them and invite the interviewer to change them." },
        { t: 'calc', title: 'Back-of-envelope: stock price alerts', lines: [
          { label: 'Symbols tracked', expr: 'assumption', result: '8,000' },
          { label: 'Trading session (6.5 hours)', expr: '6.5 x 3,600', result: '23,400 s' },
          { label: 'Average / peak tick rate (ticks = trades and quote updates)', expr: 'assumption', result: '200,000 /s; 1,000,000 /s' },
          { label: 'Ticks per day', expr: '2e5 x 23,400', result: '4.68e9' },
          { label: 'Tick size on the wire', expr: 'assumption', result: '100 B' },
          { label: 'Feed bandwidth at peak', expr: '1e6 x 100 B', result: '100 MB/s = 800 Mbps' },
          { label: 'Raw tick storage, compressed to 50 B each', expr: '4.68e9 x 50 B', result: '~234 GB /day; ~7 TB for 30 days' },
          { label: 'Users with alerts; active rules per user', expr: 'assumption', result: '20M; 5' },
          { label: 'Active rules', expr: '2e7 x 5', result: '1e8' },
          { label: 'Rule size in memory (id, user, symbol, type, target, state)', expr: 'assumption', result: '100 B' },
          { label: 'Rule data', expr: '1e8 x 100 B', result: '10 GB' },
          { label: 'With index overhead (heap or tree pointers), 3x', expr: '10 GB x 3', result: '~30 GB across the evaluator fleet' },
          { label: 'Skew: top 100 symbols hold 40% of rules', expr: '1e8 x 0.4 / 100', result: '~400,000 rules per hot symbol' },
          { label: 'Remaining symbols (60% over 7,900)', expr: '6e7 / 7,900', result: '~7,600 rules per ordinary symbol' },
          { label: 'Scanning every rule per tick (the naive way) at peak', expr: '1e6 x 1e8', result: '1e14 comparisons /s' },
          { label: 'Conflate to the latest price plus min and max per 100 ms per symbol', expr: '8,000 x 10', result: '<= 80,000 evaluations /s (vs 1,000,000)' },
          { label: 'Rule firing rate: 2% of rules fire per day', expr: '1e8 x 0.02', result: '2e6 /day, ~85 /s average over the session' },
          { label: 'Herd: rules at one round number on a hot symbol (half of its rules)', expr: '4e5 x 0.5', result: '200,000 fire within one evaluation' },
          { label: 'Time to deliver the herd at 20,000 notifications /s', expr: '200,000 / 20,000', result: '10 s' },
          { label: 'Rolling-window state: 1-second bars for 1 hour, 16 B each', expr: '8,000 x 3,600 x 16 B', result: '~461 MB' },
          { label: 'One-day window with 1-minute bars (390 per session), 16 B each', expr: '8,000 x 390 x 16 B', result: '~50 MB' },
          { label: 'Top-movers index updates if each symbol updates once a second', expr: '8,000 x 1', result: '8,000 writes /s' }
        ], note: "Consequences: (1) Scanning all rules per tick means 1e14 comparisons per second. Even at an assumed billion simple comparisons per second per core, that is about 100,000 cores, so indexing is not an optimisation, it is the design. (2) Conflation cuts evaluations by more than ten times and costs nothing if each window also tracks its minimum and maximum. (3) Rules fit in memory: 30 GB spread over a few evaluator nodes, so the evaluator can be an in-memory service sharded by symbol. (4) The average firing rate is small (about 85 per second) but the herd case is 200,000 firing at once, so the delivery path, not evaluation, is the stress point. (5) Rolling-window state is small because it is kept as time bars, not as raw ticks. Raw ticks (about 234 GB a day) are an archive concern, not an alert concern." },
        { t: 'viz', id: 'estimation-calculator', caption: 'Change the number of rules and the tick rate to see why a scan per tick cannot work.' }
      ]
    },
    {
      id: 'api',
      title: 'API design',
      blocks: [
        { t: 'code', lang: 'text', caption: 'Alert API (JSON over HTTPS; user from the session)', code: "POST /v1/alerts\n  headers: Idempotency-Key: <client uuid>\n  body: { symbol: 'ACME', type: 'PRICE_ABOVE' | 'PRICE_BELOW' | 'PCT_FROM_CLOSE' | 'PCT_IN_WINDOW',\n          target: 150.00,            // for PRICE_*\n          pct: 5.0, direction: 'UP'|'DOWN'|'ANY',   // for percentage types\n          window: '1h',              // for PCT_IN_WINDOW\n          channels: ['push','email'], expires_at?: '2027-01-31' }\n  -> 201 { alert_id: 'a_77c1', state: 'ACTIVE' }\n     or 200 { alert_id, state: 'FIRED', note: 'already true at creation' }\n  errors: 400 invalid rule, 409 key reused with different body, 422 per-user alert limit reached, 429\n\nGET    /v1/alerts?state=ACTIVE&cursor=...     // paginated\nPATCH  /v1/alerts/{id}    { target: 155.00 }  // re-arms the rule from now\nDELETE /v1/alerts/{id}                        // idempotent; deleting a deleted alert is a 204\n\nGET /v1/movers?window=1d&direction=gainers&limit=20\n  -> 200 { as_of, rows: [ { symbol, pct_change, last } ] }\n\nGET /v1/quotes?symbols=ACME,FOO   // last price for the UI; WebSocket stream for live views" },
        { t: 'list', items: [
          "**Idempotency**: creation carries an `Idempotency-Key`, so a client retry after a timeout does not create two rules ([[idempotency-exactly-once]]). A deterministic `alert_id` is also derived server-side from the key.",
          "**Creation semantics**: if the condition is already true when the rule is created, either reject with a message or fire at once. Decide and document it; silently waiting for a future crossing surprises users.",
          "**Limits**: a cap on rules per user (for example 100) and a rate limit on creation, to bound index growth and abuse ([[rate-limiting-algorithms]]).",
          "**Live prices in the app** are a separate path from alerting: a quote stream over WebSocket ([[realtime-comms]]) that the app uses for display. The alert path never depends on a client being connected."
        ] }
      ]
    },
    {
      id: 'data-model',
      title: 'Data model and storage',
      blocks: [
        { t: 'table', head: ['Store', 'Contents', 'Why'], rows: [
          ['Rules database (sharded relational, key user_id)', 'alerts(alert_id PK, user_id, symbol, type, target, pct, direction, window, state, created_at, fired_at, fired_price, expires_at, version)', 'Source of truth for rule state. Needs conditional updates (compare-and-set on state), transactions with an outbox row, and user-centric queries (my alerts). Sharded by user so a user\'s list is one shard.'],
          ['Rule change stream', 'Create, update, delete events keyed by symbol, from the database via change data capture or an outbox', 'Feeds evaluators so they can rebuild and maintain in-memory indexes. Keyed by symbol so each evaluator sees changes for its own symbols ([[change-data-capture]], [[outbox-pattern]]).'],
          ['Evaluator memory', 'Per symbol: last price, previous close, thresholds in sorted structures, window bars', 'The hot path must not touch a database per tick.'],
          ['Time-series store', '1-second and 1-minute bars per symbol (open, high, low, close, volume); raw ticks archived for a limited time', 'Append-mostly, time-ordered, queried by symbol and range. Suited to a time-series database or columnar store ([[time-series-dbs]]). Also used to rebuild window state after a restart.'],
          ['Movers index', 'Sorted set per window: symbol scored by percentage change', 'Top-K by score with a bounded size of 8,000 members. A cache-like store is enough; it can be rebuilt from bars.'],
          ['Notification outbox and log', 'alert_id, user_id, channels, payload, state', 'Hand-off to the delivery system, see [[cs-notification-system]].']
        ], caption: 'Rules are authoritative in the database; evaluators hold a derived, rebuildable copy.' },
        { t: 'p', text: "**Why two copies of the rules.** The database answers user queries and records state transitions durably. The evaluator needs to answer \"which rules does this price satisfy\" in microseconds, which requires sorted in-memory structures partitioned by symbol. The two are linked by a change stream, so the evaluator is a materialised view. If an evaluator dies, it reloads a snapshot of its symbols' rules from the database and replays changes from its saved stream offset." },
        { t: 'p', text: "**Alert state machine**: `ACTIVE -> FIRED` (condition met), `ACTIVE -> CANCELED` (user deleted), `ACTIVE -> EXPIRED` (time ran out). `FIRED`, `CANCELED` and `EXPIRED` are terminal for a one-shot rule. Transitions are conditional updates such as `UPDATE alerts SET state='FIRED', fired_at=?, fired_price=? WHERE alert_id=? AND state='ACTIVE'`; the number of rows changed tells the caller whether it won." }
      ]
    },
    {
      id: 'high-level-design',
      title: 'High-level design',
      blocks: [
        { t: 'diagram', caption: 'Ticks flow through a partitioned stream into evaluators that hold the rule index; fired rules go to the notification system.', dir: 'LR',
          nodes: [
            { id: 'feed', label: 'Market data feed', kind: 'external' },
            { id: 'fh', label: 'Feed handler', kind: 'service', sub: 'normalise, dedupe' },
            { id: 'ticks', label: 'Tick stream', kind: 'stream', sub: 'partition by symbol' },
            { id: 'ev', label: 'Evaluators', kind: 'worker', sub: 'in-memory rule index' },
            { id: 'bars', label: 'Time-series store', kind: 'db', sub: 'bars, archive' },
            { id: 'rdb', label: 'Rules DB', kind: 'db', sub: 'source of truth' },
            { id: 'chg', label: 'Rule change stream', kind: 'stream', sub: 'by symbol' },
            { id: 'api', label: 'Alert API', kind: 'service' },
            { id: 'ob', label: 'Fire events', kind: 'queue', sub: 'outbox to queue' },
            { id: 'ns', label: 'Notification system', kind: 'service', sub: 'push, email, SMS' },
            { id: 'mv', label: 'Movers index', kind: 'cache', sub: 'sorted set' }
          ],
          edges: [
            { from: 'feed', to: 'fh' },
            { from: 'fh', to: 'ticks', label: 'publish' },
            { from: 'ticks', to: 'ev', label: 'consume' },
            { from: 'ev', to: 'bars', label: 'bars', dashed: true },
            { from: 'ev', to: 'mv', label: 'pct change', dashed: true },
            { from: 'api', to: 'rdb', label: 'write rules' },
            { from: 'rdb', to: 'chg', label: 'CDC' },
            { from: 'chg', to: 'ev', label: 'rule changes' },
            { from: 'ev', to: 'rdb', label: 'ACTIVE to FIRED (CAS)' },
            { from: 'rdb', to: 'ob', label: 'outbox' },
            { from: 'ob', to: 'ns' }
          ] },
        { t: 'sequence', caption: 'From a tick to one notification.', actors: [
          { id: 'f', label: 'Feed handler' }, { id: 't', label: 'Tick stream' }, { id: 'e', label: 'Evaluator' }, { id: 'd', label: 'Rules DB' }, { id: 'o', label: 'Fire queue' }, { id: 'n', label: 'Notification system' }, { id: 'u', label: 'User device' }
        ], steps: [
          { from: 'f', to: 't', text: 'publish tick (ACME, 150.02, t) keyed by symbol' },
          { from: 't', to: 'e', text: 'deliver to the evaluator that owns ACME' },
          { from: 'e', to: 'e', text: 'conflate: update last, min, max for the 100 ms interval', note: 'min and max catch an instant touch of the target' },
          { from: 'e', to: 'e', text: 'pop every rule in the above-heap with target <= max (and below-heap with target >= min)', note: 'cost is proportional to rules that fire' },
          { from: 'e', to: 'd', text: 'batch: UPDATE state=FIRED WHERE alert_id IN (...) AND state=ACTIVE, insert outbox rows', note: 'one transaction; only rows actually changed produce a fire event' },
          { from: 'd', to: 'o', text: 'outbox relay publishes fire events (alert_id is the idempotency key)' },
          { from: 'o', to: 'n', text: 'consume at a bounded rate; retry with backoff on failure' },
          { from: 'n', to: 'u', text: 'push or email', dashed: true, note: 'dedupe on alert_id before sending' },
          { from: 'e', to: 't', text: 'commit offset after the batch is stored', dashed: true }
        ] },
        { t: 'steps', title: 'Walkthrough', items: [
          { title: 'Feed handler', text: 'Receives the raw feed, normalises symbols and formats, drops duplicates and out-of-order junk, and publishes each tick to a stream partitioned by symbol. All ticks for one symbol therefore reach one evaluator in order.' },
          { title: 'Evaluators own symbols', text: 'Each evaluator owns a set of symbols (a set of partitions). It holds in memory every active rule for those symbols and the symbol\'s state: last price, previous close, window bars.' },
          { title: 'Conflate and test', text: 'Within each small interval the evaluator keeps only last, min and max. At the end of the interval it tests the rule structures against the extremes, not against every tick.' },
          { title: 'Fire once', text: 'A match triggers a conditional database update. Only if the update changed the row does the rule produce a notification event. The event goes through an outbox to the delivery system.' },
          { title: 'Rule changes', text: 'When a user creates or deletes a rule, the change flows to the owning evaluator through the change stream, which updates the in-memory structure. The same stream is replayed at startup.' }
        ] },
        { t: 'p', text: "The tick stream is a log: it can be replayed after an evaluator crash ([[kafka-deep-dive]], [[pub-sub]]). Ordering is per symbol, which is all that is needed because a rule concerns one symbol. [[stream-processing]] covers the general model of keyed state plus a log." }
      ]
    },
    {
      id: 'deep-dive-1',
      title: 'Deep dive 1: evaluating many rules per tick',
      blocks: [
        { t: 'h', text: 'Index by symbol, then by threshold' },
        { t: 'p', text: "A tick names a symbol, so the first level of the index is a map from symbol to that symbol's rules: this removes all but one symbol's rules from consideration at no cost (more than 99.99 percent of rules for an ordinary symbol, about 99.6 percent for one of the hottest, by the estimate). Within a symbol there can still be hundreds of thousands of rules (the hot symbols), so the second level must avoid scanning too." },
        { t: 'p', text: "For an above-rule the condition is `price >= target`. Keep the above-rules of a symbol ordered by target ascending. When the price becomes p, every rule whose target is at most p fires, and those rules are exactly a prefix of the ordering. Rules with larger targets are untouched. So per tick you look at the smallest target: if it is above p, stop after one comparison; otherwise remove it and look at the next. Symmetrically, below-rules are kept ordered by target descending and fire when `price <= target`." },
        { t: 'compare', title: 'Structures for the per-symbol threshold index', items: [
          { name: 'Scan a list', pros: ['Trivial'], cons: ['O(n) per tick: with 400,000 rules on a hot symbol and thousands of ticks a second this is impossible'], useWhen: 'Never at this scale.' },
          { name: 'Min-heap for above, max-heap for below', pros: ['Peek at the next rule to fire is O(1); popping k fired rules costs O(k log n)', 'Simple, compact, cache friendly (array based)', 'One-shot rules are removed when they fire, which suits heaps'], cons: ['Deleting an arbitrary rule (user cancels) is O(n) unless indexed; handle with lazy deletion (mark cancelled, skip on pop) or a handle index', 'No range queries or iteration in order without popping'], useWhen: 'Default for one-shot rules with infrequent cancellation.' },
          { name: 'Balanced tree or skip list (ordered map by target)', pros: ['Insert, delete and range scan are all O(log n), so cancels and edits are cheap', 'Can answer questions like how many rules sit between two prices (useful for the herd and for diagnostics)'], cons: ['More memory per entry (pointers) and slower constants than an array heap'], useWhen: 'Frequent edits, or you need ordered iteration. A Redis sorted set is this structure, queried with a score range, if you keep the index in a shared store rather than in process memory.' },
          { name: 'Price buckets (hash from rounded target to a list)', pros: ['O(1) lookup of rules at a given price level; natural for round numbers'], cons: ['Needs a bucket for every tick-size level between the old and new price on a jump; awkward for arbitrary percentages'], useWhen: 'A supplement for exact-level rules on coarse grids, not the general case.' }
        ] },
        { t: 'callout', kind: 'tip', title: 'Say the key idea in one sentence', text: 'Compute one number per symbol per interval, the current price or the current percent move, and compare it against sorted thresholds; the matches are a prefix of the sorted order, so the cost is proportional to the number of alerts that fire.' },
        { t: 'h', text: 'Conflation and not missing a touch' },
        { t: 'p', text: "At a million ticks a second the evaluator does not need to test every tick. Per symbol and per short interval (say 100 milliseconds) keep the **last price, the minimum and the maximum**. At the interval's end test above-rules against the maximum and below-rules against the minimum. A price that spiked through 150.00 for a single tick and fell back is still caught, because the maximum saw it. This reduces evaluations from up to 1,000,000 per second to at most 80,000 (8,000 symbols times 10 intervals) with no loss of correctness. The cost is up to one interval of added latency, which fits a two-second budget." },
        { t: 'p', text: "Policy question to settle with the product: does the user get an alert for a one-tick wick that the feed later corrects or cancels (a bad print)? Many systems filter obvious bad ticks in the feed handler (for example prices far outside the recent range, or ticks flagged as cancelled or out of sequence) before the evaluator sees them. State this as a design choice rather than pretending the feed is clean." },
        { t: 'h', text: 'Percentage from the previous close' },
        { t: 'p', text: "\"Up 5 percent from yesterday's close\" looks dynamic but the reference is a constant for the whole day. At the start of the session (or when the previous close is known) convert it to an absolute rule: `target = prev_close * (1 + pct/100)`, and place it in the same above or below structure. No extra machinery is needed, and the percent rule costs the same as a price rule. The conversion needs care: a split or dividend adjustment changes the previous close, so a corporate-action event recomputes the affected targets. In the database the rule stays stored as a percentage; the absolute target is derived state in the evaluator." },
        { t: 'h', text: 'Percentage within a rolling window' },
        { t: 'p', text: "\"Rises 3 percent within an hour\" has a moving reference, so the thresholds cannot be fixed numbers. Instead maintain one statistic per symbol and window, and compare it to sorted **percentage** thresholds. Two common definitions:" },
        { t: 'list', items: [
          "**Move versus the price one window ago**: keep a ring buffer of per-second bars (close prices) covering the window. The reference is the bar at `now - W`; the statistic is `p / ref - 1`. Advancing time just moves the pointer, so each second costs O(1).",
          "**Move from the window's low (or high)**: keep the minimum of the window with a **monotonic deque**: a queue of (time, price) candidates in which prices increase from front to back. On a new price, pop from the back every entry that is greater than or equal to it, push the new one, and pop from the front entries older than the window. The front is the minimum in the last W seconds. Each element enters and leaves once, so cost is amortised O(1) per update. The statistic is `p / window_min - 1`; a mirrored deque tracks the maximum for falls."
        ] },
        { t: 'p', text: "Then percent rules are sorted by threshold (3 percent, 5 percent, 10 percent) for each window length, in the same heap structure as before: if the statistic is 4.2 percent, every rise-rule at or below 4.2 percent fires. Window state is small: 1-second bars for an hour is about 461 MB across all 8,000 symbols (see the estimate), and longer windows use coarser bars. A restarted evaluator rebuilds its bars from the time-series store or by replaying the tick stream for the window length." },
        { t: 'callout', kind: 'warn', title: 'Pitfall: re-arming', text: 'A rule that fires and is then re-armed while the statistic is still above threshold fires again immediately. For a recurring variant require the statistic to drop below the threshold (hysteresis) before the rule can fire again.' }
      ]
    },
    {
      id: 'deep-dive-2',
      title: 'Deep dive 2: notify once, and the thundering herd',
      blocks: [
        { t: 'h', text: 'What exactly-once can mean here' },
        { t: 'p', text: "No network system can guarantee that a message is delivered exactly once to a human: the push provider may accept the message and the acknowledgement may be lost, so a retry sends it twice. What can be built is **effectively once**: at-least-once delivery plus idempotent processing, so duplicates are detected and dropped before they reach the user wherever the system controls it ([[delivery-semantics]], [[idempotency-exactly-once]]). We use three layers." },
        { t: 'steps', items: [
          { title: 'Layer 1: a single writer decides', text: 'The evaluator that owns the symbol is the only component evaluating its rules. When a rule matches, the transition ACTIVE to FIRED is a conditional database update. If two evaluators ever overlap (a rebalance, a zombie after a pause), only the one whose update changes the row emits the event; the other sees zero rows changed and drops the match.' },
          { title: 'Layer 2: the event is written with the transition', text: 'The fire event is inserted into an outbox table in the same transaction as the state change, then relayed to the queue ([[outbox-pattern]]). There is no window in which the rule is FIRED but the event is lost, or the event sent but the rule still ACTIVE.' },
          { title: 'Layer 3: delivery is idempotent on the alert id', text: 'The alert id is the natural idempotency key for a one-shot rule. The notification system records it and skips repeats, and retries use backoff with jitter ([[retries-backoff-jitter]]). Its design is in [[cs-notification-system]].' }
        ] },
        { t: 'p', text: "Failure walk-through. Evaluator crashes after the database update but before committing its stream offset: on restart it replays the tick, matches the rule again, and the conditional update changes zero rows (already FIRED), so nothing is sent twice. Crashes before the update: the replay fires it normally. Relay crashes after publishing but before marking the outbox row sent: the event is published twice and the notification system's dedupe on alert id absorbs it. The user gets one notification, possibly delayed." },
        { t: 'callout', kind: 'tip', title: 'At-most-once is a choice, not a default', text: 'If a late alert is useless (price alert two hours after the crossing), you might choose at-most-once with a short expiry on the event: send once, never retry past a deadline. State the choice. For most alerts, a delayed message beats a missing one, so use at-least-once plus dedupe, and drop events older than a staleness bound with a clear status.' },
        { t: 'h', text: 'The herd: a popular stock crosses a round number' },
        { t: 'p', text: "Users cluster on round numbers: 100, 150, 200. When a hot symbol crosses 150.00, our estimate has 200,000 rules for that symbol firing in a single evaluation. Everything downstream sees a step function of load: 200,000 database updates, 200,000 events, 200,000 push requests at one instant, and a notification system that sized for 85 per second on average." },
        { t: 'list', items: [
          "**Batching in the evaluator**: pop all fired rules for the interval as one batch and write them with a handful of multi-row transactions, not one per rule. Chunks of a few thousand keep transactions short.",
          "**Absorb in the queue**: the fire stream is a buffer. Consumers drain it at the rate the delivery side can sustain (the estimate assumes 20,000 per second, so 10 seconds for 200,000). The queue length is the herd, and queue age is the metric to watch ([[dead-letter-backpressure]]).",
          "**Priorities and fairness**: keep a separate lane for rules with short expiry or paid tiers; do not let a 200,000-message burst delay unrelated alerts on other symbols. Partition the fire queue by user id, not by symbol, so one symbol's herd spreads over all consumers instead of landing on one.",
          "**Spread, deliberately**: add small random delay (jitter) within the allowed latency budget (for example up to a second or two) so downstream provider rate limits are met without drops. A uniform jitter over two seconds turns 200,000 simultaneous requests into about 100,000 per second.",
          "**Coalesce per user**: a user with several alerts firing together (for instance three rules on the same stock) gets one message listing them, which cuts volume and annoyance.",
          "**Protect the database**: the herd's 200,000 state updates are bounded by batching, and if needed by a token bucket on the writer ([[rate-limiting-algorithms]]). The evaluator keeps state in memory so it can continue to evaluate while writes drain.",
          "**Provider limits**: push and email providers throttle. Respect them, retry with backoff, and degrade to the cheapest channel under pressure ([[timeouts-load-shedding]])."
        ] }
      ]
    },
    {
      id: 'deep-dive-3',
      title: 'Deep dive 3: tick transport, push versus pull, and top movers',
      blocks: [
        { t: 'h', text: 'Push or pull?' },
        { t: 'compare', title: 'How rules meet prices', items: [
          { name: 'Pull: poll rules or prices on a timer', pros: ['Simple to build; stateless workers', 'Natural for slow signals such as daily percent change'], cons: ['Each poll round touches all rules or all symbols; latency equals the polling period', 'A touch between two polls is invisible, so crossings can be missed'], useWhen: 'Low-volume systems, or a periodic sweep as a safety net.' },
          { name: 'Push: ticks drive evaluation', pros: ['Work is proportional to ticks and firings, latency is the processing delay', 'Crossings are seen as they happen (with min and max, even instantaneous ones)', 'Fits an event stream and keyed state'], cons: ['Needs a stateful evaluator, a stream, and recovery from replay', 'More moving parts to operate'], useWhen: 'This problem: high tick rate, many rules, short latency. Keep a slow periodic reconciliation sweep as defence in depth (it also catches a rule whose in-memory index was lost).' },
          { name: 'Client-side evaluation', pros: ['Zero server cost for rules the app can see while open'], cons: ['Does not work when the app is closed, which is the whole point of alerts'], useWhen: 'Only for live on-screen indicators.' }
        ] },
        { t: 'h', text: 'Stream or pub-sub for ticks, and Kafka versus RabbitMQ' },
        { t: 'p', text: "A plain publish-subscribe channel with no storage, such as Redis Pub/Sub, has at-most-once delivery: if the subscriber is slow or disconnected the message is gone. That is wrong for the tick path, where a lost tick can be a missed crossing and where recovery needs replay. We want a **log**: durable, ordered per key, replayable from an offset, with several independent readers (evaluator, bar writer, movers calculator, archiver)." },
        { t: 'compare', title: 'Kafka versus RabbitMQ for this system', items: [
          { name: 'Kafka (partitioned log)', pros: ['Topics are split into ordered partitions, each read by one consumer in a group; keying by symbol gives per-symbol order and parallelism', 'Messages are retained, so a restarted evaluator replays from its committed offset and a new consumer group can read the same ticks independently', 'Consumer state is one offset per partition, which keeps broker work small at high throughput', 'Idempotent producer option removes duplicate writes on producer retry'], cons: ['Ordering is per partition only; partition count is a capacity planning decision', 'A consumer processes in order, so one slow record delays the partition behind it', 'Operational weight: brokers, partitions, rebalancing'], useWhen: 'The tick stream and the rule-change stream. See [[kafka-deep-dive]].' },
          { name: 'RabbitMQ (broker with queues, acknowledgements)', pros: ['Per-message acknowledgement, negative acknowledgement, requeue, flexible routing, per-queue prefetch limits to control in-flight work', 'A good fit for task-style work where each message is handled by one of many competing workers', 'Streams in recent versions provide non-destructive, replayable reads'], cons: ['Classic queues delete messages once acknowledged, so replay after a crash is not available there', 'Per-message acknowledgement and routing add overhead at a million messages per second; ordering across competing consumers is not preserved'], useWhen: 'The fire-event and notification lane, where each message is a unit of work with retries and dead-lettering. See [[message-queues]].' }
        ] },
        { t: 'p', text: "A sensible split: a log for ticks and rule changes (replay and ordered state are needed), and a work queue for deliveries (acknowledge, retry, dead-letter per message). Many teams use one system for both and that also works; the point is to name the requirement that decides each, not to claim one broker is better. Do not quote throughput numbers from memory: they depend on message size, replication and hardware, so measure." },
        { t: 'h', text: 'Partitioning and ownership' },
        { t: 'p', text: "Partition the tick stream by symbol. With 64 partitions and a peak of 1,000,000 ticks a second, an average partition sees about 15,600 ticks a second, or about 1.6 MB per second at 100 bytes per tick. Hot symbols make some partitions heavier than others; assign symbols to partitions with a table that can be rebalanced rather than a pure hash, and consider giving the very hottest symbols their own partition ([[sharding-partitioning]], [[resharding-hotspots]]). One consumer per partition means each evaluator owns its symbols exclusively, which is what makes layer 1 of the once-only argument work. The rule-change stream uses the same partitioning, so rule updates and ticks for one symbol reach the same evaluator." },
        { t: 'h', text: 'Top-K movers over sliding windows' },
        { t: 'p', text: "Movers are a ranking by percentage change over a window: another job for a sorted index ([[cs-leaderboard]]). Each symbol has a statistic from the same window state used for alerts: `pct = last / reference - 1` where the reference is the bar at the start of the window. Once per second (not per tick) the evaluator writes each changed symbol's pct to a sorted set for that window (at most 8,000 writes per second in the estimate). The top gainers are the highest scores, the top losers the lowest, and a request reads K entries from either end of the set, which costs O(log N + K) for N = 8,000." },
        { t: 'list', items: [
          "**Sliding window**: because the reference is the bar at `now - W`, sliding costs nothing extra; the window advances as time bars rotate. Updating every symbol each second also refreshes symbols whose price did not move but whose reference changed.",
          "**Several windows** (5 minutes, 1 hour, 1 day) are separate sorted sets over the same state.",
          "**Filters** that matter in practice: minimum volume or price, to avoid thinly traded symbols dominating the list. Apply before writing to the index.",
          "**Large universes**: with millions of instruments, keep a bounded structure instead: per shard maintain a local top-K, and merge the shard results, because every global top-K member is in its shard's top K. A heap of size K per shard with lazy replacement is enough.",
          "**Alternative**: a windowed aggregation in a stream processor produces the same result with managed state ([[stream-processing]]), at the price of another system to run."
        ] }
      ]
    },
    {
      id: 'scaling-bottlenecks',
      title: 'Scaling bottlenecks and failure handling',
      blocks: [
        { t: 'table', head: ['At 10x or 100x, or on failure', 'What breaks', 'Response'], rows: [
          ['10x rules (1 billion)', 'Evaluator memory: about 300 GB with overhead', 'More evaluator nodes by symbol; compact rule encoding; move rarely-near-target rules to a cold structure checked less often (rules far from the price cannot fire soon).'],
          ['10x ticks (10 million per second)', 'Feed handler and stream partitions', 'More partitions and handlers; conflate earlier, in the feed handler, per symbol before publishing; drop non-price fields.'],
          ['Hot symbol', 'One evaluator owns 400,000 rules and the busiest tick stream', 'Dedicated partition and node; split the symbol\'s rules by hash across two evaluators that each see the same ticks (replicate ticks for that symbol, partition rules), keeping the single-writer property per rule.'],
          ['Herd on round numbers', '200,000 simultaneous fires', 'Batched writes, queue buffering, jitter, coalescing, rate-limited delivery (deep dive 2).'],
          ['Evaluator crash or rebalance', 'In-memory index lost, ticks missed', 'Reload rules snapshot, replay change stream and ticks from committed offsets, rebuild window bars from the time-series store. On catch-up use bar high and low so a crossing during downtime is still found. Duplicate fires are absorbed by the conditional update.'],
          ['Feed outage or stale data', 'No ticks arrive', 'Detect by per-symbol staleness; do not fire from stale prices; expose feed health; fail over to a secondary feed.'],
          ['Bad ticks', 'A faulty price triggers thousands of alerts', 'Sanity filters in the feed handler (reject prices far outside the recent range unless confirmed by a second tick or a second source), and a circuit breaker that pauses firing if the number of fires in a second exceeds a bound ([[circuit-breaker-bulkhead]]).'],
          ['Rules database', 'Large batch updates from a herd; lag in the change stream', 'Shard by user; batch; the evaluator treats the database as asynchronous to evaluation; monitor change-stream lag, because a rule created but not yet visible to the evaluator can miss a crossing.'],
          ['Time and the clock', 'Windows depend on time; skew between feed and evaluators', 'Use the tick\'s exchange timestamp for windows, not the processing clock ([[time-and-clocks]]).']
        ] },
        { t: 'p', text: "Operational signals: end-to-end alert latency (tick time to notification sent), stream consumer lag per partition, number of rules per evaluator, fires per second, and the conditional-update loss rate (a nonzero rate means overlapping owners, worth investigating). Add a periodic **reconciliation sweep**: every few minutes, check ACTIVE rules against current prices from a different path and fire any that should have fired. It is cheap insurance against index bugs ([[observability]])." }
      ]
    },
    {
      id: 'tradeoffs-alternatives',
      title: 'Trade-offs and alternatives',
      blocks: [
        { t: 'list', items: [
          "**Database-only evaluation** (a query such as `WHERE symbol=? AND target<=?` per tick) is easy to explain and keeps no in-memory state, but a million queries a second against a rules table is a heavy load, and every herd becomes a heavy range update. A hybrid is possible: rules in a database with an index on (symbol, target), evaluated every second per symbol after conflation, which needs 8,000 range queries a second at most. It works at modest scale and is a valid first version; the in-memory design removes the database from the hot path.",
          "**Rules in a shared in-memory store** (a sorted set per symbol and direction, queried with a score range) gives the same algorithm without writing your own index and lets evaluators be stateless. The costs are network round trips per symbol per interval and the store becoming a shared hot spot for the biggest symbols.",
          "**Stream processor with managed state** (keyed windows and timers) replaces the hand-written evaluator, with state backup and rescaling provided. It is attractive for the window logic. You trade control over the in-memory structures and the herd path for less code to own.",
          "**Per-rule timers or per-rule subscriptions** (each rule subscribes to its symbol) multiplies fan-out by the number of rules and wastes work; shared per-symbol evaluation is the point.",
          "**Alert on every tick, no conflation** has the lowest latency and the highest cost. Conflation with min and max keeps correctness and costs one interval of latency.",
          "**Exactly-once through distributed transactions** across the stream, the database and the provider is not available (the provider is outside your transaction). Effectively-once through idempotency is the achievable design.",
          "**Recurring alerts** add re-arm state and hysteresis, and change the idempotency key to alert id plus fire sequence number."
        ] }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'h', text: 'Why a heap instead of a sorted list or a scan?' },
        { t: 'p', text: "The access pattern is: look at the next rule to fire, and remove rules from that end. A heap gives the next rule in O(1) and removes it in O(log n), so a tick that fires nothing costs one comparison. A scan costs O(n) every time. A sorted array has the same prefix property but inserts cost O(n); a heap, tree or skip list keeps inserts at O(log n)." },
        { t: 'h', text: 'How do you handle a user deleting an alert that is in a heap?' },
        { t: 'p', text: "Mark it cancelled in a side map and skip it when it reaches the top (lazy deletion), compacting the heap occasionally. If cancels are common, use an ordered tree keyed by (target, alert_id), which supports delete in O(log n). Either way the database state check at fire time is the final guard: the conditional update fails if the rule is no longer ACTIVE." },
        { t: 'h', text: 'Will the user get the alert twice if the evaluator restarts?' },
        { t: 'p', text: "No. A replayed tick matches the rule again, but the conditional update from ACTIVE to FIRED changes no rows the second time, so no event is created. If the event itself is published twice, the delivery side dedupes on the alert id." },
        { t: 'h', text: 'The price touched 150 for one tick and went back. Do you alert?' },
        { t: 'p', text: "By requirement, yes: we track min and max per interval so an instantaneous touch is not lost. If the product prefers confirmed crossings, add a rule such as the price must hold for N seconds or two consecutive intervals. Filter obviously bad ticks first." },
        { t: 'h', text: 'How do you rebuild the rolling window after a restart?' },
        { t: 'p', text: "Read the last W of bars for the symbol from the time-series store, or replay the tick stream for the window length from an earlier offset. Until the window is full, either do not evaluate window rules for that symbol, or mark them as warming. Bars are small, so rebuilding is fast." },
        { t: 'h', text: 'A new rule is created while the price is already past the target.' },
        { t: 'p', text: "Evaluate it against the last price at creation. Either return an immediate response saying the condition is already true, or fire right away. Without this the rule would wait for the next crossing, which can surprise the user. Also make sure the rule reaches the evaluator before its next interval, so a crossing right after creation is not lost: the change stream's lag matters." },
        { t: 'h', text: 'How would you scale to many exchanges and time zones?' },
        { t: 'p', text: "Treat each market's feed as its own stream and set of evaluators, with per-market calendars controlling when windows and previous-close references roll. Rules carry their symbol's market. The only global component is the user-facing API and the delivery system." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'compare', title: 'Adequate vs strong', items: [
          { name: 'Adequate answer', pros: ['Rules in a database, a stream of ticks, a consumer that checks rules and sends a notification', 'Mentions a queue and retries'], cons: ['Evaluation is a query or scan per tick with no complexity argument', 'No discussion of duplicate alerts or of the herd', 'Treats percent-from-window as the same as price rules'], useWhen: 'A first pass, not a hire.' },
          { name: 'Strong answer', pros: ['Computes the scan cost (1e14 comparisons a second) to motivate indexing', 'Index by symbol then sorted thresholds with heaps or trees; fires cost O(k log n)', 'Conflation with min and max to bound work without missing a touch', 'Previous-close percent converted to absolute targets; rolling window via bars or a monotonic deque with sorted percent thresholds', 'Single owner per symbol through partitioning, conditional ACTIVE to FIRED update, outbox, and idempotency key on the notification, with the failure walk-through', 'The herd handled by batching, queue buffering, jitter, per-user coalescing and partitioning the delivery queue by user', 'Log for ticks, work queue for deliveries, with the deciding requirements named', 'Top-K via a sorted index fed from the same window state, with shard-merge for large universes'], cons: [], useWhen: 'This is the target.' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'Signals interviewers look for', text: 'You turn an O(rules) problem into an O(fires) problem and say why, you are honest that exactly-once to a human is not possible and describe effectively-once with the specific mechanisms, and you anticipate the round-number herd without being asked.' }
      ]
    }
  ],
  takeaways: [
    'Scanning every rule per tick is impossible at this scale; index rules by symbol, then keep thresholds sorted so a tick costs time proportional to the alerts that fire.',
    'Use a min-heap for above-rules and a max-heap for below-rules (or an ordered tree if cancels are frequent); the fired rules are a prefix of the order.',
    'Conflate ticks per interval but keep min and max, so work drops by an order of magnitude and an instant touch of a target is still caught.',
    'Percent-from-previous-close becomes an absolute target for the day; a rolling-window percent needs window state (time bars or a monotonic deque) compared against sorted percent thresholds.',
    'Effectively-once notification is single-owner evaluation, a conditional ACTIVE to FIRED update, an outbox event, and an idempotency key (the alert id) at delivery.',
    'A popular round number creates a herd: batch writes, buffer in a queue, add jitter, coalesce per user, and partition the delivery queue by user, not symbol.',
    'Use a replayable log, partitioned by symbol, for ticks and rule changes; use a work queue with per-message acknowledgement for deliveries.',
    'Top movers are a sorted-set ranking of percent change over a window, updated about once a second per symbol from the same window state.'
  ],
  interviewQuestions: [
    { q: 'Design a stock price alert system with a very high tick rate.', level: 'SDE-2', hint: 'Do the scan cost first, then the index.', answer: ['Estimate ticks and rules; show scan is 1e14 comparisons a second', 'Partition ticks by symbol; evaluators hold per-symbol sorted thresholds in memory', 'Conflate with min and max; fire the prefix of matching rules', 'Conditional state change plus outbox; idempotent delivery via the notification system', 'Herd, failure and recovery, storage of rules and bars'] },
    { q: 'How do you evaluate millions of rules per tick efficiently?', level: 'SDE-2', hint: 'Fired rules are a prefix of a sorted order.', answer: ['Map by symbol, then heap or ordered structure by target', 'Pop while the next target is satisfied; one comparison when nothing fires', 'Lazy deletion or tree for cancels', 'Conflate to bound evaluations'] },
    { q: 'How do you implement a rule such as up 3 percent within an hour?', level: 'SDE-2', hint: 'Make the moving reference a statistic, then compare to sorted thresholds.', answer: ['Per symbol ring buffer of 1-second bars, or monotonic deque for window min and max', 'Statistic = price over reference minus 1', 'Rules for the window sorted by percent threshold; fire the prefix', 'Rebuild bars from the time-series store after restart'] },
    { q: 'How do you guarantee an alert is sent once?', level: 'SDE-2', hint: 'Say what exactly-once can and cannot mean.', answer: ['At-least-once plus idempotency', 'Single owner per symbol by partitioning', 'ACTIVE to FIRED conditional update; outbox in the same transaction', 'Alert id as the dedupe key at delivery; retries with backoff', 'Walk through crash points'] },
    { q: 'What happens when a very popular stock crosses a round number?', level: 'SDE-2', hint: 'Load arrives as a step, not a curve.', answer: ['Batch the state updates', 'Queue as a buffer and drain at provider rate', 'Jitter within the latency budget; coalesce per user', 'Partition the delivery queue by user; priorities for time-sensitive alerts'] },
    { q: 'Kafka or RabbitMQ for this system?', level: 'SDE-2', hint: 'Name the requirement that decides.', answer: ['Ticks need per-symbol order, replay and several readers: a log', 'Deliveries need per-message ack, retry and dead-letter: a work queue', 'Either can serve both with trade-offs; avoid unverified throughput claims'] }
  ],
  quiz: [
    {
      q: 'An evaluator checks a tick against every rule for its symbol. A hot symbol has 400,000 rules and 5,000 ticks a second. What is the best change?',
      options: ['Keep above-rules in a min-heap and below-rules in a max-heap, test only the top, and conflate ticks to the interval extremes', 'Add more consumer threads that scan in parallel', 'Cache the result of each scan in Redis', 'Reduce the number of users allowed to create alerts'],
      answer: 0,
      explain: 'The scan is O(n) per tick (2e9 comparisons a second here). With sorted thresholds the fired rules are a prefix, so a tick that fires nothing costs one comparison. More threads only divide a hopeless total; caching a scan result does not help because the price changes.'
    },
    {
      q: 'To save work you evaluate only the last price in each 100 ms interval. A stock spikes through a user\'s target 150.00 for one tick and returns inside the interval. What happens?',
      options: ['The alert is correctly skipped because the last price is below the target', 'The alert fires, because each tick is always evaluated', 'The crossing is missed; track the interval maximum (and minimum) and test against those', 'The evaluator crashes'],
      answer: 2,
      explain: 'Last-price-only conflation loses touches. Keeping min and max per interval preserves them at the same cost. Whether to alert on a one-tick wick is a product policy, but the system must at least see it.'
    },
    {
      q: 'After firing a rule, the evaluator crashes before committing its stream offset. On restart it re-reads the same tick. What prevents a duplicate notification?',
      options: ['Nothing; duplicates are expected and users accept them', 'The conditional update from ACTIVE to FIRED changes zero rows the second time, so no event is produced', 'Kafka guarantees exactly-once to the user', 'The push provider always rejects repeats'],
      answer: 1,
      explain: 'The state transition is the guard: only the update that changes the row produces an event. The stream and the provider do not give an end-to-end once guarantee, and the provider may accept a retry.'
    },
    {
      q: 'Which design is the best fit for the rolling-window rule: up 3 percent from the lowest price in the last hour?',
      options: ['Store every tick for an hour and scan it on each update', 'Convert to a fixed absolute target at the start of the day', 'A monotonic deque of window minimum candidates per symbol, with percent thresholds kept sorted and compared against p over min minus 1', 'Poll the database once a minute for the hourly low'],
      answer: 2,
      explain: 'The reference moves, so a fixed target does not exist. The deque gives the window minimum in amortised O(1) per update, and a sorted set of percent thresholds fires a prefix. Scanning stored ticks is O(window) per update and polling adds up to a minute of delay.'
    },
    {
      q: 'Two hundred thousand rules fire at one round number and the delivery queue is partitioned by symbol, with one consumer per partition. What goes wrong?',
      options: ['Nothing, partitioning by symbol keeps order', 'The queue rejects messages above 100,000', 'The idempotency key collides', 'All 200,000 land on one partition and one consumer, so delivery crawls while other consumers idle; partition by user id instead'],
      answer: 3,
      explain: 'Per-symbol ordering is not needed for notifications, which are independent. Keying by user spreads the herd across all consumers. The evaluator keeps symbol partitioning because it needs ordered ticks.'
    },
    {
      q: 'The team picks a Redis Pub/Sub channel to carry ticks to evaluators. An evaluator restarts for 20 seconds. What is lost?',
      options: ['Nothing, Pub/Sub replays from the last position', 'Only ticks older than an hour', 'All ticks published while it was down, since Pub/Sub delivers at most once with no storage; a crossing in that gap can be missed', 'The rules, because they are stored in the channel'],
      answer: 2,
      explain: 'Pub/Sub is fire-and-forget: a disconnected subscriber misses messages. A durable log with offsets lets the evaluator resume and replay. Rules are in the database, not the channel.'
    }
  ],
  flashcards: [
    { front: 'Why not scan all rules per tick?', back: '1e6 ticks per second times 1e8 rules is 1e14 comparisons per second. Index by symbol, then sorted thresholds, so cost follows the number of fires.' },
    { front: 'Heap choice for threshold rules', back: 'Min-heap by target for above-rules, max-heap for below-rules; peek is O(1), popping k fired rules is O(k log n).' },
    { front: 'Conflation with min and max', back: 'Keep last, min and max per symbol per short interval; test above-rules against max and below-rules against min so an instant touch is not lost.' },
    { front: 'Percent from previous close', back: 'Convert to an absolute target for the day: prev_close times (1 + pct/100); recompute after a split.' },
    { front: 'Rolling window percent', back: 'Per-symbol time bars or a monotonic deque give the reference; compare p over reference minus 1 with sorted percent thresholds.' },
    { front: 'Monotonic deque', back: 'Queue of candidates with increasing prices; pop the back while greater or equal, pop the front when too old; the front is the window minimum in amortised O(1).' },
    { front: 'Effectively-once notification', back: 'Single owner per symbol, conditional ACTIVE to FIRED update, outbox event, alert id as idempotency key at delivery.' },
    { front: 'Why can exactly-once to a human not be guaranteed?', back: 'The provider may accept a message and the acknowledgement may be lost, so a retry can send twice; dedupe reduces but cannot remove this.' },
    { front: 'Thundering herd on round numbers', back: 'Batch writes, buffer in the queue, jitter within the latency budget, coalesce per user, partition delivery by user id.' },
    { front: 'Kafka vs RabbitMQ here', back: 'Log with per-symbol order and replay for ticks; per-message ack, retry and dead-letter queue for deliveries.' },
    { front: 'Redis Pub/Sub guarantee', back: 'At-most-once with no storage: a slow or disconnected subscriber misses messages.' },
    { front: 'Top-K movers', back: 'Sorted set of percent change per window, refreshed about once a second per symbol; read K from either end; merge shard top-Ks for huge universes.' }
  ],
  resources: [
    { title: 'Apache Kafka: Design', url: 'https://kafka.apache.org/41/design/design/', type: 'docs', author: 'Apache Kafka', why: 'Partitions, consumer groups, offsets, delivery semantics and the idempotent producer.', free: true },
    { title: 'Redis Pub/Sub', url: 'https://redis.io/docs/latest/develop/pubsub/', type: 'docs', author: 'Redis', why: 'States the at-most-once delivery model and points to Streams for stronger guarantees.', free: true },
    { title: 'Redis sorted sets', url: 'https://redis.io/docs/latest/develop/data-types/sorted-sets/', type: 'docs', author: 'Redis', why: 'The ordered structure behind score-range queries and top-K rankings.', free: true },
    { title: 'RabbitMQ: Consumer Acknowledgements and Publisher Confirms', url: 'https://www.rabbitmq.com/docs/confirms', type: 'docs', author: 'RabbitMQ', why: 'Manual acknowledgement, requeue and redelivery loops for work queues.', free: true },
    { title: 'RabbitMQ Streams', url: 'https://www.rabbitmq.com/docs/streams', type: 'docs', author: 'RabbitMQ', why: 'Non-destructive, replayable reads, the log-like option inside RabbitMQ.', free: true },
    { title: 'Stripe API: Idempotent requests', url: 'https://docs.stripe.com/api/idempotent_requests', type: 'docs', author: 'Stripe', why: 'A concrete idempotency-key contract and its expiry, to model the alert API on.', free: true }
  ],
  viz: ['estimation-calculator'],
  checked: '2026-12-15',
  sources: [
    { title: 'Apache Kafka: Design', url: 'https://kafka.apache.org/41/design/design/', supports: 'Topics are divided into totally ordered partitions, each consumed by one consumer per group; consumer position is a single offset; at-most-once, at-least-once and exactly-once definitions; idempotent producer deduplicates resends since 0.11.0.0' },
    { title: 'Redis: Pub/Sub', url: 'https://redis.io/docs/latest/develop/pubsub/', supports: 'Pub/Sub has at-most-once delivery; Streams persist messages and support at-most-once and at-least-once' },
    { title: 'Redis: Sorted sets', url: 'https://redis.io/docs/latest/develop/data-types/sorted-sets/', supports: 'Ordered by score; suited to ranking and range queries' },
    { title: 'Redis: ZRANGE', url: 'https://redis.io/docs/latest/commands/zrange/', supports: 'ZRANGE supports BYSCORE since 6.2.0 (replacing ZRANGEBYSCORE, deprecated)' },
    { title: 'RabbitMQ: Consumer Acknowledgements and Publisher Confirms', url: 'https://www.rabbitmq.com/docs/confirms', supports: 'Manual positive and negative acknowledgements; requeued messages can cause redelivery loops' },
    { title: 'RabbitMQ: Streams', url: 'https://www.rabbitmq.com/docs/streams', supports: 'Streams give non-destructive consumer semantics: messages can be read repeatedly until they expire; classic queues consume destructively' },
    { title: 'Stripe API: Idempotent requests', url: 'https://docs.stripe.com/api/idempotent_requests', supports: 'Idempotency keys make retries safe; keys are removed after at least 24 hours' }
  ]
});
