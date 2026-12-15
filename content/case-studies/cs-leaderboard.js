SDH.addTopic({
  id: 'cs-leaderboard',
  track: 'case-studies',
  kind: 'case-study',
  title: 'Design a Real-Time Leaderboard',
  subtitle: 'Top players, your own rank and your neighbours, updated within a second, for hundreds of millions of players across daily, weekly and all-time boards.',
  level: 2,
  minutes: 45,
  importance: 2,
  tags: ['leaderboard', 'redis', 'sorted-set', 'ranking', 'sharding', 'time-windows'],
  prereqs: ['distributed-cache', 'sharding-partitioning', 'back-of-envelope'],
  related: ['consistent-hashing', 'resharding-hotspots', 'idempotency-exactly-once', 'kafka-deep-dive', 'stream-processing', 'probabilistic-structures', 'cache-pitfalls', 'cs-ad-click-aggregator', 'cs-distributed-cache'],
  summary: 'A leaderboard is a ranking index that must absorb a steady stream of score changes and answer top-K and my-rank queries in milliseconds. This walkthrough builds it on Redis sorted sets, handles ties, time-windowed boards and idempotent updates, shards boards by player or by score range, approximates rank at very large scale, and recovers from data loss using a durable score log.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "Design the leaderboard service for an online game. When a match ends, the game server reports each player's points. Players open a screen showing the top 100, their own rank out of everyone, and the few players just above and below them. There is a daily board, a weekly board and an all-time board, plus a friends view. Changes should be visible within about a second." },
        { t: 'p', text: "The difficulty is the word **rank**. Storing scores is easy, and fetching the top 100 from an index on score is easy. Answering 'what position is this one player in, out of 200 million?' means counting everyone above them, and a normal database index does that by walking the index, which costs time proportional to the rank. A leaderboard needs a structure that keeps counts inside the index so that rank is a logarithmic operation, and then needs a plan for when one machine is not enough." },
        { t: 'callout', kind: 'interview', title: 'The 30-second version', text: "Game servers submit match results to a score service that records them durably and updates Redis sorted sets, one per board and time window. ZADD or ZINCRBY updates, ZRANGE REV returns top-K, ZREVRANK gives a player's rank, all in O(log N). Updates are made idempotent by match id. A few hundred million entries fit on one primary per board (tens of GB); beyond that, partition by player hash and merge, or by score range. Redis is rebuildable from the durable score log." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and scope',
      blocks: [
        { t: 'table', head: ['Type', 'Requirement', 'Why it matters'], rows: [
          ['Functional', 'Update a player score when a match finishes (add points).', 'The write path; must not double count.'],
          ['Functional', 'Show the top 100 of a board.', 'Extremely popular read, very cacheable.'],
          ['Functional', 'Show a given player rank and score.', 'The hard query.'],
          ['Functional', 'Show the players immediately around a given player.', 'Rank plus a range read.'],
          ['Functional', 'Daily, weekly and all-time boards; friends view.', 'Multiple indexes per score event.'],
          ['Non-functional', 'Updates visible within about 1 second.', 'Rules out periodic batch recomputation.'],
          ['Non-functional', 'Read and write latency p99 under 100 ms.', 'In-memory index.'],
          ['Non-functional', 'No lost or double-counted scores; boards recoverable after failure.', 'Durable event log as source of truth.'],
          ['Non-functional', 'Fair: clients cannot forge scores.', 'Server-authoritative results.'],
          ['Non-functional', 'Available during launches and events with traffic spikes.', 'Degrade to cached or approximate answers.']
        ], caption: 'Requirements.' },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: [
          'Matchmaking and the game simulation itself.',
          'Reward payout (we produce the final standings; see [[cs-digital-wallet]] for crediting).',
          'A full anti-cheat system; we cover the hooks.',
          'Chat, profiles and social graph storage beyond reading a friend list.'
        ] },
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          'Is the score cumulative (points add up) or best-of (highest single run)? This changes ZINCRBY versus ZADD GT.',
          'How are ties broken: same rank, or earlier achiever ranks higher?',
          'Does every player need an exact rank, or is a percentile enough outside the top few thousand?',
          'How many players are on a board, and how many updates per second at peak?',
          'When does a day or week end: one global cutoff or per region or time zone?'
        ] },
        { t: 'callout', kind: 'note', title: 'Assumptions', text: "Cumulative points per window, earlier achiever wins ties, 200M players on the all-time board, 50M daily active, about 20 matches per active player per day, global UTC windows." }
      ]
    },
    {
      id: 'estimation',
      title: 'Capacity estimation',
      blocks: [
        { t: 'calc', title: 'Back-of-envelope: leaderboard', lines: [
          { label: 'Registered players on the all-time board', expr: 'assumption', result: '200M = 2e8' },
          { label: 'Daily active players', expr: 'assumption', result: '50M = 5e7' },
          { label: 'Score updates per day (20 matches each)', expr: '5e7 x 20', result: '1e9 /day' },
          { label: 'Average update rate', expr: '1e9 / 86,400', result: '~11,600 /s' },
          { label: 'Peak update rate (5x, evenings and events)', expr: '11,574 x 5', result: '~57,900 /s' },
          { label: 'Index writes per update (daily, weekly, all-time)', expr: '57,900 x 3', result: '~174,000 ops/s at peak' },
          { label: 'Leaderboard views per day (10 per DAU)', expr: '5e7 x 10', result: '5e8 /day' },
          { label: 'Average / peak read rate (peak 5x)', expr: '5e8 / 86,400; x5', result: '~5,800 /s; ~28,900 /s' },
          { label: 'Memory per sorted-set entry (member + score + index overhead)', expr: 'assumption', result: '~100 B' },
          { label: 'All-time board', expr: '2e8 x 100 B', result: '20 GB' },
          { label: 'One daily board', expr: '5e7 x 100 B', result: '5 GB' },
          { label: 'One weekly board (100M distinct players in a week)', expr: '1e8 x 100 B', result: '10 GB' },
          { label: 'Retained: 7 daily + 2 weekly + 1 all-time', expr: '7 x 5 + 2 x 10 + 20', result: '75 GB (150 GB with one replica)' },
          { label: 'Skip-list depth at 200M entries', expr: 'log2(2e8)', result: '~28 steps' },
          { label: 'Durable score events (100 B each)', expr: '1e9 x 100 B', result: '100 GB /day, ~36.5 TB /year' },
          { label: 'Top-100 response egress at peak (5 KB per response)', expr: '28,900 x 5 KB', result: '~145 MB/s = ~1.2 Gbps' },
          { label: 'Rebuild of the all-time board at 200,000 pipelined writes/s', expr: '2e8 / 2e5', result: '1,000 s = ~17 min' }
        ], note: "Consequences: (1) 75 GB of boards is small: this problem fits in a handful of large Redis nodes, and saying so is better than sharding by reflex. (2) 174,000 index writes per second at peak is around or above what one single-threaded Redis primary comfortably sustains (order of 100,000 simple commands per second without pipelining), so put different boards on different primaries before splitting any single board. (3) Reads are modest and the top-100 is identical for everyone, so a one-second cache removes nearly all top-K load. (4) A full rebuild takes minutes, so replicas are needed for availability and the durable log is for correctness, not for fast failover." },
        { t: 'viz', id: 'estimation-calculator', caption: 'Change players and matches per day to see when update throughput, rather than memory, forces a second node.' }
      ]
    },
    {
      id: 'api',
      title: 'API design',
      blocks: [
        { t: 'p', text: "The single most important API decision: **players never submit their own score**. The game server, which ran the match and is trusted, submits results over an authenticated service-to-service channel (mTLS or a signed token). Players only read. See [[authn-authz]] and [[security-fundamentals]]." },
        { t: 'code', lang: 'text', code: "POST /v1/matches/m_98121/results            (game server -> score service)\nAuthorization: Bearer <service token>\n{ \"game_id\": \"g1\", \"ended_at\": \"2026-12-13T18:04:11Z\",\n  \"results\": [ { \"player_id\": \"p_42\", \"points\": 120 }, { \"player_id\": \"p_77\", \"points\": 35 } ] }\n\n202 Accepted\n{ \"match_id\": \"m_98121\", \"accepted\": true }        // repeating the same match_id returns the same answer", caption: 'Submit results. match_id is the idempotency key.' },
        { t: 'code', lang: 'text', code: "GET /v1/leaderboards/g1/top?window=weekly&limit=100&offset=0\n200 { \"window\": \"2026-W50\", \"as_of\": \"2026-12-13T18:04:12Z\",\n      \"entries\": [ { \"rank\": 1, \"player_id\": \"p_9\", \"name\": \"Mira\", \"score\": 48210 }, ... ] }\n\nGET /v1/leaderboards/g1/players/p_42?window=daily&neighbors=3\n200 { \"rank\": 18422, \"score\": 870, \"total_players\": 31000211, \"exact\": true,\n      \"neighbors\": [ { \"rank\": 18421, \"player_id\": \"p_3\", \"score\": 871 }, ... ] }\n\nGET /v1/leaderboards/g1/friends?window=daily          (ranking among the caller's friends)", caption: 'Read APIs. The exact flag lets the service return an approximate rank honestly.' },
        { t: 'list', ordered: false, items: [
          '**Idempotency**: match_id dedupes retries; points are added at most once (see deep dive 1). See [[idempotency-exactly-once]].',
          '**Pagination**: rank offsets are acceptable here, because a rank range is a native O(log N + K) read. Positions move while paging, which users accept on a live board; cap offset to the first few thousand and use the around-me query elsewhere.',
          '**Errors**: 404 for a player not yet on a board (return rank null rather than an error in the UI), 409 if the same match_id arrives with different results (the score service keeps a small match_id to payload-hash record, written only after all appends succeed and checked before appending, so a half-finished submission is retried rather than lost and the duplicate events are dropped downstream), 429 for read abuse ([[rate-limiting-algorithms]]).',
          '**Freshness**: as_of tells the client how old a cached answer is.'
        ] }
      ]
    },
    {
      id: 'data-model',
      title: 'Data model and storage choices',
      blocks: [
        { t: 'table', head: ['Store', 'Key / schema', 'Purpose'], rows: [
          ['Score events (durable)', 'PRIMARY KEY (match_id, player_id): game_id, points, ended_at', 'Source of truth; the unique key rejects duplicates.'],
          ['Player totals (durable)', '(game_id, window_id, player_id) -> total, reached_at', 'Fast rebuild of boards without replaying every event.'],
          ['lb:{g1:daily:2026-12-13}', 'Redis sorted set: member = player_id, score = composite', 'Ranking index for one window.'],
          ['lb:{g1:weekly:2026-W50}', 'Sorted set', 'Weekly index.'],
          ['lb:{g1:all}', 'Sorted set', 'All-time index.'],
          ['seen:{board}:{match_id}:{player_id}', 'String with TTL', 'Idempotency marker inside Redis.'],
          ['player:{id}', 'Hash: name, avatar, country', 'Hydration of the visible rows.'],
          ['final standings', '(game_id, window_id, rank) -> player_id, score', 'Frozen results after a window closes.']
        ], caption: 'Storage layout.' },
        { t: 'h', text: 'Why a sorted set and not SQL' },
        { t: 'compare', title: 'Ranking index options', items: [
          { name: 'SQL with an index on score', pros: ['Durable, familiar, top-K with ORDER BY score DESC LIMIT 100 is fast'], cons: ['Rank is SELECT COUNT(*) WHERE score > mine, which scans as many index entries as the rank: seconds for a mid-table player among 200M', 'Heavy update churn on an indexed column'], useWhen: 'Up to roughly tens of thousands of players, or rank computed rarely.' },
          { name: 'Redis sorted set', pros: ['ZADD, ZINCRBY, ZREVRANK and range reads are O(log N) (plus K for ranges)', 'Each skip-list link records how many entries it spans, so rank is a sum along the search path'], cons: ['Memory-bound, single-threaded per node', 'Durability is weak on its own'], useWhen: 'Our choice for the serving index.' },
          { name: 'Batch recompute (nightly or every minute)', pros: ['Cheap, simple, any data size'], cons: ['Not real time; stale ranks'], useWhen: 'Seasonal or analytics rankings ([[batch-processing]]).' }
        ] },
        { t: 'p', text: "A sorted set pairs a hash table (member to score, O(1) lookup) with a skip list ordered by score. A skip list is a linked list with extra express lanes; because each express link stores the number of nodes it skips, walking down to an element adds up its rank on the way. That augmentation is the whole trick, and it is worth one sentence in the interview. The durable database stays the authority, and Redis is a derived index that can be rebuilt ([[distributed-cache]])." },
        { t: 'callout', kind: 'tip', text: "The key design mirrors the query: one sorted set per (game, window). Putting the date in the key makes rollover free: at midnight writes simply go to a new key and the old one is left to expire." }
      ]
    },
    {
      id: 'high-level-design',
      title: 'High-level design',
      blocks: [
        { t: 'h', text: 'Step 1: the database version' },
        { t: 'p', text: "A service writes match points into a table and computes top-100 and rank with queries. It is correct and durable, and it is fine for a small game. At 58,000 updates per second on an indexed score column and rank queries that count millions of rows, it falls over." },
        { t: 'h', text: 'Step 2: add an in-memory ranking index' },
        { t: 'diagram', caption: 'Durable log first, Redis index derived from it, cached reads in front.', dir: 'LR',
          nodes: [
            { id: 'gs', label: 'Game servers', kind: 'service' },
            { id: 'ss', label: 'Score service', kind: 'service', sub: 'validate, dedupe' },
            { id: 'log', label: 'Score event log', kind: 'stream', sub: 'Kafka by player' },
            { id: 'up', label: 'Board updaters', kind: 'worker' },
            { id: 'r', label: 'Redis primaries', kind: 'cache', sub: 'sorted sets' },
            { id: 'rr', label: 'Redis replicas', kind: 'cache' },
            { id: 'db', label: 'Score database', kind: 'db', sub: 'events + totals' },
            { id: 'rd', label: 'Leaderboard API', kind: 'service' },
            { id: 'c', label: 'Game clients', kind: 'client' },
            { id: 'ac', label: 'Anti-cheat', kind: 'worker' }
          ],
          edges: [
            { from: 'gs', to: 'ss', label: 'results' },
            { from: 'ss', to: 'log' },
            { from: 'log', to: 'up' },
            { from: 'up', to: 'r', label: 'ZADD' },
            { from: 'log', to: 'db', label: 'persist' },
            { from: 'log', to: 'ac' },
            { from: 'r', to: 'rr', label: 'replicate' },
            { from: 'c', to: 'rd', label: 'read' },
            { from: 'rd', to: 'rr' },
            { from: 'rd', to: 'r', label: 'own rank', dashed: true }
          ] },
        { t: 'h', text: 'Flow 1: a match ends' },
        { t: 'sequence', caption: 'Score submission and index update.', actors: [
          { id: 'g', label: 'Game server' }, { id: 's', label: 'Score service' }, { id: 'k', label: 'Event log' }, { id: 'w', label: 'Updater' }, { id: 'r', label: 'Redis' }, { id: 'd', label: 'Database' }
        ], steps: [
          { from: 'g', to: 's', text: 'POST results (match_id, points per player)' },
          { from: 's', to: 'k', text: 'append one event per player (acks=all)', note: 'durable before we answer' },
          { from: 's', to: 'g', text: '202 Accepted', dashed: true },
          { from: 'k', to: 'd', text: 'insert event (unique match_id, player_id) and update total' },
          { from: 'k', to: 'w', text: 'consume (partition by player_id, so one player is ordered)' },
          { from: 'w', to: 'r', text: 'Lua script per board: if match unseen then add points, set composite score' },
          { from: 'r', to: 'w', text: 'ok (or duplicate, ignored)', dashed: true }
        ] },
        { t: 'h', text: 'Flow 2: opening the leaderboard' },
        { t: 'sequence', caption: 'Top-100 from a short cache, own rank and neighbours from Redis.', actors: [
          { id: 'c', label: 'Client' }, { id: 'a', label: 'Leaderboard API' }, { id: 'l', label: 'Local cache' }, { id: 'r', label: 'Redis replica' }, { id: 'p', label: 'Profile cache' }
        ], steps: [
          { from: 'c', to: 'a', text: 'GET top 100 and my rank' },
          { from: 'a', to: 'l', text: 'top-100 cached less than 1 s ago?' },
          { from: 'a', to: 'r', text: 'on miss: ZRANGE key 0 99 REV WITHSCORES' },
          { from: 'a', to: 'r', text: 'ZREVRANK key p_42 -> r; ZRANGE key max(0, r-3) r+3 REV', note: 'a negative start would count from the other end' },
          { from: 'a', to: 'p', text: 'multi-get names and avatars' },
          { from: 'a', to: 'c', text: 'entries, my rank = r + 1, neighbours', dashed: true }
        ] },
        { t: 'steps', title: 'Narration', items: [
          { title: 'Log before index', text: 'The score service validates the request and appends to a replicated log ([[kafka-deep-dive]]). Only then is it acknowledged. The database consumer and the Redis updater are independent consumers, so a slow database never delays the board, and a lost Redis can be rebuilt.' },
          { title: 'Order per player', text: 'Events are keyed by player_id, so one player points are applied in order by one updater. Different players are independent and can be processed in parallel.' },
          { title: 'Three boards per event', text: 'The updater applies the points to the daily, weekly and all-time keys. The window is chosen from the match end time, not from the time of processing, so a delayed event lands in the correct day.' },
          { title: 'Cheap reads', text: 'Ranks are zero-based in Redis, so add one. The top-100 is the same for every viewer, so each API server caches it for one second: with even 100 API servers that is at most 100 queries per second to Redis regardless of how many millions are watching.' }
        ] },
        { t: 'code', lang: 'bash', code: "ZADD lb:{g1:all} 1520 p_42                  # set a score (ZADD GT keeps only improvements)\nZINCRBY lb:{g1:all} 120 p_42                # add points\nZRANGE lb:{g1:all} 0 99 REV WITHSCORES      # top 100 (older form: ZREVRANGE key 0 99)\nZREVRANK lb:{g1:all} p_42                   # 0-based rank, highest first\nZSCORE lb:{g1:all} p_42\nZCOUNT lb:{g1:all} (1520 +inf               # how many players are strictly above 1520\nZCARD lb:{g1:all}                           # players on the board\nZMSCORE lb:{g1:all} p_1 p_2 p_3             # many scores at once (friends view)", caption: 'The commands the design uses.' }
      ]
    },
    {
      id: 'deep-dive-1',
      title: 'Deep dive 1: correct updates, ties and time windows',
      blocks: [
        { t: 'h', text: 'Ties' },
        { t: 'p', text: "Redis orders equal scores by member name (lexicographically), so with a reverse read the tie order is effectively alphabetical and arbitrary to players. Two sensible product rules exist, and they need different techniques." },
        { t: 'list', ordered: false, items: [
          '**Same score, same rank** (competition ranking: 1, 2, 2, 4). Compute rank as 1 + ZCOUNT of strictly higher scores. It is O(log N) and needs no encoding.',
          '**Earlier achiever ranks higher** (strict order). Pack the time into the score: composite = points x 2^20 + (2^20 - 1 - seconds since window start). Higher points always win, and for equal points the earlier second gives a larger composite.'
        ] },
        { t: 'p', text: "Check the precision. A Redis score is a double, which represents integers exactly only up to 2^53. A week has 604,800 seconds, which fits under 2^20 (1,048,576), leaving 33 bits for points: up to about 8.5 billion. For an all-time board spanning years, 20 bits of seconds run out after 12 days, so pass hours since launch instead (2^20 hours is more than a century) and accept that ties within the same hour are ordered arbitrarily. Saying this limit out loud shows you know the structure is not magic." },
        { t: 'h', text: 'Idempotency: ZINCRBY is not safe to retry' },
        { t: 'p', text: "A log consumer that commits offsets after processing gets at-least-once delivery, so the same event can be processed twice (a consumer crashes after writing to Redis but before committing its offset). ZADD with an absolute value is idempotent; ZINCRBY is not. With a composite score we also cannot just increment, because the time part must be rewritten. Both problems are solved by one small server-side script that runs atomically." },
        { t: 'code', lang: 'text', code: "-- KEYS[1] = lb:{g1:daily:2026-12-13}   KEYS[2] = seen:{g1:daily:2026-12-13}:m_98121:p_42\n-- ARGV[1] = player id  ARGV[2] = points  ARGV[3] = seconds since window start\nif redis.call('SET', KEYS[2], 1, 'NX', 'EX', 3600) == false then\n  return 0                                   -- already applied: do nothing\nend\nlocal old = redis.call('ZSCORE', KEYS[1], ARGV[1])\nlocal pts = 0\nif old then pts = math.floor(tonumber(old) / 1048576) end\nlocal total = pts + tonumber(ARGV[2])\nlocal composite = total * 1048576 + (1048575 - tonumber(ARGV[3]))\nredis.call('ZADD', KEYS[1], composite, ARGV[1])\nreturn 1", caption: 'Lua script: dedupe marker and score update in one atomic step. The hash tag in braces is the same in both keys, so they share a cluster slot, while each board still gets its own tag and can live on a different primary.' },
        { t: 'p', text: "Memory for markers is real: 1 billion player results a day across three boards is 3 billion markers a day. With the one-hour expiry above, about 125 million are alive on average, on the order of 10 GB; keeping them for a week would cost more than the boards. One hour covers ordinary redelivery, and a longer replay after an outage should rebuild from absolute totals instead. Alternatively, dedupe upstream with the consumer's committed offsets plus a per-player last-applied event sequence stored next to the score. A clean alternative: have the updater consume **player totals** computed by a stream processor with exactly-once state ([[stream-processing]]) and write absolute values with ZADD, which is naturally idempotent. That is often the best production answer; the script is the simplest one to explain." },
        { t: 'h', text: 'Time-windowed boards' },
        { t: 'compare', title: 'How to build daily and weekly boards', items: [
          { name: 'Separate key per window, updated on every event', pros: ['Reads are identical to all-time', 'Rollover is just a new key name; old keys expire by TTL'], cons: ['Three writes per event'], useWhen: 'Our choice.' },
          { name: 'ZUNIONSTORE of the last 7 daily boards', pros: ['Only daily writes; gives a rolling 7-day window'], cons: ['O(total entries) and blocks the single thread for seconds at 50M entries per day'], useWhen: 'Small boards, or computed on a replica or offline copy.' },
          { name: 'Recompute from the event database', pros: ['Any window, any filter'], cons: ['Not real time'], useWhen: 'Reports and season summaries.' }
        ] },
        { t: 'h', text: 'Closing a window' },
        { t: 'steps', items: [
          { title: 'Grace period', text: 'At midnight UTC new matches go to the new key. Matches that ended before midnight may still be in the log, so keep accepting them into the old key for a few minutes.' },
          { title: 'Freeze and validate', text: 'After the grace period, stop writes to the old key, run anti-cheat checks on the top ranks and remove disqualified players with ZREM.' },
          { title: 'Snapshot', text: 'Write final standings to the database (page through the set in chunks to avoid long blocking), then publish rewards from that immutable snapshot, not from Redis.' },
          { title: 'Expire', text: 'Retire the old key once the snapshot is verified. Deleting a huge key synchronously stalls Redis, so remove it with UNLINK, which reclaims memory in another thread. Expiry only does that if `lazyfree-lazy-expire` is enabled (it is off by default).' }
        ] }
      ]
    },
    {
      id: 'deep-dive-2',
      title: 'Deep dive 2: sharding a board and ranking at huge scale',
      blocks: [
        { t: 'p', text: "Boards on different keys already spread across a cluster for free. The hard case is **one board** that no longer fits one node, in memory (say 2 billion entries, about 200 GB) or in write rate. A Redis Cluster does not split a single key, so we must partition it ourselves." },
        { t: 'h', text: 'Option A: partition by player hash' },
        { t: 'p', text: "Player p goes to board-shard hash(p) mod S, with S sorted sets on S nodes. Writes spread evenly and a player never moves. **Top-K**: ask every shard for its top K and merge S x K candidates; correct, because any player in the global top K is necessarily in the top K of their own shard. **Rank of player with score s**: ask every shard how many entries are strictly greater (ZCOUNT), sum the answers and add one. With S = 8 this is 8 parallel O(log N) calls, and at 28,900 reads per second it is about 231,000 small calls per second spread over 8 nodes, which is easy." },
        { t: 'h', text: 'Option B: partition by score range' },
        { t: 'p', text: "Shard 1 holds scores 10,000 and above, shard 2 holds 5,000 to 9,999, and so on. **Top-K** reads only the highest shard. **Rank** = (number of entries in all higher shards, from ZCARD or a cached counter) + (position inside own shard). Reads touch one node. The price: a score change that crosses a boundary means removing from one node and adding to another, which is not atomic; score distributions are skewed (most players cluster at low scores), so boundaries must be chosen from the real distribution and rebalanced as it drifts; and with cumulative scores, everyone migrates upward over time." },
        { t: 'compare', title: 'Partitioning a single board', items: [
          { name: 'By player hash', pros: ['Even load, stable placement', 'Updates are one atomic command'], cons: ['Every top-K and rank query is scatter-gather across S shards', 'Tail latency set by the slowest shard'], useWhen: 'Default for a moderate S (up to a few dozen).' },
          { name: 'By score range', pros: ['Top-K and most rank queries are cheap'], cons: ['Cross-shard moves, uneven and drifting distribution, hot top shard'], useWhen: 'Read-dominated boards with a stable, well-understood score distribution.' }
        ] },
        { t: 'p', text: "Choose **hash partitioning** and cache the top-K. It keeps writes trivial and exact, and its read fan-out is affordable. Worked example with 3 shards: a player has 900 points; ZCOUNT of scores above 900 returns 1,200, 1,150 and 1,310 on the three shards, so their rank is 1,200 + 1,150 + 1,310 + 1 = 3,661. The answers are read at slightly different instants, so the rank can be off by the few updates in flight, which is unnoticeable. To grow from 8 to 16 shards, build the new layout alongside from the durable totals and switch reads over; [[consistent-hashing]] or fixed logical slots reduce movement ([[resharding-hotspots]])." },
        { t: 'h', text: 'Approximate rank at very large scale' },
        { t: 'p', text: "Past the top few thousand, nobody can tell rank 3,412,907 from 3,413,500. Keep a **score histogram**: counts of players in fixed score buckets (for example 10,000 buckets, about 80 KB with 8-byte counters). Update it on every score change (decrement the old bucket, increment the new one). Rank is approximately the sum of counts in higher buckets plus an interpolated share of the player's own bucket. Each server can hold the whole histogram in memory and answer in microseconds; refresh it every few seconds." },
        { t: 'table', head: ['Bucket (points)', 'Players', 'Cumulative from top'], rows: [
          ['3,000 and above', '20,000', '20,000'],
          ['2,000 - 2,999', '180,000', '200,000'],
          ['1,000 - 1,999', '800,000', '1,000,000'],
          ['0 - 999', '3,000,000', '4,000,000']
        ], caption: 'Histogram example. A player with 1,500 points is halfway up the 1,000-1,999 bucket, so estimate 200,000 + 0.5 x 800,000 = 600,000th, or top 15% of 4 million.' },
        { t: 'p', text: "The estimate assumes scores are spread evenly inside a bucket, so use narrower buckets where players are dense. A hybrid is the strongest answer: exact sorted set for the top N (say the top 100,000) and the histogram for everyone else, with the response flagged exact: false. It also shrinks memory dramatically when an all-time board has billions of mostly inactive players. A top-N set must be fed absolute totals: incrementing a player who is not in it would start them from zero. Related streaming and sketch ideas are in [[probabilistic-structures]]." },
        { t: 'h', text: 'Friends leaderboard' },
        { t: 'p', text: "Do not build a sorted set per user. A player has at most a few thousand friends: fetch their scores in one ZMSCORE call (or a pipeline across shards), sort in the API server and cache for a few seconds. Cost is proportional to friends, not to players." }
      ]
    },
    {
      id: 'scaling-bottlenecks',
      title: 'Scaling, bottlenecks and failure handling',
      blocks: [
        { t: 'table', head: ['Pressure', 'What breaks', 'Response'], rows: [
          ['10x writes (580k/s peak, 1.7M index ops/s)', 'Single-threaded primaries saturate', 'Partition boards by player hash (roughly 32 primaries at about 55k ops/s each), pipeline updates, coalesce several events per player into one write.'],
          ['10x players (2B)', 'Memory per board (200 GB)', 'Hash partitioning, or exact top-N plus histogram.'],
          ['100x reads at a finale', 'Top-K key is a hot key', 'One-second local cache on API servers, more read replicas, push updates to clients over one channel instead of polling.'],
          ['Event traffic spike', 'Updater lag; boards stale', 'The log absorbs it; autoscale updaters; show as_of so staleness is visible.'],
          ['Primary failure', 'Writes to that board pause; recent writes may be lost (asynchronous replication)', 'Promote a replica, then rewrite the players touched in the last few minutes from database totals with ZADD, which is safe to repeat.'],
          ['Total Redis loss', 'No boards', 'Bulk load from player totals in the database (about 17 minutes for 200M at 200k/s), then re-read database totals for players who played during the load; serve cached top-K meanwhile.']
        ], caption: 'Scaling and failures.' },
        { t: 'h', text: 'Persistence and recovery' },
        { t: 'p', text: "Redis offers snapshots (RDB) and an append-only file (AOF, off by default; its default fsync policy when enabled is once per second, so up to about a second of writes can be lost). Use both plus replicas for fast recovery, and treat them as optimisations: correctness comes from the durable event log and totals table. The database consumer stores the last applied log offset per partition in the same transaction as the totals. When repairing or rebuilding with increment-based updaters, pause the updater for that partition, load totals only once the database has reached at least the updater position, then resume the updater from the database offset. Otherwise increments already inside a loaded total are added again, or ones the database has not seen yet are overwritten. Snapshotting a large instance forks the process and copies memory pages under write load, so leave memory headroom or snapshot on replicas." },
        { t: 'h', text: 'Consistency' },
        { t: 'p', text: "Boards are eventually consistent with the game by the lag of the pipeline, typically under a second. Replica reads can be slightly stale, which is fine for top-K. For a player's own rank right after a match, read from the primary or accept a brief delay with a 'updating' indicator ([[replication-lag-patterns]]). Money or prizes must come from the frozen snapshot in the database, never from a live Redis read." },
        { t: 'h', text: 'Multi-region' },
        { t: 'p', text: "For regional boards, run each region independently. For a global board, send all regions' score events to one home region that owns the sorted sets, and serve reads from read replicas elsewhere. Active-active writes to the same cumulative board would need conflict-free counters ([[crdts]]) and is rarely worth it for a game. See [[multi-region-architecture]]." },
        { t: 'h', text: 'Anti-cheat' },
        { t: 'p', text: "Accept results only from trusted game servers with signed requests. Apply plausibility rules (maximum points per match, matches per hour, impossible durations) in an independent consumer of the event log, so checks never slow scoring. Quarantine suspicious players (keep their events and totals, hide them with ZREM and have the updater skip their ids, otherwise the next match re-adds them starting from zero; show them their own score to avoid tipping them off), review the top ranks before payouts, and keep the raw log so a board can be recomputed without a cheater." }
      ]
    },
    {
      id: 'tradeoffs-alternatives',
      title: 'Trade-offs and alternatives we did not choose',
      blocks: [
        { t: 'table', head: ['Decision', 'Chosen', 'Alternative', 'Trade-off'], rows: [
          ['Index', 'Redis sorted set', 'SQL index with COUNT for rank', 'SQL is durable and simple but rank cost grows with rank.'],
          ['Authority', 'Durable log and totals; Redis derived', 'Redis as the database', 'One store is simpler but a failover can lose acknowledged scores.'],
          ['Update path', 'Asynchronous via log', 'Synchronous ZINCRBY in the request', 'Synchronous is fresher by milliseconds but couples the game server to Redis and loses events on failure.'],
          ['Sharding', 'By player hash with scatter-gather', 'By score range', 'Simple exact writes versus cheaper reads.'],
          ['Rank precision', 'Exact while it is cheap; histogram beyond', 'Exact for everyone always', 'Exactness for the long tail costs memory and is invisible to users.'],
          ['Windows', 'One key per window', 'Union of dailies; batch recompute', 'Extra writes versus blocking commands or staleness.'],
          ['Client updates', 'Poll with 1 s server cache', 'WebSocket push', 'Push is nicer for live finals ([[realtime-comms]]); polling is enough for a screen opened occasionally.']
        ], caption: 'Alternatives.' },
        { t: 'p', text: "If you are not allowed to use Redis, say what you would build: an in-memory order-statistics tree (a balanced tree or skip list that stores subtree or span counts) per shard, with the same log-based recovery. A Fenwick tree (binary indexed tree) over score values is another neat option when scores are bounded integers: update and 'how many are above s' are both O(log M) in the maximum score M, independent of the number of players, at the cost of 4 or 8 bytes per possible score. It gives exact rank but not the identities of the neighbours, so pair it with per-score member lists." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions and answers',
      blocks: [
        { t: 'h', text: '1. Why not just SELECT COUNT(*) WHERE score > x with an index?' },
        { t: 'p', text: "A B-tree index finds the start quickly, but counting requires visiting every matching entry, so a player ranked 50 millionth costs 50 million index entries per request. A sorted set stores span counts in the skip list and gets the same answer in about 28 steps. A database could maintain counts per node, but common relational engines do not." },
        { t: 'h', text: '2. What if the score is the best single run, not a sum?' },
        { t: 'p', text: "Use ZADD with the GT option, which only writes if the new score is greater. It is naturally idempotent, so the dedupe marker becomes unnecessary. With the time tie-breaker, compare only the points part inside a script so that an equal later run does not replace an earlier one." },
        { t: 'h', text: '3. How do you show my rank change since yesterday?' },
        { t: 'p', text: "Store yesterday's final rank in the snapshot (or keep yesterday's daily key alive) and subtract. Do not try to compute historical ranks from the live set." },
        { t: 'h', text: '4. How would you do country leaderboards?' },
        { t: 'p', text: "Add one key per country per window and write to it too; a player's country is known at write time. That adds one write per window per event, so restrict it to the windows that need it. Arbitrary filters (level, clan) do not scale as extra keys; compute those offline or as small on-demand sets." },
        { t: 'h', text: '5. A single player plays constantly and floods updates. Problem?' },
        { t: 'p', text: "No structural problem, since each ZADD is O(log N) on the same entry, but coalesce updates per player in the updater (keep the latest total for 200 ms) to cut write rate, and apply anti-cheat rate rules." },
        { t: 'h', text: '6. Redis fails over and a few acknowledged updates are gone. How do you notice and repair?' },
        { t: 'p', text: "Compare the last offset the database has applied with the failover time, then rewrite the players active in that interval from database totals. Replaying increments is only safe while dedupe markers survive, and they may have been lost with the primary. A periodic reconciliation job compares a sample of players between the database totals and the boards." },
        { t: 'h', text: '7. How would you push live top-10 changes to 2 million spectators?' },
        { t: 'p', text: "One publisher reads the top 10 every 500 ms, and only when it changes publishes to a fan-out tier of WebSocket or SSE gateways that hold the spectator connections. Redis sees one reader regardless of audience size ([[pub-sub]])." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Core structure', 'Says use Redis sorted sets.', 'Explains why rank is expensive in SQL and cheap in a span-counting skip list, and names the commands and their complexity.'],
          ['Sizing', 'Assumes sharding is needed.', 'Computes that 200M entries are about 20 GB, finds write throughput is the first limit, and shards only when the numbers say so.'],
          ['Correctness', 'ZINCRBY on every event.', 'Notices retries double count, dedupes atomically or writes absolute totals.'],
          ['Ties and windows', 'Ignores them.', 'Chooses a tie rule, knows the 2^53 limit, keys per window with rollover and grace period.'],
          ['Sharding', 'Hash it.', 'Compares hash and score-range partitioning with the top-K merge and rank formula, and offers approximate rank.'],
          ['Recovery', 'Redis has replicas.', 'Durable source of truth, replay, rebuild time estimate, snapshot for payouts.']
        ], caption: 'Adequate versus strong.' },
        { t: 'h', text: 'Red flags' },
        { t: 'list', ordered: false, items: [
          'Clients submitting their own scores.',
          'Sorting all players in application code on each request.',
          'Redis as the only copy of the scores.',
          'A sorted set per user for friends rankings.',
          'Running ZUNIONSTORE or KEYS on multi-million entry keys in the request path.',
          'No answer for how a board resets at midnight.'
        ] }
      ]
    }
  ],
  takeaways: [
    'The hard query is rank, not top-K: a Redis sorted set keeps span counts in its skip list, so update, rank and range reads are logarithmic.',
    'Estimate before sharding: hundreds of millions of entries are tens of GB, and write throughput usually forces a split before memory does.',
    'Keep a durable event log and totals as the source of truth; Redis boards are derived indexes that can be replayed or bulk loaded.',
    'ZINCRBY is not idempotent under at-least-once delivery; dedupe atomically with the update or write absolute totals with ZADD.',
    'Use one key per game and time window, choose the window from match end time, and finalise from a snapshot after a grace period.',
    'Decide the tie rule explicitly; packing time into the score works only within the 53-bit integer precision of a double.',
    'To split one board, hash partitioning gives even writes and exact rank by summing ZCOUNT across shards; score ranges give cheaper reads but migration and skew.',
    'Beyond the top ranks, a score histogram gives a cheap approximate rank or percentile, and results should say when they are approximate.'
  ],
  interviewQuestions: [
    { q: 'Design a leaderboard showing the top 10 and any player rank for 200M players with real-time updates.', level: 'SDE-2', hint: 'Which structure gives rank in logarithmic time?', answer: [
      'Game server submits results; append to a durable log, then update Redis sorted sets.',
      'ZREVRANK for rank, ZRANGE REV for top and neighbours, all O(log N).',
      'About 20 GB per 200M entries, so one primary per board with replicas; cache top-K for a second.',
      'Database totals allow rebuild; dedupe by match id.'
    ] },
    { q: 'The board has grown to 2 billion players. How do you shard it and still compute rank?', level: 'SDE-3', hint: 'Merge for top-K, sum for rank.', answer: [
      'Partition by player hash into S sorted sets.',
      'Top-K: take each shard top K and merge; correct because a global top-K member is in its shard top K.',
      'Rank: 1 + sum of ZCOUNT of strictly higher scores across shards, in parallel.',
      'Alternative score ranges make reads cheap but need cross-shard moves and rebalancing; or keep exact top-N plus a histogram.'
    ] },
    { q: 'How do you stop a retried score event from being counted twice?', level: 'SDE-2', hint: 'ZINCRBY is not idempotent.', answer: [
      'Use match_id as the idempotency key.',
      'Atomically set a marker and apply the increment in one Lua script, with both keys in the same hash slot.',
      'Or compute exact totals upstream and write absolute values with ZADD.',
      'The database enforces a unique (match_id, player_id) key.'
    ] },
    { q: 'How would you break ties so the player who reached a score first ranks higher?', level: 'SDE-2', hint: 'Composite score.', answer: [
      'composite = points x 2^20 + (2^20 - 1 - seconds since window start).',
      'A double is exact up to 2^53, so 20 bits of time leave 33 bits of points, enough for weekly windows.',
      'Long windows need coarser time or same-rank ties.',
      'Updates must recompute the composite, so use a script or absolute writes.'
    ] }
  ],
  quiz: [
    { q: 'A player ranked about 40 millionth requests their rank from a SQL table with a B-tree on score using COUNT(*). What is the problem?', options: ['B-trees cannot compare scores', 'SQL cannot sort descending', 'The query returns a random rank', 'The count must visit roughly 40 million index entries'], answer: 3, explain: 'The index locates the boundary quickly but counting still walks every entry above it, so cost grows with rank. A structure that stores counts, like the Redis skip list, avoids the walk.' },
    { q: 'A consumer applies ZINCRBY, crashes before committing its log offset, and restarts. What happens without extra protection?', options: ['The event is lost', 'The increment is applied again and the score is inflated', 'Redis rejects the duplicate', 'The player is removed from the set'], answer: 1, explain: 'At-least-once delivery replays the event and ZINCRBY adds again. An atomic dedupe marker or writing absolute totals prevents it.' },
    { q: 'You partition one board across 6 shards by player hash. How do you compute the rank of a player with score 500?', options: ['Ask every shard how many scores exceed 500, sum them and add 1', 'Ask only the player shard with ZREVRANK and add 1', 'Multiply the local rank by 6', 'Sort all six shards in the client'], answer: 0, explain: 'Players above can be on any shard. Multiplying the local rank is only a rough estimate, and sorting everything is far too expensive.' },
    { q: 'Why is a ZUNIONSTORE of seven 50-million-entry daily sets a bad way to serve a weekly board on demand?', options: ['It cannot sum scores', 'It loses the daily boards', 'It only works on lists', 'It is proportional to the total number of entries and blocks the single command thread for a long time'], answer: 3, explain: 'The command runs on the main thread, so hundreds of millions of entries stall every other request. Maintain a weekly set incrementally instead.' },
    { q: 'Which statement about an approximate rank from a score histogram is correct?', options: ['It needs memory proportional to the number of players', 'It is always exact', 'It sums counts of higher buckets and interpolates within the player bucket, using memory proportional to the number of buckets', 'It can return the neighbouring players'], answer: 2, explain: 'The histogram stores only counts, so it is tiny and fast but assumes a distribution inside each bucket and cannot list who is nearby.' },
    { q: 'Weekly prizes are about to be paid. Where should the winners come from?', options: ['A live ZRANGE at payment time', 'The client screenshot', 'An immutable final-standings snapshot taken after the grace period and cheat checks', 'The AOF file read directly'], answer: 2, explain: 'Live data can still change from late events, corrections or failovers. A frozen, validated snapshot in the database is auditable and repeatable.' }
  ],
  flashcards: [
    { front: 'Redis sorted set internals', back: 'A hash table for member-to-score lookup plus a skip list ordered by score whose links store spans, so rank is found in O(log N).' },
    { front: 'Core leaderboard commands', back: 'ZADD/ZINCRBY to write, ZRANGE ... REV for top-K, ZREVRANK for rank, ZCOUNT for how many are above, ZCARD for size.' },
    { front: 'Why not SQL COUNT for rank?', back: 'It visits every row ranked above the player, so cost grows with rank.' },
    { front: 'Tie break by time', back: 'score = points x 2^20 + (2^20 - 1 - seconds in window); must stay below 2^53 to be exact.' },
    { front: 'Competition ranking', back: 'Rank = 1 + number of strictly higher scores, so equal scores share a rank (1, 2, 2, 4).' },
    { front: 'Time-windowed boards', back: 'One key per window written on every event, expiring by TTL; finalise after a grace period into a database snapshot.' },
    { front: 'Top-K across hash shards', back: 'Fetch top K from each shard and merge; every global top-K player is in their own shard top K.' },
    { front: 'Rank across hash shards', back: '1 + sum over shards of ZCOUNT of strictly higher scores.' },
    { front: 'Approximate rank', back: 'Histogram of score buckets: players in higher buckets plus an interpolated share of the own bucket.' },
    { front: 'Recovery plan', back: 'Replicas and AOF for speed; durable totals and event log to rebuild and replay for correctness.' }
  ],
  resources: [
    { title: 'Redis sorted sets', url: 'https://redis.io/docs/latest/develop/data-types/sorted-sets/', type: 'docs', author: 'Redis', why: 'The data type, its commands and a leaderboard-style walk-through.', free: true },
    { title: 'ZADD command reference', url: 'https://redis.io/docs/latest/commands/zadd/', type: 'docs', author: 'Redis', why: 'Options such as GT and NX, score precision limits and complexity.', free: true },
    { title: 'Building a real-time gaming leaderboard with Amazon ElastiCache for Redis', url: 'https://aws.amazon.com/blogs/database/building-a-real-time-gaming-leaderboard-with-amazon-elasticache-for-redis/', type: 'article', author: 'AWS', why: 'A practical managed-Redis leaderboard example.', free: true },
    { title: 'Skip list', url: 'https://en.wikipedia.org/wiki/Skip_list', type: 'article', author: 'Wikipedia', why: 'Understand the structure, including the indexable variant that stores link widths for rank.', free: true }
  ],
  viz: ['estimation-calculator'],
  checked: '2026-12-13',
  sources: [
    { title: "Redis: Sorted sets", url: "https://redis.io/docs/latest/develop/data-types/sorted-sets/", supports: "Equal scores are ordered lexicographically; sorted sets suit leaderboards" },
    { title: "Redis: ZADD", url: "https://redis.io/docs/latest/commands/zadd/", supports: "Hash table plus skip list, O(log N) updates, GT option, exact integers only up to 2^53" },
    { title: "Redis source: t_zset.c", url: "https://raw.githubusercontent.com/redis/redis/unstable/src/t_zset.c", supports: "Skip-list links store spans, which is how rank is computed" },
    { title: "Redis: Persistence", url: "https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/", supports: "RDB and AOF, fsync every second, fork cost of snapshots" },
    { title: "Redis: Replication", url: "https://redis.io/docs/latest/operate/oss_and_stack/management/replication/", supports: "Replication is asynchronous by default" },
    { title: "Redis: Benchmarks", url: "https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/benchmarks/", supports: "Command execution is mostly single-threaded; throughput on the order of 100,000 requests per second" },
    { title: "Redis: Cluster specification", url: "https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/", supports: "Keys map to hash slots; hash tags keep related keys in one slot" },
    { title: "Redis: UNLINK", url: "https://redis.io/docs/latest/commands/unlink/", supports: "UNLINK reclaims memory in a different thread" }
  ]
});
