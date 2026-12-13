SDH.addTopic({
  id: "pattern-to-problem-map",
  track: "toolkit",
  kind: "cheatsheet",
  title: "Which Concept Shows Up in Which Problem",
  subtitle: "A matrix of all 33 case studies against the concepts they exercise, plus the eight archetypes that explain why the problems rhyme",
  level: 2,
  minutes: 35,
  importance: 3,
  tags: ["cheat-sheet", "patterns", "case-studies", "archetypes"],
  prereqs: ["interview-framework"],
  related: ["tradeoff-cheat-sheet", "final-week-revision", "common-mistakes", "sde2-expectations", "db-selection-guide"],
  summary: "Thirty-three famous interview problems are really eight archetypes assembled from about a dozen recurring concepts. This map shows which concepts each case study leans on, reverses the index (concept to problems), gives 'if the prompt says X, reach for Y' recipes, and sketches the skeleton architecture and five concepts to bring up for each archetype.",
  sections: [
    {
      id: "why-it-rhymes",
      title: "Why the problems rhyme",
      blocks: [
        { t: "p", text: "A candidate who studies 33 designs as 33 separate stories carries a heavy load and still gets surprised. A candidate who sees eight shapes with a dozen interchangeable parts carries much less, and gets surprised less. Design a URL shortener and a pastebin and the first 80 percent of the answer is the same: generate an id, store a mapping, cache the hot reads, expire old data. The interview differs in the remaining 20 percent, which is where the interviewer probes." },
        { t: "p", text: "This page is a map for that compression. Section 2 gives matrices of which concepts each case study leans on. Section 3 reverses the index. Section 4 turns it into recipes you can apply in the first five minutes of a prompt. Section 5 describes the eight archetypes with a skeleton architecture each. Use it after reading the case studies, not instead of them, and use it again as the main revision tool in [[final-week-revision]]." },
        { t: "diagram", dir: "LR", caption: "The compression: many prompts, eight archetypes, a dozen concept building blocks.",
          nodes: [
            { id: "p", label: "33 prompts", kind: "user", sub: "URL shortener ... exchange" },
            { id: "a", label: "8 archetypes", kind: "gateway", sub: "the shape of the problem" },
            { id: "c", label: "~12 concepts", kind: "service", sub: "hashing, cache, queue..." },
            { id: "t", label: "Trade-offs", kind: "cache", sub: "see the cheat sheet" },
            { id: "d", label: "Your design", kind: "db", sub: "numbers + choices" }
          ],
          edges: [
            { from: "p", to: "a", label: "classify in 2 min" }, { from: "a", to: "c", label: "select" },
            { from: "c", to: "t", label: "justify" }, { from: "t", to: "d", label: "decide" }
          ] },
        { t: "callout", kind: "interview", title: "Name the archetype aloud", text: "Within the first few minutes, say: 'This looks like a feed problem: heavy reads, fan-out on write versus read, celebrity accounts.' It signals pattern recognition, steers your clarifying questions, and tells the interviewer which deep dive you will likely pick. Be ready to be corrected; the interviewer may want a different emphasis." },
        { t: "p", text: "A caution: a matrix is a prior, not a script. If the interviewer's version changes a requirement (the shortener must support analytics, or the pastebin must support private links with auth), your emphasis moves. The point is to know where the standard weight sits so you can deliberately shift it. For trade-offs inside each cell see [[tradeoff-cheat-sheet]]." }
      ]
    },
    {
      id: "matrix",
      title: "The matrix: case studies versus concepts",
      blocks: [
        { t: "p", text: "Read the tables as follows. **●** means the concept is central: the case study's deep dive or its hardest question depends on it. **○** means it appears in a supporting role and you should be able to mention it in one sentence. **-** means it rarely matters. The marks are a judgement based on how the case studies in this hub are structured and how the problems are normally asked; a different interviewer may weight them differently. Column heads: **Shard** = [[sharding-partitioning]] and [[consistent-hashing]]; **Cache** = [[caching-fundamentals]]; **Queue** = [[message-queues]] or log; **Blob/CDN** = [[object-storage]] and [[cdn]]; **Rate** = rate limiting or admission control; **Fan** = fan-out or broadcast; **Geo** = geospatial; **Idem/Saga** = [[idempotency-exactly-once]], [[saga-pattern]], [[outbox-pattern]]; **Leader/Order** = [[leader-election]], locks, consensus, or a single sequencer; **Stream** = stream or batch pipelines; **Search** = indexing and retrieval." },
        { t: "h", text: "Read-heavy lookups and feeds" },
        { t: "table", head: ["Problem", "Shard", "Cache", "Queue", "Blob/CDN", "Rate", "Fan", "Geo", "Idem/Saga", "Leader/Order", "Stream", "Search"], rows: [
          ["[[cs-url-shortener]]", "●", "●", "○", "○", "○", "-", "-", "○", "-", "○", "-"],
          ["[[cs-pastebin]]", "○", "●", "-", "●", "○", "-", "-", "-", "-", "-", "-"],
          ["[[cs-typeahead]]", "●", "●", "○", "○", "-", "-", "-", "-", "-", "●", "●"],
          ["[[cs-search-engine]]", "●", "●", "○", "○", "-", "○", "-", "-", "-", "●", "●"],
          ["[[cs-news-feed]]", "●", "●", "●", "○", "○", "●", "-", "-", "-", "○", "-"],
          ["[[cs-twitter]]", "●", "●", "●", "○", "○", "●", "-", "-", "-", "○", "○"],
          ["[[cs-instagram]]", "●", "●", "○", "●", "-", "●", "-", "-", "-", "-", "○"],
          ["[[cs-notification-system]]", "○", "○", "●", "-", "●", "●", "-", "●", "-", "-", "-"]
        ], caption: "Group 1: lookups (archetype 1) and feeds (archetype 2)." },
        { t: "h", text: "Realtime, geo and booking" },
        { t: "table", head: ["Problem", "Shard", "Cache", "Queue", "Blob/CDN", "Rate", "Fan", "Geo", "Idem/Saga", "Leader/Order", "Stream", "Search"], rows: [
          ["[[cs-chat-system]]", "●", "○", "●", "○", "○", "●", "-", "●", "○", "-", "○"],
          ["[[cs-google-docs]]", "○", "○", "○", "-", "-", "●", "-", "○", "●", "○", "-"],
          ["[[cs-video-conferencing]]", "○", "-", "-", "○", "-", "●", "-", "-", "○", "○", "-"],
          ["[[cs-uber]]", "●", "○", "○", "-", "-", "-", "●", "○", "●", "○", "-"],
          ["[[cs-proximity-service]]", "●", "●", "-", "○", "○", "-", "●", "-", "-", "-", "●"],
          ["[[cs-food-delivery]]", "○", "○", "●", "-", "-", "-", "●", "●", "○", "○", "●"],
          ["[[cs-ticket-booking]]", "○", "○", "●", "○", "●", "-", "-", "●", "●", "-", "○"],
          ["[[cs-hotel-booking]]", "●", "○", "○", "○", "-", "-", "○", "●", "●", "-", "●"],
          ["[[cs-flash-sale]]", "○", "●", "●", "○", "●", "-", "-", "●", "●", "-", "-"]
        ], caption: "Group 2: realtime (archetype 3), geo and matching (archetype 4), booking and inventory (archetype 5)." },
        { t: "h", text: "Money, pipelines and aggregation" },
        { t: "table", head: ["Problem", "Shard", "Cache", "Queue", "Blob/CDN", "Rate", "Fan", "Geo", "Idem/Saga", "Leader/Order", "Stream", "Search"], rows: [
          ["[[cs-payment-system]]", "○", "-", "●", "-", "○", "-", "-", "●", "○", "○", "-"],
          ["[[cs-digital-wallet]]", "●", "○", "○", "-", "○", "-", "-", "●", "●", "○", "-"],
          ["[[cs-stock-exchange]]", "○", "-", "●", "-", "○", "○", "-", "○", "●", "●", "-"],
          ["[[cs-ad-click-aggregator]]", "●", "-", "●", "○", "-", "-", "-", "●", "-", "●", "-"],
          ["[[cs-metrics-monitoring]]", "●", "○", "●", "○", "-", "-", "-", "-", "-", "●", "○"],
          ["[[cs-web-crawler]]", "●", "○", "●", "○", "●", "-", "-", "●", "-", "○", "○"],
          ["[[cs-leaderboard]]", "●", "●", "○", "-", "-", "-", "-", "○", "-", "○", "-"]
        ], caption: "Group 3: payments and ledgers (archetype 6), pipelines and aggregation (archetype 7)." },
        { t: "h", text: "Storage and infrastructure" },
        { t: "table", head: ["Problem", "Shard", "Cache", "Queue", "Blob/CDN", "Rate", "Fan", "Geo", "Idem/Saga", "Leader/Order", "Stream", "Search"], rows: [
          ["[[cs-key-value-store]]", "●", "○", "-", "-", "-", "-", "-", "○", "○", "-", "-"],
          ["[[cs-distributed-cache]]", "●", "●", "-", "-", "-", "-", "-", "-", "○", "-", "-"],
          ["[[cs-message-queue]]", "●", "-", "●", "-", "-", "○", "-", "●", "●", "○", "-"],
          ["[[cs-object-store]]", "●", "○", "-", "●", "-", "-", "-", "○", "○", "○", "-"],
          ["[[cs-dropbox]]", "○", "○", "○", "●", "-", "○", "-", "●", "-", "-", "-"],
          ["[[cs-youtube-netflix]]", "○", "●", "●", "●", "-", "-", "-", "○", "-", "○", "○"],
          ["[[cs-rate-limiter]]", "●", "○", "-", "-", "●", "-", "-", "○", "○", "-", "-"],
          ["[[cs-unique-id-generator]]", "○", "-", "-", "-", "-", "-", "-", "-", "○", "-", "-"],
          ["[[cs-job-scheduler]]", "●", "-", "●", "-", "-", "-", "-", "●", "●", "-", "-"]
        ], caption: "Group 4: storage and infrastructure (archetype 8). For [[cs-unique-id-generator]] the central ideas are clocks and uniqueness, covered in [[time-and-clocks]] and [[id-generation]], which have no column here." },
        { t: "callout", kind: "note", title: "What the matrix says at a glance", text: "Sharding and queues light up most columns: nearly every non-trivial problem partitions data and decouples work. Caching is central whenever reads dominate. Idempotency and leader/ordering concentrate in money, booking and infrastructure problems, where wrongness is expensive. Geo and search are specialist and appear in few problems, so learn them once and well." }
      ]
    },
    {
      id: "reverse-index",
      title: "The reverse index: concept to problems",
      blocks: [
        { t: "p", text: "When you have just revised a concept and want to see it in action, or when an interviewer says 'where have you seen this before?', use the reverse index. Each row names the problems where the concept is central, the problems where it is a supporting character, and the topic to reread." },
        { t: "table", head: ["Concept", "Central in", "Supporting in", "Reread"], rows: [
          ["Consistent hashing / sharding", "[[cs-key-value-store]], [[cs-distributed-cache]], [[cs-message-queue]], [[cs-object-store]], [[cs-chat-system]], [[cs-rate-limiter]], [[cs-url-shortener]], [[cs-twitter]], [[cs-uber]], [[cs-hotel-booking]]", "[[cs-pastebin]], [[cs-notification-system]], [[cs-ticket-booking]], [[cs-payment-system]]", "[[consistent-hashing]], [[sharding-partitioning]], [[resharding-hotspots]]"],
          ["Caching and hot keys", "[[cs-url-shortener]], [[cs-pastebin]], [[cs-distributed-cache]], [[cs-flash-sale]], [[cs-leaderboard]], [[cs-youtube-netflix]], [[cs-news-feed]], [[cs-typeahead]], [[cs-proximity-service]]", "[[cs-rate-limiter]], [[cs-chat-system]], [[cs-dropbox]]", "[[cache-strategies]], [[cache-pitfalls]], [[distributed-cache]]"],
          ["Queues, logs, async work", "[[cs-notification-system]], [[cs-message-queue]], [[cs-job-scheduler]], [[cs-payment-system]], [[cs-web-crawler]], [[cs-ticket-booking]], [[cs-news-feed]], [[cs-chat-system]], [[cs-youtube-netflix]]", "[[cs-url-shortener]], [[cs-typeahead]], [[cs-dropbox]]", "[[message-queues]], [[kafka-deep-dive]], [[dead-letter-backpressure]]"],
          ["CDN and blobs", "[[cs-youtube-netflix]], [[cs-dropbox]], [[cs-object-store]], [[cs-instagram]], [[cs-pastebin]]", "[[cs-web-crawler]], [[cs-chat-system]], [[cs-flash-sale]], [[cs-url-shortener]]", "[[cdn]], [[object-storage]], [[distributed-file-systems]]"],
          ["Rate limiting / admission control", "[[cs-rate-limiter]], [[cs-web-crawler]], [[cs-ticket-booking]], [[cs-flash-sale]], [[cs-notification-system]]", "[[cs-url-shortener]], [[cs-twitter]]", "[[rate-limiting-algorithms]], [[timeouts-load-shedding]]"],
          ["Fan-out (write, read, broadcast)", "[[cs-news-feed]], [[cs-twitter]], [[cs-instagram]], [[cs-notification-system]], [[cs-chat-system]], [[cs-google-docs]], [[cs-video-conferencing]]", "[[cs-stock-exchange]], [[cs-search-engine]], [[cs-dropbox]]", "[[pub-sub]], [[realtime-comms]]"],
          ["Geospatial indexing", "[[cs-uber]], [[cs-proximity-service]], [[cs-food-delivery]]", "[[cs-hotel-booking]]", "[[geospatial-indexing]]"],
          ["Idempotency, saga, outbox", "[[cs-payment-system]], [[cs-digital-wallet]], [[cs-ticket-booking]], [[cs-hotel-booking]], [[cs-flash-sale]], [[cs-food-delivery]], [[cs-ad-click-aggregator]], [[cs-chat-system]], [[cs-job-scheduler]], [[cs-message-queue]]", "[[cs-url-shortener]], [[cs-google-docs]], [[cs-uber]]", "[[idempotency-exactly-once]], [[saga-pattern]], [[outbox-pattern]]"],
          ["Leader election, locks, consensus, single sequencer", "[[cs-job-scheduler]], [[cs-stock-exchange]], [[cs-message-queue]], [[cs-google-docs]], [[cs-ticket-booking]], [[cs-uber]], [[cs-digital-wallet]]", "[[cs-key-value-store]], [[cs-unique-id-generator]], [[cs-distributed-cache]]", "[[leader-election]], [[distributed-locks]], [[consensus-raft-paxos]]"],
          ["Stream and batch processing", "[[cs-ad-click-aggregator]], [[cs-metrics-monitoring]], [[cs-stock-exchange]], [[cs-typeahead]], [[cs-search-engine]]", "[[cs-web-crawler]], [[cs-news-feed]], [[cs-youtube-netflix]], [[cs-leaderboard]]", "[[stream-processing]], [[batch-processing]], [[lambda-kappa]]"],
          ["Search and indexing", "[[cs-search-engine]], [[cs-typeahead]], [[cs-proximity-service]], [[cs-hotel-booking]], [[cs-food-delivery]]", "[[cs-twitter]], [[cs-instagram]], [[cs-chat-system]]", "[[search-engines]], [[probabilistic-structures]]"],
          ["Bloom filters and sketches", "[[cs-web-crawler]], [[cs-ad-click-aggregator]]", "[[cs-url-shortener]], [[cs-distributed-cache]]", "[[probabilistic-structures]]"],
          ["Realtime transport", "[[cs-chat-system]], [[cs-google-docs]], [[cs-video-conferencing]], [[cs-uber]]", "[[cs-notification-system]], [[cs-leaderboard]]", "[[realtime-comms]]"],
          ["Consistency models and replication", "[[cs-key-value-store]], [[cs-digital-wallet]], [[cs-hotel-booking]]", "[[cs-payment-system]], [[cs-object-store]]", "[[replication]], [[consistency-models]], [[quorums]]"]
        ], caption: "Concept to problems. Rows are not exhaustive; they list where the concept earns its place in the standard answer." },
        { t: "p", text: "Two concepts that appear in nearly every answer are not in the table because they are not a choice: **requirements and estimation** ([[requirements-gathering]], [[back-of-envelope]]) and **failure handling** ([[failure-modes-spof]], [[retries-backoff-jitter]]). Treat them as the frame that every row sits inside." }
      ]
    },
    {
      id: "recipes",
      title: "If the prompt says X, reach for Y",
      blocks: [
        { t: "p", text: "These are the associations to build into reflex. Each trigger phrase is something a prompt or a follow-up question actually contains. The right-hand side is the first concept to raise, not the entire answer. Always follow it with the cost." },
        { t: "table", head: ["The prompt or follow-up says...", "Reach for", "Because", "Topic"], rows: [
          ["Short links, unique tokens, ids across many servers", "Pre-allocated id ranges, Snowflake, base62 encoding", "Avoid a central counter and collisions", "[[id-generation]], [[cs-url-shortener]]"],
          ["Millions of reads per second for few hot items", "CDN, in-process cache, replicated hot-key cache, request coalescing", "Spread load for the head of the popularity curve", "[[cache-pitfalls]], [[cdn]]"],
          ["One celebrity has 50 million followers", "Hybrid fan-out: pull for the celebrity, push for others", "Avoid 50 million writes per post", "[[cs-twitter]]"],
          ["Nearby drivers, restaurants, friends", "Geohash, quadtree, S2 cells; a location index in memory or Redis", "Turn 2-D proximity into a keyed or tree lookup", "[[geospatial-indexing]], [[cs-uber]]"],
          ["Never sell the same seat or item twice", "Conditional writes, short-lived holds with TTL, a single owner per item, idempotency keys", "Atomic decrement or compare-and-set on the authoritative record", "[[cs-ticket-booking]], [[distributed-locks]]"],
          ["Charge exactly once, retry safely", "Idempotency key stored with the result, outbox, reconciliation job", "Network retries duplicate requests; exactly-once is built from at-least-once plus dedupe", "[[idempotency-exactly-once]], [[cs-payment-system]]"],
          ["Multi-step workflow across services; one step fails", "Saga with compensations, orchestrator or choreography", "No distributed transaction across services", "[[saga-pattern]], [[distributed-transactions]]"],
          ["Spike of traffic when sale or event opens", "Virtual waiting room, queue-based admission, rate limit, pre-warmed cache", "Protect the database from a thundering herd", "[[cs-flash-sale]], [[timeouts-load-shedding]]"],
          ["Ordering of messages matters", "Partition by entity id, sequence numbers, single writer per key", "Ordering is only per partition or per leader", "[[kafka-deep-dive]], [[cs-chat-system]]"],
          ["Messages must not be lost, but duplicates are OK", "At-least-once delivery, ack after processing, DLQ", "Duplicates are handled by idempotent consumers", "[[delivery-semantics]], [[dead-letter-backpressure]]"],
          ["Count unique visitors for billions of events", "HyperLogLog, Count-Min Sketch, windowed stream aggregation", "Approximate answers fit in memory", "[[probabilistic-structures]], [[stream-processing]]"],
          ["Have we already crawled this URL?", "Bloom filter in front of a persistent set", "Cheap membership test with controlled false positives", "[[probabilistic-structures]], [[cs-web-crawler]]"],
          ["Real-time top-K or leaderboard", "Redis sorted sets, sharded by score range or board, periodic snapshot", "Rank queries become O(log n)", "[[cs-leaderboard]], [[distributed-cache]]"],
          ["Prefix search as you type", "Trie or prefix index, precomputed top suggestions, cached per prefix", "Latency budget of tens of milliseconds", "[[cs-typeahead]], [[search-engines]]"],
          ["Full-text search with ranking", "Inverted index, sharded, near-real-time indexing via CDC", "Relevance scoring needs an index built for it", "[[search-engines]], [[change-data-capture]]"],
          ["Large files, resumable upload, dedupe", "Chunking, content-hash dedupe, object store, metadata DB", "Only the changed chunks travel", "[[cs-dropbox]], [[object-storage]]"],
          ["Video playback worldwide", "Transcode to multiple bitrates, segment, CDN, adaptive bitrate", "Move bytes close to the viewer", "[[cs-youtube-netflix]], [[cdn]]"],
          ["Edit the same document concurrently", "Operational transform or CRDTs, one sequencer per document", "Concurrent edits must converge", "[[cs-google-docs]], [[crdts]]"],
          ["Only one worker should run this job", "Leader election or a lease, fencing tokens", "Mutual exclusion with failover", "[[leader-election]], [[distributed-locks]]"],
          ["Scale writes beyond one machine", "Shard by the primary access key, many logical shards, resharding plan", "Single primary write ceiling", "[[sharding-partitioning]], [[resharding-hotspots]]"],
          ["Users in several continents", "CDN, regional read replicas, geo-routing, regional write ownership", "Light speed latency", "[[multi-region-architecture]], [[dns]]"],
          ["Show the user their own change immediately", "Read-your-writes: read from leader or version token", "Replicas lag", "[[replication-lag-patterns]]"],
          ["Metrics, logs, or time-ordered data at high ingest", "Time-series DB or LSM store, downsampling, retention tiers", "Write-heavy, query by time window", "[[time-series-dbs]], [[b-tree-vs-lsm]]"],
          ["Deliver to phone, email, SMS with user preferences", "Fan-out workers per channel behind queues, templates, provider rate limits, dedupe", "Third parties are slow and rate-limited", "[[cs-notification-system]]"],
          ["Run something at 9 AM daily, exactly once", "Scheduler with persisted triggers, lease-based claiming, idempotent job bodies", "Crashes and clock skew", "[[cs-job-scheduler]], [[task-scheduling-workflows]]"],
          ["Match buyers and sellers in strict order", "Single-threaded sequencer per symbol, replicated log, deterministic state machine", "Total order and low latency beat horizontal scale", "[[cs-stock-exchange]], [[event-sourcing]]"],
          ["How do you know it is broken?", "SLIs and SLOs, metrics, structured logs, traces, alerts on symptoms", "You cannot fix what you cannot see", "[[observability]], [[slo-sla-sli]]"]
        ], caption: "Triggers to concepts. When two rows apply, state both and say which dominates." },
        { t: "callout", kind: "tip", title: "Make the trigger audible", text: "'You said the same seat must never be sold twice. That tells me the seat record needs an atomic conditional update, so I will model a hold with a TTL and confirm with compare-and-set.' Quoting their phrase back and attaching a mechanism proves you listened and shows the reasoning chain." }
      ]
    },
    {
      id: "archetypes-1",
      title: "Archetypes 1 to 4: lookup, feed, messaging, geo",
      blocks: [
        { t: "p", text: "Every archetype below has the same four parts: the **shape** (what the problem is really about), a **skeleton** architecture to draw first, the **five concepts** to bring up, and the **trap** that sinks candidates. The skeleton is intentionally generic; your first diagram should look like it, then diverge on the part the problem emphasises." },
        { t: "h", text: "Archetype 1: read-heavy lookup" },
        { t: "p", text: "**Problems:** [[cs-url-shortener]], [[cs-pastebin]], [[cs-typeahead]], [[cs-search-engine]]. **Shape:** a huge read-to-write ratio over keyed data, with a skewed popularity distribution. The write path is tiny; the interview is about generating keys, caching, and keeping the read path under tens of milliseconds." },
        { t: "diagram", dir: "LR", caption: "Skeleton: read-heavy lookup.",
          nodes: [
            { id: "c", label: "Client", kind: "client" }, { id: "cdn", label: "CDN / edge cache", kind: "cdn" },
            { id: "lb", label: "Load balancer", kind: "lb" }, { id: "app", label: "Stateless app tier", kind: "service" },
            { id: "cache", label: "Cache (Redis)", kind: "cache", sub: "cache-aside" }, { id: "db", label: "Sharded store", kind: "db", sub: "key to value" },
            { id: "idg", label: "ID / key generator", kind: "cron" }, { id: "an", label: "Analytics queue", kind: "queue" }
          ],
          edges: [
            { from: "c", to: "cdn" }, { from: "cdn", to: "lb", label: "miss" }, { from: "lb", to: "app" },
            { from: "app", to: "cache", label: "read" }, { from: "app", to: "db", label: "miss / write" },
            { from: "app", to: "idg", label: "write path", dashed: true }, { from: "app", to: "an", label: "async events", dashed: true }
          ] },
        { t: "list", items: [
          "**Five concepts:** key generation ([[id-generation]]); cache-aside with TTL ([[cache-strategies]]); sharding by key with replication ([[sharding-partitioning]]); expiry and cleanup; read replicas or CDN for the head of the popularity curve ([[cdn]]).",
          "**Typeahead and search variants:** replace the key store with an inverted index or trie ([[search-engines]]) and add an offline pipeline that rebuilds it ([[batch-processing]]).",
          "**Trap:** designing writes in detail and never doing the read-side arithmetic. Always compute read QPS and cache size first."
        ] },
        { t: "h", text: "Archetype 2: feed and fan-out" },
        { t: "p", text: "**Problems:** [[cs-news-feed]], [[cs-twitter]], [[cs-instagram]], [[cs-notification-system]]. **Shape:** one event (a post, an alert) must reach many recipients, and each recipient reads a personalised, ordered list. The central trade-off is push versus pull, shaped by the follower distribution." },
        { t: "diagram", dir: "LR", caption: "Skeleton: feed with hybrid fan-out.",
          nodes: [
            { id: "w", label: "Post / event API", kind: "gateway" }, { id: "st", label: "Post store", kind: "db", sub: "sharded by author" },
            { id: "q", label: "Fan-out queue", kind: "queue" }, { id: "fw", label: "Fan-out workers", kind: "worker" },
            { id: "gr", label: "Social graph", kind: "db", sub: "followers" }, { id: "tl", label: "Timeline cache", kind: "cache", sub: "per-user list" },
            { id: "r", label: "Feed API", kind: "service" }, { id: "c", label: "Client", kind: "client" }
          ],
          edges: [
            { from: "w", to: "st" }, { from: "w", to: "q" }, { from: "q", to: "fw" }, { from: "fw", to: "gr", label: "who follows?" },
            { from: "fw", to: "tl", label: "push (normal users)" }, { from: "c", to: "r" }, { from: "r", to: "tl" },
            { from: "r", to: "st", label: "pull + merge (celebrities)", dashed: true }
          ] },
        { t: "viz", id: "feed-fanout", caption: "Change the follower distribution and see where push stops being affordable." },
        { t: "list", items: [
          "**Five concepts:** fan-out on write vs read, hybrid threshold ([[cs-twitter]]); a timeline cache ([[distributed-cache]]); queues for fan-out and backpressure ([[message-queues]]); pagination with cursors, not offsets ([[api-design-best-practices]]); ranking and media handled off the critical path ([[object-storage]], [[cdn]]).",
          "**Notification variant:** per-channel queues, user preferences, deduplication and provider rate limits ([[dead-letter-backpressure]]).",
          "**Trap:** choosing push for everyone, then being asked about a user with 50 million followers."
        ] },
        { t: "h", text: "Archetype 3: realtime messaging and collaboration" },
        { t: "p", text: "**Problems:** [[cs-chat-system]], [[cs-google-docs]], [[cs-video-conferencing]]. **Shape:** long-lived connections, low latency, ordering within a conversation or document, delivery to offline users, and fan-out to a bounded group." },
        { t: "diagram", dir: "LR", caption: "Skeleton: realtime messaging.",
          nodes: [
            { id: "c1", label: "Sender", kind: "client" }, { id: "gw", label: "Connection gateways", kind: "gateway", sub: "WebSocket" },
            { id: "reg", label: "Presence / session map", kind: "cache", sub: "user to gateway" }, { id: "svc", label: "Message service", kind: "service" },
            { id: "log", label: "Message store", kind: "db", sub: "partition by chat id" }, { id: "q", label: "Delivery queue", kind: "queue" },
            { id: "push", label: "Push provider", kind: "external", sub: "offline users" }, { id: "c2", label: "Recipient", kind: "client" }
          ],
          edges: [
            { from: "c1", to: "gw", label: "send" }, { from: "gw", to: "svc" }, { from: "svc", to: "log", label: "persist" },
            { from: "svc", to: "reg", label: "where is recipient?" }, { from: "svc", to: "q" }, { from: "q", to: "gw", label: "online" },
            { from: "gw", to: "c2" }, { from: "q", to: "push", label: "offline", dashed: true }
          ] },
        { t: "list", items: [
          "**Five concepts:** WebSocket gateways and the user-to-gateway map ([[realtime-comms]]); per-conversation ordering and message ids ([[time-and-clocks]]); delivery acknowledgements and idempotent receive ([[delivery-semantics]]); storage partitioned by conversation ([[nosql-types]]); presence and heartbeats ([[failure-detection]]).",
          "**Collaboration variant:** operational transform or [[crdts]] and a single sequencer per document. **Video variant:** an SFU media path, UDP and congestion adaptation ([[tcp-udp]]).",
          "**Trap:** assuming a stateless HTTP tier. Connection state is the hard part; say how a reconnecting client finds its gateway and catches up."
        ] },
        { t: "h", text: "Archetype 4: geo and matching" },
        { t: "p", text: "**Problems:** [[cs-uber]], [[cs-proximity-service]], [[cs-food-delivery]]. **Shape:** moving or static points on a map, a proximity query, and in the dynamic cases an assignment that must happen exactly once." },
        { t: "diagram", dir: "LR", caption: "Skeleton: geo and matching.",
          nodes: [
            { id: "d", label: "Driver / courier app", kind: "client" }, { id: "ing", label: "Location ingest", kind: "gateway", sub: "every few seconds" },
            { id: "geo", label: "Geo index", kind: "cache", sub: "cell id to entities" }, { id: "m", label: "Matching service", kind: "service" },
            { id: "r", label: "Rider / customer app", kind: "client" }, { id: "ord", label: "Trip / order store", kind: "db" },
            { id: "q", label: "Event stream", kind: "stream" }, { id: "eta", label: "ETA / routing", kind: "service" }
          ],
          edges: [
            { from: "d", to: "ing", label: "location pings" }, { from: "ing", to: "geo" }, { from: "r", to: "m", label: "request" },
            { from: "m", to: "geo", label: "nearby?" }, { from: "m", to: "eta" }, { from: "m", to: "ord", label: "assign once" },
            { from: "ing", to: "q", dashed: true }, { from: "q", to: "ord", dashed: true }
          ] },
        { t: "list", items: [
          "**Five concepts:** geohash, quadtree or S2 cells ([[geospatial-indexing]]); write-heavy location updates kept in memory with TTL rather than in a durable store; matching with exactly-one-driver assignment ([[distributed-locks]], [[idempotency-exactly-once]]); sharding by region or cell ([[sharding-partitioning]]); ETA and surge as asynchronous stream computations ([[stream-processing]]).",
          "**Static variant ([[cs-proximity-service]]):** the index is read-heavy and rebuilt rarely, so cache aggressively and keep the write path simple.",
          "**Trap:** storing every GPS ping in the primary database. The current location is ephemeral state; the history is a separate, lower-priority stream."
        ] }
      ]
    },
    {
      id: "archetypes-2",
      title: "Archetypes 5 to 8: booking, payments, pipelines, infrastructure",
      blocks: [
        { t: "h", text: "Archetype 5: booking and inventory consistency" },
        { t: "p", text: "**Problems:** [[cs-ticket-booking]], [[cs-hotel-booking]], [[cs-flash-sale]]. **Shape:** a limited resource, many concurrent claimants, and a hard rule against overselling. The interview tests whether you place the consistency boundary precisely." },
        { t: "diagram", dir: "LR", caption: "Skeleton: booking with holds.",
          nodes: [
            { id: "c", label: "Client", kind: "client" }, { id: "wr", label: "Waiting room / limiter", kind: "gateway" },
            { id: "bk", label: "Booking service", kind: "service" }, { id: "inv", label: "Inventory DB", kind: "db", sub: "conditional update" },
            { id: "hold", label: "Hold store (TTL)", kind: "cache" }, { id: "pay", label: "Payment", kind: "external" },
            { id: "q", label: "Order events", kind: "queue", sub: "outbox" }, { id: "n", label: "Notify, ticketing", kind: "worker" }
          ],
          edges: [
            { from: "c", to: "wr" }, { from: "wr", to: "bk", label: "admitted" }, { from: "bk", to: "hold", label: "1. hold" },
            { from: "bk", to: "inv", label: "2. decrement" }, { from: "bk", to: "pay", label: "3. charge" }, { from: "bk", to: "q", label: "4. confirm" },
            { from: "q", to: "n" }
          ] },
        { t: "list", items: [
          "**Five concepts:** atomic conditional updates or a single owner per inventory item ([[transactions-acid]], [[isolation-levels-mvcc]]); holds with expiry; idempotency keys on every mutation ([[idempotency-exactly-once]]); saga with compensation for payment failure ([[saga-pattern]]); admission control for spikes ([[rate-limiting-algorithms]]).",
          "**Trap:** a 'check then update' that is two statements. Say the conditional update is one atomic statement, or you take a row lock."
        ] },
        { t: "h", text: "Archetype 6: payments and ledgers" },
        { t: "p", text: "**Problems:** [[cs-payment-system]], [[cs-digital-wallet]], [[cs-stock-exchange]]. **Shape:** correctness over speed. Money, ordering and audit trails dominate. Duplicates and lost updates are unacceptable, and the system must reconcile with external parties that fail in their own ways." },
        { t: "diagram", dir: "LR", caption: "Skeleton: payments with a ledger.",
          nodes: [
            { id: "c", label: "Client", kind: "client" }, { id: "api", label: "Payment API", kind: "gateway", sub: "idempotency key" },
            { id: "pay", label: "Payment service", kind: "service", sub: "state machine" }, { id: "led", label: "Ledger (append-only)", kind: "db", sub: "double entry" },
            { id: "out", label: "Outbox / events", kind: "queue" }, { id: "psp", label: "External PSP / bank", kind: "external" },
            { id: "rec", label: "Reconciliation", kind: "cron", sub: "daily batch" }
          ],
          edges: [
            { from: "c", to: "api" }, { from: "api", to: "pay" }, { from: "pay", to: "led", label: "same transaction" },
            { from: "led", to: "out" }, { from: "pay", to: "psp", label: "call with retry" }, { from: "psp", to: "pay", label: "webhook", dashed: true },
            { from: "rec", to: "psp", dashed: true }, { from: "rec", to: "led", dashed: true }
          ] },
        { t: "list", items: [
          "**Five concepts:** idempotency keys stored with the response ([[api-design-best-practices]]); double-entry append-only ledger ([[event-sourcing]]); transactional outbox ([[outbox-pattern]]); explicit state machine with retries and webhooks ([[webhooks]]); reconciliation as the safety net.",
          "**Exchange variant:** one sequencer per instrument, deterministic matching, replicated log, and market-data fan-out ([[consensus-raft-paxos]]).",
          "**Trap:** claiming exactly-once delivery. Say at-least-once plus idempotency plus reconciliation."
        ] },
        { t: "h", text: "Archetype 7: pipeline and aggregation" },
        { t: "p", text: "**Problems:** [[cs-ad-click-aggregator]], [[cs-metrics-monitoring]], [[cs-web-crawler]], [[cs-leaderboard]]. **Shape:** a firehose of events is ingested, deduplicated, aggregated into windows and served to queries. The conversation is about throughput, partitioning, late data and the freshness-versus-accuracy trade-off." },
        { t: "diagram", dir: "LR", caption: "Skeleton: ingest, aggregate, serve.",
          nodes: [
            { id: "src", label: "Event sources", kind: "client" }, { id: "ing", label: "Ingest API", kind: "gateway" },
            { id: "log", label: "Partitioned log", kind: "stream", sub: "Kafka-style" }, { id: "agg", label: "Stream aggregator", kind: "worker", sub: "windows + dedupe" },
            { id: "ts", label: "Aggregate store", kind: "db", sub: "time-series / OLAP" }, { id: "raw", label: "Raw archive", kind: "storage", sub: "object store" },
            { id: "bat", label: "Batch correction", kind: "cron" }, { id: "q", label: "Query API", kind: "service" }
          ],
          edges: [
            { from: "src", to: "ing" }, { from: "ing", to: "log" }, { from: "log", to: "agg" }, { from: "agg", to: "ts" },
            { from: "log", to: "raw", dashed: true }, { from: "raw", to: "bat", dashed: true }, { from: "bat", to: "ts", dashed: true }, { from: "q", to: "ts" }
          ] },
        { t: "list", items: [
          "**Five concepts:** partitioned log for ingest and backpressure ([[kafka-deep-dive]]); windows, watermarks and late events ([[stream-processing]]); deduplication and idempotent aggregation; hot partitions and key salting ([[resharding-hotspots]]); batch reconciliation of the stream result ([[lambda-kappa]]).",
          "**Crawler variant:** URL frontier with politeness (a per-host rate limit), Bloom filter for seen URLs ([[probabilistic-structures]]), and blob storage for pages.",
          "**Trap:** one processing path with no way to correct mistakes. Interviewers like a replayable raw log."
        ] },
        { t: "h", text: "Archetype 8: storage and infrastructure" },
        { t: "p", text: "**Problems:** [[cs-key-value-store]], [[cs-distributed-cache]], [[cs-message-queue]], [[cs-object-store]], [[cs-dropbox]], [[cs-youtube-netflix]], [[cs-rate-limiter]], [[cs-unique-id-generator]], [[cs-job-scheduler]]. **Shape:** you are building the building block itself. The answer is the internal architecture: partitioning, replication, durability, membership and failure recovery." },
        { t: "diagram", dir: "LR", caption: "Skeleton: a replicated, partitioned storage building block.",
          nodes: [
            { id: "c", label: "Client library", kind: "client", sub: "routing" }, { id: "co", label: "Coordinator / router", kind: "gateway" },
            { id: "p1", label: "Partition leader", kind: "db" }, { id: "p2", label: "Replica A", kind: "db" }, { id: "p3", label: "Replica B", kind: "db" },
            { id: "m", label: "Metadata (Raft / ZK)", kind: "service", sub: "membership, map" }, { id: "bg", label: "Repair / compaction", kind: "cron" }
          ],
          edges: [
            { from: "c", to: "co" }, { from: "co", to: "p1", label: "route by key" }, { from: "p1", to: "p2", label: "replicate" }, { from: "p1", to: "p3", label: "replicate" },
            { from: "co", to: "m", label: "partition map", dashed: true }, { from: "bg", to: "p2", dashed: true }, { from: "bg", to: "p3", dashed: true }
          ] },
        { t: "list", items: [
          "**Five concepts:** partitioning with [[consistent-hashing]]; replication and quorums ([[replication]], [[quorums]]); a small consensus-backed metadata plane ([[leader-election]], [[consensus-raft-paxos]]); failure detection and repair ([[gossip-protocol]], [[merkle-anti-entropy]]); storage engine and durability (WAL, compaction, [[b-tree-vs-lsm]]).",
          "**Media variants:** [[cs-youtube-netflix]] adds transcoding pipelines and CDN; [[cs-dropbox]] adds chunking, dedupe and sync conflict handling; [[cs-object-store]] adds erasure coding and metadata versus data planes.",
          "**Trap:** describing an existing product's API instead of its internals. The prompt is 'build the thing', so go inside."
        ] }
      ]
    },
    {
      id: "using-the-map",
      title: "Using the map in the room",
      blocks: [
        { t: "steps", title: "A five-step routine for the first ten minutes", items: [
          { title: "Classify", text: "Say which archetype the prompt resembles, and which of the five concepts will probably be the deep dive. If the prompt is a hybrid (a food delivery app is geo plus booking plus payments), say so and name the part you will go deepest on." },
          { title: "Ask the questions that move weight", text: "Each archetype has questions that change the design: read-write ratio and skew for lookup; follower distribution for feeds; ordering and offline delivery for messaging; update frequency for geo; contention and overselling for booking; audit and reconciliation for payments; freshness and accuracy for pipelines; durability and consistency targets for infrastructure. See [[requirements-gathering]]." },
          { title: "Estimate to find the bottleneck", text: "Run [[back-of-envelope]] math until one number dominates: QPS, storage, fan-out factor, concurrent connections. That number tells you which cell in the matrix to deep-dive." },
          { title: "Draw the skeleton, then specialise", text: "Draw the archetype skeleton in a couple of minutes so you have a complete end-to-end answer on the board, then use the remaining time on the hard part, as in [[interview-framework]]." },
          { title: "Reserve time for failures and trade-offs", text: "Whatever the archetype, finish with failure modes (what if the cache, queue or region dies), a monitoring sentence, and one or two trade-offs you consciously made, using [[tradeoff-cheat-sheet]]." }
        ] },
        { t: "h", text: "What changes when the interviewer changes the twist" },
        { t: "table", head: ["Twist", "What shifts in the standard answer", "Concept to add"], rows: [
          ["Add multi-region", "Writes need an owner region, or conflict resolution; reads move to the edge", "[[multi-region-architecture]], [[crdts]]"],
          ["Add analytics", "A parallel event path to a log and a warehouse; never block the hot path", "[[change-data-capture]], [[olap-data-warehouse]]"],
          ["Add search", "A secondary index fed asynchronously from the source of truth", "[[search-engines]], [[outbox-pattern]]"],
          ["Add abuse protection", "Limits at the edge, per-key quotas, bot filtering", "[[rate-limiting-algorithms]], [[security-fundamentals]]"],
          ["Add compliance or privacy", "Data residency, deletion, encryption, audit logs", "[[security-fundamentals]], [[multi-tenancy]]"],
          ["10x the load", "Find the first bottleneck and fix it; hot keys, fan-out, connection counts", "[[capacity-planning]], [[resharding-hotspots]]"]
        ], caption: "Common twists and how they change the skeleton." },
        { t: "callout", kind: "sde2", title: "Where SDE-2 candidates separate", text: "Everyone draws the skeleton. The SDE-2 signal is choosing the one component of the archetype that is hardest for this prompt, doing it in depth with numbers and alternatives, and being honest about what the skeleton leaves unsolved. See [[sde2-expectations]] for how this is scored." }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls when using patterns",
      blocks: [
        { t: "list", items: [
          "**Pattern matching without listening.** If the prompt says 'for an internal tool with 500 users', the feed archetype's fan-out machinery is irrelevant. The scale you establish decides which cells matter.",
          "**Answering the archetype rather than the question.** A prompt about a leaderboard is not a prompt to draw the generic stream pipeline; reach for the sorted-set solution first, then discuss scale.",
          "**Dropping all the concepts in at once.** Five well-justified concepts beat fifteen name-drops. See [[common-mistakes]].",
          "**Forgetting the unfashionable concepts.** Idempotency, reconciliation, backpressure and capacity arithmetic win more points than a clever data structure.",
          "**Learning the map without the mechanisms.** If you cannot explain how a concept works one level down, the follow-up question will find you out. Reread the concept topic linked from each row."
        ] }
      ]
    }
  ],
  takeaways: [
    "The 33 case studies reduce to eight archetypes: read-heavy lookup, feed and fan-out, realtime messaging, geo and matching, booking and inventory, payments and ledgers, pipelines and aggregation, storage and infrastructure.",
    "Sharding and queues appear almost everywhere; caching dominates read-heavy problems; idempotency and ordering dominate anything involving money or scarce inventory.",
    "Name the archetype in the first minutes. It shows pattern recognition and steers your clarifying questions and deep dive.",
    "Trigger phrases in the prompt map to concepts: 'never sell twice' means atomic conditional updates, 'celebrity' means hybrid fan-out, 'nearby' means geo index, 'charge once' means idempotency keys.",
    "Draw the archetype skeleton quickly, then spend your depth on the one component that is hardest for this prompt.",
    "A matrix is a prior, not a script: requirement changes (multi-region, analytics, compliance) shift emphasis and add concepts.",
    "Know each concept one level deeper than its name; the follow-up will probe the mechanism."
  ],
  interviewQuestions: [
    { q: "You were asked to design a hotel booking system. Which archetypes does it combine, and how does that decide your deep dive?", level: "SDE-2", hint: "Booking consistency, search, and payments are different archetypes living in one prompt.",
      answer: ["Booking and inventory: availability per room per date, preventing double booking, holds with TTL, conditional updates ([[cs-hotel-booking]]).", "Search and geo: finding hotels by location and filters, an index fed asynchronously from the source of truth, which can be eventually consistent.", "Payments: idempotent charge plus saga with compensation if payment fails after a hold.", "Deep dive on the consistency boundary around inventory; keep search and browse eventually consistent and cached, and say so explicitly."] },
    { q: "Why do the URL shortener and the pastebin share most of their design, and where do they differ?", level: "SDE-2", hint: "Same key-to-value shape; compare value size and expiry.",
      answer: ["Both are read-heavy key-value lookups with a generated id, caching for hot keys and sharding by key.", "The shortener value is tiny (a URL) and the interesting part is id generation and redirect latency; analytics is an async side path.", "Pastebin values are large and variable, so content goes to object storage with metadata in a database, and a CDN may serve it.", "Both need expiry and cleanup, abuse limits and a plan for hot keys."] },
    { q: "Pick any three case studies and tell me which concept connects them and how it differs in each.", level: "SDE-2", hint: "Idempotency or sharding are good threads because they appear in many places.",
      answer: ["Idempotency: payments store the key with the response; notification workers dedupe sends; ad click aggregators dedupe events by click id.", "The mechanism changes (stored response, dedupe table, event-id window) but the reason is the same: at-least-once delivery plus retries.", "Show the cost: storage and TTL of keys, and the race between two simultaneous retries (needs a unique constraint or atomic insert).", "Connect to [[idempotency-exactly-once]] and say where the dedupe state lives and how long it is retained."] }
  ],
  quiz: [
    { q: "A prompt says 'design a service that shows the 100 most-played songs per country, updated every minute, for 200 million listeners'. Which archetype is it closest to, and what is the first concept you reach for?", options: ["Payments and ledgers: idempotency keys", "Geo and matching: geohash indexes", "Pipeline and aggregation: partitioned log with windowed stream aggregation plus a cached read model", "Realtime messaging: WebSocket gateways"], answer: 2, explain: "Counting events into windows per key (country, song) and serving top-K is the aggregation pipeline archetype, with a cached read model for serving. Country is only a key here, so geohash adds nothing; no money or realtime duplex connection is involved." },
    { q: "In a ticketing prompt the interviewer asks what happens if two users click the last seat at the same instant. What answer targets the archetype's core?", options: ["Use a CDN so the page loads faster", "Shard the seat table by user id", "An atomic conditional update (or single owner) on the seat record so exactly one claim wins, with a hold TTL and idempotent confirmation", "Use eventual consistency so both succeed and fix it later by email"], answer: 2, explain: "The consistency boundary sits on the seat record, so the claim must be atomic. Sharding by user id would spread one seat's claimants across shards and make races harder, and promising both users the seat is the failure the archetype exists to prevent." },
    { q: "You must design a distributed message queue. The interviewer hints that you are describing how to use SQS. What did you miss?", options: ["Authentication for producers", "The internals: partitioning, replication, leader election, offset or ack tracking and storage engine", "A mobile client SDK", "A CDN for the message payloads"], answer: 1, explain: "Archetype 8 asks you to build the building block, so the answer is its internal architecture. Using a managed queue's API describes a consumer of the product. Authentication can be mentioned but it is not the core of the question." },
    { q: "For a news feed, a candidate says 'push to every follower's timeline'. Which follow-up exposes the weakness fastest?", options: ["What happens when an account with 50 million followers posts?", "How many characters can a post have?", "Which programming language will you use?", "How will you display images?"], answer: 0, explain: "Fan-out on write multiplies one post into one write per follower; for celebrities this is tens of millions of writes per post, which is why the standard answer is hybrid. The other questions do not touch the central trade-off of the archetype." },
    { q: "Which pair of concepts best characterises a payment system's answer (versus a social feed's)?", options: ["Fan-out and CDN", "Geohash and quadtrees", "Bloom filters and HyperLogLog", "Idempotency keys and reconciliation against external records"], answer: 3, explain: "Money problems revolve around not charging twice and detecting drift from the bank or processor, hence idempotency and reconciliation. Fan-out and CDN belong to feeds, geo structures to location problems, and probabilistic sketches to large-scale counting." },
    { q: "The interviewer changes a URL shortener to 'also provide real-time click analytics per link'. What is the best adjustment?", options: ["Increment a counter in the same database row on every redirect before responding", "Emit a click event to a log on redirect, aggregate in a stream processor into per-link windows, and serve from an aggregate store", "Ask the client to report clicks via a separate call", "Remove the cache so each redirect is always counted"], answer: 1, explain: "The redirect path must stay fast, so counting moves off the hot path via an event log and stream aggregation. Updating a row per redirect makes a hot-row write bottleneck, client reporting is unreliable, and removing the cache destroys read latency." }
  ],
  flashcards: [
    { front: "The eight interview archetypes", back: "Read-heavy lookup, feed and fan-out, realtime messaging, geo and matching, booking and inventory, payments and ledgers, pipeline and aggregation, storage and infrastructure." },
    { front: "Five concepts for a read-heavy lookup", back: "Key generation, cache-aside with TTL, sharding by key with replicas, expiry and cleanup, CDN or replicated cache for the popular head." },
    { front: "Five concepts for a feed", back: "Fan-out on write vs read with a hybrid threshold, timeline cache, fan-out queue and backpressure, cursor pagination, media off the critical path." },
    { front: "Five concepts for realtime messaging", back: "WebSocket gateways and session map, per-conversation ordering, acks with idempotent receive, store partitioned by conversation, presence and heartbeats." },
    { front: "Five concepts for geo and matching", back: "Geo index (geohash, quadtree, S2), in-memory ephemeral locations, exactly-once assignment, sharding by region or cell, ETA and surge via streams." },
    { front: "Five concepts for booking systems", back: "Atomic conditional updates or single owner, holds with TTL, idempotency keys, saga for payment failure, admission control for spikes." },
    { front: "Five concepts for payments", back: "Idempotency keys with stored responses, double-entry append-only ledger, transactional outbox, explicit state machine with webhooks, reconciliation." },
    { front: "Five concepts for pipelines", back: "Partitioned log ingest, windows and watermarks, dedupe, hot-partition handling, batch correction over a replayable raw log." },
    { front: "Five concepts for infrastructure problems", back: "Consistent hashing, replication and quorums, consensus-backed metadata, failure detection and repair, storage engine and durability." },
    { front: "Prompt phrase: 'never oversell'", back: "Atomic conditional write on the authoritative inventory record; hold with expiry; idempotent confirmation; compensation if payment fails." },
    { front: "Prompt phrase: 'celebrity with 50M followers'", back: "Hybrid fan-out: do not push to everyone; pull and merge celebrity posts at read time." }
  ],
  resources: [
    { title: "System Design Primer: study guide and sample designs", url: "https://github.com/donnemartin/system-design-primer", type: "repo", author: "Donne Martin", why: "Sample solutions for many of the same prompts; compare its component choices to the archetype skeletons here.", free: true },
    { title: "System Design 101", url: "https://github.com/ByteByteGoHq/system-design-101", type: "repo", author: "ByteByteGo", why: "One-diagram explanations of the building blocks (caching, queues, API styles) that fill the matrix columns.", free: true },
    { title: "Awesome Scalability", url: "https://github.com/binhnguyennus/awesome-scalability", type: "repo", author: "Binh Nguyen", why: "A curated index of real engineering write-ups by company and topic; use it to see how real systems realise each archetype.", free: true },
    { title: "Designing Data-Intensive Applications", url: "https://dataintensive.net/", type: "book", author: "Martin Kleppmann", why: "The conceptual backbone for sharding, replication, streams and consistency that the matrix columns refer to.", free: false }
  ]
});
