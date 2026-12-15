SDH.addTopic({
  id: 'cs-news-feed',
  track: 'case-studies',
  kind: 'case-study',
  title: 'Design a News Feed',
  subtitle: 'Show each user a fast, personalised stream of posts from the people they follow, even when one account has 100 million followers.',
  level: 2,
  minutes: 55,
  importance: 3,
  tags: ['feed', 'fan-out', 'redis', 'ranking', 'pagination', 'caching', 'hybrid'],
  prereqs: ['back-of-envelope', 'caching-fundamentals', 'sharding-partitioning'],
  related: ['cs-twitter', 'cs-instagram', 'distributed-cache', 'cache-strategies', 'message-queues', 'kafka-deep-dive', 'id-generation', 'resharding-hotspots', 'cs-notification-system'],
  summary: 'The news feed is the canonical read-heavy fan-out problem. You will compare fan-out on write (push), fan-out on read (pull) and the hybrid used in practice, store pre-computed feeds as Redis sorted sets of post ids, rank candidates in a multi-stage pipeline, paginate with stable cursors and inject ads, then stress the design with celebrity accounts and cold caches.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "We are designing the home feed of a social network: the screen that opens when you launch the app and shows recent posts from people and pages you follow, newest or most relevant first, with infinite scroll. Users post text and media, follow and unfollow each other, and expect the feed to load in a couple of hundred milliseconds even though the answer depends on hundreds of other people's activity." },
        { t: 'p', text: "The feed is the most-asked 'fan-out' question because the core tension is easy to state and hard to resolve. A user reads their feed far more often than anyone posts, so the read path must be nearly free. But a post by one person must appear in thousands, sometimes millions, of other people's feeds. Whoever does the work of connecting a post to its readers, the writer at post time or the reader at read time, pays a cost that is proportional to a number we do not control: followers per author on one side, followees per reader on the other." },
        { t: 'p', text: "Interviewers use this problem to see whether you can reason about asymmetric workloads, pick a storage shape for a derived view, and degrade gracefully when one input (a celebrity) breaks your average-case assumptions. The same machinery appears in [[cs-twitter]] (timelines), [[cs-instagram]] (photo feed) and [[cs-notification-system]] (fan-out of events). We will build the generic feed here and keep media handling, search and messaging out of scope." },
        { t: 'callout', kind: 'interview', title: 'The 30-second version', text: "Hybrid fan-out. On post, push the post id into the feeds of followers who are active, stored as a capped Redis sorted set per user. Accounts above a follower threshold are not pushed; their recent posts are pulled and merged at read time. Reads fetch the id list, merge celebrity posts, hydrate from a post cache, rank the top few hundred candidates and return a cursor-paginated page. Everything derived is rebuildable from the source-of-truth post and follow tables." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and scope',
      blocks: [
        { t: 'p', text: "State requirements before drawing anything. Requirements pick the design: if the feed had to be strictly chronological and consistent to the second, we would choose differently than if staleness of a few seconds is fine. Say the assumptions out loud and ask the interviewer to correct them." },
        { t: 'table', head: ['Type', 'Requirement', 'Why it matters'], rows: [
          ['Functional', 'A user can publish a post (text plus optional media reference).', 'The write that triggers all fan-out.'],
          ['Functional', 'A user can follow and unfollow another user.', 'Defines the graph the feed is derived from; unfollow must remove content.'],
          ['Functional', 'A user can open a home feed: posts from followees, paginated, infinite scroll.', 'The hot read path.'],
          ['Functional', 'Feed order is ranked by relevance (v1: reverse-chronological with a pluggable ranker).', 'Decides whether we store scores or just time.'],
          ['Functional', 'A user can delete their own post, and it disappears from other feeds.', 'Forces a removal story for derived data.'],
          ['Functional', 'Sponsored posts are injected into the feed at fixed slots.', 'Ads must not break pagination.'],
          ['Non-functional', 'Feed load p99 under 300 ms; post visible to followers within about 5 seconds (typically 1-2).', 'Eventual consistency is acceptable; speed is not negotiable.'],
          ['Non-functional', 'Availability over consistency: a slightly stale feed is better than an error page.', 'AP-leaning choices, see [[cap-theorem]] and [[consistency-models]].'],
          ['Non-functional', 'Read-heavy: feed reads outnumber posts by 30-50 to 1.', 'Optimise the read path, pay on write.'],
          ['Non-functional', 'Durable posts; derived feeds may be lost and rebuilt.', 'Redis feeds are a cache of a computable view.'],
          ['Non-functional', 'Graceful under skew: one account may have 100M followers.', 'The hot-key and fan-out explosion requirement.']
        ], caption: 'FR and NFR table for the feed.' },
        { t: 'h', text: 'Explicit scope cuts' },
        { t: 'list', ordered: false, items: [
          'Media upload and transcoding: we store a media id on the post and assume an upload service and [[cdn]] exist (see [[cs-instagram]] and [[cs-youtube-netflix]]).',
          'Search, hashtags, trending topics (see [[cs-twitter]]).',
          'Comments, likes and their counters; we only read a precomputed counter at hydration time.',
          'Push notifications for new posts (see [[cs-notification-system]]).',
          'Machine-learning model training: we describe the serving pipeline and its inputs, not how models are built.',
          'Groups, pages, stories, and friend suggestions.'
        ] },
        { t: 'h', text: 'Clarifying questions worth asking' },
        { t: 'list', ordered: false, items: [
          'Is the graph symmetric (friends, Facebook) or asymmetric (follow, Twitter)? Asymmetric graphs have far more skewed follower counts.',
          'Chronological or ranked? Ranked means we need candidate generation and a scoring step; chronological lets the feed store be the final answer.',
          'How fresh must a post be? Within seconds, or within a minute? This sets the fan-out latency budget.',
          'What is the distribution of follower counts? Ask for the maximum and for the share of users above, say, 10,000 followers. The answer decides whether pure push is viable.',
          'Do users need to scroll back forever, or is a few hundred items of history enough? Almost always the latter, and it bounds feed storage.'
        ] },
        { t: 'callout', kind: 'note', title: 'Assumptions we will use', text: "200M daily active users (DAU), average 200 followees, 10 feed page requests per user per day, 0.25 posts per DAU per day, a 20-item page. A tiny fraction of accounts have more than 10,000 followers, but they own roughly 30% of all follow edges." }
      ]
    },
    {
      id: 'estimation',
      title: 'Capacity estimation',
      blocks: [
        { t: 'p', text: "We need four numbers: read QPS, post QPS, fan-out write rate and the memory to hold pre-computed feeds. The method is the one from [[back-of-envelope]]: round aggressively, show every step, and finish with consequences for the design." },
        { t: 'calc', title: 'Back-of-envelope: news feed', lines: [
          { label: 'Daily active users (DAU)', expr: 'assumption', result: '200M = 2e8' },
          { label: 'Feed page requests per day', expr: '2e8 x 10', result: '2e9 /day' },
          { label: 'Average feed read QPS', expr: '2e9 / 86,400', result: '~23,150 /s (23k)' },
          { label: 'Peak feed read QPS (3x)', expr: '23.15k x 3', result: '~69,400 /s (about 70k)' },
          { label: 'New posts per day', expr: '2e8 x 0.25', result: '5e7 /day' },
          { label: 'Average post write QPS', expr: '5e7 / 86,400', result: '~580 /s' },
          { label: 'Peak post write QPS (3x)', expr: '580 x 3', result: '~1,740 /s' },
          { label: 'Read : write ratio (page requests to posts)', expr: '2e9 / 5e7', result: '40 : 1' },
          { label: 'Naive push: feed inserts per day (200 followers each)', expr: '5e7 x 200', result: '1e10 /day' },
          { label: 'Naive push: average insert rate', expr: '1e10 / 86,400', result: '~115,700 /s' },
          { label: 'Hybrid push (celebrity edges, 30%, are pulled)', expr: '1e10 x 0.7', result: '7e9 /day' },
          { label: 'Hybrid average insert rate', expr: '7e9 / 86,400', result: '~81,000 /s' },
          { label: 'Hybrid peak insert rate (3x)', expr: '81k x 3', result: '~243,000 /s' },
          { label: 'Naive pull: followee lookups per second at average read load', expr: '23,150 x 200', result: '~4.63M /s' },
          { label: 'Feed cache entries: 500 ids per user, 200M users', expr: '2e8 x 500', result: '1e11 entries' },
          { label: 'Feed cache memory at ~100 B per sorted-set entry', expr: '1e11 x 100 B', result: '1e13 B = 10 TB' },
          { label: 'With one replica, 48 GB usable per 64 GB node', expr: '20,000 GB / 48 GB', result: '~417 nodes' },
          { label: 'Compact alternative: 8-byte ids only', expr: '1e11 x 8 B', result: '8e11 B = 800 GB' },
          { label: 'Post storage per day (1 KB per post, text and metadata)', expr: '5e7 x 1 KB', result: '50 GB /day' },
          { label: 'Post storage for 5 years, x3 replication', expr: '50 GB x 365 x 5 x 3', result: '~274 TB' },
          { label: 'Egress: 20 hydrated posts x 2 KB per page', expr: '23,150 x 40 KB', result: '~0.93 GB/s = 7.4 Gbps avg; ~22 Gbps peak' },
          { label: 'Hot post cache: last 2 days of posts', expr: '1e8 x 1 KB', result: '~100 GB' }
        ], note: "Assumptions are stated above; media bytes are served by the CDN and excluded. Consequences: (1) 23k average and 70k peak read QPS with a 40:1 read/write ratio means we must precompute the feed, not assemble it per request; pure pull would need 4.6 million followee lookups per second. (2) Pure push is 115k inserts/s on average, which is fine for a queue-fed worker fleet, but the average hides skew: a single 50M-follower author causes 50M inserts for one post, so we need a celebrity cutoff. (3) The feed cache is the large fixed cost, about 10 TB as sorted sets or under 1 TB with compact encoding, so we cache only active users, cap the list at a few hundred items and rebuild on a miss. (4) Posts themselves are tiny (274 TB over five years), so a sharded store is comfortable; the hard part is the derived data, not the source of truth." },
        { t: 'viz', id: 'estimation-calculator', caption: 'Change DAU, actions per user and payload size to see how read QPS, fan-out rate and cache memory move.' }
      ]
    },
    {
      id: 'api',
      title: 'API design',
      blocks: [
        { t: 'p', text: "Keep the public surface small and boring. Clients authenticate with a bearer token (OAuth2 access token, see [[authn-authz]]) and every request is behind an [[api-gateway]] that terminates TLS, rate limits per user ([[rate-limiting-algorithms]]) and attaches the resolved user id. Write endpoints accept an idempotency key so a retry after a mobile network drop does not create two posts (see [[idempotency-exactly-once]])." },
        { t: 'code', lang: 'text', code: "POST /v1/posts\nAuthorization: Bearer <token>\nIdempotency-Key: 7c1f0a3e-5b4a-4a52-9a86-1d7d2f9a6f10\nContent-Type: application/json\n\n{ \"text\": \"Shipped the new release\", \"media_ids\": [\"m_8812\"], \"visibility\": \"followers\" }\n\n201 Created\n{ \"post_id\": \"1823746519283712000\", \"author_id\": \"u_42\", \"created_at\": \"2026-12-13T09:14:02Z\" }", caption: 'Create a post. post_id is a time-sortable 64-bit id (see [[id-generation]]).' },
        { t: 'code', lang: 'text', code: "GET /v1/feed?limit=20&cursor=eyJzIjoiZmQ0YyIsIm8iOjIwfQ\nAuthorization: Bearer <token>\n\n200 OK\n{\n  \"items\": [\n    { \"post_id\": \"1823746519283712000\", \"author\": { \"id\": \"u_42\", \"name\": \"Asha\", \"avatar\": \"https://cdn.example/a/42.jpg\" },\n      \"text\": \"Shipped the new release\", \"media\": [{ \"url\": \"https://cdn.example/m/8812.jpg\", \"w\": 1080, \"h\": 720 }],\n      \"like_count\": 128, \"comment_count\": 9, \"liked_by_me\": false, \"created_at\": \"2026-12-13T09:14:02Z\", \"kind\": \"organic\" },\n    { \"post_id\": \"ad_5521\", \"kind\": \"sponsored\", \"text\": \"...\", \"impression_token\": \"it_9f2...\" }\n  ],\n  \"next_cursor\": \"eyJzIjoiZmQ0YyIsIm8iOjQwfQ\",\n  \"has_more\": true\n}", caption: 'Read a page of the home feed. The cursor is opaque to clients.' },
        { t: 'code', lang: 'text', code: "PUT    /v1/users/u_99/following/u_42     -> 204 No Content   (follow, idempotent by design)\nDELETE /v1/users/u_99/following/u_42     -> 204 No Content   (unfollow)\nDELETE /v1/posts/1823746519283712000     -> 204 No Content   (author only)\nGET    /v1/users/u_42/posts?limit=20&cursor=...     (profile page, author timeline, not the home feed)", caption: 'Graph and deletion endpoints. PUT and DELETE are naturally idempotent.' },
        { t: 'h', text: 'Pagination: why cursors, not offsets' },
        { t: 'p', text: "An offset ('give me items 40 to 60') breaks on a live feed. If three new posts arrive while the user is reading, offset 40 now points three items later and the user sees duplicates; if a post is deleted they skip one. A cursor encodes a position in a stable ordering instead. For a chronological feed the cursor is (timestamp, post_id) of the last item returned, and the query is 'items strictly older than this'. Because ids are time-sortable and embed their timestamp, the last id alone is enough for the client to send back." },
        { t: 'p', text: "A ranked feed has no stable sort key, because scores change as engagement arrives. The standard answer is a **feed session**: when the user opens the feed, the ranker produces an ordered list of, say, 200 post ids and stores it for 10 minutes under a session id. The cursor encodes the session id and an offset into that frozen list. Scrolling is stable and cheap, pull-to-refresh starts a new session, and cursors are opaque so we can change the encoding later." },
        { t: 'h', text: 'Errors and degradation' },
        { t: 'list', ordered: false, items: [
          '401 for an expired token, 429 with Retry-After when rate limited, 400 for a malformed or expired cursor (client restarts from the top).',
          'A feed request should almost never return 5xx. If the ranker or ad service times out, return the unranked or ad-free list with a 200. Degrade the content, not the response; see [[timeouts-load-shedding]].',
          'Post creation returns 201 only after the post is durably stored; fan-out happens asynchronously after the response, so the author sees their own post immediately via a read-your-writes merge (covered later).'
        ] }
      ]
    },
    {
      id: 'data-model',
      title: 'Data model and storage choices',
      blocks: [
        { t: 'p', text: "There are two kinds of data. **Source of truth**: posts, the follow graph, users. **Derived views**: per-user feeds, counters, ranked lists. Source-of-truth tables must be durable and consistent per row; derived views can be lost, because we can recompute them. Keeping that line sharp makes every later decision easier." },
        { t: 'table', head: ['Table / key', 'Fields', 'Primary / partition key', 'Access pattern'], rows: [
          ['posts', 'post_id (time-sortable 64-bit), author_id, text, media_ids, created_at, visibility, deleted', 'partition by post_id (hash)', 'Point lookup by id for hydration, batch multi-get of 20-200 ids'],
          ['user_posts', 'author_id, post_id', 'partition key author_id, clustering post_id DESC', 'Profile page and celebrity pull: latest N posts by author'],
          ['follows (forward)', 'follower_id, followee_id, created_at', 'partition key follower_id', 'Who do I follow (read-time pull, unfollow cleanup)'],
          ['followers (reverse)', 'followee_id, follower_id, created_at', 'partition key followee_id', 'Fan-out: who gets this post. Paged scan, can be 50M rows for one key'],
          ['users', 'user_id, name, avatar, follower_count, is_celebrity, last_active_at', 'partition by user_id', 'Hydration and the celebrity flag'],
          ['feed:{user_id}  (Redis ZSET)', 'member = post_id, score = creation time in ms', 'hash of user_id across Redis shards', 'ZADD on fan-out, ZREVRANGEBYSCORE for a page, capped at ~500'],
          ['post:{post_id}  (Redis hash/string)', 'serialized hydrated post (cache-aside)', 'hash of post_id', 'Multi-get during hydration'],
          ['counters:{post_id}', 'like_count, comment_count', 'hash of post_id', 'Updated by an event stream, read at hydration']
        ], caption: 'Entities and access patterns. The follow graph is stored twice on purpose.' },
        { t: 'h', text: 'Why these databases' },
        { t: 'p', text: "The posts and follow tables have simple, key-based access patterns, enormous row counts, and no multi-row transactions. That favours a wide-column or key-value store with horizontal partitioning (Cassandra, DynamoDB, or a sharded relational database, as Facebook did with MySQL and Instagram with PostgreSQL). A single-node relational database cannot hold the reverse follow table (billions of edges) and cannot serve 70k read QPS of hydration, so we would be sharding it anyway; see [[sql-vs-nosql]], [[nosql-types]] and [[db-selection-guide]]. For the graph at Facebook scale the real system is TAO, a sharded, cached graph store on top of MySQL, and it is worth naming in an interview." },
        { t: 'compare', title: 'Primary store for posts and follow edges', items: [
          { name: 'Sharded MySQL / Postgres', pros: ['Strong per-row ACID, secondary indexes, familiar operations', 'Proven at large scale with a cache in front (TAO-style)'], cons: ['Resharding and cross-shard queries are your problem', 'Reverse-follow scans for celebrities need careful partitioning'], useWhen: 'Team already operates it and needs rich queries over posts.' },
          { name: 'Wide-column (Cassandra / DynamoDB)', pros: ['Partition-key access with linear scale-out', 'Writes are cheap, multi-region replication is built in'], cons: ['No joins, query-per-table design (we denormalise twice for follows)', 'Large partitions for celebrities need bucketing'], useWhen: 'Access patterns are known and write throughput dominates. Our default.' },
          { name: 'Graph database', pros: ['Natural traversal queries (friends of friends)'], cons: ['Rarely scales horizontally to billions of edges at feed latencies', 'We only need one-hop edges, which a key-value layout already serves'], useWhen: 'Recommendation and multi-hop queries, not the feed itself.' }
        ] },
        { t: 'h', text: 'Why the follow graph is stored twice' },
        { t: 'p', text: "Fan-out needs 'all followers of X' (scan by followee_id); pulling and unfollow cleanup need 'everyone X follows' (scan by follower_id). A single table can serve only one of those with a partition-key lookup, so we keep two denormalised tables and update both on follow and unfollow. The write is not atomic across two partitions; we make follow a small idempotent saga (first record the intent on a durable queue, keyed by the follower and followee pair so follow and unfollow stay in order, then write both edges and retry until both succeed) and treat a briefly missing reverse edge as eventual consistency. See [[saga-pattern]] and [[outbox-pattern]]." },
        { t: 'h', text: 'Sharding keys and the hot-partition trap' },
        { t: 'list', ordered: false, items: [
          'posts: hash of post_id. Time-sortable ids would create a hot shard if we range-partitioned on them (all new writes hit one range), so hash the id for placement even though the id itself sorts by time. See [[sharding-partitioning]] and [[consistent-hashing]].',
          'feeds: hash of user_id. Each feed is read and written as a whole, so it should live on one node; a user is never split.',
          'followers (reverse): key by followee_id plus a bucket number (0..B-1) for accounts above a threshold, so a 50M-row partition is spread across B partitions that can be scanned in parallel.',
          'Do not shard by author for posts: a celebrity would make one shard the hottest in the fleet. Author lookups use the separate user_posts index table instead.'
        ] },
        { t: 'callout', kind: 'tip', text: "Say the sentence 'the feed store is a cache of a computable view' early. It justifies using Redis without replication guarantees for durability, and it tells the interviewer you know what must be durable and what need not be." }
      ]
    },
    {
      id: 'high-level-design',
      title: 'High-level design',
      blocks: [
        { t: 'p', text: "We evolve the design in three steps so each component earns its place: a naive version that works but does not scale, a scaled version that precomputes feeds, and a hardened version that survives celebrities and failures." },
        { t: 'h', text: 'Step 1: naive fan-out on read (pull)' },
        { t: 'p', text: "On every feed request: load the list of people I follow (200 ids), fetch each one's latest few posts, merge by time, take the top 20. Nothing is precomputed, so there is no fan-out cost and nothing to invalidate. For a user with 200 followees it is 200 lookups per page, or 4.6 million per second at average load. It fits a prototype; it fails the 300 ms budget because the response time is the slowest of 200 parallel reads (tail latency amplification) and the database sees a 200x multiplier on read QPS." },
        { t: 'h', text: 'Step 2: fan-out on write (push)' },
        { t: 'p', text: "Flip it. When Asha posts, we immediately look up her followers and insert the post id into each follower's precomputed feed. Reading a feed is now one sorted-set range query: O(log N + 20). The cost moved to write time and is proportional to Asha's follower count. For ordinary users (200 followers) that is trivial. For an account with 50M followers, one post becomes 50M writes that take minutes, clog the queues and delay everyone else's posts. That is the celebrity problem." },
        { t: 'viz', id: 'feed-fanout', caption: 'Compare push, pull and hybrid as follower counts grow. Watch the cost per post and per read for each strategy and find the follower count where push stops being viable.' },
        { t: 'compare', title: 'Fan-out strategies', items: [
          { name: 'Fan-out on write (push)', pros: ['Feed read is one cheap lookup, p99 is tiny and predictable', 'Precomputation can be done off the critical path in batches'], cons: ['Write amplification equals follower count: 50M for one celebrity post', 'Wastes work on inactive followers who never open the app', 'Unfollow and delete must touch many derived lists'], useWhen: 'Read-heavy with modest follower counts.' },
          { name: 'Fan-out on read (pull)', pros: ['No write amplification, nothing derived to keep consistent', 'Always fresh, deletes and unfollows apply instantly'], cons: ['Read latency and database load scale with followees', 'Expensive for heavy users who follow thousands'], useWhen: 'Small graphs, or only for the few accounts too big to push.' },
          { name: 'Hybrid (push for most, pull for celebrities)', pros: ['Bounded write amplification', 'Reads stay cheap: one list plus a handful of celebrity lookups'], cons: ['Two code paths and a merge step', 'A threshold to tune and to flip accounts across (promotion and demotion)'], useWhen: 'Any real network with skewed follower counts. Our choice.' }
        ] },
        { t: 'h', text: 'Step 3: hybrid with a hardened pipeline' },
        { t: 'diagram', caption: 'Full architecture. Writes are asynchronous after the post is durable; reads merge a precomputed feed with pulled celebrity posts, then hydrate and rank.', dir: 'LR',
          nodes: [
            { id: 'c', label: 'Mobile / web client', kind: 'client' },
            { id: 'gw', label: 'API gateway', kind: 'gateway', sub: 'auth, rate limit' },
            { id: 'post', label: 'Post service', kind: 'service' },
            { id: 'pdb', label: 'Posts store', kind: 'db', sub: 'sharded, durable' },
            { id: 'q', label: 'Fan-out queue', kind: 'queue', sub: 'Kafka, by author' },
            { id: 'fw', label: 'Fan-out workers', kind: 'worker' },
            { id: 'graph', label: 'Follow graph', kind: 'db', sub: 'followers / follows' },
            { id: 'feedc', label: 'Feed cache', kind: 'cache', sub: 'Redis ZSET per user' },
            { id: 'feed', label: 'Feed service', kind: 'service', sub: 'merge, hydrate' },
            { id: 'pc', label: 'Post + counter cache', kind: 'cache' },
            { id: 'rank', label: 'Ranking service', kind: 'service' },
            { id: 'ads', label: 'Ads service', kind: 'external' }
          ],
          edges: [
            { from: 'c', to: 'gw', label: 'HTTPS' },
            { from: 'gw', to: 'post', label: 'POST /posts' },
            { from: 'post', to: 'pdb', label: 'write' },
            { from: 'post', to: 'q', label: 'PostCreated' },
            { from: 'q', to: 'fw' },
            { from: 'fw', to: 'graph', label: 'page followers' },
            { from: 'fw', to: 'feedc', label: 'ZADD' },
            { from: 'gw', to: 'feed', label: 'GET /feed' },
            { from: 'feed', to: 'feedc', label: 'read ids' },
            { from: 'feed', to: 'pc', label: 'hydrate' },
            { from: 'feed', to: 'rank', label: 'score' },
            { from: 'feed', to: 'ads', label: 'slots' },
            { from: 'pc', to: 'pdb', label: 'miss', dashed: true }
          ] },
        { t: 'h', text: 'Write flow: publish a post' },
        { t: 'sequence', caption: 'Post creation and asynchronous fan-out.', actors: [
          { id: 'c', label: 'Client' }, { id: 'p', label: 'Post service' }, { id: 'db', label: 'Posts store' }, { id: 'k', label: 'Fan-out queue' }, { id: 'w', label: 'Fan-out worker' }, { id: 'g', label: 'Follow graph' }, { id: 'f', label: 'Feed cache' }
        ], steps: [
          { from: 'c', to: 'p', text: 'POST /posts with Idempotency-Key' },
          { from: 'p', to: 'db', text: 'INSERT post (id from Snowflake generator)', note: 'durable before we acknowledge' },
          { from: 'p', to: 'k', text: 'publish PostCreated(post_id, author_id)', note: 'via change data capture or an outbox so the event cannot be lost' },
          { from: 'p', to: 'c', text: '201 Created', dashed: true },
          { from: 'k', to: 'w', text: 'consume event (partition by author_id)' },
          { from: 'w', to: 'g', text: 'author is below threshold? page followers 1000 at a time' },
          { from: 'g', to: 'w', text: 'follower ids (skip inactive 30+ days)', dashed: true },
          { from: 'w', to: 'f', text: 'ZADD feed:{follower} score=created_ms member=post_id (pipelined, batched per Redis shard)', note: 'then ZREMRANGEBYRANK to cap at 500' }
        ] },
        { t: 'steps', title: 'Narration of the write path', items: [
          { title: 'Durability first', text: 'The post service stores the post in the sharded posts store and returns 201. The author never waits for fan-out. If anything after this point fails, the post still exists and a retry or rebuild can recover the feeds.' },
          { title: 'Event via the outbox', text: 'The event is published from the posts table change stream ([[change-data-capture]]), or, if posts live in SQL, written in the same transaction as the post (transactional [[outbox-pattern]]), so the post and its event cannot diverge. A wide-column store cannot transact across the post row and a separate outbox partition. The Idempotency-Key is claimed together with the chosen post_id before writing, so a retry reuses the id and finishes any missing write. Consumers see at-least-once delivery, so every fan-out step must be idempotent (ZADD of the same member is).' },
          { title: 'Partition by author', text: 'Events are keyed by author_id on [[kafka-deep-dive]]. All posts by one author go to one partition and are fanned out in order; a slow celebrity cannot block other authors if we also route large authors to a separate topic with its own workers (see scaling).' },
          { title: 'Page through followers', text: 'The worker reads the reverse follow table in pages, filters out users inactive for 30 days (their feed is rebuilt on return), groups follower ids by their Redis shard and issues pipelined ZADD commands, then trims each list to 500. Batching per shard turns 200 round trips into a handful.' },
          { title: 'Celebrity check', text: 'If the author has more than the threshold (we use 10,000 followers; see deep dive 1), the worker skips fan-out entirely. The post is only in the posts store and the author index, and readers pull it.' }
        ] },
        { t: 'h', text: 'Read flow: open the feed' },
        { t: 'sequence', caption: 'Feed read: merge precomputed ids with pulled celebrity posts, hydrate, rank, inject ads.', actors: [
          { id: 'c', label: 'Client' }, { id: 'fs', label: 'Feed service' }, { id: 'fc', label: 'Feed cache' }, { id: 'u', label: 'Graph / user cache' }, { id: 'pc', label: 'Post cache' }, { id: 'r', label: 'Ranker' }, { id: 'ad', label: 'Ads service' }
        ], steps: [
          { from: 'c', to: 'fs', text: 'GET /feed?limit=20 (no cursor: new session)' },
          { from: 'fs', to: 'fc', text: 'ZREVRANGE feed:{me} 0 399 (candidate ids)' },
          { from: 'fs', to: 'u', text: 'which celebrities do I follow? (cached list, usually under 30)' },
          { from: 'fs', to: 'pc', text: 'latest posts of those celebrities (author timeline cache)' },
          { from: 'fs', to: 'pc', text: 'multi-get hydrate ~450 candidate posts + counters', note: 'misses fall through to the posts store' },
          { from: 'fs', to: 'r', text: 'score top candidates (deadline 60 ms)' },
          { from: 'r', to: 'fs', text: 'ordered ids', dashed: true },
          { from: 'fs', to: 'ad', text: 'request ad candidates for slots 4, 9, 14 (deadline 50 ms)' },
          { from: 'fs', to: 'c', text: '20 items + next_cursor (session id, organic offset)', dashed: true }
        ] },
        { t: 'steps', title: 'Narration of the read path', items: [
          { title: 'Candidate ids', text: 'One ZREVRANGE returns up to 400 precomputed ids from the user feed. This is the pushed part: posts from ordinary authors.' },
          { title: 'Merge celebrity posts (pull)', text: "The feed service knows which of the user's followees are above the threshold (a small, heavily cached list, usually fewer than 30). It fetches each celebrity's latest posts from an author timeline cache and merges them by id (time). The pulled part costs about 30 cache reads, not 200 database reads." },
          { title: 'Hydrate', text: 'Ids are not posts. A batched multi-get against the post cache returns text, media references, author profile and counters; misses fall through to the sharded store ([[cache-strategies]] cache-aside). Deleted or blocked posts are filtered here, which is also how deletion works without touching every feed.' },
          { title: 'Rank', text: 'The ranker scores candidates (deep dive 2) with a hard deadline. If it times out, we fall back to reverse-chronological order, so the user still gets a page.' },
          { title: 'Inject ads and paginate', text: 'Sponsored items fill fixed slots after ranking, with their own deadline. The service stores the ordered organic id list under a session id for 10 minutes and returns page 1. The cursor offset counts organic ids only, so if 3 ads filled a 20-item page the next offset is 17.' }
        ] },
        { t: 'callout', kind: 'tip', title: 'Read-your-own-write', text: "A user who just posted expects to see the post at the top of their own feed instantly, even though fan-out is asynchronous and the author is not a follower of themselves. The feed service always merges the author's own latest posts at read time (the same cheap pull used for celebrities). See [[replication-lag-patterns]]." }
      ]
    },
    {
      id: 'deep-dive-1',
      title: 'Deep dive 1: fan-out strategy, the celebrity threshold and feed storage',
      blocks: [
        { t: 'p', text: "This is the heart of the question. We have already chosen hybrid; the interview is about defending the details: where the cut is, what happens when an account crosses it, and what exactly we store." },
        { t: 'h', text: 'Choosing the threshold' },
        { t: 'p', text: "Consider the cost of pushing one post as F inserts, versus the cost of pulling that author on every read of every follower. With R follower reads per day, pull costs R lookups against an author timeline cache (cheap, single key) while push costs F inserts into F feed lists (cheap each, but F can be huge and most targets may be inactive). When F is small relative to R, push wins because it amortises one write over many reads. When F is enormous, the write blast radius (latency, queue head-of-line blocking, memory churn in Redis) dominates, and pulling a single hot key through a cache is far cheaper." },
        { t: 'p', text: "A practical rule: choose the threshold so that the worst-case push finishes within the freshness budget. With 81k average and about 250k peak inserts per second across the fleet, a 10,000-follower author's post costs 10,000 inserts, about 0.04 seconds of the fleet's peak capacity, fine. A 5M-follower author costs 5M inserts, 20 seconds of the entire fleet's peak capacity for one post, which would starve everyone else. So the cut belongs somewhere between 10k and 100k; start at 10k and tune using the measured delay of the p99 fan-out job." },
        { t: 'compare', title: 'Where to put the cutoff', items: [
          { name: 'Low (about 1,000 followers)', pros: ['Smallest write amplification', 'Fan-out queue stays shallow'], cons: ['Many accounts become pull-only, so every read merges many authors', 'Read-time cost grows with the number of such accounts followed'], useWhen: 'Write capacity is the scarce resource.' },
          { name: 'Medium (10,000 to 100,000)', pros: ['Only a tiny fraction of accounts are pull-only', 'Typical user follows fewer than 30 of them, so merge is cheap'], cons: ['A burst of mid-size authors still creates sizeable spikes'], useWhen: 'Default. Tune with production data.' },
          { name: 'No cutoff (pure push)', pros: ['Single code path'], cons: ['One celebrity post can delay the whole system for minutes'], useWhen: 'Small networks only.' }
        ] },
        { t: 'h', text: 'Promotion and demotion' },
        { t: 'p', text: "Accounts cross the threshold in both directions. When an account crosses upward its existing posts are already in followers' feeds; that is harmless, since duplicates dedupe on post id. New posts are no longer pushed, and the feed service now pulls them. When it crosses downward (rare), a one-off backfill pushes the author's recent posts to followers. Use hysteresis (promote at 10,000, demote at 8,000) so accounts near the line do not flap." },
        { t: 'h', text: 'Skip inactive followers' },
        { t: 'p', text: "Most followers of a mid-size account are not online today. Pushing to users who have not opened the app in 30 days wastes memory and writes. Keep a last_active_at bucket and skip stale users. When one returns, the feed service sees a missing or empty feed list and **rebuilds it by pull** (the naive algorithm), writes it back, and the user is on the fast path again. The cold path is slow once, then amortised." },
        { t: 'h', text: 'Feed storage: list or sorted set?' },
        { t: 'compare', title: 'Redis structure for a per-user feed', items: [
          { name: 'List (LPUSH, LTRIM, LRANGE)', pros: ['Smallest memory, O(1) push at the head', 'Trivial to reason about'], cons: ['Not idempotent: a retried fan-out inserts duplicates', 'Removing a deleted post is LREM, which scans the whole list', 'Cursor by id needs a scan; only offset paging is natural'], useWhen: 'Strictly append-only, chronological, at-most-once insert.' },
          { name: 'Sorted set (ZADD, ZREVRANGEBYSCORE, ZREMRANGEBYRANK)', pros: ['Idempotent insert: same member twice is one entry', 'Cursor paging by score is native and stable under inserts', 'ZREM removes one post in O(log N); ZREMRANGEBYRANK caps size', 'Score can be a creation time or an upstream relevance hint (not a 64-bit id, which a double cannot hold exactly)'], cons: ['Noticeably more memory than a list (skiplist plus hash)', 'Slightly slower inserts'], useWhen: 'Our choice. At-least-once delivery makes idempotency worth the memory.' },
          { name: 'Custom compact blob of ids', pros: ['Around 8 bytes per entry, 10x less memory', 'Delta-encoded ids compress further'], cons: ['Read-modify-write needs care; no atomic server-side ops', 'You are now building a data structure server'], useWhen: 'Memory cost has become the dominant bill; a later optimisation.' }
        ] },
        { t: 'code', lang: 'text', code: "# fan-out worker, per follower shard, pipelined\n# add only if the key already exists (small Lua: EXISTS then ZADD); a ZADD that creates\n# the key leaves a one-post feed that looks complete and is never rebuilt\nZADD feed:u_99  1792055642000  1823746519283712000         # score = created ms, member = post id\n# Do not use the 64-bit id as the score: scores are doubles, exact only up to 2^53.\nZREMRANGEBYRANK feed:u_99 0 -501                              # keep newest 500\n\n# read, first page candidates (refresh the TTL here, not on fan-out)\nEXPIRE feed:u_99 604800                                        # drop if not read for 7 days\nZREVRANGE feed:u_99 0 399\n\n# read, chronological cursor page: derive the ms score from the last id seen,\n# read inclusively and drop entries already returned that share that millisecond\nZREVRANGEBYSCORE feed:u_99 1792055642000 -inf LIMIT 0 25", caption: 'Core Redis commands. See [[distributed-cache]] for clustering and persistence options.' },
        { t: 'p', text: "Capping the list is a product decision with a technical payoff. Nobody scrolls back 5,000 posts; 500 covers weeks of content for most users, and when the user scrolls past it the feed service falls back to the pull path (author timelines) to keep going. The cap bounds memory per user, which is what makes the 10 TB estimate finite." },
        { t: 'callout', kind: 'warn', title: 'Redis is not the source of truth', text: "If a feed shard is lost or evicted, the user's feed is rebuilt by pull on their next read, and a rebuild is rate limited so a failed shard cannot trigger a stampede on the posts store (see [[cache-pitfalls]]). Persistence on the feed cache is optional; replication gives faster failover, not durability." }
      ]
    },
    {
      id: 'deep-dive-2',
      title: 'Deep dive 2: ranking pipeline, hydration, ads and cache warm-up',
      blocks: [
        { t: 'h', text: 'A staged ranking pipeline' },
        { t: 'p', text: "Scoring every candidate with a heavy machine-learning model for every request is far too slow: 450 candidates times 70k requests per second is 31 million model evaluations per second. So the pipeline narrows in stages, each cheaper per item than the next one is expensive." },
        { t: 'steps', title: 'Ranking funnel', items: [
          { title: 'Candidate generation', text: 'Union of the pushed ids (up to 400), pulled celebrity posts and the user own recent posts: about 450 candidates. This stage is pure retrieval, no scoring.' },
          { title: 'Filter', text: 'Drop deleted posts, blocked or muted authors, posts the user already saw (a per-user seen set, often a Bloom filter, see [[probabilistic-structures]]), and policy violations. Filtering before scoring saves model time.' },
          { title: 'Light ranker', text: 'A cheap model (logistic regression or a tiny tree ensemble on pre-joined features such as author affinity, recency, post type) scores all remaining candidates and keeps the best 100-200.' },
          { title: 'Heavy ranker', text: 'A larger neural model scores only the survivors. It predicts probabilities of like, comment, share and dwell time and combines them with business weights into one score. Hard deadline of 60 ms; on timeout use the light ranker scores.' },
          { title: 'Re-rank and policy', text: 'Rules that models do not capture: do not show five posts from one author in a row, mix media and text, apply integrity demotions, boost fresh posts slightly. Then take the top 200 as the session list.' }
        ] },
        { t: 'p', text: "Features for these models come from a **feature store** with an online side (low latency key-value lookups of per-user and per-author statistics) and an offline side (the same features computed in batch for training). Keeping the two consistent is its own problem and is why 'we log the features at serving time and train on the logs' is the standard answer. The serving feature fetch is another cache-heavy read, so the ranker is a separate service with its own capacity and its own deadline." },
        { t: 'h', text: 'Hydration without melting the database' },
        { t: 'p', text: "Ranking needs post bodies and counters; the response needs author profiles. Do this with batched multi-gets, never one call per post. A feed page touches about 450 post ids; with a 95% hit rate in the post cache, that is about 22 misses falling through to the store, and the miss path coalesces concurrent requests for the same post (request coalescing or 'single flight', see [[cache-pitfalls]]). Counters (likes, comments) are the hottest and most volatile fields: store them separately with a short TTL or update them from an event stream, so a like does not invalidate the whole post object." },
        { t: 'h', text: 'Ads injection' },
        { t: 'p', text: "Ads are not in the feed store. After ranking, the feed service asks the ads service for candidates for specific slots (for example positions 4, 9 and 14 on a page). The ads service runs its own auction and targeting with a strict deadline; if it misses the deadline the page ships with no ad in that slot. Sponsored items carry an impression token so the click and view events can be attributed later (see [[cs-ad-click-aggregator]]). Slots are defined by position in the final list, so the cursor stays stable: the session list holds only organic ids and the ad slots are filled on each page request relative to the offset." },
        { t: 'h', text: 'Cold start and cache warm-up' },
        { t: 'list', ordered: false, items: [
          'New user or user returning after a long absence: no feed exists. Build it by pull (followed authors, latest 5 each), write the result into the feed store, and serve. Create the key (with a placeholder) before pulling, so posts fanned out during the rebuild are added rather than skipped by the only-if-exists check. Rate limit rebuilds per shard so a Redis restart cannot send a thundering herd to the posts store.',
          'New Redis shard or restart without persistence: warm lazily on demand, and eagerly for the most active users first by replaying recent PostCreated events from the log for the last few hours.',
          'Pre-warm on login: when the app foregrounds, a lightweight call can rebuild a stale feed before the user scrolls.',
          'Post cache: warm by writing a post into the cache when it is created (write-through for new posts), since fresh posts are the ones read most.'
        ] },
        { t: 'callout', kind: 'sde2', text: "Do not claim to know the production ranking model. What interviewers want is the shape: a funnel from cheap to expensive, deadlines with fallbacks at every stage, features logged at serve time, and the observation that quality changes (like a new model) ship behind experiments with A/B measurement of engagement." }
      ]
    },
    {
      id: 'scaling-bottlenecks',
      title: 'Scaling, bottlenecks and failure handling',
      blocks: [
        { t: 'h', text: 'What breaks at 10x and 100x' },
        { t: 'table', head: ['Scale', 'What breaks first', 'Fix'], rows: [
          ['10x (2B DAU-equivalent traffic)', 'Feed cache memory (100 TB) and the fan-out queue lag at peak.', 'Shrink feed entries (compact encoding), cap at 300, cache only users active in the last 7 days, add fan-out partitions and workers, shard Redis by consistent hash.'],
          ['10x', 'Post store hot partitions for viral posts during hydration.', 'In-process (L1) caching of top posts on feed servers, replicate hot keys across cache shards, request coalescing.'],
          ['100x', 'Single-region capacity and cross-continent latency.', 'Multi-region deployment with regional feed caches; see [[multi-region-architecture]]. Fan-out events replicate across regions through the log.'],
          ['100x', 'Fan-out cost of mid-size authors dominates even with the threshold.', 'Lower the threshold, push to only recently active followers, switch most users to tiered freshness (active now: push, otherwise pull on open).']
        ] },
        { t: 'h', text: 'Hot keys' },
        { t: 'p', text: "Two kinds exist. A **hot post** (a celebrity post going viral) is read by millions of feeds; the post cache key takes the load of 100k reads per second, more than a single cache node can serve. Add a small per-server local cache with a 1-5 second TTL, and for the very hottest keys replicate the value under N suffixed keys (post:id#0..#7) and read a random one. A **hot author** is the same problem for the author timeline cache that celebrity pull depends on. A **hot feed** is not a concern, because each user feed is read by one user." },
        { t: 'h', text: 'Fan-out queue backlog' },
        { t: 'p', text: "If workers fall behind, the queue grows and the freshness SLA slips, but nothing is lost. Autoscale workers on consumer lag ([[auto-scaling]], [[dead-letter-backpressure]]). To protect everyone from one large author, route authors above a mid-size cutoff to a separate low-priority topic so a million-follower post cannot starve a 300-follower post that should arrive in a second. Retries with exponential backoff and a dead-letter queue handle poison events." },
        { t: 'h', text: 'Failure handling and graceful degradation' },
        { t: 'list', ordered: false, items: [
          'Redis feed shard down: fail over to the replica; if both are lost, the feed service serves a pull-built feed for affected users (slower but correct) with rebuilds rate limited.',
          'Ranker down or slow: reverse-chronological order. Ads down: no ads. Counter service down: show cached or omit counts. Each dependency has a timeout shorter than the feed deadline and a [[circuit-breaker-bulkhead]].',
          'Posts store partition degraded: serve from the post cache and skip posts that cannot be hydrated rather than failing the page.',
          'Duplicate and out-of-order delivery of fan-out events: harmless, because ZADD by id is idempotent and ordering comes from the score, not arrival order.',
          'Deleting a post: mark it deleted in the posts store and the post cache. Feeds still contain the id, but hydration filters it. Lazy cleanup then removes ids opportunistically (ZREM when a deleted id is encountered). This is far cheaper than a fan-out of deletes.',
          'Unfollow: stop pushing future posts immediately; also filter by current follow set at read time (or accept that old posts from the unfollowed author linger until they age out of the 500-item window) and run a background ZREM sweep for the pair.'
        ] },
        { t: 'h', text: 'Caching layers' },
        { t: 'list', ordered: false, items: [
          'L1: per-server in-process cache for the hottest posts and the user celebrity-followee list (1-5 s TTL).',
          'L2: Redis clusters: feed lists, post objects, counters, author timelines.',
          'Edge: the feed is personalised so the page is not CDN cacheable, but all media and avatars are, with long TTLs and immutable URLs.',
          'Session list: ranked id list for the active scroll session, 10 minutes.'
        ] },
        { t: 'h', text: 'Consistency choices' },
        { t: 'p', text: "Everything derived is eventually consistent: followers may see a post one or two seconds after the author does, and an unfollow takes effect at the next write or read filter. We use strong consistency only where users would notice a bug: the author sees their own post at once (read-your-writes merge), the follow action is visible to the follower on their next request (read from the primary or version the user's own follow set), and a deleted post must stop appearing quickly, which is why delete is enforced at hydration time. See [[consistency-models]] and [[replication-lag-patterns]]." },
        { t: 'h', text: 'Multi-region' },
        { t: 'p', text: "Run each region with its own feed cache and read replicas of the source-of-truth stores, with a home region per user for writes. Post events replicate across regions through the log, and each region fans out locally to followers who live there; this keeps bursts of feed inserts inside each region rather than across the WAN. Feed reads never leave the user's region." },
        { t: 'viz', id: 'consistent-hashing', caption: 'The feed cache is sharded with consistent hashing. Add and remove a node and note how few users lose their cached feeds, which is exactly why we do not use hash-mod-N.' }
      ]
    },
    {
      id: 'tradeoffs-alternatives',
      title: 'Trade-offs and alternatives we did not choose',
      blocks: [
        { t: 'table', head: ['Decision', 'Chosen', 'Alternative', 'Why not the alternative'], rows: [
          ['Fan-out model', 'Hybrid push/pull with threshold', 'Pure push or pure pull', 'Pure push explodes on celebrities; pure pull multiplies read cost by the followee count.'],
          ['Feed storage', 'Redis sorted set of ids', 'Redis list; rows in a database per (user, post)', 'List is not idempotent and cannot remove by id cheaply; a per-user feed table in a database costs 10^11 durable rows and hot-key write amplification for something we can recompute.'],
          ['Store full posts in the feed', 'Ids only, hydrate at read', 'Denormalise full post copies into each feed', 'Edit and delete would need to update every copy; memory grows by an order of magnitude or more.'],
          ['Ordering', 'Ranked with chronological fallback', 'Purely chronological', 'Simpler and predictable, but engagement and spam control suffer. A good answer states the product trade-off and keeps chronological as the degraded mode.'],
          ['Pagination', 'Cursor plus session snapshot', 'Offset paging', 'Duplicates and skips on a live feed; deep offsets are expensive.'],
          ['Freshness vs cost', 'Skip inactive followers on push', 'Push to everyone', 'Wastes the largest share of writes and Redis memory on users who will not open the app.'],
          ['Delivery', 'Queue with at-least-once and idempotent writes', 'Synchronous fan-out inside the post request', 'Couples post latency to follower count and fails the whole request if one shard is slow.'],
          ['Consistency', 'Eventual for feeds, read-your-writes for author', 'Strong consistency everywhere', 'Costs availability and latency for a property users do not perceive.']
        ], caption: 'Decisions and the roads not taken.' },
        { t: 'p', text: "Two further alternatives are worth knowing. **Event-sourced feeds** treat the feed as a materialised view of an event log ([[event-sourcing]], [[cqrs]]); this is the right mental model, because our Redis feed is a read model projected from PostCreated and Follow events. And **pull with a precomputed 'recent posts per author' cache** is a cheaper middle ground for systems with small followee counts, where one mget over 200 author timelines is faster than maintaining 200M feed lists." },
        { t: 'callout', kind: 'interview', text: "If asked 'what would you change for a network where users follow thousands of accounts but followers per account are small?' (a publisher or news reader), invert the choice: pull dominates, because push amplification is tiny but pull per read is huge only if followees are many. Compute the numbers for the new shape and decide, rather than reciting the Twitter answer." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions and answers',
      blocks: [
        { t: 'h', text: '1. A celebrity with 50M followers posts. Walk through exactly what happens.' },
        { t: 'p', text: "The post is written to the posts store and the author timeline cache, the event goes to the log, and the fan-out worker sees that the author is above the threshold and does nothing. Followers' feeds are unchanged. When a follower opens the feed, the feed service pulls this celebrity's latest posts from the (hot, heavily cached) author timeline and merges by id. The spike moves from 50M writes to a read hot key that we protect with local caches and key replication. We may additionally send the post id to a small set of very active followers by a prioritised push." },
        { t: 'h', text: '2. How does a user see a post by someone they just followed?' },
        { t: 'p', text: "Following only affects future pushes, so on follow we run a small backfill job that inserts that author's most recent N posts into the follower's feed (or marks the feed as needing a rebuild). The follow API returns immediately; the backfill is asynchronous and usually completes in under a second." },
        { t: 'h', text: '3. Unfollow and block: how fast must content vanish?' },
        { t: 'p', text: "Enforce at read time because that is where the guarantee can be cheap: the feed service filters candidates against the user's current follow, block and mute sets (small and cached). Feed list cleanup is a background sweep for hygiene, not for correctness." },
        { t: 'h', text: '4. How do you keep a feed consistent when a post is edited?' },
        { t: 'p', text: "Feeds hold ids, not content. An edit updates the post row and invalidates the post cache key; the next hydration shows the new content. This is the reason we avoid copying content into feeds." },
        { t: 'h', text: '5. How would you support a chronological/following-only toggle?' },
        { t: 'p', text: "Same candidate set, different post-processing: skip the heavy ranker and sort by id, and optionally filter to followees only. Because the feed store already holds time-sortable ids, the toggle is a flag on the request, which is another benefit of a layered pipeline." },
        { t: 'h', text: '6. A Redis shard dies at peak. What do users see?' },
        { t: 'p', text: "A replica is promoted within seconds; a few users see errors from that shard during failover, and the client retries. If the replica is stale or both are gone, those users get a pull-built feed (slower, 500-800 ms) and their lists are rebuilt in the background at a controlled rate. The rest of the fleet is unaffected because the cache is partitioned." },
        { t: 'h', text: '7. How do you avoid showing the same post twice across pages and sessions?' },
        { t: 'p', text: "Within a session, the frozen session list has no duplicates. Across sessions, keep a seen set per user (a bounded Bloom filter or a compact recent-seen list) fed by impression events from the client, and filter it in the filter stage. False positives from a Bloom filter drop a post the user did not see, an acceptable error for a feed." },
        { t: 'h', text: '8. Make the feed work for 1B DAU. What changes?' },
        { t: 'p', text: "Compact feed encoding and a smaller cap, regional deployments with local fan-out, tiered freshness (only push to users active in the last day, the rest pull), a dedicated multi-tenant ranking fleet with model distillation to meet latency, and a much stricter celebrity cutoff. The shape of the design survives; the constants change." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Requirements', 'Lists post, follow, view feed.', 'Quantifies read:write ratio, asks about follower skew and freshness, states scope cuts and what is eventually consistent.'],
          ['Estimation', 'Computes QPS and says it is high.', 'Derives push write rate, shows pure pull needs millions of lookups per second, sizes the feed cache, and states the design consequence of each number.'],
          ['Fan-out', 'Names push and pull.', 'Explains amplification maths, picks a hybrid with a justified threshold, handles promotion and demotion, skips inactive users.'],
          ['Storage', 'Says Redis or NoSQL.', 'Chooses sorted set over list for idempotency and cursors, stores ids not content, caps the list, treats the feed as a rebuildable view, keeps the follow graph in two tables.'],
          ['Read path', 'Fetch posts and sort.', 'Hydrates in batches, merges celebrity posts, ranks in a funnel with deadlines and a chronological fallback, injects ads by slot.'],
          ['Pagination', 'Offset or page number.', 'Cursor, with a ranked session snapshot to survive score changes and new posts.'],
          ['Failure and scale', 'Add more servers and replicas.', 'Names hot post and hot author keys with concrete mitigations, queue lag autoscaling, rebuild stampede control, and degradation order for each dependency.']
        ], caption: 'Adequate versus strong.' },
        { t: 'h', text: 'Red flags' },
        { t: 'list', ordered: false, items: [
          'Choosing pure push or pure pull and never mentioning celebrities or the opposite case.',
          'Offset pagination on a live feed.',
          'Storing full post bodies in every follower feed, then not noticing that edit and delete become 50M updates.',
          'Doing fan-out synchronously in the post request.',
          'No story for a lost or cold cache: assuming the Redis feeds are the source of truth.',
          'Hand-waving ranking as just machine learning with no latency budget, fallback or candidate funnel.',
          'Drawing a diagram with a single database and a cache and no derived view or queue.'
        ] },
        { t: 'callout', kind: 'sde2', title: 'How to pace 45 minutes', text: "5 minutes requirements and scope, 5 estimation, 5 API and data model, 10 high-level design and the two flows, 15 deep dive (fan-out threshold and storage first; ranking only if asked), 5 failures and scaling. State the hybrid decision by minute 15 and spend the remaining time proving it works under skew." }
      ]
    }
  ],
  takeaways: [
    'A feed is a derived, rebuildable view of posts and follows; keep the source of truth durable and the feed disposable.',
    'Fan-out on write turns an expensive read into one cheap lookup but multiplies each post by its follower count; fan-out on read does the reverse. Hybrid pushes for ordinary authors and pulls celebrities at read time.',
    'Store feeds as capped Redis sorted sets of post ids: ZADD is idempotent under at-least-once delivery, scores give stable cursors, ZREM removes a post cheaply.',
    'Store ids, not post bodies; hydrate in batches at read time so edits, deletes and counter changes need no fan-out.',
    'Paginate with cursors. For a ranked feed, freeze an ordered id list in a short-lived session and encode session plus offset in the cursor.',
    'Rank with a funnel (candidates, filter, light ranker, heavy ranker, re-rank) with a deadline and a chronological fallback at each stage.',
    'Skip inactive followers on push and rebuild their feed by pull when they return; rate limit rebuilds so a cold cache cannot stampede the database.',
    'Enforce deletes, blocks and unfollows at hydration and read time rather than by touching millions of derived lists.'
  ],
  interviewQuestions: [
    { q: 'Design the news feed for a social network with 200M DAU. Where do you do the fan-out and why?', level: 'SDE-2', hint: 'Compare write amplification with read amplification, then handle skew.', answer: [
      'State the asymmetry: about 40 reads per post, so precompute.',
      'Push for authors under a threshold (10k): insert post id into followers feed sorted sets via a queue and workers.',
      'Pull and merge celebrities at read time from a cached author timeline.',
      'Skip inactive followers; rebuild their feed on return by pull.',
      'Quantify: about 81k average inserts per second after the cutoff, 70k read QPS at peak.'
    ] },
    { q: 'How do you paginate a ranked feed that keeps changing while the user scrolls?', level: 'SDE-2', hint: 'Offsets break when the list changes.', answer: [
      'Reject offsets: new posts and deletes shift positions and create duplicates and gaps.',
      'On the first request rank candidates and store the ordered id list in a session for about 10 minutes.',
      'The opaque cursor encodes the session id and offset; later pages read from the snapshot.',
      'Pull-to-refresh starts a new session; an expired cursor returns 400 and the client restarts.'
    ] },
    { q: 'A user with 50 million followers posts. How does your system avoid a write storm?', level: 'SDE-2', hint: 'Do not fan out at all.', answer: [
      'The fan-out worker checks the follower count and skips accounts above the threshold.',
      'Followers pull that author latest posts at read time from a heavily cached author timeline.',
      'The new hot key is protected by local caches, short TTLs and key replication across shards.',
      'Route mid-size authors to a separate low-priority queue so they cannot starve normal authors.'
    ] },
    { q: 'Why store post ids in the feed instead of full posts?', level: 'SDE-2', hint: 'Think about edit, delete and memory.', answer: [
      'An edit or delete of a copied post would need a write to every follower list.',
      'Ids are 8 bytes; bodies are around 1 KB, so raw payload is roughly 100x smaller (about 10x once per-entry overhead of a sorted set is counted).',
      'Hydration at read time is a batched cache multi-get with a high hit rate, and it is the natural place to apply deletion, blocks and fresh counters.'
    ] },
    { q: 'The Redis feed cluster loses a shard. What happens to users on it, and how do you prevent a database stampede?', level: 'SDE-3', hint: 'The feed is rebuildable.', answer: [
      'Fail over to the replica; if data is gone, rebuild by pull from author timelines.',
      'Rate limit rebuilds per shard and coalesce concurrent rebuilds for the same user.',
      'Serve a degraded but correct feed (fewer items, no ranking) while the rebuild runs.',
      'Warm the most active users first from the recent event log.'
    ] }
  ],
  quiz: [
    { q: 'Your feed uses fan-out on write. An account with 30 million followers posts, and fan-out workers for ordinary accounts stall for ten minutes. What is the best fix?', options: ['Add more Redis replicas', 'Do not fan out accounts above a follower threshold; merge their posts at read time and route mid-size authors to a separate queue', 'Switch the whole system to fan-out on read', 'Increase the Redis list size cap'], answer: 1, explain: 'The problem is write amplification by one author blocking a shared queue. A hybrid with a threshold removes the amplification for the few huge accounts. Switching everything to pull makes every read pay for followees, and replicas or caps do not reduce the number of inserts.' },
    { q: 'A retried fan-out message inserts the same post id into a follower feed twice. Which structure makes this harmless?', options: ['Redis list with LPUSH', 'Kafka topic per user', 'A relational table without a unique key', 'Redis sorted set keyed by user with the post id as member'], answer: 3, explain: 'ZADD with the same member overwrites the same entry, so at-least-once delivery produces no duplicates. LPUSH would add a duplicate entry and LREM to fix it scans the list.' },
    { q: 'While a user scrolls a ranked feed with offset paging, 5 new posts are ranked above the current position. What do they see on the next page?', options: ['Nothing changes', 'Five items from the previous page repeat at the top of the next page', 'An error', 'The five new posts only'], answer: 1, explain: 'Offsets are positions in a list that just shifted by five, so previously seen items reappear. A cursor tied to a frozen session list or to a stable sort key avoids this.' },
    { q: 'A post was deleted by its author. Which approach is the most scalable way to make it vanish from 2 million follower feeds?', options: ['Mark it deleted and filter during hydration, cleaning feed lists lazily', 'Send 2 million ZREM commands synchronously', 'Restart the feed cache', 'Wait for the 500-item cap to evict it'], answer: 0, explain: 'Feeds hold ids only, so hydration can check a deleted flag cheaply. A synchronous fan-out of deletes repeats the write amplification problem, and waiting for eviction leaves the post visible for days.' },
    { q: 'The feed service calls the ranker, which suddenly takes 800 ms. The overall budget is 300 ms. What should happen?', options: ['Wait for the ranker, then return', 'Return 503 to clients', 'Apply a 60 ms deadline to the ranker and fall back to reverse-chronological order, with a circuit breaker', 'Cache the previous result and serve it for an hour'], answer: 2, explain: 'Degrade content, not availability: a timeout plus a fallback ordering keeps the page fast. Waiting blows the SLO, a 503 hurts the user more than slightly worse ordering, and an hour-old feed is stale.' },
    { q: 'Pure fan-out on read for a user following 200 accounts at 23k average feed QPS would issue roughly how many followee lookups per second?', options: ['About 23 thousand', 'About 460 thousand', 'About 4.6 million', 'About 460 million'], answer: 2, explain: '23,150 requests per second times 200 followees is about 4.63 million lookups per second. That multiplier is why we precompute for ordinary authors.' }
  ],
  flashcards: [
    { front: 'Fan-out on write', back: 'On posting, push the post id into every follower precomputed feed. Reads become one cheap lookup; cost is proportional to the author follower count.' },
    { front: 'Fan-out on read', back: 'Assemble the feed at request time by fetching recent posts of all followees. No write amplification, but read cost grows with followee count.' },
    { front: 'Hybrid fan-out', back: 'Push for authors under a follower threshold, pull and merge celebrity posts at read time. Bounds write amplification while keeping reads cheap.' },
    { front: 'Why a sorted set for the feed?', back: 'ZADD is idempotent under retries, scores give stable cursor pagination, ZREM removes a single post, and ZREMRANGEBYRANK caps the length.' },
    { front: 'Why ids only in the feed?', back: 'Edits, deletes and counters would need to rewrite millions of copies; ids are tiny and hydrated in batches at read time.' },
    { front: 'Cursor vs offset pagination', back: 'A cursor encodes a stable position (last id or session plus offset); offsets shift when the list changes and cause duplicates and gaps.' },
    { front: 'Feed session', back: 'A short-lived stored list of ranked ids for one scroll session; the cursor is session id plus offset, making ranked pagination stable.' },
    { front: 'Ranking funnel', back: 'Candidate generation, filter, light ranker, heavy ranker, re-rank/policy. Each stage is cheaper per item than the next and has a deadline with a fallback.' },
    { front: 'Celebrity threshold hysteresis', back: 'Promote at one follower count and demote at a lower one so accounts near the cutoff do not flip between push and pull.' },
    { front: 'Cold feed rebuild', back: 'If a feed is missing, build it by pulling recent posts of followees, write it back and serve. Rate limit rebuilds to prevent a database stampede.' }
  ],
  resources: [
    { title: 'TAO: Facebook distributed data store for the social graph', url: 'https://www.usenix.org/system/files/conference/atc13/atc13-bronson.pdf', type: 'paper', author: 'Bronson et al., USENIX ATC 2013', why: 'How a very large social graph is served from sharded MySQL with a geographically distributed cache in front.', free: true },
    { title: 'Timelines at Scale (Twitter)', url: 'https://www.infoq.com/presentations/Twitter-Timeline-Scalability/', type: 'video', author: 'Raffi Krikorian', why: 'A well-known talk on how Twitter served timelines at scale; watch for the push versus pull trade-off.', free: true },
    { title: 'Redis sorted sets', url: 'https://redis.io/docs/latest/develop/data-types/sorted-sets/', type: 'docs', author: 'Redis', why: 'The data structure behind capped, idempotent, cursor-friendly feed lists, with command complexities.', free: true },
    { title: 'High Scalability', url: 'https://highscalability.com/', type: 'article', author: 'Todd Hoff', why: 'A long archive of architecture write-ups, including several on feed and timeline systems.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net/', type: 'book', author: 'Martin Kleppmann', why: 'The opening chapters use a social home timeline to explain load and the fan-out trade-off.', free: false }
  ],
  viz: ['feed-fanout', 'estimation-calculator', 'consistent-hashing'],
  checked: '2026-12-13',
  sources: [
    { title: "TAO: Facebook's Distributed Data Store for the Social Graph", url: "https://www.usenix.org/system/files/conference/atc13/atc13-bronson.pdf", supports: "Facebook serves the social graph through TAO with MySQL as persistent storage" },
    { title: "Sharding @ Instagram (SFPUG, 2012)", url: "https://media.postgresql.org/sfpug/instagram_sfpug.pdf", supports: "Instagram horizontally sharded PostgreSQL" },
    { title: "Redis: ZADD", url: "https://redis.io/docs/latest/commands/zadd/", supports: "Re-adding a member only updates its score; scores are doubles, exact up to 2^53" },
    { title: "Redis: ZREMRANGEBYRANK", url: "https://redis.io/docs/latest/commands/zremrangebyrank/", supports: "Trimming a sorted set by rank to cap a feed" },
    { title: "Redis: LREM", url: "https://redis.io/docs/latest/commands/lrem/", supports: "Removing from a list costs time proportional to its length" },
    { title: "Twitter: the-algorithm repository", url: "https://raw.githubusercontent.com/twitter/the-algorithm/main/README.md", supports: "A production feed uses candidate sources followed by light and heavy rankers" },
    { title: "Twitter: Home Mixer README", url: "https://raw.githubusercontent.com/twitter/the-algorithm/main/home-mixer/README.md", supports: "Stages: candidate generation, feature hydration, ML scoring, filters such as author diversity, mixing" }
  ]
});
