SDH.addTopic({
  id: 'cs-twitter',
  track: 'case-studies',
  kind: 'case-study',
  title: 'Design Twitter',
  subtitle: 'Tweets, home and user timelines, a follow graph, trending topics and search: a feed system plus real-time analytics under celebrity skew.',
  level: 2,
  minutes: 55,
  importance: 3,
  tags: ['twitter', 'timeline', 'snowflake', 'count-min-sketch', 'trends', 'search', 'social-graph'],
  prereqs: ['cs-news-feed', 'id-generation', 'probabilistic-structures'],
  related: ['cs-instagram', 'cs-notification-system', 'search-engines', 'stream-processing', 'kafka-deep-dive', 'distributed-cache', 'cs-typeahead', 'resharding-hotspots', 'cs-unique-id-generator'],
  summary: 'Twitter combines a hybrid fan-out home timeline with a 64-bit Snowflake id scheme, a sharded social graph, a real-time inverted index for search and a streaming heavy-hitter pipeline for trends. This walkthrough covers the tweet write path, home versus user timelines, follower fan-out limits, top-K trends with a count-min sketch, hot tweets and notifications.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "Design a microblogging service. Users post short messages (tweets) of up to 280 characters with optional media, follow other accounts, retweet, reply and like. The product has four surfaces that each stress a different subsystem: the **home timeline** (tweets from accounts I follow), the **user timeline** (one account's tweets), **search** and **trends** (what is happening right now). Behind them sit the tweet store, a follow graph and a firehose of events." },
        { t: 'p', text: "This case study builds on [[cs-news-feed]]: the generic fan-out reasoning, Redis sorted sets for precomputed feeds and cursor pagination all apply, so we summarise them and spend our time on what Twitter adds. Those additions are exactly what interviewers ask next: a time-sortable 64-bit id generator (Snowflake), how the social graph is stored and mutated, the fan-out limits for 100M-follower accounts, top-K trending topics with a count-min sketch, real-time search, and what happens when one tweet gets a million likes in a minute." },
        { t: 'callout', kind: 'interview', title: 'The 30-second version', text: "Tweets get Snowflake ids and are stored in a sharded store. Writes publish an event; workers fan the tweet id into followers' home timeline lists in Redis (skipping accounts above a follower threshold, which are merged at read time). User timelines are a per-author index. Search is a real-time inverted index fed from the same stream. Trends come from a streaming job that counts terms in sliding windows with a count-min sketch plus a top-K heap, comparing against a baseline to find what is unusually hot." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements and scope',
      blocks: [
        { t: 'table', head: ['Type', 'Requirement', 'Note'], rows: [
          ['Functional', 'Post a tweet (text up to 280 chars, up to 4 media ids); delete a tweet.', 'Write path, id generation.'],
          ['Functional', 'Follow and unfollow users.', 'Asymmetric graph, heavily skewed.'],
          ['Functional', 'Home timeline: tweets and retweets from accounts I follow, newest first, paginated.', 'Hot read path.'],
          ['Functional', 'User timeline: a given account tweets, retweets and replies, paginated.', 'Cheap, per-author index.'],
          ['Functional', 'Retweet, reply, like, with counts shown on tweets.', 'Counter design, hot tweets.'],
          ['Functional', 'Search tweets by keyword or hashtag, recent first.', 'Real-time inverted index.'],
          ['Functional', 'Trending topics by region.', 'Streaming top-K.'],
          ['Functional', 'Notifications for mentions, replies, likes and new followers.', 'Delegated to a notification pipeline.'],
          ['Non-functional', 'Timeline p99 under 300 ms; a tweet reaches followers in about 5 seconds.', 'Eventually consistent timelines.'],
          ['Non-functional', 'Availability over consistency; never lose an accepted tweet.', 'Tweets durable, timelines rebuildable.'],
          ['Non-functional', 'Absorb spikes: event-driven bursts of 5x or more the normal tweet rate.', 'Queues and graceful degradation.'],
          ['Non-functional', 'Search freshness: a tweet is searchable in under 10 seconds.', 'Near-real-time indexing.']
        ], caption: 'Requirements table.' },
        { t: 'h', text: 'Out of scope' },
        { t: 'list', ordered: false, items: [
          'Direct messages (a chat system, see [[cs-chat-system]]), Spaces and live audio, video transcoding ([[cs-youtube-netflix]]).',
          'Ads auction and revenue systems, content moderation internals, recommendation (For You) models.',
          'Account security, login, 2FA (see [[authn-authz]]).',
          'Edit history of tweets and community notes.'
        ] },
        { t: 'h', text: 'Clarifying questions' },
        { t: 'list', ordered: false, items: [
          'What is the follower distribution and the maximum? (We assume a median of 200, mean of 400 with a long tail, and a maximum of 100M.)',
          'Is the home timeline strictly chronological or ranked? (We build chronological storage with a ranking hook.)',
          'Do trends need to be personalised or only geographic? (Geographic plus global.)',
          'How long must tweets be searchable and retained? (Search: recent 7 days in the hot tier, archive later. Storage: forever.)',
          'Is a deleted tweet allowed to linger in caches for a few seconds? (Yes.)'
        ] }
      ]
    },
    {
      id: 'estimation',
      title: 'Capacity estimation',
      blocks: [
        { t: 'calc', title: 'Back-of-envelope: Twitter', lines: [
          { label: 'Daily active users', expr: 'assumption', result: '250M = 2.5e8' },
          { label: 'Tweets per day (0.5 per DAU: most users only read)', expr: '2.5e8 x 0.5', result: '1.25e8 /day' },
          { label: 'Average tweet write QPS', expr: '1.25e8 / 86,400', result: '~1,450 /s' },
          { label: 'Peak write QPS (5x for live events)', expr: '1,450 x 5', result: '~7,250 /s' },
          { label: 'Timeline page requests per day (15 per DAU)', expr: '2.5e8 x 15', result: '3.75e9 /day' },
          { label: 'Average timeline read QPS', expr: '3.75e9 / 86,400', result: '~43,400 /s' },
          { label: 'Peak timeline read QPS (3x)', expr: '43.4k x 3', result: '~130,000 /s' },
          { label: 'Read : write ratio', expr: '3.75e9 / 1.25e8', result: '30 : 1' },
          { label: 'Fan-out inserts per day (assume 150 per tweet after skipping celebrities and inactive followers)', expr: '1.25e8 x 150', result: '1.875e10 /day' },
          { label: 'Average fan-out insert rate', expr: '1.875e10 / 86,400', result: '~217,000 /s' },
          { label: 'Peak fan-out insert rate (5x)', expr: '217k x 5', result: '~1.09M /s' },
          { label: 'Tweet storage per day (1 KB per tweet row with metadata)', expr: '1.25e8 x 1 KB', result: '125 GB /day' },
          { label: 'Tweet storage per year', expr: '125 GB x 365', result: '~45.6 TB' },
          { label: 'Five years with 3x replication', expr: '45.6 TB x 5 x 3', result: '~684 TB' },
          { label: 'Media: 20% of tweets, 1 MB average after processing', expr: '1.25e8 x 0.2 x 1 MB', result: '25 TB /day' },
          { label: 'Media per year (object store + CDN)', expr: '25 TB x 365', result: '~9.1 PB' },
          { label: 'Home timeline cache: 800 ids x 100 B x 250M active users', expr: '800 x 100 B x 2.5e8', result: '2e13 B = 20 TB (x2 replicas = 40 TB)' },
          { label: 'Snowflake capacity per worker (12-bit sequence)', expr: '4,096 ids per ms', result: '4.096M ids/s per worker' },
          { label: 'Count-min sketch: width 2^20, depth 5, 4-byte counters', expr: '1,048,576 x 5 x 4 B', result: '~21 MB per one-minute bucket (~1.3 GB for a 60-bucket hour)' },
          { label: 'CMS error bound epsilon = e / width', expr: '2.718 / 1,048,576', result: '~2.6e-6 of total events' },
          { label: 'Hashtag/term events per hour (0.3 hashtags per tweet)', expr: '1,450 x 0.3 x 3,600', result: '~1.57M events' },
          { label: 'Overcount bound in that hour (holds with probability 1 - e^-5, about 99.3%)', expr: '2.6e-6 x 1.57e6', result: '~4 counts' }
        ], note: "Consequences: (1) fan-out inserts at 1.09M per second at peak are the largest throughput number, so the fan-out fleet and the timeline Redis cluster are sized for writes, not for the 130k read QPS. (2) The 20 TB timeline cache is the big memory item; a cap of 800 ids and caching active users only keeps it finite. (3) Tweet rows are small (about 46 TB per year) but media is 200 times larger, so media must go to an object store and CDN. (4) A single Snowflake worker can mint over 4 million ids a second, so id generation is never the bottleneck, only its clock discipline is. (5) A 21 MB sketch is tiny and the error bound is about 4 counts per hour on 1.57M events, so approximate counting is more than good enough for ranking trends." },
        { t: 'viz', id: 'snowflake-id', caption: 'Generate Snowflake-style ids and see how timestamp, worker and sequence bits make them unique and roughly time sorted without any coordination.' }
      ]
    },
    {
      id: 'api',
      title: 'API design',
      blocks: [
        { t: 'p', text: "The API is REST-ish over HTTPS with OAuth2 bearer tokens, behind a gateway that applies per-user and per-app rate limits ([[rate-limiting-algorithms]]). Ids are 64-bit integers serialised as strings so that JavaScript clients do not lose precision above 2^53." },
        { t: 'code', lang: 'text', code: "POST /v2/tweets\nAuthorization: Bearer <token>\nIdempotency-Key: 5d1a2c9e-0b0f-47c1-9fa4-0c2b6d2f9b11\n\n{ \"text\": \"Launch day. #sysdesign\", \"media_ids\": [\"1823001\"], \"reply_to\": null, \"quote_of\": null }\n\n201 Created\n{ \"id\": \"1735712345678901248\", \"author_id\": \"8812\", \"created_at\": \"2026-12-13T09:14:02.331Z\",\n  \"entities\": { \"hashtags\": [\"sysdesign\"], \"mentions\": [] }, \"metrics\": { \"likes\": 0, \"retweets\": 0, \"replies\": 0 } }", caption: 'Create a tweet. The id is a Snowflake: the server assigns it, so a duplicate request returns the original tweet via the idempotency key.' },
        { t: 'code', lang: 'text', code: "GET /v2/timelines/home?max_results=20&pagination_token=1735712300000000000\nAuthorization: Bearer <token>\n\n200 OK\n{ \"data\": [ { \"id\": \"1735712345678901248\", \"author_id\": \"8812\", \"text\": \"...\", \"metrics\": { \"likes\": 12 }, \"retweeted_by\": null },\n            { \"id\": \"1735712201111111111\", \"author_id\": \"77\", \"text\": \"RT ...\", \"retweeted_by\": \"8812\" } ],\n  \"meta\": { \"next_token\": \"1735712201111111111\", \"result_count\": 20 } }\n\nGET /v2/users/8812/tweets?max_results=20&pagination_token=...   (user timeline)\nGET /v2/tweets/search/recent?query=%23sysdesign&max_results=20&next_token=...\nGET /v2/trends/place/23424848      (trends for a region id)", caption: 'Read APIs. Pagination token = the last tweet id, which works because ids sort by time.' },
        { t: 'code', lang: 'text', code: "POST   /v2/users/8812/following          { \"target_user_id\": \"77\" }    -> 200 { \"following\": true, \"pending_follow\": false }\nDELETE /v2/users/8812/following/77                                       -> 200 { \"following\": false }\nPOST   /v2/users/8812/likes              { \"tweet_id\": \"1735712345678901248\" }   -> 200 { \"liked\": true }   (idempotent)\nPOST   /v2/users/8812/retweets           { \"tweet_id\": \"...\" }                    -> 200 { \"retweeted\": true }", caption: 'Graph and engagement endpoints. Each is idempotent by (user, target), so retries are safe.' },
        { t: 'h', text: 'Why ids are the pagination token' },
        { t: 'p', text: "Because a Snowflake id embeds a millisecond timestamp in its high bits, ordering by id is ordering by time (to within the clock skew between workers). A timeline page is therefore 'tweets with id less than X', which a sorted set or a clustered index serves as a range scan, and X is a stable bookmark that does not shift when new tweets arrive. The same trick gives a free 'since_id' for fetching only newer tweets on pull-to-refresh." },
        { t: 'h', text: 'Errors, limits and idempotency' },
        { t: 'list', ordered: false, items: [
          '429 with x-rate-limit headers when a token exceeds its window; writes are limited more aggressively than reads (spam control).',
          'Duplicate-content or duplicate-key tweet requests return the existing tweet (200/201) instead of an error.',
          'Likes and follows are naturally idempotent set operations: adding an existing edge is a no-op.',
          'If the timeline cache is cold the API returns a slower but correct response; it does not return an error. See [[api-design-best-practices]] for the general rules.'
        ] }
      ]
    },
    {
      id: 'data-model',
      title: 'Data model and storage choices',
      blocks: [
        { t: 'table', head: ['Store', 'Key / shape', 'Why'], rows: [
          ['tweets', 'key tweet_id (Snowflake); columns author_id, text, media_ids, reply_to, quote_of, created_at, deleted', 'Point lookups by id and multi-get for hydration; hash-partitioned by tweet_id so viral tweets spread out.'],
          ['user_tweets (user timeline)', 'partition author_id, clustering tweet_id DESC', 'Range scan: latest N tweets by author. Also feeds celebrity pull.'],
          ['follows (out edges)', 'partition follower_id, clustering followee_id; also created_at', 'Who do I follow: pull path, unfollow, "do I follow X".'],
          ['followers (in edges)', 'partition followee_id (+ bucket for big accounts), clustering follower_id', 'Fan-out scan. Bucketed so a 100M-row list is split.'],
          ['home_timeline:{uid}', 'Redis sorted set of (entry id, original tweet_id?, retweeter_id?) capped at 800', 'Precomputed home timeline.'],
          ['likes', 'partition tweet_id (bucketed) + clustering user_id; reverse table partitioned by user_id', 'Liked-by lists and "did I like it"; counts live separately.'],
          ['counters', 'tweet_id -> {likes, retweets, replies} in a counter store (sharded counters for hot ids)', 'Absorb hot-tweet writes.'],
          ['users', 'user_id -> profile, follower_count, following_count, is_high_fanout', 'Profile hydration and the fan-out flag.'],
          ['search index', 'inverted index term -> posting list of tweet ids, in memory for the recent tier', 'Real-time search.']
        ], caption: 'The main stores. Every table is keyed by how it is read.' },
        { t: 'h', text: 'Why these databases' },
        { t: 'p', text: "Tweets, edges and likes are enormous, append-mostly, key-addressed collections without multi-row transactions. A partitioned wide-column or key-value store (Cassandra, DynamoDB) or sharded MySQL with a cache layer fits; a monolithic relational database cannot hold hundreds of billions of edge and like rows. We do not need joins because we denormalise by access pattern, which is the standard NoSQL modelling discipline: one table per query. See [[nosql-types]], [[sql-vs-nosql]], [[db-selection-guide]]." },
        { t: 'compare', title: 'Social graph storage', items: [
          { name: 'Sharded adjacency lists in a key-value or SQL store (edge tables)', pros: ['One-hop queries (followers, following, is-following) are cheap partition scans', 'Scales by hash on user id; can be served from cache', 'Twitter built FlockDB, a sharded adjacency-list store, for its follow graph, and Facebook serves its social graph from TAO'], cons: ['Multi-hop queries (friends of friends) are expensive', 'Two copies of every edge to serve both directions'], useWhen: 'Fan-out, follow checks, counts. Our choice.' },
          { name: 'Graph database (Neo4j-style)', pros: ['Expressive multi-hop traversals'], cons: ['Hard to shard to billions of edges at low latency', 'We never need deep traversals on the request path'], useWhen: 'Offline recommendation analytics, not the serving path.' },
          { name: 'In-memory graph service', pros: ['Microsecond intersection of follower sets, great for recommendations'], cons: ['Memory-bound; needs durability from elsewhere'], useWhen: 'A derived serving layer on top of the edge tables.' }
        ] },
        { t: 'h', text: 'Shard keys' },
        { t: 'list', ordered: false, items: [
          'tweets by hash(tweet_id): spreads the write load of a live event evenly. Sharding by author would pin a celebrity on one shard, and by time would hot-spot the newest shard. See [[sharding-partitioning]] and [[resharding-hotspots]].',
          'user_tweets and follows by user: the access is always "one user, newest first", so each read touches one partition.',
          'followers by followee + bucket: bucket = hash(follower_id) mod B for accounts with more than about 100k followers, so fan-out can scan B partitions in parallel and no partition grows unbounded.',
          'likes by tweet_id + bucket: the same bucketing handles viral tweets with millions of likes.',
          'home timelines by hash(user_id) on a [[consistent-hashing]] ring of Redis nodes.'
        ] },
        { t: 'h', text: 'Follower counts and denormalised flags' },
        { t: 'p', text: "The fan-out worker needs to know instantly whether an author is above the threshold, so the users row carries a denormalised is_high_fanout flag maintained from the follower counter with hysteresis (set at 100k, cleared at 80k). Counting followers by scanning the edge table would be O(N); we maintain a counter updated by the follow and unfollow pipeline and reconcile it periodically against the edge table." }
      ]
    },
    {
      id: 'high-level-design',
      title: 'High-level design',
      blocks: [
        { t: 'p', text: "Start from the blueprint in [[cs-news-feed]]: tweet service, fan-out queue, workers, timeline cache. Twitter adds three more consumers of the same tweet event: the search indexer, the trends pipeline and the notification service. The tweet event stream is the backbone, and each consumer is independent, so a slow indexer never delays the timeline." },
        { t: 'diagram', caption: 'Twitter architecture: one durable write, one event stream, many independent consumers.', dir: 'LR',
          nodes: [
            { id: 'c', label: 'Clients', kind: 'client' },
            { id: 'gw', label: 'API gateway', kind: 'gateway' },
            { id: 'ts', label: 'Tweet service', kind: 'service', sub: 'Snowflake ids' },
            { id: 'tdb', label: 'Tweet store', kind: 'db', sub: 'sharded' },
            { id: 'bus', label: 'Tweet event log', kind: 'stream', sub: 'Kafka' },
            { id: 'fan', label: 'Fan-out workers', kind: 'worker' },
            { id: 'tl', label: 'Timeline cache', kind: 'cache', sub: 'Redis' },
            { id: 'gr', label: 'Social graph', kind: 'db' },
            { id: 'idx', label: 'Search indexers', kind: 'worker' },
            { id: 'si', label: 'Search index', kind: 'search' },
            { id: 'tr', label: 'Trends job', kind: 'worker', sub: 'CMS + top-K' },
            { id: 'nt', label: 'Notification svc', kind: 'service' },
            { id: 'tls', label: 'Timeline service', kind: 'service' }
          ],
          edges: [
            { from: 'c', to: 'gw' },
            { from: 'gw', to: 'ts', label: 'write' },
            { from: 'ts', to: 'tdb' },
            { from: 'ts', to: 'bus', label: 'TweetCreated' },
            { from: 'bus', to: 'fan' },
            { from: 'fan', to: 'gr', label: 'followers' },
            { from: 'fan', to: 'tl', label: 'insert ids' },
            { from: 'bus', to: 'idx' },
            { from: 'idx', to: 'si' },
            { from: 'bus', to: 'tr' },
            { from: 'bus', to: 'nt', label: 'mentions' },
            { from: 'gw', to: 'tls', label: 'read' },
            { from: 'tls', to: 'tl' },
            { from: 'tls', to: 'tdb', label: 'hydrate', dashed: true }
          ] },
        { t: 'h', text: 'Flow 1: tweet write path' },
        { t: 'sequence', caption: 'Posting a tweet end to end.', actors: [
          { id: 'c', label: 'Client' }, { id: 'ts', label: 'Tweet service' }, { id: 'id', label: 'Id generator' }, { id: 'db', label: 'Tweet store' }, { id: 'bus', label: 'Event log' }, { id: 'fw', label: 'Fan-out worker' }, { id: 'tl', label: 'Timeline cache' }
        ], steps: [
          { from: 'c', to: 'ts', text: 'POST /tweets (Idempotency-Key)' },
          { from: 'ts', to: 'id', text: 'next id (local Snowflake: timestamp | worker | sequence)', note: 'no network call if the generator is a library' },
          { from: 'ts', to: 'db', text: 'write tweet row + user_tweets row' },
          { from: 'db', to: 'bus', text: 'TweetCreated, published by change data capture' },
          { from: 'ts', to: 'c', text: '201 with id', dashed: true },
          { from: 'bus', to: 'fw', text: 'deliver event (partition by author)' },
          { from: 'fw', to: 'fw', text: 'author is_high_fanout? if yes stop (readers pull)' },
          { from: 'fw', to: 'tl', text: 'pipelined ZADD tweet_id into follower timelines, cap 800', note: 'score = the millisecond timestamp in the id (a 64-bit id does not fit a double exactly); equal scores order by member' }
        ] },
        { t: 'steps', title: 'Narration', items: [
          { title: 'Id first', text: 'The tweet service mints a 64-bit Snowflake id in-process (deep dive 1). The id gives time ordering, uniqueness across shards and a stable pagination bookmark with no coordination service on the hot path.' },
          { title: 'Durable write, then event', text: 'The tweet row and the author-timeline row are written to the sharded store. The two rows live in different partitions and are not atomic, so the service first claims the Idempotency-Key together with the chosen id (conditional insert); a retry reuses that id and finishes any missing write. The TweetCreated event is published from the tweet table change stream (or a transactional outbox if the shard is SQL), so it cannot be lost between a separate write and publish, and fan-out, search, trends and notifications all react to something that exists. See [[outbox-pattern]] and [[kafka-deep-dive]].' },
          { title: 'Fan-out, bounded', text: 'The worker pages the follower list, drops inactive users, groups inserts by Redis shard and pipelines them. High fan-out authors are skipped. It inserts only into timelines whose key already exists; creating a missing one would leave a near-empty timeline that looks complete and is never rebuilt by pull. Retweets fan out the same way. A retweet gets its own Snowflake id and the entry carries (retweet_id, original tweet_id, retweeter_id): it sorts and paginates by when it was retweeted (sorting by the original id would bury a retweet of an old tweet), and the entry can say retweeted by someone you follow.' },
          { title: 'Independent consumers', text: 'The same event is consumed by the search indexer and trends job in separate consumer groups with their own offsets. If trends falls an hour behind, timelines are unaffected. See [[pub-sub]] and [[event-driven-architecture]].' }
        ] },
        { t: 'h', text: 'Flow 2: home timeline versus user timeline' },
        { t: 'p', text: "These are different queries and we deliberately implement them differently. The **user timeline** (one author's tweets) is a single partition range scan on user_tweets: it needs no fan-out and no precomputation, and it is also the cache we pull from for high fan-out authors. The **home timeline** (the union over everyone I follow) is the expensive one that we materialise." },
        { t: 'sequence', caption: 'Home timeline read with celebrity merge and hydration.', actors: [
          { id: 'c', label: 'Client' }, { id: 'tls', label: 'Timeline service' }, { id: 'tl', label: 'Timeline cache' }, { id: 'gr', label: 'Graph cache' }, { id: 'ut', label: 'Author timelines' }, { id: 'tc', label: 'Tweet cache' }
        ], steps: [
          { from: 'c', to: 'tls', text: 'GET /timelines/home?max_results=20' },
          { from: 'tls', to: 'tl', text: 'read newest ~200 entries (tweet_id, retweeter)' },
          { from: 'tls', to: 'gr', text: 'which high-fanout accounts do I follow? (cached, < 50 typical)' },
          { from: 'tls', to: 'ut', text: 'newest tweets of each (hot author caches)' },
          { from: 'tls', to: 'tls', text: 'merge by id desc, drop deleted/blocked/muted, dedupe retweets' },
          { from: 'tls', to: 'tc', text: 'multi-get 20 tweets + authors + counters' },
          { from: 'tls', to: 'c', text: 'page + next token (last id)', dashed: true }
        ] },
        { t: 'callout', kind: 'note', title: 'Replies and conversations', text: "A reply is a tweet with reply_to set. In our design, timelines show a reply only if the reader follows both the replier and the original author (or it is a self-reply thread); this filter is applied at read time. Storing the conversation tree is a separate index keyed by conversation_id, a root tweet id, so that opening a tweet is one partition read." }
      ]
    },
    {
      id: 'deep-dive-1',
      title: 'Deep dive 1: Snowflake ids, fan-out limits and the hot celebrity',
      blocks: [
        { t: 'h', text: 'Why not auto-increment or UUID?' },
        { t: 'compare', title: 'Tweet id schemes', items: [
          { name: 'Database auto-increment (single ticket server)', pros: ['Dense, small, ordered'], cons: ['Single writer is a bottleneck and a single point of failure', 'Cross-shard uniqueness needs a central allocator'], useWhen: 'Small systems.' },
          { name: 'UUIDv4 (random 128-bit)', pros: ['No coordination, collision-free in practice'], cons: ['Not time sortable: pagination by id impossible, B-tree inserts are random (index bloat)', '128 bits double the size of every index and cache entry'], useWhen: 'When ordering does not matter.' },
          { name: 'Snowflake (64-bit time-ordered)', pros: ['Time-sortable, so id is also the cursor and the sort key', 'Generated locally, no coordination on the hot path', '64 bits fit a native long and compact indexes'], cons: ['Needs unique worker ids (assigned via ZooKeeper/etcd, see [[service-discovery]])', 'Depends on clocks: backwards NTP adjustments must be handled', 'Only roughly time-ordered across workers'], useWhen: 'Our choice. See [[id-generation]] and [[cs-unique-id-generator]].' }
        ] },
        { t: 'p', text: "Layout (the original scheme): 1 unused sign bit, 41 bits of milliseconds since a custom epoch, 10 bits of worker id (often 5 datacenter plus 5 machine), 12 bits of per-millisecond sequence. 2^41 milliseconds is about 69.7 years of range; 2^10 gives 1,024 workers; 2^12 gives 4,096 ids per millisecond per worker. Rules: if two ids are requested in the same millisecond increment the sequence, and if the sequence overflows wait for the next millisecond. If the clock moves backwards, refuse to issue ids (or spin until the clock catches up) rather than risk a duplicate; this is the main operational hazard, and it is why workers run NTP in slew mode and monitor skew. See [[time-and-clocks]]." },
        { t: 'code', lang: 'java', code: "public final class Snowflake {\n  private static final long EPOCH = 1288834974657L;   // custom epoch (ms)\n  private final long workerId;                         // 0..1023\n  private long lastMs = -1L, seq = 0L;\n  public Snowflake(long workerId) { this.workerId = workerId & 0x3FF; }\n\n  public synchronized long next() {\n    long now = System.currentTimeMillis();\n    if (now < lastMs) throw new IllegalStateException(\"clock moved backwards\");\n    if (now == lastMs) {\n      seq = (seq + 1) & 0xFFF;                          // 12 bits\n      if (seq == 0) { while ((now = System.currentTimeMillis()) <= lastMs) { } }\n    } else seq = 0;\n    lastMs = now;\n    return ((now - EPOCH) << 22) | (workerId << 12) | seq;\n  }\n}", caption: 'Minimal Snowflake generator. 22 = 10 worker bits + 12 sequence bits.' },
        { t: 'h', text: 'Fan-out limits and the 100M-follower account' },
        { t: 'p', text: "As in [[cs-news-feed]], pure push does not survive celebrities: one 100M-follower tweet is 100M inserts, 92 seconds of the entire 1.09M/s peak fan-out capacity. The Twitter-specific refinements worth stating:" },
        { t: 'list', ordered: false, items: [
          'Cut at a follower threshold (we use 100k with hysteresis) and pull those authors at read time from a hot per-author cache. A typical user follows a handful of such accounts, so the merge is a few cache reads.',
          'Fan out in rate-limited batches and prioritise recently active followers first, so most users that are online right now see the tweet within seconds while the long tail of the follower list is filled over the following minutes.',
          'Use a separate queue and worker pool for mid-size accounts (10k-100k followers) so a flood of their posts cannot starve small accounts.',
          'Backpressure: if queue lag exceeds a threshold, switch more authors to pull temporarily (dynamic threshold) rather than letting freshness degrade for all. See [[dead-letter-backpressure]].',
          'Retweets multiply: a retweet by a 20M-follower account is a new fan-out event from the retweeter, and each entry has its own id plus the original tweet id and retweeter, so we can dedupe by original id at read time.'
        ] },
        { t: 'h', text: 'The hot tweet' },
        { t: 'p', text: "A viral tweet is a read hot key (millions of hydrations) and a write hot key (likes and retweets at tens of thousands per second on one counter). Three mitigations compose:" },
        { t: 'steps', items: [
          { title: 'Read replication', text: 'Cache the tweet object under several keys (tweet:id#0..#15) and read a random replica, plus a short-TTL in-process cache on the timeline servers. Reads fan out across many cache nodes instead of hammering one.' },
          { title: 'Sharded counters', text: 'Keep likes in N sub-counters (for example 64) per tweet; a like increments counter[hash(user) mod 64]; a read sums them or reads a periodically aggregated total. Contention drops N-fold.' },
          { title: 'Batch and coalesce', text: 'Like events go to the log; an aggregator sums them in memory per tweet per second and applies one increment per tweet per interval to the durable counter. The displayed count may lag by a second, which nobody can tell. Publish an event only when the like row actually changed (conditional insert or delete), and expect replay after an aggregator crash to skew counts slightly, so reconcile them against the likes table.' }
        ] },
        { t: 'callout', kind: 'tip', text: "Exact counters are rarely needed for display. Showing 1.2M instead of 1,203,412 means counts can be approximate and lag; keep exact like sets (who liked) in the durable likes table for the 'did I like this' check." }
      ]
    },
    {
      id: 'deep-dive-2',
      title: 'Deep dive 2: trending topics with a streaming count-min sketch',
      blocks: [
        { t: 'p', text: "Trends answer: what terms or hashtags are being used unusually often right now, in this region? The two failure modes are scale (100k+ distinct terms per minute) and meaning (a term that is always popular, such as a common word, should not trend; one that jumps tenfold should)." },
        { t: 'h', text: 'Naive: exact counts in a database' },
        { t: 'p', text: "Increment a row per (term, region, minute) on every tweet. At 1,450 tweets per second with several terms each, that is thousands of writes per second to a table with an enormous key space, then a scan to find the top-K. It works at small scale, costs real money at large scale, and makes every window query heavy." },
        { t: 'h', text: 'Streaming design' },
        { t: 'steps', items: [
          { title: 'Extract', text: 'The trends job consumes TweetCreated, tokenises text, extracts hashtags and named entities, normalises case and language, and drops stopwords. Output: (term, region, timestamp) events.' },
          { title: 'Partition by term', text: 'Events are keyed by hash(term) so all counts for one term land on one worker; this makes per-term state local and avoids cross-worker merges. A skewed hot term is pre-aggregated per worker for one second before being sent on (a combiner, as in [[stream-processing]]).' },
          { title: 'Count in a sketch', text: 'Each worker keeps a count-min sketch per time bucket (one minute). A sketch is a depth-d by width-w array of counters; each term hashes to one cell per row and increments it; the estimate is the minimum across rows. It never undercounts and overcounts by at most epsilon times the total events with probability 1 - delta, where epsilon = e / w and delta = e^(-d). See [[probabilistic-structures]].' },
          { title: 'Keep candidates in a heap', text: 'A sketch cannot list its heavy hitters, because it does not store keys. So each worker also keeps a min-heap (or a Space-Saving structure) of the top-K candidate terms by estimated count: on each event, query the sketch for that term and offer it to the heap.' },
          { title: 'Window and merge', text: 'The trending window is a sliding sum of the last 60 one-minute sketches (sketches are linear: add them cell by cell, or just sum the estimate across the 60 buckets). Each worker emits its top-K to an aggregator, which merges them into the regional top list.' },
          { title: 'Score by velocity, not volume', text: 'Compare the current window count with a baseline (the same term over the last days at the same hour, or an exponentially weighted moving average). Trend score is roughly (current - expected) / sqrt(expected + 1), so a term jumping from 200 to 2,000 outranks one steady at 50,000. Then apply spam, safety and quality filters before publishing.' }
        ] },
        { t: 'p', text: "Worked example with a tiny sketch: width 8, depth 3, three hash functions. Term 'sysdesign' hashes to cells (1, 5, 2) and term 'cats' to (1, 7, 2). After 10 events of 'sysdesign' and 4 of 'cats', row 0 cell 1 holds 14, row 1 cell 5 holds 10, row 1 cell 7 holds 4, row 2 cell 2 holds 14. Estimate of 'sysdesign' is min(14, 10, 14) = 10: exact, because row 1 had no collision. Estimate of 'cats' is min(14, 4, 14) = 4: also exact. A collision only hurts if it happens in every row at once, which is why depth gives exponential confidence. Width controls error size, depth controls how often that error occurs." },
        { t: 'table', head: ['Approach', 'Memory', 'Error', 'Notes'], rows: [
          ['Exact hash map per window', 'O(distinct terms) and unbounded with spam', 'None', 'Fine until distinct terms explode; attackers can inflate it.'],
          ['Count-min sketch + heap', 'Fixed (about 21 MB per bucket in our sizing)', 'Overcount only, bounded by epsilon x N', 'Our choice for long-tail term counting.'],
          ['Space-Saving / Misra-Gries (heavy hitters)', 'O(K)', 'Bounded overcount for the top K', 'Great for pure top-K; no arbitrary term queries.'],
          ['HyperLogLog per term', 'Small', 'About 1% (Redis states 0.81% standard error)', 'Counts distinct users, useful to defeat one bot repeating a tag; combine with CMS.']
        ] },
        { t: 'callout', kind: 'sde2', text: "Mention anti-gaming. Counting tweets lets one account trend a hashtag; count distinct authors (HyperLogLog per term per window) or cap contributions per user per window. State it unprompted." },
        { t: 'h', text: 'Search: the other consumer of the stream' },
        { t: 'p', text: "Search is an inverted index ([[search-engines]]): term to posting list of tweet ids sorted newest first. Twitter's real-time index kept the recent tweets entirely in RAM and appended postings as tweets arrived, which gives indexing latency in seconds. Our design: indexers consume TweetCreated, tokenise, and append to the in-memory segment of the shard that owns the tweet (shards split by hash of tweet id so writes spread out, each shard keeping time-ordered segments, which makes 'newest first' cheap). A query is scatter-gathered to all shards of the relevant tier, each returns its top results by recency and engagement, and a merger ranks them. Older tiers are on disk (Lucene or Elasticsearch segments) and are only consulted when the user searches further back. Deletes are applied as tombstones consumed by the index and filtered again at hydration." },
        { t: 'compare', title: 'Search backend', items: [
          { name: 'Dedicated real-time in-memory index', pros: ['Seconds of indexing latency, newest-first ordering is natural', 'Tuned for append-only posting lists'], cons: ['Custom engineering, memory heavy'], useWhen: 'Search freshness is a core product feature.' },
          { name: 'Elasticsearch / OpenSearch cluster', pros: ['Off the shelf, rich queries', 'Near-real-time via refresh interval (about 1 s)'], cons: ['Refresh and merge costs under high write rates', 'Needs time-based indices and shard planning'], useWhen: 'Interview default. Time-based indices (one per day) keep deletes and retention cheap.' }
        ] }
      ]
    },
    {
      id: 'deep-dive-3',
      title: 'Deep dive 3: notifications and the social graph under mutation',
      blocks: [
        { t: 'h', text: 'Notifications' },
        { t: 'p', text: "Mentions, replies, likes, retweets and follows generate notifications. We treat them as another consumer of the event stream feeding the pipeline in [[cs-notification-system]]: the event is mapped to recipients (a mention has at most 50 recipients, a cap we choose; a like has exactly one: the tweet author), run through user preferences and a rate limiter, written to the recipient's notification inbox (a per-user partition, newest first), and optionally pushed via APNs or FCM." },
        { t: 'list', ordered: false, items: [
          "**Aggregation**: a viral tweet getting 50,000 likes must not send 50,000 pushes. Aggregate in a short window per (recipient, tweet, type) and deliver one notification, 'Asha and 49,999 others liked your tweet'. Aggregation is a stateful stream operation keyed by recipient.",
          '**Priority**: mentions and replies are pushed; likes are inbox-only unless the user opted in. Quiet hours and mute lists apply.',
          '**Delivery semantics**: at-least-once from the log with a dedupe key (event id) at the inbox, so retries do not duplicate. See [[delivery-semantics]].'
        ] },
        { t: 'h', text: 'Follow and unfollow under concurrency' },
        { t: 'p', text: "A follow touches the forward edge (follows), the reverse edge (followers), two counters, a possible backfill of the timeline, and a notification. These live in different partitions, so the operation is a small saga. The user-facing guarantee is simple: after the follow call returns, the follower sees the follow state correct for themselves and starts receiving new tweets; everything else converges." },
        { t: 'steps', items: [
          { title: 'Write the forward edge', text: 'The follows row (follower_id, followee_id) is the source of truth for the follower. It is written with a conditional insert so a double tap is a no-op.' },
          { title: 'Emit FollowCreated', text: 'Published from the follows table change stream (or an outbox on SQL shards), never as a second write that a crash could skip. Consumers: the reverse-edge writer, the counter updater, the timeline backfiller, the notification service.' },
          { title: 'Reverse edge and counters', text: 'The reverse edge is written idempotently. Counters are updated by an aggregator and reconciled nightly against edge counts.' },
          { title: 'Backfill', text: 'Insert the followee latest 20 tweets into the follower home timeline so the new follow feels instant.' },
          { title: 'Unfollow', text: 'Delete the forward edge and emit FollowDeleted. Consumers apply follow and unfollow for one pair in order (partition the stream by the pair, or carry a version) so a delayed follow cannot resurrect the edge. Timeline reads filter out authors the reader no longer follows while old entries age out.' }
        ] },
        { t: 'p', text: "Protected accounts add an approval state (pending follow request) that must be honoured by every consumer, including search and trends, which is a good example of why deletion and visibility changes need their own events. Blocks need the strongest guarantee, since a leak is a safety problem: enforce them at read time and again in hydration, never only in derived lists." },
        { t: 'h', text: 'Graph partitions and the hot follower list' },
        { t: 'p', text: "A celebrity's follower list is a hot, huge partition. The bucketed layout (followee_id, bucket) lets the fan-out job scan all buckets in parallel and bounds the partition size. Reads like 'is A following B' go to the forward table by (A, B), never to B's follower list, so a celebrity's list is only touched by fan-out and the paginated follower UI. For a mutual-follower count or 'who you follow follows this account', an in-memory graph service built from the edge tables handles set intersection quickly, treated as a cache, not as a source of truth." }
      ]
    },
    {
      id: 'scaling-bottlenecks',
      title: 'Scaling, bottlenecks and failure handling',
      blocks: [
        { t: 'table', head: ['Pressure', 'What breaks', 'Mitigation'], rows: [
          ['Live event (final, election): 5-10x tweet rate in minutes', 'Fan-out queue lag; indexing and trends fall behind', 'Autoscale workers on lag; raise the high-fanout cutoff dynamically; shed low-priority work (trends and notification aggregation) before timelines; durable log absorbs the burst.'],
          ['10x users', 'Timeline Redis memory (200 TB), tweet store hot partitions', 'Shorter lists (400), compact id encoding, more shards on consistent hashing, two-level caches.'],
          ['100x', 'Cross-region latency and egress', 'Regional clusters with local fan-out; replicate tweet events across regions; each region owns timelines of its users. See [[multi-region-architecture]].'],
          ['Viral tweet', 'Cache hot key, counter contention', 'Replicated keys, local caches, sharded counters, batched increments.'],
          ['Clock skew on id generators', 'Duplicate or reordered ids', 'Monitor skew, refuse backwards time, allocate worker ids through a coordination service with leases.'],
          ['Redis node loss', 'Timelines missing for a slice of users', 'Replica failover; otherwise rebuild by pull with rate limits and coalescing. See [[cache-pitfalls]].']
        ], caption: 'Pressures and responses.' },
        { t: 'h', text: 'Failure handling' },
        { t: 'list', ordered: false, items: [
          'The tweet store and the event log are the only durable truth for tweets. Timelines, search index, trends and counters can all be rebuilt by replaying the log from a checkpoint, which is why the log has multi-day retention.',
          'If the search tier is down, the product serves a degraded search error; nothing else is affected because the consumers are decoupled.',
          'If trends is behind, the published trends list is simply stale; it is recomputed every minute and the last good result remains served from cache.',
          'A fan-out worker crash mid-batch causes a retry of the whole event; because inserts are idempotent (sorted set by id), the duplicate work is harmless. See [[idempotency-exactly-once]].',
          'If the id generator coordination service is unavailable, running workers keep issuing ids only until their worker-id lease expires, then must stop, or two generators could end up sharing an id. Use a long lease TTL (hours) so an outage can be ridden out; new workers cannot start meanwhile.'
        ] },
        { t: 'h', text: 'Consistency choices' },
        { t: 'p', text: "Timelines, counts, search and trends are eventually consistent and may disagree for seconds; that is the explicit trade for availability. Strong or read-your-writes behaviour is applied only where the user would see a bug: your own tweet appears on your own timeline at once (merged from your user timeline at read time), your own likes and follows are reflected immediately for you (checked against the primary or a per-user write cache), and blocks and deletions are enforced during hydration. See [[consistency-models]], [[replication-lag-patterns]] and [[pacelc]]." },
        { t: 'h', text: 'Caching summary' },
        { t: 'list', ordered: false, items: [
          'Tweet cache (id to object), the highest hit-rate cache in the system because recent tweets are re-read by many followers.',
          'Timeline cache (home lists), user timeline cache for high-fanout authors, social graph cache for follows checks and the celebrity-followee list.',
          'CDN for media and avatars; timelines are personal and not CDN cacheable.',
          'Search query cache for popular queries during events (short TTL).'
        ] },
        { t: 'viz', id: 'feed-fanout', caption: 'Revisit the fan-out simulator with a heavier follower tail to see why a threshold, not a faster queue, is the answer.' }
      ]
    },
    {
      id: 'tradeoffs-alternatives',
      title: 'Trade-offs and alternatives we did not choose',
      blocks: [
        { t: 'table', head: ['Decision', 'Chosen', 'Alternative', 'Why not'], rows: [
          ['Id scheme', 'Snowflake', 'UUIDv4, DB sequence', 'UUIDs lose time ordering and bloat indexes; a single sequence is a bottleneck and SPOF.'],
          ['Home timeline', 'Hybrid push with pull for high fan-out', 'Pure pull from followees', '130k reads per second times hundreds of followees overwhelms the store.'],
          ['Timeline contents', 'Ids (and retweeter) only', 'Full tweets', 'Deletes, edits and counters make copies untenable.'],
          ['Graph storage', 'Two denormalised edge tables', 'Graph database', 'One-hop access is all the request path needs; sharded edge tables scale predictably.'],
          ['Trends counting', 'CMS + heap with baseline scoring', 'Exact counts, or sampling', 'Exact counts explode with distinct terms; sampling loses rare-but-rising terms.'],
          ['Search', 'Dedicated real-time index fed by the log', 'Query the primary database with LIKE', 'No inverted index, no ranking, full scans.'],
          ['Counters', 'Sharded, batched, approximate', 'Row-level locks on a single counter row', 'Hot tweets would serialise on one lock.'],
          ['Event spine', 'Log with independent consumers', 'Tweet service calling each downstream directly', 'Tight coupling: one slow consumer slows posting; adding a consumer needs a code change in the producer.']
        ], caption: 'Alternatives and reasons.' },
        { t: 'p', text: "One deeper alternative: a **fully ranked, pull-based For You timeline** built from candidate sources (in-network from the follow graph, out-of-network from embeddings), which is the shape Twitter described when it open sourced its For You pipeline in 2023. It moves the weight from storage and fan-out to retrieval and ranking infrastructure. The design here is the in-network core, and the ranking funnel from [[cs-news-feed]] sits on top of it." }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions and answers',
      blocks: [
        { t: 'h', text: '1. How do you guarantee ids are unique across data centers?' },
        { t: 'p', text: "Every generator has a distinct worker id (datacenter bits plus machine bits) leased from a coordination service, and each worker's output is unique by construction: (time, worker, sequence) cannot collide unless the clock goes backwards, which we refuse. Worker ids are not reused until their last-used timestamp has passed." },
        { t: 'h', text: '2. Can you sort a timeline by id when ids come from many workers?' },
        { t: 'p', text: "Approximately. Two tweets created within the clock skew of each other can sort in the wrong order. Nobody can perceive a few milliseconds of error, and we only need a consistent total order for pagination, which ids provide, because the order is by (time, worker, sequence) and does not change." },
        { t: 'h', text: '3. How do you delete a tweet everywhere?' },
        { t: 'p', text: "Soft-delete in the tweet store, emit TweetDeleted, tombstone it in the search index and the author timeline, and evict cache keys. Home timelines still hold the id, but hydration drops deleted tweets, so the visible effect is immediate and cleanup is lazy." },
        { t: 'h', text: '4. How do you compute follower counts for a 100M-follower account?' },
        { t: 'p', text: "Not by counting rows. A counter is updated by the follow pipeline in batched, sharded increments and reconciled against a periodic edge-table scan. The count shown is approximate and may lag by seconds." },
        { t: 'h', text: '5. How do trends avoid being dominated by common words or bots?' },
        { t: 'p', text: "Stopword lists and baselines (score the change relative to normal for that hour), distinct-author counts per term via HyperLogLog, per-user contribution caps, and a moderation filter before publish." },
        { t: 'h', text: '6. How would you make search results rank by relevance, not just recency?' },
        { t: 'p', text: "Each shard returns candidates scored by a cheap function (text match, recency, author quality, engagement so far). A merger pulls the top candidates across shards and applies a heavier ranker. Engagement signals come from the counters pipeline, joined at query time with a short cache." },
        { t: 'h', text: '7. What happens to timelines when someone changes their account to protected?' },
        { t: 'p', text: "Emit a visibility-changed event. Consumers re-evaluate: the fan-out stops pushing to non-approved followers, the read-time filter removes tweets of protected authors from non-followers, and the search index applies a visibility filter. Read-time enforcement is the safety net while derived data converges." },
        { t: 'h', text: '8. How would you rebuild all timelines after a catastrophic cache loss?' },
        { t: 'p', text: "Do not rebuild them all. Serve on-demand rebuilds by pull as users arrive, rate limited and coalesced, most active users first (prioritised from the recent-activity set), and replay the last few hours of the log to pre-warm the top N million timelines. The tweet store and graph can serve the rebuild load for hours if concurrency is controlled." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'table', head: ['Dimension', 'Adequate', 'Strong'], rows: [
          ['Scope', 'Builds a feed with a posts table and a followers table.', 'Separates home and user timelines, identifies search, trends and notifications as event consumers, and says what is out of scope.'],
          ['Ids', 'Says use UUID or auto-increment.', 'Explains why time-sortable ids matter for pagination and indexes, describes Snowflake bit layout with capacity numbers, and the clock hazard.'],
          ['Fan-out', 'Push or pull.', 'Hybrid with threshold, hysteresis, active-follower priority, separate queues, and dynamic backpressure.'],
          ['Graph', 'One followers table.', 'Two denormalised tables, bucketed partitions for huge accounts, follow as an idempotent multi-step flow, counters reconciled.'],
          ['Trends', 'A SQL GROUP BY on hashtags.', 'Streaming windowed counts, count-min sketch plus heap with error bound, baseline scoring, and anti-bot measures.'],
          ['Hot keys', 'Add a cache.', 'Replicated hot keys, local caches, sharded counters, batched increments, and the read/write split of the problem.'],
          ['Operations', 'Replicas and autoscaling.', 'Events spike, log replay for rebuild, degradation order, consumer isolation, and what is stale versus lost.']
        ], caption: 'Adequate versus strong.' },
        { t: 'h', text: 'Red flags' },
        { t: 'list', ordered: false, items: [
          'Treating Twitter as a CRUD app over one relational database.',
          'Fan-out inside the tweet request path.',
          'Using sort-by-timestamp on a non-unique column as the pagination cursor (ties duplicate or skip tweets).',
          'Counting trending terms with a global SQL table and a single lock.',
          'Forgetting that a deleted, blocked or protected tweet must disappear from derived data and search.',
          'Never mentioning the celebrity.',
          'Claiming exactly-once delivery from the queue instead of designing idempotent consumers.'
        ] },
        { t: 'callout', kind: 'sde2', text: "If time is short, go deep on one of: hybrid fan-out math, Snowflake plus cursor pagination, or the trends sketch. Interviewers prefer one quantified deep dive over five name-drops." }
      ]
    }
  ],
  takeaways: [
    'Twitter is a feed plus three event consumers (search, trends, notifications) hanging off one durable tweet log.',
    'Snowflake ids (41-bit ms timestamp, 10-bit worker, 12-bit sequence) are generated locally, sort by time and double as pagination cursors; refuse to issue ids if the clock moves backwards.',
    'Home timeline is precomputed by hybrid fan-out into capped Redis sorted sets of tweet ids; user timeline is a per-author partition scan and doubles as the pull source for high fan-out accounts.',
    'The social graph is two denormalised edge tables (follows and followers), bucketed for huge accounts, with follow and unfollow as idempotent multi-step flows and reconciled counters.',
    'Trends are a streaming heavy-hitter problem: count in time-bucketed count-min sketches, track candidates in a heap, score by deviation from baseline, and count distinct authors to resist bots.',
    'Hot tweets need read replication across cache keys, sharded batched counters and approximate displayed counts.',
    'Deletes, blocks and protected-account visibility are enforced at read and hydration time because derived data lags.',
    'Independent consumers on a log isolate failures: a lagging indexer or trends job never delays timelines, and every derived store can be rebuilt by replay.'
  ],
  interviewQuestions: [
    { q: 'Design the id generation for tweets. Why not UUIDs?', level: 'SDE-2', hint: 'Ordering, index locality, size, coordination.', answer: [
      'Need unique, roughly time-ordered, 64-bit ids generated without a central bottleneck.',
      'Snowflake: 41 bits ms since epoch, 10 bits worker, 12 bits sequence: 4,096 ids/ms/worker, about 69 years.',
      'UUIDv4 is random: no time order for cursors, random B-tree inserts, 128 bits doubles index size.',
      'Handle clock skew: refuse backwards time, monitor NTP; allocate worker ids via a coordination service.'
    ] },
    { q: 'How do you design trending topics for a region at 1,500 tweets per second?', level: 'SDE-2', hint: 'Streaming, approximate counts, baseline.', answer: [
      'Consume the tweet stream, extract terms, partition by term.',
      'Count in per-minute count-min sketches with a candidate heap; sum 60 buckets for the sliding window.',
      'Score by velocity against a baseline rather than raw volume; count distinct authors to resist spam.',
      'Error bound: epsilon = e / width; width 2^20 gives about 2.6e-6 of total events; it never undercounts.'
    ] },
    { q: 'Explain how the home timeline differs from the user timeline and how each is served.', level: 'SDE-2', hint: 'One is a union, one is a single partition.', answer: [
      'User timeline: range scan on a partition keyed by author id, no precomputation.',
      'Home timeline: union over followees, precomputed by fan-out on write into Redis sorted sets, capped at 800.',
      'High fan-out authors are not pushed; the timeline service merges their user timelines at read time.',
      'Both are hydrated from a tweet cache and filtered for deletes and blocks at read time.'
    ] },
    { q: 'A single tweet receives 100,000 likes per second. What do you do?', level: 'SDE-2', hint: 'Both the write counter and the read are hot.', answer: [
      'Do not update one counter row: use sharded counters (N sub-counters) or batch increments in memory.',
      'Publish likes to the log; aggregate per tweet per second and write one increment.',
      'Replicate the tweet cache entry under multiple keys and add local caches.',
      'Show approximate counts; keep the exact like set for the did-I-like-it check.'
    ] },
    { q: 'Design the follow system so that follow and unfollow are correct when requests are retried or race.', level: 'SDE-3', hint: 'Idempotent edges, ordering, denormalised copies.', answer: [
      'Forward edge conditional insert is the source of truth; double follows are no-ops.',
      'Emit an event; reverse edge and counters updated idempotently by consumers.',
      'Race between follow and unfollow: order by event version or timestamp per (follower, followee); last writer wins using a per-pair version.',
      'Reconcile counters and reverse edges against the forward table periodically.'
    ] }
  ],
  quiz: [
    { q: 'Two tweets are created 3 ms apart on different Snowflake workers whose clocks differ by 5 ms. What can happen?', options: ['They get the same id', 'The later tweet can have a smaller id, so they sort slightly out of order', 'One of them is rejected', 'The sequence number resets and corrupts both ids'], answer: 1, explain: 'Ids are unique because of the worker bits, but ordering is only as good as the clock agreement. A few milliseconds of mis-ordering is acceptable, while duplicates are impossible without a backwards clock on the same worker.' },
    { q: 'You count hashtags with a count-min sketch. What is true about its estimate for a given term?', options: ['It can be lower than the true count', 'It can list all heavy hitters without extra state', 'It is exact if depth is at least 3', 'It is never lower than the true count, and the error is bounded by epsilon times total events with high probability'], answer: 3, explain: 'Collisions only add to counters, so the minimum across rows is an upper bound on the true count. The sketch stores no keys, so listing top terms needs a separate heap or Space-Saving structure.' },
    { q: "Why is sharding the tweets table by author_id a poor choice?", options: ['Author ids are not unique', 'A celebrity or an event pins a huge load on one shard, and hydration by tweet id would need a lookup of the author first', 'It prevents caching', 'Range scans become impossible'], answer: 1, explain: 'Tweet reads are by tweet id and spread naturally under hash(tweet_id). Sharding by author concentrates hot authors on one shard; the per-author view is served by a separate index table.' },
    { q: 'A 60M-follower account tweets. Which fan-out behavior best protects freshness for everyone else?', options: ['Push to all followers synchronously', 'Delay all other tweets until the celebrity tweet finishes', 'Skip push for high fan-out authors and merge their user timeline at read time', 'Store the tweet text in every follower timeline'], answer: 2, explain: 'Pulling a few hot authors costs a few cache reads per timeline request, while pushing costs 60M inserts that would consume the fan-out fleet for a minute. Copying text makes deletes impossible to propagate quickly.' },
    { q: 'Which statement about the pagination token for timelines is correct?', options: ['Use the page number for stability', 'Use the last returned tweet id, because Snowflake ids are time sortable and unique', 'Use the offset into the sorted set', 'Use the client wall-clock timestamp'], answer: 1, explain: 'Id is a unique total order that does not shift when new tweets arrive. Offsets move; client timestamps can collide or be wrong; page numbers are offsets in disguise.' },
    { q: 'Likes on a viral tweet arrive at 100k per second and the like counter is a single row. What is the immediate failure?', options: ['Lock contention serialises increments on one row or key, so latency and errors grow', 'Network bandwidth', 'The id generator runs out of sequence numbers', 'The search index falls behind'], answer: 0, explain: 'A single hot row has to serialise writers. Sharded counters and batched aggregation turn one hot spot into many cool ones.' }
  ],
  flashcards: [
    { front: 'Snowflake id layout', back: '1 unused bit, 41 bits ms since custom epoch (about 69.7 years), 10 bits worker id, 12 bits sequence (4,096 ids per ms per worker). Time sortable, no coordination.' },
    { front: 'Why time-sortable ids help pagination', back: 'The id is a unique, stable total order. A page is "id < last_seen", unaffected by new tweets, and the same id is the sort key for storage.' },
    { front: 'Home vs user timeline', back: 'Home: union over followees, precomputed. User: one author tweets, a partition range scan, and the pull source for high fan-out accounts.' },
    { front: 'Count-min sketch', back: 'A d x w counter matrix; each item increments one cell per row via d hashes; estimate is the min of its cells. Overcounts only; error <= (e/w) x N with probability 1 - e^(-d).' },
    { front: 'Why a heap beside a sketch?', back: 'A sketch stores no keys so it cannot list heavy hitters. A small min-heap of candidate terms with their estimated counts yields the top K.' },
    { front: 'Trend score', back: 'Deviation from baseline (current minus expected, scaled), not raw volume, so a surging niche term outranks a perpetually popular one.' },
    { front: 'Sharded counter', back: 'Split a hot counter into N sub-counters; increments pick one; reads sum them. Removes lock contention on viral tweets.' },
    { front: 'Follower list for celebrities', back: 'Partition by (followee_id, bucket) so a huge list is spread across partitions and scanned in parallel by fan-out.' },
    { front: 'Where do deletes get enforced?', back: 'At hydration/read time (check a deleted flag), plus lazy cleanup of derived lists, because fan-out of deletes repeats write amplification.' },
    { front: 'Search tier layout', back: 'Recent tweets in an in-memory inverted index, sharded by tweet id with time-ordered segments; older tiers on disk; queries scatter-gather across shards and merge by rank.' }
  ],
  resources: [
    { title: 'Announcing Snowflake', url: 'https://github.com/twitter-archive/snowflake', type: 'repo', author: 'Twitter (archived)', why: 'The original id generation service: bit layout, worker ids, clock handling.', free: true },
    { title: 'Timelines at Scale', url: 'https://www.infoq.com/presentations/Twitter-Timeline-Scalability/', type: 'video', author: 'Raffi Krikorian', why: 'Push versus pull timelines, Redis timeline caches and the celebrity exception, from the engineer who ran the platform.', free: true },
    { title: 'Count-min sketch', url: 'https://en.wikipedia.org/wiki/Count%E2%80%93min_sketch', type: 'article', author: 'Wikipedia', why: 'Definition, error bounds and the update/estimate algorithm used for streaming top-K.', free: true },
    { title: 'TAO: Facebook distributed data store for the social graph', url: 'https://www.usenix.org/system/files/conference/atc13/atc13-bronson.pdf', type: 'paper', author: 'Bronson et al.', why: 'A production approach to storing and caching a huge social graph, comparable to the follow graph here.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net/', type: 'book', author: 'Martin Kleppmann', why: 'The Twitter timeline example of describing load, and the stream processing chapter.', free: false }
  ],
  viz: ['snowflake-id', 'feed-fanout'],
  checked: '2026-12-13',
  sources: [
    { title: "Twitter Snowflake (2010 source, IdWorker.scala)", url: "https://github.com/twitter-archive/snowflake/blob/snowflake-2010/src/main/scala/com/twitter/service/snowflake/IdWorker.scala", supports: "Custom epoch 1288834974657, 5 datacenter + 5 worker bits, 12 sequence bits, rejects a backwards clock" },
    { title: "X developer docs: X IDs", url: "https://docs.x.com/fundamentals/x-ids", supports: "Ids are 64-bit Snowflake values that lose precision in JavaScript, so use strings" },
    { title: "Redis ZADD", url: "https://redis.io/docs/latest/commands/zadd/", supports: "Scores are doubles, exact only to 2^53; equal scores order lexicographically" },
    { title: "Earlybird: Real-Time Search at Twitter (Busch et al., ICDE 2012)", url: "https://cs.uwaterloo.ca/~jimmylin/publications/Busch_etal_ICDE2012.pdf", supports: "In-memory real-time index, tweets hash partitioned across servers, usually searchable within 10 seconds" },
    { title: "FlockDB README", url: "https://github.com/twitter-archive/flockdb", supports: "Twitter's sharded adjacency-list store for the follow graph, no multi-hop queries" },
    { title: "An improved data stream summary: the count-min sketch (Cormode and Muthukrishnan)", url: "https://dsf.berkeley.edu/cs286/papers/countmin-latin2004.pdf", supports: "Width e/epsilon, depth ln(1/delta), estimate never below the true count and error bounded by epsilon times the total" },
    { title: "Redis HyperLogLog", url: "https://redis.io/docs/latest/develop/data-types/probabilistic/hyperloglogs/", supports: "Distinct counting with 0.81% standard error" },
    { title: "twitter/the-algorithm", url: "https://github.com/twitter/the-algorithm", supports: "For You candidates come from both followed and unfollowed accounts" }
  ]
});
