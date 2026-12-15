// Study paths. Plain browser JS; topics are curriculum ids in dependency order.
SDH.addPath({
 "id": "complete-90",
 "title": "Complete Mastery: the 167 core topics in 90 days",
 "days": 90,
 "audience": "Anyone with 2 to 3 hours a day who wants the full curriculum, from first principles to hard case studies, ideal for a 3-month runway to SDE-2 interviews.",
 "description": "Every topic on the hub exactly once, ordered by prerequisites: foundations, networking, scaling blocks, storage, distributed theory, messaging, reliability, architecture, then LLD, with a classic case study each week to apply what you just learned and the hardest case studies at the end. Every 7th day is a review day with flashcards and a timed mock interview; day 90 is your final-week revision. Eight problems added later from reported interview questions (six LLD, two HLD) are not scheduled here: do them after day 90 or swap one in for a day you already know.",
 "outcome": "You can design any standard HLD or LLD interview problem end to end, justify each trade-off with numbers, and have finished every lesson, quiz and case study in the curriculum.",
 "plan": [
  {
   "day": 1,
   "title": "What SDE-2 System Design Interviews Expect + 2 more",
   "topics": [
    "sde2-expectations",
    "core-concepts",
    "interview-framework"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"What SDE-2 System Design Interviews Expect\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Core Concepts: Latency, Throughput, Availability, Scalability\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"The 45-Minute Interview Framework\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"donnemartin/system-design-primer\" (Donne Martin); take away: Most-starred system design resource; use the Anki decks and the case studies as revision material. Link in the Library.",
    "Apply (10 min): without notes, explain \"What SDE-2 System Design Interviews Expect\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 2,
   "title": "Functional vs Non-Functional Requirements + 2 more",
   "topics": [
    "requirements-gathering",
    "back-of-envelope",
    "numbers-every-engineer-knows"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Functional vs Non-Functional Requirements\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Back-of-the-Envelope Estimation\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"estimation-calculator\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Latency & Throughput Numbers to Memorize\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Latency Numbers Every Programmer Should Know\" (Jeff Dean / Peter Norvig / Jonas Bonér); take away: The original list; use it for estimation (memory vs SSD vs network round trip). Link in the Library.",
    "Apply (10 min): without notes, explain \"Functional vs Non-Functional Requirements\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 3,
   "title": "Thinking and Communicating in Trade-offs + 2 more",
   "topics": [
    "tradeoff-thinking",
    "mock-interview-playbook",
    "client-server-model"
   ],
   "minutes": 140,
   "tasks": [
    "Read \"Thinking and Communicating in Trade-offs\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Mock Interview Playbook & Self-Review Rubric\" (25 min) and copy the key table into your own notes.",
    "Read \"Client-Server Model & How the Web Works\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"MDN: HTTP\" (Mozilla); take away: Plain-English reference for methods, status codes, caching headers and CORS. Link in the Library.",
    "Apply (10 min): without notes, explain \"Thinking and Communicating in Trade-offs\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 4,
   "title": "IP, TCP & UDP + 2 more",
   "topics": [
    "tcp-udp",
    "dns",
    "http-evolution"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"IP, TCP & UDP\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"tcp-handshake\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"DNS\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"dns-resolution\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"HTTP/1.1, HTTP/2, HTTP/3 & QUIC\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Cloudflare Learning Center\" (Cloudflare); take away: Beginner-friendly explainers on DNS, CDN, DDoS, TLS, load balancing; use when a networking topic feels dense. Link in the Library.",
    "Apply (10 min): without notes, explain \"IP, TCP & UDP\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 5,
   "title": "HTTPS & TLS + 2 more",
   "topics": [
    "https-tls",
    "proxies",
    "rest-api-design"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"HTTPS & TLS\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"tls-handshake\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Forward & Reverse Proxies\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"REST API Design\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Introduction to GraphQL\" (GraphQL Foundation); take away: Queries, schemas and resolvers; read with the N+1 caveats in mind. Link in the Library.",
    "Apply (10 min): without notes, explain \"HTTPS & TLS\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 6,
   "title": "RPC, gRPC & Protocol Buffers + 2 more",
   "topics": [
    "grpc-protobuf",
    "graphql",
    "realtime-comms"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"RPC, gRPC & Protocol Buffers\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"GraphQL\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Polling, Long Polling, SSE, WebSockets & WebRTC\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"realtime-protocols\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"MDN: WebSockets API\" (Mozilla); take away: How WebSockets differ from HTTP and when SSE is simpler. Link in the Library.",
    "Apply (10 min): without notes, explain \"RPC, gRPC & Protocol Buffers\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 7,
   "title": "Review & mock interview (week 1)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: What SDE-2 System Design Interviews Expect; Core Concepts: Latency, Throughput, Availability, Scalability; The 45-Minute Interview Framework; Functional vs Non-Functional Requirements; Back-of-the-Envelope Estimation; Latency & Throughput Numbers to Memorize; Thinking and Communicating in Trade-offs; Mock Interview Playbook & Self-Review Rubric.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 8,
   "title": "API Design: Pagination, Versioning, Idempotency & Errors + 2 more",
   "topics": [
    "api-design-best-practices",
    "webhooks",
    "vertical-vs-horizontal"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"API Design: Pagination, Versioning, Idempotency & Errors\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Webhooks & Callbacks\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Vertical vs Horizontal Scaling\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"ByteByteGoHq/system-design-101\" (ByteByteGo); take away: Hundreds of diagrams explaining protocols, databases and architectures in one picture each. Link in the Library.",
    "Apply (10 min): without notes, explain \"API Design: Pagination, Versioning, Idempotency & Errors\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 9,
   "title": "Stateless vs Stateful Services & Sessions + 2 more",
   "topics": [
    "stateless-vs-stateful",
    "load-balancing",
    "api-gateway"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"Stateless vs Stateful Services & Sessions\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Load Balancing (L4/L7, Algorithms, Health Checks)\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"load-balancer-algos\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"API Gateway\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (20 min): read \"The Tail at Scale\" (Dean & Barroso); take away: Why p99 dominates in fan-out systems and tools like hedged requests; great for latency percentiles. Link in the Library.",
    "Apply (10 min): without notes, explain \"Stateless vs Stateful Services & Sessions\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 10,
   "title": "Content Delivery Networks + 2 more",
   "topics": [
    "cdn",
    "caching-fundamentals",
    "cache-strategies"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"Content Delivery Networks\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cdn-flow\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Caching Fundamentals\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Cache Strategies: Aside, Through, Back, Refresh-Ahead\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cache-strategies-flow\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (20 min): read \"Scaling Memcache at Facebook\" (Nishtala et al. (Meta)); take away: Leases, thundering-herd control and cross-region invalidation; the definitive caching-at-scale paper. Link in the Library.",
    "Apply (10 min): without notes, explain \"Content Delivery Networks\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 11,
   "title": "Cache Eviction: LRU, LFU, TTL + 2 more",
   "topics": [
    "cache-eviction",
    "distributed-cache",
    "cache-pitfalls"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Cache Eviction: LRU, LFU, TTL\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cache-eviction\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Distributed Caching: Redis & Memcached\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Cache Pitfalls: Stampede, Penetration, Avalanche, Hot Keys\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cache-stampede\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"Redis Documentation\" (Redis); take away: Data structures, persistence, replication and eviction policies from the source. Link in the Library.",
    "Apply (10 min): without notes, explain \"Cache Eviction: LRU, LFU, TTL\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 12,
   "title": "Rate Limiting Algorithms + 2 more",
   "topics": [
    "rate-limiting-algorithms",
    "service-discovery",
    "auto-scaling"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Rate Limiting Algorithms\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"rate-limiter-algos\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Service Discovery & Coordination\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Auto-Scaling & Elasticity\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"autoscaling-sim\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"Scaling your API with rate limiters\" (Paul Tarjan (Stripe)); take away: Four limiter types (request, concurrent, fleet-usage, worker-utilisation load shedders); gold for rate limiter designs. Link in the Library.",
    "Apply (10 min): without notes, explain \"Rate Limiting Algorithms\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 13,
   "title": "SQL vs NoSQL + 2 more",
   "topics": [
    "sql-vs-nosql",
    "relational-modeling",
    "indexing"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"SQL vs NoSQL\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Relational Modeling & Normalization\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Database Indexing\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"index-scan-cost\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (20 min): read \"Use The Index, Luke\" (Markus Winand); take away: Free guide to how B-tree indexes work and why queries are slow; the best practical read for the indexing topic. Link in the Library.",
    "Apply (10 min): without notes, explain \"SQL vs NoSQL\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 14,
   "title": "Review & mock interview (week 2)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: API Design: Pagination, Versioning, Idempotency & Errors; Webhooks & Callbacks; Vertical vs Horizontal Scaling; Stateless vs Stateful Services & Sessions; Load Balancing; API Gateway; Content Delivery Networks; Caching Fundamentals.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 15,
   "title": "Storage Engines: B-Tree vs LSM-Tree + 2 more",
   "topics": [
    "b-tree-vs-lsm",
    "transactions-acid",
    "isolation-levels-mvcc"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Storage Engines: B-Tree vs LSM-Tree\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"lsm-vs-btree\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Transactions & ACID\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Isolation Levels, Anomalies & MVCC\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"isolation-anomalies\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"CMU 15-445/645 Intro to Database Systems\" (Andy Pavlo); take away: Free lecture videos on storage, indexing, concurrency control and recovery. Link in the Library.",
    "Apply (10 min): without notes, explain \"Storage Engines: B-Tree vs LSM-Tree\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 16,
   "title": "NoSQL Families: KV, Document, Wide-Column, Graph + 2 more",
   "topics": [
    "nosql-types",
    "replication",
    "sharding-partitioning"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"NoSQL Families: KV, Document, Wide-Column, Graph\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Database Replication\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Sharding & Partitioning\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"sharding-strategies\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (20 min): read \"In Search of an Understandable Consensus Algorithm (Raft)\" (Ongaro & Ousterhout); take away: Readable consensus paper; focus on leader election, log replication and safety figure 2. Link in the Library.",
    "Apply (10 min): without notes, explain \"NoSQL Families: KV, Document, Wide-Column, Graph\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 17,
   "title": "Consistent Hashing & Rebalancing, Resharding & Hot Shards",
   "topics": [
    "consistent-hashing",
    "resharding-hotspots"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Consistent Hashing\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"consistent-hashing\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Rebalancing, Resharding & Hot Shards\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): watch \"Gaurav Sen (YouTube)\" (Gaurav Sen); take away: Whiteboard-style walkthroughs on consistent hashing, designs and interview technique; popular in the Indian market. Link in the Library.",
    "Apply (10 min): without notes, explain \"Consistent Hashing\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 18,
   "title": "Search: Inverted Index & Elasticsearch + 2 more",
   "topics": [
    "search-engines",
    "time-series-dbs",
    "object-storage"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Search: Inverted Index & Elasticsearch\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Time-Series Databases\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Blob / Object Storage\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Airbnb Engineering & Data Science\" (Airbnb Engineering); take away: Search ranking, booking consistency and service architecture posts. Link in the Library.",
    "Apply (10 min): without notes, explain \"Search: Inverted Index & Elasticsearch\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 19,
   "title": "OLTP vs OLAP & Data Warehouses & Distributed ID Generation",
   "topics": [
    "olap-data-warehouse",
    "id-generation"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"OLTP vs OLAP & Data Warehouses\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Distributed ID Generation (Snowflake, UUID, Ticket Servers)\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"snowflake-id\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"Sharding Pinterest: How we scaled our MySQL fleet\" (Pinterest Engineering); take away: Practical sharding with embedded shard id in object ids; excellent interview material. Link in the Library.",
    "Apply (10 min): without notes, explain \"OLTP vs OLAP & Data Warehouses\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 20,
   "title": "Design URL Shortener & Bloom Filters, HyperLogLog & Count-Min Sketch",
   "topics": [
    "cs-url-shortener",
    "probabilistic-structures"
   ],
   "minutes": 140,
   "tasks": [
    "Design \"Design a URL Shortener\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Read \"Bloom Filters, HyperLogLog & Count-Min Sketch\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"bloom-filter\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"Hello Interview System Design in a Hurry\" (Hello Interview); take away: Concise delivery framework plus problem breakdowns written by ex-interviewers. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 21,
   "title": "Review & mock interview (week 3)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Storage Engines: B-Tree vs LSM-Tree; Transactions & ACID; Isolation Levels, Anomalies & MVCC; NoSQL Families: KV, Document, Wide-Column, Graph; Database Replication; Sharding & Partitioning; Consistent Hashing; Rebalancing, Resharding & Hot Shards.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 22,
   "title": "Geospatial Indexing: Geohash, Quadtree, S2 & Distributed File Systems: GFS & HDFS",
   "topics": [
    "geospatial-indexing",
    "distributed-file-systems"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Geospatial Indexing: Geohash, Quadtree, S2\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"geohash-quadtree\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Distributed File Systems: GFS & HDFS\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Geohash encoder and visualiser\" (Chris Veness); take away: Type coordinates to see geohash cells and neighbours; helps explain edge cases. Link in the Library.",
    "Apply (10 min): without notes, explain \"Geospatial Indexing: Geohash, Quadtree, S2\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 23,
   "title": "How to Choose a Database in an Interview & Design Pastebin",
   "topics": [
    "db-selection-guide",
    "cs-pastebin"
   ],
   "minutes": 150,
   "tasks": [
    "Read \"How to Choose a Database in an Interview\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Design \"Design Pastebin\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"How Discord Stores Billions of Messages\" (Discord Engineering); take away: Why they moved MongoDB to Cassandra and how partition keys were chosen; chat storage model. Link in the Library.",
    "Apply (10 min): without notes, explain \"How to Choose a Database in an Interview\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 24,
   "title": "Distributed Systems Fundamentals & Fallacies & CAP Theorem",
   "topics": [
    "distributed-fundamentals",
    "cap-theorem"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Distributed Systems Fundamentals & Fallacies\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"CAP Theorem\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cap-partition-sim\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"Please stop calling databases CP or AP\" (Martin Kleppmann); take away: Why CAP labels are misleading and what to say instead in interviews. Link in the Library.",
    "Apply (10 min): without notes, explain \"Distributed Systems Fundamentals & Fallacies\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 25,
   "title": "PACELC & Real-World Trade-offs + 2 more",
   "topics": [
    "pacelc",
    "consistency-models",
    "replication-lag-patterns"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"PACELC & Real-World Trade-offs\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Consistency Models: Strong to Eventual\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Living with Replication Lag (Read-Your-Writes & Friends)\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"replication-lag\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (20 min): read \"Spanner: Google's Globally-Distributed Database\" (Corbett et al. (Google)); take away: TrueTime-based external consistency and 2PC over Paxos groups; the reference for global strongly-consistent databases. Link in the Library.",
    "Apply (10 min): without notes, explain \"PACELC & Real-World Trade-offs\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 26,
   "title": "Quorums & Tunable Consistency & Consensus: Paxos & Raft",
   "topics": [
    "quorums",
    "consensus-raft-paxos"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Quorums & Tunable Consistency\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"quorum-rw\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Consensus: Paxos & Raft\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"raft-election\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"The Secret Lives of Data: Raft\" (Ben Johnson); take away: Step-by-step animation of leader election and log replication; best first Raft intro. Link in the Library.",
    "Apply (10 min): without notes, explain \"Quorums & Tunable Consistency\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 27,
   "title": "Leader Election & Time, Clocks & Ordering",
   "topics": [
    "leader-election",
    "time-and-clocks"
   ],
   "minutes": 120,
   "tasks": [
    "Read \"Leader Election\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Time, Clocks & Ordering (Lamport, Vector Clocks, HLC)\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"vector-clocks\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (20 min): read \"Dynamo: Amazon's Highly Available Key-value Store\" (DeCandia et al. (Amazon)); take away: Source of consistent hashing with vnodes, sloppy quorums, hinted handoff and vector clocks; essential for the key-value store design. Link in the Library.",
    "Apply (10 min): without notes, explain \"Leader Election\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 28,
   "title": "Review & mock interview (week 4)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Geospatial Indexing: Geohash, Quadtree, S2; Distributed File Systems: GFS & HDFS; How to Choose a Database in an Interview; Design Pastebin; Distributed Systems Fundamentals & Fallacies; CAP Theorem; PACELC & Real-World Trade-offs; Consistency Models: Strong to Eventual.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 29,
   "title": "Design Unique ID Generator & Gossip Protocols & Membership",
   "topics": [
    "cs-unique-id-generator",
    "gossip-protocol"
   ],
   "minutes": 140,
   "tasks": [
    "Design \"Design a Unique ID Generator\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Read \"Gossip Protocols & Membership\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"gossip-spread\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"Patterns of Distributed Systems\" (Unmesh Joshi); take away: Catalogue of patterns (write-ahead log, high-water mark, lease, hybrid clock) used inside Kafka, Cassandra and etcd. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 30,
   "title": "Failure Detection & Heartbeats + 2 more",
   "topics": [
    "failure-detection",
    "merkle-anti-entropy",
    "distributed-transactions"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Failure Detection & Heartbeats\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Merkle Trees & Anti-Entropy\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Distributed Transactions: 2PC & 3PC\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"two-phase-commit\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"Starbucks Does Not Use Two-Phase Commit\" (Gregor Hohpe); take away: Intuitive coffee-shop analogy for asynchronous, compensating workflows. Link in the Library.",
    "Apply (10 min): without notes, explain \"Failure Detection & Heartbeats\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 31,
   "title": "Saga Pattern & Distributed Locks & Fencing Tokens",
   "topics": [
    "saga-pattern",
    "distributed-locks"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Saga Pattern\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"saga-flow\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Distributed Locks & Fencing Tokens\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Microservices.io Pattern Language\" (Chris Richardson); take away: Reference for API gateway, saga, CQRS, outbox and others with forces and consequences. Link in the Library.",
    "Apply (10 min): without notes, explain \"Saga Pattern\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 32,
   "title": "Design Distributed Rate Limiter & Idempotency & Exactly-Once Illusions",
   "topics": [
    "cs-rate-limiter",
    "idempotency-exactly-once"
   ],
   "minutes": 140,
   "tasks": [
    "Design \"Design a Distributed Rate Limiter\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Read \"Idempotency & Exactly-Once Illusions\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Designing robust and predictable APIs with idempotency\" (Brandur Leach (Stripe)); take away: Idempotency keys explained with retry semantics; use it in every payment or order-creation design. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 33,
   "title": "Design Distributed Key-Value Store",
   "topics": [
    "cs-key-value-store"
   ],
   "minutes": 85,
   "tasks": [
    "Design \"Design a Distributed Key-Value Store\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 34,
   "title": "CRDTs & Conflict Resolution + 2 more",
   "topics": [
    "crdts",
    "message-queues",
    "pub-sub"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"CRDTs & Conflict Resolution\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Message Queues\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Publish-Subscribe\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"pubsub-fanout\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"RabbitMQ Tutorials\" (RabbitMQ); take away: Hello world to routing and RPC; the quickest way to feel queues, acks and DLQs. Link in the Library.",
    "Apply (10 min): without notes, explain \"CRDTs & Conflict Resolution\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 35,
   "title": "Review & mock interview (week 5)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Design Unique ID Generator; Gossip Protocols & Membership; Failure Detection & Heartbeats; Merkle Trees & Anti-Entropy; Distributed Transactions: 2PC & 3PC; Saga Pattern; Distributed Locks & Fencing Tokens; Design Distributed Rate Limiter.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 36,
   "title": "Kafka Deep Dive & Delivery Semantics: At-Most/Least/Exactly-Once",
   "topics": [
    "kafka-deep-dive",
    "delivery-semantics"
   ],
   "minutes": 120,
   "tasks": [
    "Read \"Kafka Deep Dive\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"kafka-partitions\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Delivery Semantics: At-Most/Least/Exactly-Once\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (20 min): read \"Kafka: The Definitive Guide (2nd ed.)\" (Shapira, Palino, Sivaram & Petty); take away: Free ebook from Confluent; read the producer, consumer-group and reliability chapters for the Kafka topic. Link in the Library.",
    "Apply (10 min): without notes, explain \"Kafka Deep Dive\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 37,
   "title": "Dead Letter Queues, Retries & Backpressure & Design Notification System",
   "topics": [
    "dead-letter-backpressure",
    "cs-notification-system"
   ],
   "minutes": 150,
   "tasks": [
    "Read \"Dead Letter Queues, Retries & Backpressure\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"consumer-lag-backpressure\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Design \"Design a Notification System\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"Slack Engineering\" (Slack Engineering); take away: Real-time messaging, job queue and Vitess migration posts. Link in the Library.",
    "Apply (10 min): without notes, explain \"Dead Letter Queues, Retries & Backpressure\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 38,
   "title": "Event-Driven Architecture & Transactional Outbox",
   "topics": [
    "event-driven-architecture",
    "outbox-pattern"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Event-Driven Architecture\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Transactional Outbox\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"What do you mean by \"Event-Driven\"?\" (Martin Fowler); take away: Separates event notification, event-carried state transfer, event sourcing and CQRS. Link in the Library.",
    "Apply (10 min): without notes, explain \"Event-Driven Architecture\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 39,
   "title": "CQRS + 2 more",
   "topics": [
    "cqrs",
    "event-sourcing",
    "change-data-capture"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"CQRS\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Event Sourcing\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Change Data Capture\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Cloud Design Patterns (Azure)\" (Microsoft); take away: Catalogue of ~40 patterns with context, problem, solution and when not to use. Link in the Library.",
    "Apply (10 min): without notes, explain \"CQRS\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 40,
   "title": "Stream Processing & Design Typeahead / Autocomplete",
   "topics": [
    "stream-processing",
    "cs-typeahead"
   ],
   "minutes": 150,
   "tasks": [
    "Read \"Stream Processing (Windows, Watermarks, Flink)\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Design \"Design Typeahead / Autocomplete\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"LinkedIn Engineering Blog\" (LinkedIn Engineering); take away: Origin of Kafka, Samza and feed systems; search Kafka and Venice posts. Link in the Library.",
    "Apply (10 min): without notes, explain \"Stream Processing\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 41,
   "title": "Batch Processing: MapReduce & Spark & Lambda & Kappa Architectures",
   "topics": [
    "batch-processing",
    "lambda-kappa"
   ],
   "minutes": 120,
   "tasks": [
    "Read \"Batch Processing: MapReduce & Spark\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Lambda & Kappa Architectures\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (20 min): read \"MapReduce: Simplified Data Processing on Large Clusters\" (Dean & Ghemawat); take away: The model behind Hadoop and Spark; read it to understand batch fault tolerance via re-execution. Link in the Library.",
    "Apply (10 min): without notes, explain \"Batch Processing: MapReduce & Spark\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 42,
   "title": "Review & mock interview (week 6)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Kafka Deep Dive; Delivery Semantics: At-Most/Least/Exactly-Once; Dead Letter Queues, Retries & Backpressure; Design Notification System; Event-Driven Architecture; Transactional Outbox; CQRS; Event Sourcing.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 43,
   "title": "Task Scheduling & Workflow Orchestration & Design Web Crawler",
   "topics": [
    "task-scheduling-workflows",
    "cs-web-crawler"
   ],
   "minutes": 150,
   "tasks": [
    "Read \"Task Scheduling & Workflow Orchestration\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Design \"Design a Web Crawler\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"Apache Airflow Documentation\" (Apache Airflow); take away: DAGs, schedulers and executors, as a worked example of workflow orchestration. Link in the Library.",
    "Apply (10 min): without notes, explain \"Task Scheduling & Workflow Orchestration\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 44,
   "title": "Availability, Nines & Redundancy Math & SLI, SLO, SLA & Error Budgets",
   "topics": [
    "availability-nines",
    "slo-sla-sli"
   ],
   "minutes": 120,
   "tasks": [
    "Read \"Availability, Nines & Redundancy Math\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"availability-calculator\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"SLI, SLO, SLA & Error Budgets\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (20 min): read \"Site Reliability Engineering (Google SRE Book)\" (Betsy Beyer et al.); take away: Free and canonical; take the SLO, monitoring, overload and cascading-failure chapters for any reliability discussion. Link in the Library.",
    "Apply (10 min): without notes, explain \"Availability, Nines & Redundancy Math\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 45,
   "title": "Failure Modes & Single Points of Failure & Retries, Exponential Backoff & Jitter",
   "topics": [
    "failure-modes-spof",
    "retries-backoff-jitter"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Failure Modes & Single Points of Failure\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Retries, Exponential Backoff & Jitter\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"retry-backoff\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"Exponential Backoff And Jitter\" (Marc Brooker (AWS)); take away: Simulation-backed comparison of full, equal and decorrelated jitter. Link in the Library.",
    "Apply (10 min): without notes, explain \"Failure Modes & Single Points of Failure\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 46,
   "title": "Circuit Breakers & Bulkheads & Timeouts, Deadlines & Load Shedding",
   "topics": [
    "circuit-breaker-bulkhead",
    "timeouts-load-shedding"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Circuit Breakers & Bulkheads\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"circuit-breaker\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Timeouts, Deadlines & Load Shedding\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Amazon Builders' Library\" (Amazon); take away: Senior-engineer essays on load shedding, retries, static stability and safe deployments. Link in the Library.",
    "Apply (10 min): without notes, explain \"Circuit Breakers & Bulkheads\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 47,
   "title": "Design News Feed & Observability: Logs, Metrics, Traces",
   "topics": [
    "cs-news-feed",
    "observability"
   ],
   "minutes": 145,
   "tasks": [
    "Design \"Design a News Feed\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Read \"Observability: Logs, Metrics, Traces\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (20 min): read \"System Design Interview: An Insider's Guide (Vol. 1)\" (Alex Xu); take away: Gives the 4-step interview framework and 13 worked designs; use it as the checklist for how to structure your 45 minutes. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 48,
   "title": "Deployment Strategies: Blue-Green, Canary, Rolling + 2 more",
   "topics": [
    "deployment-strategies",
    "disaster-recovery",
    "authn-authz"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Deployment Strategies: Blue-Green, Canary, Rolling\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"deployment-strategies-viz\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Disaster Recovery, RPO & RTO\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"AuthN & AuthZ: Sessions, JWT, OAuth2, OIDC\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"BlueGreenDeployment\" (Martin Fowler); take away: Two-line idea, with database caveats; pair with the canary note. Link in the Library.",
    "Apply (10 min): without notes, explain \"Deployment Strategies: Blue-Green, Canary, Rolling\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 49,
   "title": "Review & mock interview (week 7)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Task Scheduling & Workflow Orchestration; Design Web Crawler; Availability, Nines & Redundancy Math; SLI, SLO, SLA & Error Budgets; Failure Modes & Single Points of Failure; Retries, Exponential Backoff & Jitter; Circuit Breakers & Bulkheads; Timeouts, Deadlines & Load Shedding.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 50,
   "title": "Design Chat System",
   "topics": [
    "cs-chat-system"
   ],
   "minutes": 100,
   "tasks": [
    "Design \"Design a Chat System (WhatsApp)\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"How Discord Stores Trillions of Messages\" (Discord Engineering); take away: Migration from Cassandra to ScyllaDB, hot partitions and data services; shows real hot-shard pain. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 51,
   "title": "Security Fundamentals: Encryption, Secrets, DDoS, OWASP & Capacity Planning & Performance Tuning",
   "topics": [
    "security-fundamentals",
    "capacity-planning"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Security Fundamentals: Encryption, Secrets, DDoS, OWASP\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Capacity Planning & Performance Tuning\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"What is a DDoS attack?\" (Cloudflare); take away: Types of DDoS and mitigation approaches for the security section of designs. Link in the Library.",
    "Apply (10 min): without notes, explain \"Security Fundamentals: Encryption, Secrets, DDoS, OWASP\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 52,
   "title": "Design Real-Time Leaderboard & Chaos Engineering & Game Days",
   "topics": [
    "cs-leaderboard",
    "chaos-engineering"
   ],
   "minutes": 145,
   "tasks": [
    "Design \"Design a Real-Time Leaderboard\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Read \"Chaos Engineering & Game Days\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (20 min): read \"Release It! (2nd ed.)\" (Michael T. Nygard); take away: Origin of circuit breaker and bulkhead patterns with real outage stories; read to learn how production systems really fail. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 53,
   "title": "Monolith vs Microservices + 2 more",
   "topics": [
    "monolith-vs-microservices",
    "microservice-patterns",
    "service-mesh"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Monolith vs Microservices\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Microservice Patterns: Strangler, BFF, Sidecar, Anti-Corruption\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Service Mesh\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"MonolithFirst\" (Martin Fowler); take away: Short argument for starting with a monolith; gives you a balanced interview stance. Link in the Library.",
    "Apply (10 min): without notes, explain \"Monolith vs Microservices\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 54,
   "title": "Domain-Driven Design Essentials & Multi-Tenancy",
   "topics": [
    "domain-driven-design",
    "multi-tenancy"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Domain-Driven Design Essentials\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Multi-Tenancy\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Shopify Engineering\" (Shopify Engineering); take away: Modular monolith and flash-sale scaling (Black Friday) stories; useful for multi-tenancy and sale designs. Link in the Library.",
    "Apply (10 min): without notes, explain \"Domain-Driven Design Essentials\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 55,
   "title": "Multi-Region & Geo-Distributed Architecture + 2 more",
   "topics": [
    "multi-region-architecture",
    "serverless",
    "cloud-primitives"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Multi-Region & Geo-Distributed Architecture\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Serverless & FaaS\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Cloud Primitives Cheat Sheet (AWS/GCP/Azure Mapping)\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"The Twelve-Factor App\" (Adam Wiggins); take away: Concise rules for stateless, config-driven, scalable services. Link in the Library.",
    "Apply (10 min): without notes, explain \"Multi-Region & Geo-Distributed Architecture\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 56,
   "title": "Review & mock interview (week 8)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Design Chat System; Security Fundamentals: Encryption, Secrets, DDoS, OWASP; Capacity Planning & Performance Tuning; Design Real-Time Leaderboard; Chaos Engineering & Game Days; Monolith vs Microservices; Microservice Patterns: Strangler, BFF, Sidecar, Anti-Corruption; Service Mesh.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 57,
   "title": "Data Management in Microservices & Design Twitter",
   "topics": [
    "data-management-microservices",
    "cs-twitter"
   ],
   "minutes": 150,
   "tasks": [
    "Read \"Data Management in Microservices\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Design \"Design Twitter\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"karanpratapsingh/system-design\" (Karan Pratap Singh); take away: Free handbook-style notes plus designs for URL shortener, WhatsApp, Twitter, Netflix and Uber. Link in the Library.",
    "Apply (10 min): without notes, explain \"Data Management in Microservices\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 58,
   "title": "Common SDE-2 Mistakes + 2 more",
   "topics": [
    "common-mistakes",
    "oop-principles",
    "solid"
   ],
   "minutes": 130,
   "tasks": [
    "Read \"Common SDE-2 Mistakes (and Fixes)\" (25 min) and copy the key table into your own notes.",
    "Read \"OOP Principles in Practice\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"SOLID Principles\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Refactoring.Guru: Design Patterns\" (Alexander Shvets); take away: Clear diagrams and Java examples for all 23 GoF patterns plus when not to use them; keep open while solving LLD problems. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 59,
   "title": "Creational Patterns: Factory, Builder, Singleton, Prototype & Structural Patterns: Adapter, Decorator, Facade, Proxy, Composite",
   "topics": [
    "patterns-creational",
    "patterns-structural"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Creational Patterns: Factory, Builder, Singleton, Prototype\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Structural Patterns: Adapter, Decorator, Facade, Proxy, Composite\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"SourceMaking: Design Patterns\" (SourceMaking); take away: Pattern pages with intent, structure and checklists; second opinion to Refactoring.Guru. Link in the Library.",
    "Apply (10 min): without notes, explain \"Creational Patterns: Factory, Builder, Singleton, Prototype\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 60,
   "title": "Behavioral Patterns: Strategy, Observer, State, Command, Chain & UML & Modeling Entities from Requirements",
   "topics": [
    "patterns-behavioral",
    "uml-and-modeling"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Behavioral Patterns: Strategy, Observer, State, Command, Chain\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"UML & Modeling Entities from Requirements\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"draw.io (diagrams.net)\" (JGraph); take away: Free diagram tool with UML and cloud icon sets for clean class diagrams. Link in the Library.",
    "Apply (10 min): without notes, explain \"Behavioral Patterns: Strategy, Observer, State, Command, Chain\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 61,
   "title": "Concurrency Basics for LLD: Threads, Locks, Thread-Safety & The LLD Interview Framework",
   "topics": [
    "concurrency-basics",
    "lld-interview-framework"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Concurrency Basics for LLD: Threads, Locks, Thread-Safety\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"The LLD Interview Framework\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"ashishps1/awesome-low-level-design\" (Ashish Pratap Singh); take away: Curated LLD problems with Java/Python solutions; compare your answer after attempting. Link in the Library.",
    "Apply (10 min): without notes, explain \"Concurrency Basics for LLD: Threads, Locks, Thread-Safety\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 62,
   "title": "LLD: Parking Lot & LLD: Library Management",
   "topics": [
    "lld-parking-lot",
    "lld-library-management"
   ],
   "minutes": 145,
   "tasks": [
    "Attempt \"LLD: Parking Lot\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Attempt \"LLD: Library Management\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"Object-Oriented Design Interview (Grokking OOD)\" (Educative); take away: Classic LLD problem set (parking lot, library, ATM) with UML; useful as extra practice after our walkthroughs. Link in the Library.",
    "Apply (10 min): without notes, explain \"LLD: Parking Lot\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 63,
   "title": "Review & mock interview (week 9)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Data Management in Microservices; Design Twitter; Common SDE-2 Mistakes; OOP Principles in Practice; SOLID Principles; Creational Patterns: Factory, Builder, Singleton, Prototype; Structural Patterns: Adapter, Decorator, Facade, Proxy, Composite; Behavioral Patterns: Strategy, Observer, State, Command, Chain.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 64,
   "title": "LLD: Vending Machine & LLD: ATM",
   "topics": [
    "lld-vending-machine",
    "lld-atm"
   ],
   "minutes": 130,
   "tasks": [
    "Attempt \"LLD: Vending Machine\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Attempt \"LLD: ATM\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Apply (10 min): without notes, explain \"LLD: Vending Machine\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 65,
   "title": "LLD: Snakes & Ladders / Tic-Tac-Toe & LLD: LRU Cache",
   "topics": [
    "lld-snake-ladder",
    "lld-lru-cache"
   ],
   "minutes": 145,
   "tasks": [
    "Attempt \"LLD: Snakes & Ladders / Tic-Tac-Toe\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Attempt \"LLD: LRU Cache (thread-safe)\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"VisuAlgo\" (Steven Halim); take away: Visual data-structure explorer (heaps, trees, hash tables) for refreshing basics. Link in the Library.",
    "Apply (10 min): without notes, explain \"LLD: Snakes & Ladders / Tic-Tac-Toe\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 66,
   "title": "LLD: In-Memory Key-Value Store with TTL & LLD: Logging Framework",
   "topics": [
    "lld-kv-store",
    "lld-logger"
   ],
   "minutes": 145,
   "tasks": [
    "Attempt \"LLD: In-Memory Key-Value Store with TTL\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Attempt \"LLD: Logging Framework\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"Oracle Java Tutorials: Concurrency\" (Oracle); take away: Official tutorial on threads, synchronisation, locks and executors. Link in the Library.",
    "Apply (10 min): without notes, explain \"LLD: In-Memory Key-Value Store with TTL\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 67,
   "title": "LLD: Rate Limiter Library & LLD: Notification Service",
   "topics": [
    "lld-rate-limiter",
    "lld-notification"
   ],
   "minutes": 145,
   "tasks": [
    "Attempt \"LLD: Rate Limiter Library\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Attempt \"LLD: Notification Service\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"Resilience4j\" (Resilience4j); take away: Modern Java fault-tolerance library; its source is a good model for retry, rate limiter and breaker classes. Link in the Library.",
    "Apply (10 min): without notes, explain \"LLD: Rate Limiter Library\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 68,
   "title": "LLD: Food Ordering & LLD: Elevator System",
   "topics": [
    "lld-food-ordering",
    "lld-elevator"
   ],
   "minutes": 130,
   "tasks": [
    "Attempt \"LLD: Food Ordering (Swiggy/Zomato)\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Attempt \"LLD: Elevator System\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Apply (10 min): without notes, explain \"LLD: Food Ordering\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 69,
   "title": "LLD: Chess & LLD: Movie Ticket Booking",
   "topics": [
    "lld-chess",
    "lld-bookmyshow"
   ],
   "minutes": 145,
   "tasks": [
    "Attempt \"LLD: Chess\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Attempt \"LLD: Movie Ticket Booking\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"prasadgujar/low-level-design-primer\" (Prasad Gujar); take away: LLD primer with problem list and design-pattern notes. Link in the Library.",
    "Apply (10 min): without notes, explain \"LLD: Chess\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 70,
   "title": "Review & mock interview (week 10)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: LLD: Vending Machine; LLD: ATM; LLD: Snakes & Ladders / Tic-Tac-Toe; LLD: LRU Cache; LLD: In-Memory Key-Value Store with TTL; LLD: Logging Framework; LLD: Rate Limiter Library; LLD: Notification Service.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 71,
   "title": "LLD: Splitwise & Design Yelp / Proximity Service",
   "topics": [
    "lld-splitwise",
    "cs-proximity-service"
   ],
   "minutes": 165,
   "tasks": [
    "Attempt \"LLD: Splitwise (Expense Sharing)\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Design \"Design Yelp / Proximity Service\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"H3: Uber's Hexagonal Hierarchical Spatial Index\" (Uber Engineering); take away: Why hexagons: uniform neighbour distances for supply/demand and surge pricing. Link in the Library.",
    "Apply (10 min): without notes, explain \"LLD: Splitwise\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 72,
   "title": "Design Instagram",
   "topics": [
    "cs-instagram"
   ],
   "minutes": 100,
   "tasks": [
    "Design \"Design Instagram\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"High Scalability\" (Todd Hoff); take away: Archive of \"how X scaled to N users\" posts; search by company when preparing a case study. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 73,
   "title": "Design BookMyShow / Ticketmaster",
   "topics": [
    "cs-ticket-booking"
   ],
   "minutes": 100,
   "tasks": [
    "Design \"Design BookMyShow / Ticketmaster\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"Grokking the Modern System Design Interview\" (Educative); take away: Text-based course by ex-Meta engineers covering building blocks and problems. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 74,
   "title": "Design Distributed Cache",
   "topics": [
    "cs-distributed-cache"
   ],
   "minutes": 85,
   "tasks": [
    "Design \"Design a Distributed Cache\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 75,
   "title": "Design Distributed Job Scheduler",
   "topics": [
    "cs-job-scheduler"
   ],
   "minutes": 100,
   "tasks": [
    "Design \"Design a Distributed Job Scheduler\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"SRE Book: Distributed Periodic Scheduling with Cron\" (Štěpán Davidovič (Google)); take away: Google's reliable cron design; direct input to job scheduler designs. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 76,
   "title": "Design Distributed Message Queue",
   "topics": [
    "cs-message-queue"
   ],
   "minutes": 100,
   "tasks": [
    "Design \"Design a Distributed Message Queue\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"Apache Kafka Documentation\" (Apache Kafka); take away: The \"Design\" and \"Implementation\" sections explain log, replication and ISR. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 77,
   "title": "Review & mock interview (week 11)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: LLD: Splitwise; Design Yelp / Proximity Service; Design Instagram; Design BookMyShow / Ticketmaster; Design Distributed Cache; Design Distributed Job Scheduler; Design Distributed Message Queue.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 78,
   "title": "Design Metrics & Monitoring",
   "topics": [
    "cs-metrics-monitoring"
   ],
   "minutes": 105,
   "tasks": [
    "Design \"Design Metrics & Monitoring\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (20 min): read \"Dapper, a Large-Scale Distributed Systems Tracing Infrastructure\" (Sigelman et al. (Google)); take away: The origin of distributed tracing (spans, sampling); basis for Zipkin and OpenTelemetry. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 79,
   "title": "Design Ad Click Aggregator",
   "topics": [
    "cs-ad-click-aggregator"
   ],
   "minutes": 105,
   "tasks": [
    "Design \"Design an Ad Click Aggregator\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (20 min): read \"HyperLogLog in Practice\" (Heule, Nunkesser & Hall (Google)); take away: Engineering of HLL++ for cardinality estimation; read for how counting uniques cheaply works. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 80,
   "title": "Design YouTube / Netflix",
   "topics": [
    "cs-youtube-netflix"
   ],
   "minutes": 100,
   "tasks": [
    "Design \"Design YouTube / Netflix\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"Netflix TechBlog\" (Netflix Engineering); take away: Streaming, resilience and multi-region architecture write-ups; start with chaos and active-active posts. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 81,
   "title": "Design Dropbox / Google Drive",
   "topics": [
    "cs-dropbox"
   ],
   "minutes": 100,
   "tasks": [
    "Design \"Design Dropbox / Google Drive\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"Inside the Magic Pocket\" (Dropbox Engineering); take away: How Dropbox built its own exabyte-scale block store; ties to Drive/Dropbox design. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 82,
   "title": "Design Uber & Design Payment System",
   "topics": [
    "cs-uber",
    "cs-payment-system"
   ],
   "minutes": 175,
   "tasks": [
    "Design \"Design Uber (Ride Hailing)\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Design \"Design a Payment System\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"UPI Product Overview (NPCI)\" (NPCI); take away: Official description of UPI participants and flow; context for payment-system questions in India. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 83,
   "title": "Design Digital Wallet",
   "topics": [
    "cs-digital-wallet"
   ],
   "minutes": 100,
   "tasks": [
    "Design \"Design a Digital Wallet\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"Razorpay Engineering\" (Razorpay Engineering); take away: Payments gateway reliability and scaling posts from India. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 84,
   "title": "Review & mock interview (week 12)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Design Metrics & Monitoring; Design Ad Click Aggregator; Design YouTube / Netflix; Design Dropbox / Google Drive; Design Uber; Design Payment System; Design Digital Wallet.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 85,
   "title": "Design Swiggy / DoorDash & Design Airbnb / Hotel Booking",
   "topics": [
    "cs-food-delivery",
    "cs-hotel-booking"
   ],
   "minutes": 175,
   "tasks": [
    "Design \"Design Swiggy / DoorDash\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Design \"Design Airbnb / Hotel Booking\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"Swiggy Bytes (engineering blog)\" (Swiggy Engineering); take away: Real delivery, search and ETA systems from an Indian scale-up; ties to the food delivery case study. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 86,
   "title": "Design E-commerce Flash Sale",
   "topics": [
    "cs-flash-sale"
   ],
   "minutes": 100,
   "tasks": [
    "Design \"Design an E-commerce Flash Sale\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"Flipkart Engineering Blog\" (Flipkart Engineering); take away: Big Billion Days scaling, search and supply chain; relevant to flash sale designs. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 87,
   "title": "Design Google Docs & Design S3",
   "topics": [
    "cs-google-docs",
    "cs-object-store"
   ],
   "minutes": 180,
   "tasks": [
    "Design \"Design Google Docs (Collaborative Editing)\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Design \"Design S3 (Object Store)\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (20 min): read \"The Google File System\" (Ghemawat, Gobioff & Leung); take away: Single master, chunk replication and relaxed consistency; the blueprint for HDFS and object stores. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 88,
   "title": "Design Search Engine",
   "topics": [
    "cs-search-engine"
   ],
   "minutes": 100,
   "tasks": [
    "Design \"Design a Search Engine\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"Elasticsearch Reference\" (Elastic); take away: Mapping, analysis, shards and relevance basics from the vendor. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 89,
   "title": "Design Zoom / Video Conferencing & Design Stock Exchange / Order Book",
   "topics": [
    "cs-video-conferencing",
    "cs-stock-exchange"
   ],
   "minutes": 180,
   "tasks": [
    "Design \"Design Zoom / Video Conferencing\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Design \"Design a Stock Exchange / Order Book\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (20 min): read \"High Performance Browser Networking\" (Ilya Grigorik); take away: Free online; the clearest explanation of TCP, TLS, HTTP/2 and WebSockets performance in one place. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 90,
   "title": "Trade-off Cheat Sheet + 3 more",
   "topics": [
    "tradeoff-cheat-sheet",
    "pattern-to-problem-map",
    "sde2-vs-sde1-vs-sde3",
    "final-week-revision"
   ],
   "minutes": 125,
   "tasks": [
    "Read \"Trade-off Cheat Sheet\" (25 min) and copy the key table into your own notes.",
    "Read \"Which Concept Shows Up in Which Problem\" (25 min) and copy the key table into your own notes.",
    "Read \"SDE-1 vs SDE-2 vs SDE-3: Where the Bar Moves\" (25 min) and copy the key table into your own notes.",
    "Read \"Final-Week Revision Plan\" (25 min) and copy the key table into your own notes.",
    "Go deeper (15 min): read \"Notes on Distributed Systems for Young Bloods\" (Jeff Hodges); take away: Short practical rules (coordination is expensive, metrics, back-pressure); good beginner mindset piece. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  }
 ]
});

SDH.addPath({
 "id": "crash-14",
 "title": "Interview Crash Course: 14 days",
 "days": 14,
 "audience": "Candidates with an SDE-2 system design interview in about two weeks who already code well and need the highest-value topics only (about 2.5 hours a day).",
 "description": "Only the topics interviewers ask constantly (importance 3): the framework and estimation, the core building blocks, data and distributed essentials, messaging and reliability, then ten case studies you design on paper before reading. Day 7 and day 14 are mock-interview days.",
 "outcome": "You can run the 45-minute framework confidently, size a system with numbers, choose and defend the right cache, database, queue and consistency model, and have practised the most frequently asked designs.",
 "plan": [
  {
   "day": 1,
   "title": "What SDE-2 System Design Interviews Expect + 5 more",
   "topics": [
    "sde2-expectations",
    "interview-framework",
    "requirements-gathering",
    "back-of-envelope",
    "numbers-every-engineer-knows",
    "core-concepts"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"What SDE-2 System Design Interviews Expect\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"The 45-Minute Interview Framework\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Functional vs Non-Functional Requirements\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Back-of-the-Envelope Estimation\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"estimation-calculator\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Latency & Throughput Numbers to Memorize\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Core Concepts: Latency, Throughput, Availability, Scalability\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Latency Numbers Every Programmer Should Know\" (Jeff Dean / Peter Norvig / Jonas Bonér); take away: The original list; use it for estimation (memory vs SSD vs network round trip). Link in the Library.",
    "Apply (10 min): without notes, explain \"What SDE-2 System Design Interviews Expect\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 2,
   "title": "Thinking and Communicating in Trade-offs + 5 more",
   "topics": [
    "tradeoff-thinking",
    "tcp-udp",
    "dns",
    "rest-api-design",
    "api-design-best-practices",
    "realtime-comms"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Thinking and Communicating in Trade-offs\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"IP, TCP & UDP\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"tcp-handshake\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"DNS\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"dns-resolution\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"REST API Design\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"API Design: Pagination, Versioning, Idempotency & Errors\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Polling, Long Polling, SSE, WebSockets & WebRTC\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"realtime-protocols\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"MDN: HTTP\" (Mozilla); take away: Plain-English reference for methods, status codes, caching headers and CORS. Link in the Library.",
    "Apply (10 min): without notes, explain \"Thinking and Communicating in Trade-offs\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 3,
   "title": "Vertical vs Horizontal Scaling + 5 more",
   "topics": [
    "vertical-vs-horizontal",
    "stateless-vs-stateful",
    "load-balancing",
    "cdn",
    "caching-fundamentals",
    "cache-strategies"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Vertical vs Horizontal Scaling\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Stateless vs Stateful Services & Sessions\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Load Balancing (L4/L7, Algorithms, Health Checks)\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"load-balancer-algos\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Content Delivery Networks\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cdn-flow\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Caching Fundamentals\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Cache Strategies: Aside, Through, Back, Refresh-Ahead\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cache-strategies-flow\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"donnemartin/system-design-primer\" (Donne Martin); take away: Most-starred system design resource; use the Anki decks and the case studies as revision material. Link in the Library.",
    "Apply (10 min): without notes, explain \"Vertical vs Horizontal Scaling\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 4,
   "title": "Cache Eviction: LRU, LFU, TTL + 5 more",
   "topics": [
    "cache-eviction",
    "distributed-cache",
    "cache-pitfalls",
    "rate-limiting-algorithms",
    "sql-vs-nosql",
    "indexing"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"Cache Eviction: LRU, LFU, TTL\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cache-eviction\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Distributed Caching: Redis & Memcached\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Cache Pitfalls: Stampede, Penetration, Avalanche, Hot Keys\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cache-stampede\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Rate Limiting Algorithms\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"rate-limiter-algos\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"SQL vs NoSQL\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Database Indexing\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"index-scan-cost\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (20 min): read \"Use The Index, Luke\" (Markus Winand); take away: Free guide to how B-tree indexes work and why queries are slow; the best practical read for the indexing topic. Link in the Library.",
    "Apply (10 min): without notes, explain \"Cache Eviction: LRU, LFU, TTL\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 5,
   "title": "Transactions & ACID + 5 more",
   "topics": [
    "transactions-acid",
    "nosql-types",
    "replication",
    "sharding-partitioning",
    "consistent-hashing",
    "db-selection-guide"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Transactions & ACID\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"NoSQL Families: KV, Document, Wide-Column, Graph\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Database Replication\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Sharding & Partitioning\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"sharding-strategies\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Consistent Hashing\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"consistent-hashing\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"How to Choose a Database in an Interview\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): watch \"Gaurav Sen (YouTube)\" (Gaurav Sen); take away: Whiteboard-style walkthroughs on consistent hashing, designs and interview technique; popular in the Indian market. Link in the Library.",
    "Apply (10 min): without notes, explain \"Transactions & ACID\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 6,
   "title": "Distributed ID Generation + 3 more",
   "topics": [
    "id-generation",
    "object-storage",
    "cs-url-shortener",
    "cs-rate-limiter"
   ],
   "minutes": 165,
   "tasks": [
    "Read \"Distributed ID Generation (Snowflake, UUID, Ticket Servers)\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"snowflake-id\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Blob / Object Storage\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Design \"Design a URL Shortener\" on paper with the 45-minute framework first (30 min), then read the walkthrough (15 min) and list what you missed.",
    "Design \"Design a Distributed Rate Limiter\" on paper with the 45-minute framework first (30 min), then read the walkthrough (15 min) and list what you missed.",
    "Go deeper (15 min): read \"Hello Interview System Design in a Hurry\" (Hello Interview); take away: Concise delivery framework plus problem breakdowns written by ex-interviewers. Link in the Library.",
    "Apply (10 min): without notes, explain \"Distributed ID Generation\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 7,
   "title": "Mock interview day 1: framework + fundamentals",
   "topics": [],
   "minutes": 150,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: What SDE-2 System Design Interviews Expect; The 45-Minute Interview Framework; Functional vs Non-Functional Requirements; Back-of-the-Envelope Estimation; Latency & Throughput Numbers to Memorize; Core Concepts: Latency, Throughput, Availability, Scalability; Thinking and Communicating in Trade-offs; IP, TCP & UDP.",
    "Mock interview (75 min): take a prompt such as \"Design a URL shortener\" or \"Design a rate limiter\", run a strict 45-minute timer on Excalidraw, then score yourself with the rubric in the Mock Interview Playbook.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 8,
   "title": "Distributed Systems Fundamentals & Fallacies + 5 more",
   "topics": [
    "distributed-fundamentals",
    "cap-theorem",
    "consistency-models",
    "quorums",
    "idempotency-exactly-once",
    "distributed-locks"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Distributed Systems Fundamentals & Fallacies\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"CAP Theorem\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cap-partition-sim\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Consistency Models: Strong to Eventual\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Quorums & Tunable Consistency\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"quorum-rw\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Idempotency & Exactly-Once Illusions\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Distributed Locks & Fencing Tokens\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Please stop calling databases CP or AP\" (Martin Kleppmann); take away: Why CAP labels are misleading and what to say instead in interviews. Link in the Library.",
    "Apply (10 min): without notes, explain \"Distributed Systems Fundamentals & Fallacies\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 9,
   "title": "Message Queues + 5 more",
   "topics": [
    "message-queues",
    "pub-sub",
    "kafka-deep-dive",
    "delivery-semantics",
    "distributed-transactions",
    "saga-pattern"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Message Queues\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Publish-Subscribe\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"pubsub-fanout\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Kafka Deep Dive\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"kafka-partitions\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Delivery Semantics: At-Most/Least/Exactly-Once\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Distributed Transactions: 2PC & 3PC\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"two-phase-commit\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Saga Pattern\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"saga-flow\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"Microservices.io Pattern Language\" (Chris Richardson); take away: Reference for API gateway, saga, CQRS, outbox and others with forces and consequences. Link in the Library.",
    "Apply (10 min): without notes, explain \"Message Queues\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 10,
   "title": "Availability, Nines & Redundancy Math + 5 more",
   "topics": [
    "availability-nines",
    "failure-modes-spof",
    "retries-backoff-jitter",
    "authn-authz",
    "monolith-vs-microservices",
    "data-management-microservices"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"Availability, Nines & Redundancy Math\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"availability-calculator\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Failure Modes & Single Points of Failure\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Retries, Exponential Backoff & Jitter\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"retry-backoff\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"AuthN & AuthZ: Sessions, JWT, OAuth2, OIDC\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Monolith vs Microservices\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Data Management in Microservices\" (20 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (20 min): read \"Site Reliability Engineering (Google SRE Book)\" (Betsy Beyer et al.); take away: Free and canonical; take the SLO, monitoring, overload and cascading-failure chapters for any reliability discussion. Link in the Library.",
    "Apply (10 min): without notes, explain \"Availability, Nines & Redundancy Math\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 11,
   "title": "Design News Feed + 2 more",
   "topics": [
    "cs-news-feed",
    "cs-chat-system",
    "common-mistakes"
   ],
   "minutes": 130,
   "tasks": [
    "Design \"Design a News Feed\" on paper with the 45-minute framework first (30 min), then read the walkthrough (15 min) and list what you missed.",
    "Design \"Design a Chat System (WhatsApp)\" on paper with the 45-minute framework first (30 min), then read the walkthrough (15 min) and list what you missed.",
    "Read \"Common SDE-2 Mistakes (and Fixes)\" (15 min) and copy the key table into your own notes.",
    "Go deeper (15 min): read \"How Discord Stores Trillions of Messages\" (Discord Engineering); take away: Migration from Cassandra to ScyllaDB, hot partitions and data services; shows real hot-shard pain. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 12,
   "title": "Design Distributed Key-Value Store + 2 more",
   "topics": [
    "cs-key-value-store",
    "cs-ticket-booking",
    "cs-payment-system"
   ],
   "minutes": 160,
   "tasks": [
    "Design \"Design a Distributed Key-Value Store\" on paper with the 45-minute framework first (30 min), then read the walkthrough (15 min) and list what you missed.",
    "Design \"Design BookMyShow / Ticketmaster\" on paper with the 45-minute framework first (30 min), then read the walkthrough (15 min) and list what you missed.",
    "Design \"Design a Payment System\" on paper with the 45-minute framework first (30 min), then read the walkthrough (15 min) and list what you missed.",
    "Go deeper (15 min): read \"Designing robust and predictable APIs with idempotency\" (Brandur Leach (Stripe)); take away: Idempotency keys explained with retry semantics; use it in every payment or order-creation design. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 13,
   "title": "Design Distributed Job Scheduler + 2 more",
   "topics": [
    "cs-job-scheduler",
    "cs-distributed-cache",
    "cs-flash-sale"
   ],
   "minutes": 165,
   "tasks": [
    "Design \"Design a Distributed Job Scheduler\" on paper with the 45-minute framework first (30 min), then read the walkthrough (15 min) and list what you missed.",
    "Design \"Design a Distributed Cache\" on paper with the 45-minute framework first (30 min), then read the walkthrough (15 min) and list what you missed.",
    "Design \"Design an E-commerce Flash Sale\" on paper with the 45-minute framework first (30 min), then read the walkthrough (15 min) and list what you missed.",
    "Go deeper (20 min): read \"Scaling Memcache at Facebook\" (Nishtala et al. (Meta)); take away: Leases, thundering-herd control and cross-region invalidation; the definitive caching-at-scale paper. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 14,
   "title": "Final mock interview + cheat sheets",
   "topics": [
    "tradeoff-cheat-sheet",
    "pattern-to-problem-map",
    "final-week-revision"
   ],
   "minutes": 150,
   "tasks": [
    "Mock interview (60 min): pick a prompt you have not practised (for example \"Design Twitter\"), run the full 45-minute framework aloud on a timer and score it with the rubric.",
    "Read \"Trade-off Cheat Sheet\" (15 min) and copy the key table into your own notes.",
    "Read \"Which Concept Shows Up in Which Problem\" (15 min) and copy the key table into your own notes.",
    "Read \"Final-Week Revision Plan\" (15 min) and copy the key table into your own notes.",
    "Go deeper (15 min): read \"Excalidraw\" (Excalidraw); take away: Free whiteboard to practise drawing designs quickly under time pressure. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards.",
    "Flashcards (20 min): clear all due cards, then sleep: no new material tonight."
   ]
  }
 ]
});

SDH.addPath({
 "id": "beginner-30",
 "title": "Beginner Foundations: 30 days",
 "days": 30,
 "audience": "Newer engineers (0 to 3 years) who are new to system design and want a gentle, steady start at about 2 hours a day.",
 "description": "The beginner-friendly and most-asked topics only, in prerequisite order: interview basics, networking, scaling blocks, databases, distributed essentials, messaging and reliability, a taste of OOP and LLD, and six easy-to-medium case studies. Days 7, 14, 21 and 28 are review days with flashcards and a mock interview.",
 "outcome": "You understand how a web system fits together, can estimate load, pick sensible databases and caches, and can walk through easy and medium designs using the standard framework.",
 "plan": [
  {
   "day": 1,
   "title": "What SDE-2 System Design Interviews Expect + 2 more",
   "topics": [
    "sde2-expectations",
    "core-concepts",
    "interview-framework"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"What SDE-2 System Design Interviews Expect\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Core Concepts: Latency, Throughput, Availability, Scalability\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"The 45-Minute Interview Framework\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"donnemartin/system-design-primer\" (Donne Martin); take away: Most-starred system design resource; use the Anki decks and the case studies as revision material. Link in the Library.",
    "Apply (10 min): without notes, explain \"What SDE-2 System Design Interviews Expect\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 2,
   "title": "Functional vs Non-Functional Requirements + 2 more",
   "topics": [
    "requirements-gathering",
    "back-of-envelope",
    "numbers-every-engineer-knows"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Functional vs Non-Functional Requirements\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Back-of-the-Envelope Estimation\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"estimation-calculator\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Latency & Throughput Numbers to Memorize\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Latency Numbers Every Programmer Should Know\" (Jeff Dean / Peter Norvig / Jonas Bonér); take away: The original list; use it for estimation (memory vs SSD vs network round trip). Link in the Library.",
    "Apply (10 min): without notes, explain \"Functional vs Non-Functional Requirements\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 3,
   "title": "Thinking and Communicating in Trade-offs + 2 more",
   "topics": [
    "tradeoff-thinking",
    "mock-interview-playbook",
    "client-server-model"
   ],
   "minutes": 140,
   "tasks": [
    "Read \"Thinking and Communicating in Trade-offs\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Mock Interview Playbook & Self-Review Rubric\" (25 min) and copy the key table into your own notes.",
    "Read \"Client-Server Model & How the Web Works\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"MDN: HTTP\" (Mozilla); take away: Plain-English reference for methods, status codes, caching headers and CORS. Link in the Library.",
    "Apply (10 min): without notes, explain \"Thinking and Communicating in Trade-offs\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 4,
   "title": "IP, TCP & UDP + 2 more",
   "topics": [
    "tcp-udp",
    "dns",
    "proxies"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"IP, TCP & UDP\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"tcp-handshake\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"DNS\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"dns-resolution\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Forward & Reverse Proxies\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Cloudflare Learning Center\" (Cloudflare); take away: Beginner-friendly explainers on DNS, CDN, DDoS, TLS, load balancing; use when a networking topic feels dense. Link in the Library.",
    "Apply (10 min): without notes, explain \"IP, TCP & UDP\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 5,
   "title": "REST API Design + 2 more",
   "topics": [
    "rest-api-design",
    "realtime-comms",
    "api-design-best-practices"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"REST API Design\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Polling, Long Polling, SSE, WebSockets & WebRTC\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"realtime-protocols\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"API Design: Pagination, Versioning, Idempotency & Errors\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"ByteByteGoHq/system-design-101\" (ByteByteGo); take away: Hundreds of diagrams explaining protocols, databases and architectures in one picture each. Link in the Library.",
    "Apply (10 min): without notes, explain \"REST API Design\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 6,
   "title": "Webhooks & Callbacks + 2 more",
   "topics": [
    "webhooks",
    "vertical-vs-horizontal",
    "stateless-vs-stateful"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Webhooks & Callbacks\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Vertical vs Horizontal Scaling\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Stateless vs Stateful Services & Sessions\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Designing robust and predictable APIs with idempotency\" (Brandur Leach (Stripe)); take away: Idempotency keys explained with retry semantics; use it in every payment or order-creation design. Link in the Library.",
    "Apply (10 min): without notes, explain \"Webhooks & Callbacks\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 7,
   "title": "Review & mock interview (week 1)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: What SDE-2 System Design Interviews Expect; Core Concepts: Latency, Throughput, Availability, Scalability; The 45-Minute Interview Framework; Functional vs Non-Functional Requirements; Back-of-the-Envelope Estimation; Latency & Throughput Numbers to Memorize; Thinking and Communicating in Trade-offs; Mock Interview Playbook & Self-Review Rubric.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 8,
   "title": "Load Balancing + 2 more",
   "topics": [
    "load-balancing",
    "api-gateway",
    "cdn"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"Load Balancing (L4/L7, Algorithms, Health Checks)\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"load-balancer-algos\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"API Gateway\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Content Delivery Networks\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cdn-flow\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (20 min): read \"The Tail at Scale\" (Dean & Barroso); take away: Why p99 dominates in fan-out systems and tools like hedged requests; great for latency percentiles. Link in the Library.",
    "Apply (10 min): without notes, explain \"Load Balancing\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 9,
   "title": "Caching Fundamentals + 2 more",
   "topics": [
    "caching-fundamentals",
    "cache-strategies",
    "cache-eviction"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"Caching Fundamentals\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Cache Strategies: Aside, Through, Back, Refresh-Ahead\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cache-strategies-flow\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Cache Eviction: LRU, LFU, TTL\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cache-eviction\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (20 min): read \"Scaling Memcache at Facebook\" (Nishtala et al. (Meta)); take away: Leases, thundering-herd control and cross-region invalidation; the definitive caching-at-scale paper. Link in the Library.",
    "Apply (10 min): without notes, explain \"Caching Fundamentals\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 10,
   "title": "Distributed Caching: Redis & Memcached + 2 more",
   "topics": [
    "distributed-cache",
    "cache-pitfalls",
    "rate-limiting-algorithms"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Distributed Caching: Redis & Memcached\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Cache Pitfalls: Stampede, Penetration, Avalanche, Hot Keys\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cache-stampede\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Rate Limiting Algorithms\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"rate-limiter-algos\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"Scaling your API with rate limiters\" (Paul Tarjan (Stripe)); take away: Four limiter types (request, concurrent, fleet-usage, worker-utilisation load shedders); gold for rate limiter designs. Link in the Library.",
    "Apply (10 min): without notes, explain \"Distributed Caching: Redis & Memcached\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 11,
   "title": "SQL vs NoSQL + 2 more",
   "topics": [
    "sql-vs-nosql",
    "relational-modeling",
    "indexing"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"SQL vs NoSQL\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Relational Modeling & Normalization\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Database Indexing\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"index-scan-cost\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (20 min): read \"Use The Index, Luke\" (Markus Winand); take away: Free guide to how B-tree indexes work and why queries are slow; the best practical read for the indexing topic. Link in the Library.",
    "Apply (10 min): without notes, explain \"SQL vs NoSQL\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 12,
   "title": "Transactions & ACID + 2 more",
   "topics": [
    "transactions-acid",
    "nosql-types",
    "replication"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Transactions & ACID\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"NoSQL Families: KV, Document, Wide-Column, Graph\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Database Replication\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"CMU 15-445/645 Intro to Database Systems\" (Andy Pavlo); take away: Free lecture videos on storage, indexing, concurrency control and recovery. Link in the Library.",
    "Apply (10 min): without notes, explain \"Transactions & ACID\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 13,
   "title": "Sharding & Partitioning + 2 more",
   "topics": [
    "sharding-partitioning",
    "consistent-hashing",
    "object-storage"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Sharding & Partitioning\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"sharding-strategies\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Consistent Hashing\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"consistent-hashing\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Blob / Object Storage\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): watch \"Gaurav Sen (YouTube)\" (Gaurav Sen); take away: Whiteboard-style walkthroughs on consistent hashing, designs and interview technique; popular in the Indian market. Link in the Library.",
    "Apply (10 min): without notes, explain \"Sharding & Partitioning\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 14,
   "title": "Review & mock interview (week 2)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Load Balancing; API Gateway; Content Delivery Networks; Caching Fundamentals; Cache Strategies: Aside, Through, Back, Refresh-Ahead; Cache Eviction: LRU, LFU, TTL; Distributed Caching: Redis & Memcached; Cache Pitfalls: Stampede, Penetration, Avalanche, Hot Keys.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 15,
   "title": "Distributed ID Generation & Design URL Shortener",
   "topics": [
    "id-generation",
    "cs-url-shortener"
   ],
   "minutes": 150,
   "tasks": [
    "Read \"Distributed ID Generation (Snowflake, UUID, Ticket Servers)\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"snowflake-id\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Design \"Design a URL Shortener\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"Hello Interview System Design in a Hurry\" (Hello Interview); take away: Concise delivery framework plus problem breakdowns written by ex-interviewers. Link in the Library.",
    "Apply (10 min): without notes, explain \"Distributed ID Generation\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 16,
   "title": "How to Choose a Database in an Interview & Design Pastebin",
   "topics": [
    "db-selection-guide",
    "cs-pastebin"
   ],
   "minutes": 150,
   "tasks": [
    "Read \"How to Choose a Database in an Interview\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Design \"Design Pastebin\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"How Discord Stores Billions of Messages\" (Discord Engineering); take away: Why they moved MongoDB to Cassandra and how partition keys were chosen; chat storage model. Link in the Library.",
    "Apply (10 min): without notes, explain \"How to Choose a Database in an Interview\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 17,
   "title": "Distributed Systems Fundamentals & Fallacies + 2 more",
   "topics": [
    "distributed-fundamentals",
    "cap-theorem",
    "consistency-models"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Distributed Systems Fundamentals & Fallacies\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"CAP Theorem\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cap-partition-sim\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Consistency Models: Strong to Eventual\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Please stop calling databases CP or AP\" (Martin Kleppmann); take away: Why CAP labels are misleading and what to say instead in interviews. Link in the Library.",
    "Apply (10 min): without notes, explain \"Distributed Systems Fundamentals & Fallacies\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 18,
   "title": "Quorums & Tunable Consistency & Design Distributed Rate Limiter",
   "topics": [
    "quorums",
    "cs-rate-limiter"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Quorums & Tunable Consistency\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"quorum-rw\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Design \"Design a Distributed Rate Limiter\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (20 min): read \"Dynamo: Amazon's Highly Available Key-value Store\" (DeCandia et al. (Amazon)); take away: Source of consistent hashing with vnodes, sloppy quorums, hinted handoff and vector clocks; essential for the key-value store design. Link in the Library.",
    "Apply (10 min): without notes, explain \"Quorums & Tunable Consistency\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 19,
   "title": "Idempotency & Exactly-Once Illusions + 2 more",
   "topics": [
    "idempotency-exactly-once",
    "message-queues",
    "pub-sub"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Idempotency & Exactly-Once Illusions\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Message Queues\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Publish-Subscribe\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"pubsub-fanout\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"RabbitMQ Tutorials\" (RabbitMQ); take away: Hello world to routing and RPC; the quickest way to feel queues, acks and DLQs. Link in the Library.",
    "Apply (10 min): without notes, explain \"Idempotency & Exactly-Once Illusions\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 20,
   "title": "Kafka Deep Dive & Delivery Semantics: At-Most/Least/Exactly-Once",
   "topics": [
    "kafka-deep-dive",
    "delivery-semantics"
   ],
   "minutes": 120,
   "tasks": [
    "Read \"Kafka Deep Dive\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"kafka-partitions\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Delivery Semantics: At-Most/Least/Exactly-Once\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (20 min): read \"Kafka: The Definitive Guide (2nd ed.)\" (Shapira, Palino, Sivaram & Petty); take away: Free ebook from Confluent; read the producer, consumer-group and reliability chapters for the Kafka topic. Link in the Library.",
    "Apply (10 min): without notes, explain \"Kafka Deep Dive\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 21,
   "title": "Review & mock interview (week 3)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Distributed ID Generation; Design URL Shortener; How to Choose a Database in an Interview; Design Pastebin; Distributed Systems Fundamentals & Fallacies; CAP Theorem; Consistency Models: Strong to Eventual; Quorums & Tunable Consistency.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 22,
   "title": "Availability, Nines & Redundancy Math + 2 more",
   "topics": [
    "availability-nines",
    "failure-modes-spof",
    "retries-backoff-jitter"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"Availability, Nines & Redundancy Math\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"availability-calculator\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Failure Modes & Single Points of Failure\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Retries, Exponential Backoff & Jitter\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"retry-backoff\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (20 min): read \"Site Reliability Engineering (Google SRE Book)\" (Betsy Beyer et al.); take away: Free and canonical; take the SLO, monitoring, overload and cascading-failure chapters for any reliability discussion. Link in the Library.",
    "Apply (10 min): without notes, explain \"Availability, Nines & Redundancy Math\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 23,
   "title": "Circuit Breakers & Bulkheads & Design News Feed",
   "topics": [
    "circuit-breaker-bulkhead",
    "cs-news-feed"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Circuit Breakers & Bulkheads\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"circuit-breaker\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Design \"Design a News Feed\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (20 min): read \"System Design Interview: An Insider's Guide (Vol. 1)\" (Alex Xu); take away: Gives the 4-step interview framework and 13 worked designs; use it as the checklist for how to structure your 45 minutes. Link in the Library.",
    "Apply (10 min): without notes, explain \"Circuit Breakers & Bulkheads\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 24,
   "title": "AuthN & AuthZ: Sessions, JWT, OAuth2, OIDC & Design Chat System",
   "topics": [
    "authn-authz",
    "cs-chat-system"
   ],
   "minutes": 150,
   "tasks": [
    "Read \"AuthN & AuthZ: Sessions, JWT, OAuth2, OIDC\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Design \"Design a Chat System (WhatsApp)\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"How Discord Stores Trillions of Messages\" (Discord Engineering); take away: Migration from Cassandra to ScyllaDB, hot partitions and data services; shows real hot-shard pain. Link in the Library.",
    "Apply (10 min): without notes, explain \"AuthN & AuthZ: Sessions, JWT, OAuth2, OIDC\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 25,
   "title": "Monolith vs Microservices & Cloud Primitives Cheat Sheet",
   "topics": [
    "monolith-vs-microservices",
    "cloud-primitives"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Monolith vs Microservices\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Cloud Primitives Cheat Sheet (AWS/GCP/Azure Mapping)\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"MonolithFirst\" (Martin Fowler); take away: Short argument for starting with a monolith; gives you a balanced interview stance. Link in the Library.",
    "Apply (10 min): without notes, explain \"Monolith vs Microservices\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 26,
   "title": "Common SDE-2 Mistakes + 2 more",
   "topics": [
    "common-mistakes",
    "oop-principles",
    "solid"
   ],
   "minutes": 130,
   "tasks": [
    "Read \"Common SDE-2 Mistakes (and Fixes)\" (25 min) and copy the key table into your own notes.",
    "Read \"OOP Principles in Practice\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"SOLID Principles\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Refactoring.Guru: Design Patterns\" (Alexander Shvets); take away: Clear diagrams and Java examples for all 23 GoF patterns plus when not to use them; keep open while solving LLD problems. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 27,
   "title": "Creational Patterns: Factory, Builder, Singleton, Prototype & The LLD Interview Framework",
   "topics": [
    "patterns-creational",
    "lld-interview-framework"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Creational Patterns: Factory, Builder, Singleton, Prototype\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"The LLD Interview Framework\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"ashishps1/awesome-low-level-design\" (Ashish Pratap Singh); take away: Curated LLD problems with Java/Python solutions; compare your answer after attempting. Link in the Library.",
    "Apply (10 min): without notes, explain \"Creational Patterns: Factory, Builder, Singleton, Prototype\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 28,
   "title": "Review & mock interview (week 4)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Availability, Nines & Redundancy Math; Failure Modes & Single Points of Failure; Retries, Exponential Backoff & Jitter; Circuit Breakers & Bulkheads; Design News Feed; AuthN & AuthZ: Sessions, JWT, OAuth2, OIDC; Design Chat System; Monolith vs Microservices.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 29,
   "title": "LLD: Parking Lot",
   "topics": [
    "lld-parking-lot"
   ],
   "minutes": 90,
   "tasks": [
    "Attempt \"LLD: Parking Lot\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"Object-Oriented Design Interview (Grokking OOD)\" (Educative); take away: Classic LLD problem set (parking lot, library, ATM) with UML; useful as extra practice after our walkthroughs. Link in the Library.",
    "Apply (10 min): without notes, explain \"LLD: Parking Lot\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 30,
   "title": "Design BookMyShow / Ticketmaster + 2 more",
   "topics": [
    "cs-ticket-booking",
    "tradeoff-cheat-sheet",
    "final-week-revision"
   ],
   "minutes": 150,
   "tasks": [
    "Design \"Design BookMyShow / Ticketmaster\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Read \"Trade-off Cheat Sheet\" (25 min) and copy the key table into your own notes.",
    "Read \"Final-Week Revision Plan\" (25 min) and copy the key table into your own notes.",
    "Go deeper (15 min): read \"Excalidraw\" (Excalidraw); take away: Free whiteboard to practise drawing designs quickly under time pressure. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  }
 ]
});

SDH.addPath({
 "id": "steady-60",
 "title": "Steady Prep: 60 days",
 "days": 60,
 "audience": "Working engineers preparing over two months at roughly 2 to 3 hours a day who want depth without skipping any concept track.",
 "description": "All concept tracks (start, networking, scaling, storage, distributed, messaging, reliability, architecture) in full, LLD basics with seven classic problems, then every case study rated common or asked-constantly, plus the whole interview toolkit. Every 7th day is review plus a mock interview.",
 "outcome": "Solid command of every building block and distributed-systems concept, working LLD skills for the machine-coding round, and practised answers for the top case studies.",
 "plan": [
  {
   "day": 1,
   "title": "What SDE-2 System Design Interviews Expect + 2 more",
   "topics": [
    "sde2-expectations",
    "core-concepts",
    "interview-framework"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"What SDE-2 System Design Interviews Expect\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Core Concepts: Latency, Throughput, Availability, Scalability\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"The 45-Minute Interview Framework\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"donnemartin/system-design-primer\" (Donne Martin); take away: Most-starred system design resource; use the Anki decks and the case studies as revision material. Link in the Library.",
    "Apply (10 min): without notes, explain \"What SDE-2 System Design Interviews Expect\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 2,
   "title": "Functional vs Non-Functional Requirements + 2 more",
   "topics": [
    "requirements-gathering",
    "back-of-envelope",
    "numbers-every-engineer-knows"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Functional vs Non-Functional Requirements\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Back-of-the-Envelope Estimation\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"estimation-calculator\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Latency & Throughput Numbers to Memorize\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Latency Numbers Every Programmer Should Know\" (Jeff Dean / Peter Norvig / Jonas Bonér); take away: The original list; use it for estimation (memory vs SSD vs network round trip). Link in the Library.",
    "Apply (10 min): without notes, explain \"Functional vs Non-Functional Requirements\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 3,
   "title": "Thinking and Communicating in Trade-offs + 2 more",
   "topics": [
    "tradeoff-thinking",
    "mock-interview-playbook",
    "client-server-model"
   ],
   "minutes": 140,
   "tasks": [
    "Read \"Thinking and Communicating in Trade-offs\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Mock Interview Playbook & Self-Review Rubric\" (25 min) and copy the key table into your own notes.",
    "Read \"Client-Server Model & How the Web Works\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"MDN: HTTP\" (Mozilla); take away: Plain-English reference for methods, status codes, caching headers and CORS. Link in the Library.",
    "Apply (10 min): without notes, explain \"Thinking and Communicating in Trade-offs\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 4,
   "title": "IP, TCP & UDP + 2 more",
   "topics": [
    "tcp-udp",
    "dns",
    "http-evolution"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"IP, TCP & UDP\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"tcp-handshake\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"DNS\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"dns-resolution\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"HTTP/1.1, HTTP/2, HTTP/3 & QUIC\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Cloudflare Learning Center\" (Cloudflare); take away: Beginner-friendly explainers on DNS, CDN, DDoS, TLS, load balancing; use when a networking topic feels dense. Link in the Library.",
    "Apply (10 min): without notes, explain \"IP, TCP & UDP\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 5,
   "title": "HTTPS & TLS + 2 more",
   "topics": [
    "https-tls",
    "proxies",
    "rest-api-design"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"HTTPS & TLS\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"tls-handshake\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Forward & Reverse Proxies\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"REST API Design\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Introduction to GraphQL\" (GraphQL Foundation); take away: Queries, schemas and resolvers; read with the N+1 caveats in mind. Link in the Library.",
    "Apply (10 min): without notes, explain \"HTTPS & TLS\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 6,
   "title": "RPC, gRPC & Protocol Buffers + 2 more",
   "topics": [
    "grpc-protobuf",
    "graphql",
    "realtime-comms"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"RPC, gRPC & Protocol Buffers\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"GraphQL\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Polling, Long Polling, SSE, WebSockets & WebRTC\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"realtime-protocols\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"MDN: WebSockets API\" (Mozilla); take away: How WebSockets differ from HTTP and when SSE is simpler. Link in the Library.",
    "Apply (10 min): without notes, explain \"RPC, gRPC & Protocol Buffers\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 7,
   "title": "Review & mock interview (week 1)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: What SDE-2 System Design Interviews Expect; Core Concepts: Latency, Throughput, Availability, Scalability; The 45-Minute Interview Framework; Functional vs Non-Functional Requirements; Back-of-the-Envelope Estimation; Latency & Throughput Numbers to Memorize; Thinking and Communicating in Trade-offs; Mock Interview Playbook & Self-Review Rubric.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 8,
   "title": "API Design: Pagination, Versioning, Idempotency & Errors + 2 more",
   "topics": [
    "api-design-best-practices",
    "webhooks",
    "vertical-vs-horizontal"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"API Design: Pagination, Versioning, Idempotency & Errors\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Webhooks & Callbacks\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Vertical vs Horizontal Scaling\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"ByteByteGoHq/system-design-101\" (ByteByteGo); take away: Hundreds of diagrams explaining protocols, databases and architectures in one picture each. Link in the Library.",
    "Apply (10 min): without notes, explain \"API Design: Pagination, Versioning, Idempotency & Errors\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 9,
   "title": "Stateless vs Stateful Services & Sessions + 2 more",
   "topics": [
    "stateless-vs-stateful",
    "load-balancing",
    "api-gateway"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"Stateless vs Stateful Services & Sessions\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Load Balancing (L4/L7, Algorithms, Health Checks)\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"load-balancer-algos\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"API Gateway\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (20 min): read \"The Tail at Scale\" (Dean & Barroso); take away: Why p99 dominates in fan-out systems and tools like hedged requests; great for latency percentiles. Link in the Library.",
    "Apply (10 min): without notes, explain \"Stateless vs Stateful Services & Sessions\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 10,
   "title": "Content Delivery Networks + 2 more",
   "topics": [
    "cdn",
    "caching-fundamentals",
    "cache-strategies"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"Content Delivery Networks\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cdn-flow\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Caching Fundamentals\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Cache Strategies: Aside, Through, Back, Refresh-Ahead\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cache-strategies-flow\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (20 min): read \"Scaling Memcache at Facebook\" (Nishtala et al. (Meta)); take away: Leases, thundering-herd control and cross-region invalidation; the definitive caching-at-scale paper. Link in the Library.",
    "Apply (10 min): without notes, explain \"Content Delivery Networks\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 11,
   "title": "Cache Eviction: LRU, LFU, TTL + 2 more",
   "topics": [
    "cache-eviction",
    "distributed-cache",
    "cache-pitfalls"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Cache Eviction: LRU, LFU, TTL\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cache-eviction\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Distributed Caching: Redis & Memcached\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Cache Pitfalls: Stampede, Penetration, Avalanche, Hot Keys\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cache-stampede\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"Redis Documentation\" (Redis); take away: Data structures, persistence, replication and eviction policies from the source. Link in the Library.",
    "Apply (10 min): without notes, explain \"Cache Eviction: LRU, LFU, TTL\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 12,
   "title": "Rate Limiting Algorithms + 2 more",
   "topics": [
    "rate-limiting-algorithms",
    "service-discovery",
    "auto-scaling"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Rate Limiting Algorithms\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"rate-limiter-algos\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Service Discovery & Coordination\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Auto-Scaling & Elasticity\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"autoscaling-sim\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"Scaling your API with rate limiters\" (Paul Tarjan (Stripe)); take away: Four limiter types (request, concurrent, fleet-usage, worker-utilisation load shedders); gold for rate limiter designs. Link in the Library.",
    "Apply (10 min): without notes, explain \"Rate Limiting Algorithms\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 13,
   "title": "SQL vs NoSQL + 2 more",
   "topics": [
    "sql-vs-nosql",
    "relational-modeling",
    "indexing"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"SQL vs NoSQL\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Relational Modeling & Normalization\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Database Indexing\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"index-scan-cost\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (20 min): read \"Use The Index, Luke\" (Markus Winand); take away: Free guide to how B-tree indexes work and why queries are slow; the best practical read for the indexing topic. Link in the Library.",
    "Apply (10 min): without notes, explain \"SQL vs NoSQL\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 14,
   "title": "Review & mock interview (week 2)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: API Design: Pagination, Versioning, Idempotency & Errors; Webhooks & Callbacks; Vertical vs Horizontal Scaling; Stateless vs Stateful Services & Sessions; Load Balancing; API Gateway; Content Delivery Networks; Caching Fundamentals.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 15,
   "title": "Storage Engines: B-Tree vs LSM-Tree + 2 more",
   "topics": [
    "b-tree-vs-lsm",
    "transactions-acid",
    "isolation-levels-mvcc"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Storage Engines: B-Tree vs LSM-Tree\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"lsm-vs-btree\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Transactions & ACID\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Isolation Levels, Anomalies & MVCC\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"isolation-anomalies\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"CMU 15-445/645 Intro to Database Systems\" (Andy Pavlo); take away: Free lecture videos on storage, indexing, concurrency control and recovery. Link in the Library.",
    "Apply (10 min): without notes, explain \"Storage Engines: B-Tree vs LSM-Tree\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 16,
   "title": "NoSQL Families: KV, Document, Wide-Column, Graph + 2 more",
   "topics": [
    "nosql-types",
    "replication",
    "sharding-partitioning"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"NoSQL Families: KV, Document, Wide-Column, Graph\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Database Replication\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Sharding & Partitioning\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"sharding-strategies\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (20 min): read \"In Search of an Understandable Consensus Algorithm (Raft)\" (Ongaro & Ousterhout); take away: Readable consensus paper; focus on leader election, log replication and safety figure 2. Link in the Library.",
    "Apply (10 min): without notes, explain \"NoSQL Families: KV, Document, Wide-Column, Graph\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 17,
   "title": "Consistent Hashing + 2 more",
   "topics": [
    "consistent-hashing",
    "resharding-hotspots",
    "search-engines"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Consistent Hashing\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"consistent-hashing\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Rebalancing, Resharding & Hot Shards\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Search: Inverted Index & Elasticsearch\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): watch \"Gaurav Sen (YouTube)\" (Gaurav Sen); take away: Whiteboard-style walkthroughs on consistent hashing, designs and interview technique; popular in the Indian market. Link in the Library.",
    "Apply (10 min): without notes, explain \"Consistent Hashing\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 18,
   "title": "Time-Series Databases + 2 more",
   "topics": [
    "time-series-dbs",
    "object-storage",
    "olap-data-warehouse"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Time-Series Databases\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Blob / Object Storage\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"OLTP vs OLAP & Data Warehouses\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Prometheus Overview\" (Prometheus); take away: Pull model, labels and time-series data model; basis for monitoring designs. Link in the Library.",
    "Apply (10 min): without notes, explain \"Time-Series Databases\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 19,
   "title": "Distributed ID Generation & Design URL Shortener",
   "topics": [
    "id-generation",
    "cs-url-shortener"
   ],
   "minutes": 150,
   "tasks": [
    "Read \"Distributed ID Generation (Snowflake, UUID, Ticket Servers)\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"snowflake-id\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Design \"Design a URL Shortener\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"Hello Interview System Design in a Hurry\" (Hello Interview); take away: Concise delivery framework plus problem breakdowns written by ex-interviewers. Link in the Library.",
    "Apply (10 min): without notes, explain \"Distributed ID Generation\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 20,
   "title": "Bloom Filters, HyperLogLog & Count-Min Sketch + 2 more",
   "topics": [
    "probabilistic-structures",
    "geospatial-indexing",
    "db-selection-guide"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Bloom Filters, HyperLogLog & Count-Min Sketch\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"bloom-filter\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Geospatial Indexing: Geohash, Quadtree, S2\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"geohash-quadtree\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"How to Choose a Database in an Interview\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Redis data types\" (Redis); take away: Sorted sets, streams, HyperLogLog; map each to a design use (leaderboards, rate limits). Link in the Library.",
    "Apply (10 min): without notes, explain \"Bloom Filters, HyperLogLog & Count-Min Sketch\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 21,
   "title": "Review & mock interview (week 3)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Storage Engines: B-Tree vs LSM-Tree; Transactions & ACID; Isolation Levels, Anomalies & MVCC; NoSQL Families: KV, Document, Wide-Column, Graph; Database Replication; Sharding & Partitioning; Consistent Hashing; Rebalancing, Resharding & Hot Shards.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 22,
   "title": "Distributed Systems Fundamentals & Fallacies + 2 more",
   "topics": [
    "distributed-fundamentals",
    "cap-theorem",
    "pacelc"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Distributed Systems Fundamentals & Fallacies\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"CAP Theorem\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cap-partition-sim\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"PACELC & Real-World Trade-offs\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Please stop calling databases CP or AP\" (Martin Kleppmann); take away: Why CAP labels are misleading and what to say instead in interviews. Link in the Library.",
    "Apply (10 min): without notes, explain \"Distributed Systems Fundamentals & Fallacies\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 23,
   "title": "Consistency Models: Strong to Eventual + 2 more",
   "topics": [
    "consistency-models",
    "replication-lag-patterns",
    "quorums"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"Consistency Models: Strong to Eventual\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Living with Replication Lag (Read-Your-Writes & Friends)\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"replication-lag\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Quorums & Tunable Consistency\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"quorum-rw\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (20 min): read \"Dynamo: Amazon's Highly Available Key-value Store\" (DeCandia et al. (Amazon)); take away: Source of consistent hashing with vnodes, sloppy quorums, hinted handoff and vector clocks; essential for the key-value store design. Link in the Library.",
    "Apply (10 min): without notes, explain \"Consistency Models: Strong to Eventual\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 24,
   "title": "Consensus: Paxos & Raft + 2 more",
   "topics": [
    "consensus-raft-paxos",
    "leader-election",
    "time-and-clocks"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Consensus: Paxos & Raft\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"raft-election\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Leader Election\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Time, Clocks & Ordering (Lamport, Vector Clocks, HLC)\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"vector-clocks\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (15 min): read \"The Secret Lives of Data: Raft\" (Ben Johnson); take away: Step-by-step animation of leader election and log replication; best first Raft intro. Link in the Library.",
    "Apply (10 min): without notes, explain \"Consensus: Paxos & Raft\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 25,
   "title": "Gossip Protocols & Membership + 2 more",
   "topics": [
    "gossip-protocol",
    "failure-detection",
    "distributed-transactions"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"Gossip Protocols & Membership\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"gossip-spread\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Failure Detection & Heartbeats\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Distributed Transactions: 2PC & 3PC\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"two-phase-commit\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Go deeper (20 min): read \"Spanner: Google's Globally-Distributed Database\" (Corbett et al. (Google)); take away: TrueTime-based external consistency and 2PC over Paxos groups; the reference for global strongly-consistent databases. Link in the Library.",
    "Apply (10 min): without notes, explain \"Gossip Protocols & Membership\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 26,
   "title": "Saga Pattern & Distributed Locks & Fencing Tokens",
   "topics": [
    "saga-pattern",
    "distributed-locks"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Saga Pattern\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"saga-flow\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Distributed Locks & Fencing Tokens\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Microservices.io Pattern Language\" (Chris Richardson); take away: Reference for API gateway, saga, CQRS, outbox and others with forces and consequences. Link in the Library.",
    "Apply (10 min): without notes, explain \"Saga Pattern\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 27,
   "title": "Design Distributed Rate Limiter & Idempotency & Exactly-Once Illusions",
   "topics": [
    "cs-rate-limiter",
    "idempotency-exactly-once"
   ],
   "minutes": 140,
   "tasks": [
    "Design \"Design a Distributed Rate Limiter\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Read \"Idempotency & Exactly-Once Illusions\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Designing robust and predictable APIs with idempotency\" (Brandur Leach (Stripe)); take away: Idempotency keys explained with retry semantics; use it in every payment or order-creation design. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 28,
   "title": "Review & mock interview (week 4)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Distributed Systems Fundamentals & Fallacies; CAP Theorem; PACELC & Real-World Trade-offs; Consistency Models: Strong to Eventual; Living with Replication Lag; Quorums & Tunable Consistency; Consensus: Paxos & Raft; Leader Election.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 29,
   "title": "Design Distributed Key-Value Store & Message Queues",
   "topics": [
    "cs-key-value-store",
    "message-queues"
   ],
   "minutes": 140,
   "tasks": [
    "Design \"Design a Distributed Key-Value Store\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Read \"Message Queues\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"RabbitMQ Tutorials\" (RabbitMQ); take away: Hello world to routing and RPC; the quickest way to feel queues, acks and DLQs. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 30,
   "title": "Publish-Subscribe + 2 more",
   "topics": [
    "pub-sub",
    "kafka-deep-dive",
    "delivery-semantics"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"Publish-Subscribe\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"pubsub-fanout\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Kafka Deep Dive\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"kafka-partitions\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Delivery Semantics: At-Most/Least/Exactly-Once\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (20 min): read \"Kafka: The Definitive Guide (2nd ed.)\" (Shapira, Palino, Sivaram & Petty); take away: Free ebook from Confluent; read the producer, consumer-group and reliability chapters for the Kafka topic. Link in the Library.",
    "Apply (10 min): without notes, explain \"Publish-Subscribe\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 31,
   "title": "Dead Letter Queues, Retries & Backpressure & Design Notification System",
   "topics": [
    "dead-letter-backpressure",
    "cs-notification-system"
   ],
   "minutes": 150,
   "tasks": [
    "Read \"Dead Letter Queues, Retries & Backpressure\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"consumer-lag-backpressure\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Design \"Design a Notification System\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"Slack Engineering\" (Slack Engineering); take away: Real-time messaging, job queue and Vitess migration posts. Link in the Library.",
    "Apply (10 min): without notes, explain \"Dead Letter Queues, Retries & Backpressure\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 32,
   "title": "Event-Driven Architecture + 2 more",
   "topics": [
    "event-driven-architecture",
    "outbox-pattern",
    "cqrs"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Event-Driven Architecture\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Transactional Outbox\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"CQRS\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"What do you mean by \"Event-Driven\"?\" (Martin Fowler); take away: Separates event notification, event-carried state transfer, event sourcing and CQRS. Link in the Library.",
    "Apply (10 min): without notes, explain \"Event-Driven Architecture\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 33,
   "title": "Event Sourcing + 2 more",
   "topics": [
    "event-sourcing",
    "change-data-capture",
    "stream-processing"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Event Sourcing\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Change Data Capture\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Stream Processing (Windows, Watermarks, Flink)\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"LinkedIn Engineering Blog\" (LinkedIn Engineering); take away: Origin of Kafka, Samza and feed systems; search Kafka and Venice posts. Link in the Library.",
    "Apply (10 min): without notes, explain \"Event Sourcing\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 34,
   "title": "Design Typeahead / Autocomplete & Batch Processing: MapReduce & Spark",
   "topics": [
    "cs-typeahead",
    "batch-processing"
   ],
   "minutes": 145,
   "tasks": [
    "Design \"Design Typeahead / Autocomplete\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Read \"Batch Processing: MapReduce & Spark\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (20 min): read \"MapReduce: Simplified Data Processing on Large Clusters\" (Dean & Ghemawat); take away: The model behind Hadoop and Spark; read it to understand batch fault tolerance via re-execution. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 35,
   "title": "Review & mock interview (week 5)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Design Distributed Key-Value Store; Message Queues; Publish-Subscribe; Kafka Deep Dive; Delivery Semantics: At-Most/Least/Exactly-Once; Dead Letter Queues, Retries & Backpressure; Design Notification System; Event-Driven Architecture.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 36,
   "title": "Task Scheduling & Workflow Orchestration & Design Web Crawler",
   "topics": [
    "task-scheduling-workflows",
    "cs-web-crawler"
   ],
   "minutes": 150,
   "tasks": [
    "Read \"Task Scheduling & Workflow Orchestration\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Design \"Design a Web Crawler\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"Apache Airflow Documentation\" (Apache Airflow); take away: DAGs, schedulers and executors, as a worked example of workflow orchestration. Link in the Library.",
    "Apply (10 min): without notes, explain \"Task Scheduling & Workflow Orchestration\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 37,
   "title": "Availability, Nines & Redundancy Math + 2 more",
   "topics": [
    "availability-nines",
    "slo-sla-sli",
    "failure-modes-spof"
   ],
   "minutes": 160,
   "tasks": [
    "Read \"Availability, Nines & Redundancy Math\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"availability-calculator\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"SLI, SLO, SLA & Error Budgets\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Failure Modes & Single Points of Failure\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (20 min): read \"Site Reliability Engineering (Google SRE Book)\" (Betsy Beyer et al.); take away: Free and canonical; take the SLO, monitoring, overload and cascading-failure chapters for any reliability discussion. Link in the Library.",
    "Apply (10 min): without notes, explain \"Availability, Nines & Redundancy Math\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 38,
   "title": "Retries, Exponential Backoff & Jitter + 2 more",
   "topics": [
    "retries-backoff-jitter",
    "circuit-breaker-bulkhead",
    "timeouts-load-shedding"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Retries, Exponential Backoff & Jitter\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"retry-backoff\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Circuit Breakers & Bulkheads\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"circuit-breaker\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Timeouts, Deadlines & Load Shedding\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Exponential Backoff And Jitter\" (Marc Brooker (AWS)); take away: Simulation-backed comparison of full, equal and decorrelated jitter. Link in the Library.",
    "Apply (10 min): without notes, explain \"Retries, Exponential Backoff & Jitter\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 39,
   "title": "Design News Feed & Observability: Logs, Metrics, Traces",
   "topics": [
    "cs-news-feed",
    "observability"
   ],
   "minutes": 140,
   "tasks": [
    "Design \"Design a News Feed\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Read \"Observability: Logs, Metrics, Traces\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Amazon Builders' Library\" (Amazon); take away: Senior-engineer essays on load shedding, retries, static stability and safe deployments. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 40,
   "title": "Deployment Strategies: Blue-Green, Canary, Rolling + 2 more",
   "topics": [
    "deployment-strategies",
    "disaster-recovery",
    "authn-authz"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Deployment Strategies: Blue-Green, Canary, Rolling\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"deployment-strategies-viz\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Read \"Disaster Recovery, RPO & RTO\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"AuthN & AuthZ: Sessions, JWT, OAuth2, OIDC\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"BlueGreenDeployment\" (Martin Fowler); take away: Two-line idea, with database caveats; pair with the canary note. Link in the Library.",
    "Apply (10 min): without notes, explain \"Deployment Strategies: Blue-Green, Canary, Rolling\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 41,
   "title": "Design Chat System & Security Fundamentals: Encryption, Secrets, DDoS, OWASP",
   "topics": [
    "cs-chat-system",
    "security-fundamentals"
   ],
   "minutes": 140,
   "tasks": [
    "Design \"Design a Chat System (WhatsApp)\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Read \"Security Fundamentals: Encryption, Secrets, DDoS, OWASP\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"How Discord Stores Trillions of Messages\" (Discord Engineering); take away: Migration from Cassandra to ScyllaDB, hot partitions and data services; shows real hot-shard pain. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 42,
   "title": "Review & mock interview (week 6)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Task Scheduling & Workflow Orchestration; Design Web Crawler; Availability, Nines & Redundancy Math; SLI, SLO, SLA & Error Budgets; Failure Modes & Single Points of Failure; Retries, Exponential Backoff & Jitter; Circuit Breakers & Bulkheads; Timeouts, Deadlines & Load Shedding.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 43,
   "title": "Capacity Planning & Performance Tuning + 2 more",
   "topics": [
    "capacity-planning",
    "monolith-vs-microservices",
    "microservice-patterns"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Capacity Planning & Performance Tuning\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Monolith vs Microservices\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Microservice Patterns: Strangler, BFF, Sidecar, Anti-Corruption\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"MonolithFirst\" (Martin Fowler); take away: Short argument for starting with a monolith; gives you a balanced interview stance. Link in the Library.",
    "Apply (10 min): without notes, explain \"Capacity Planning & Performance Tuning\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 44,
   "title": "Domain-Driven Design Essentials + 2 more",
   "topics": [
    "domain-driven-design",
    "multi-tenancy",
    "multi-region-architecture"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Domain-Driven Design Essentials\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Multi-Tenancy\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Multi-Region & Geo-Distributed Architecture\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Netflix TechBlog\" (Netflix Engineering); take away: Streaming, resilience and multi-region architecture write-ups; start with chaos and active-active posts. Link in the Library.",
    "Apply (10 min): without notes, explain \"Domain-Driven Design Essentials\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 45,
   "title": "Serverless & FaaS + 2 more",
   "topics": [
    "serverless",
    "cloud-primitives",
    "data-management-microservices"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Serverless & FaaS\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Cloud Primitives Cheat Sheet (AWS/GCP/Azure Mapping)\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Data Management in Microservices\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"The Twelve-Factor App\" (Adam Wiggins); take away: Concise rules for stateless, config-driven, scalable services. Link in the Library.",
    "Apply (10 min): without notes, explain \"Serverless & FaaS\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 46,
   "title": "Design Twitter & Common SDE-2 Mistakes",
   "topics": [
    "cs-twitter",
    "common-mistakes"
   ],
   "minutes": 125,
   "tasks": [
    "Design \"Design Twitter\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Read \"Common SDE-2 Mistakes (and Fixes)\" (25 min) and copy the key table into your own notes.",
    "Go deeper (15 min): read \"karanpratapsingh/system-design\" (Karan Pratap Singh); take away: Free handbook-style notes plus designs for URL shortener, WhatsApp, Twitter, Netflix and Uber. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 47,
   "title": "OOP Principles in Practice + 2 more",
   "topics": [
    "oop-principles",
    "solid",
    "patterns-creational"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"OOP Principles in Practice\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"SOLID Principles\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Creational Patterns: Factory, Builder, Singleton, Prototype\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Refactoring.Guru: Design Patterns\" (Alexander Shvets); take away: Clear diagrams and Java examples for all 23 GoF patterns plus when not to use them; keep open while solving LLD problems. Link in the Library.",
    "Apply (10 min): without notes, explain \"OOP Principles in Practice\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 48,
   "title": "Structural Patterns: Adapter, Decorator, Facade, Proxy, Composite + 2 more",
   "topics": [
    "patterns-structural",
    "patterns-behavioral",
    "uml-and-modeling"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"Structural Patterns: Adapter, Decorator, Facade, Proxy, Composite\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Behavioral Patterns: Strategy, Observer, State, Command, Chain\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"UML & Modeling Entities from Requirements\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"draw.io (diagrams.net)\" (JGraph); take away: Free diagram tool with UML and cloud icon sets for clean class diagrams. Link in the Library.",
    "Apply (10 min): without notes, explain \"Structural Patterns: Adapter, Decorator, Facade, Proxy, Composite\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 49,
   "title": "Review & mock interview (week 7)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Capacity Planning & Performance Tuning; Monolith vs Microservices; Microservice Patterns: Strangler, BFF, Sidecar, Anti-Corruption; Domain-Driven Design Essentials; Multi-Tenancy; Multi-Region & Geo-Distributed Architecture; Serverless & FaaS; Cloud Primitives Cheat Sheet.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 50,
   "title": "Concurrency Basics for LLD: Threads, Locks, Thread-Safety + 2 more",
   "topics": [
    "concurrency-basics",
    "lld-interview-framework",
    "lld-parking-lot"
   ],
   "minutes": 170,
   "tasks": [
    "Read \"Concurrency Basics for LLD: Threads, Locks, Thread-Safety\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"The LLD Interview Framework\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Attempt \"LLD: Parking Lot\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"ashishps1/awesome-low-level-design\" (Ashish Pratap Singh); take away: Curated LLD problems with Java/Python solutions; compare your answer after attempting. Link in the Library.",
    "Apply (10 min): without notes, explain \"Concurrency Basics for LLD: Threads, Locks, Thread-Safety\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 51,
   "title": "LLD: Library Management & LLD: Vending Machine",
   "topics": [
    "lld-library-management",
    "lld-vending-machine"
   ],
   "minutes": 145,
   "tasks": [
    "Attempt \"LLD: Library Management\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Attempt \"LLD: Vending Machine\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"Object-Oriented Design Interview (Grokking OOD)\" (Educative); take away: Classic LLD problem set (parking lot, library, ATM) with UML; useful as extra practice after our walkthroughs. Link in the Library.",
    "Apply (10 min): without notes, explain \"LLD: Library Management\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 52,
   "title": "LLD: ATM & LLD: LRU Cache",
   "topics": [
    "lld-atm",
    "lld-lru-cache"
   ],
   "minutes": 145,
   "tasks": [
    "Attempt \"LLD: ATM\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Attempt \"LLD: LRU Cache (thread-safe)\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"VisuAlgo\" (Steven Halim); take away: Visual data-structure explorer (heaps, trees, hash tables) for refreshing basics. Link in the Library.",
    "Apply (10 min): without notes, explain \"LLD: ATM\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 53,
   "title": "LLD: In-Memory Key-Value Store with TTL & LLD: Rate Limiter Library",
   "topics": [
    "lld-kv-store",
    "lld-rate-limiter"
   ],
   "minutes": 145,
   "tasks": [
    "Attempt \"LLD: In-Memory Key-Value Store with TTL\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Attempt \"LLD: Rate Limiter Library\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"Oracle Java Tutorials: Concurrency\" (Oracle); take away: Official tutorial on threads, synchronisation, locks and executors. Link in the Library.",
    "Apply (10 min): without notes, explain \"LLD: In-Memory Key-Value Store with TTL\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 54,
   "title": "Design BookMyShow / Ticketmaster & Design Distributed Cache",
   "topics": [
    "cs-ticket-booking",
    "cs-distributed-cache"
   ],
   "minutes": 175,
   "tasks": [
    "Design \"Design BookMyShow / Ticketmaster\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Design \"Design a Distributed Cache\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"Grokking the Modern System Design Interview\" (Educative); take away: Text-based course by ex-Meta engineers covering building blocks and problems. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 55,
   "title": "Design Distributed Job Scheduler",
   "topics": [
    "cs-job-scheduler"
   ],
   "minutes": 100,
   "tasks": [
    "Design \"Design a Distributed Job Scheduler\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"SRE Book: Distributed Periodic Scheduling with Cron\" (Štěpán Davidovič (Google)); take away: Google's reliable cron design; direct input to job scheduler designs. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 56,
   "title": "Review & mock interview (week 8)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Concurrency Basics for LLD: Threads, Locks, Thread-Safety; The LLD Interview Framework; LLD: Parking Lot; LLD: Library Management; LLD: Vending Machine; LLD: ATM; LLD: LRU Cache; LLD: In-Memory Key-Value Store with TTL.",
    "Mock interview (60 min): open the Mock Interview Playbook, pick one prompt you have not tried, run a strict 45-minute solo timer on paper or Excalidraw, then spend 15 minutes scoring yourself with the rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 57,
   "title": "Design YouTube / Netflix & Design Dropbox / Google Drive",
   "topics": [
    "cs-youtube-netflix",
    "cs-dropbox"
   ],
   "minutes": 175,
   "tasks": [
    "Design \"Design YouTube / Netflix\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Design \"Design Dropbox / Google Drive\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"High Scalability\" (Todd Hoff); take away: Archive of \"how X scaled to N users\" posts; search by company when preparing a case study. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 58,
   "title": "Design Uber",
   "topics": [
    "cs-uber"
   ],
   "minutes": 100,
   "tasks": [
    "Design \"Design Uber (Ride Hailing)\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"binhnguyennus/awesome-scalability\" (Binh Nguyen); take away: Organised list of real architecture articles by company and by topic. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 59,
   "title": "Design Payment System & Design E-commerce Flash Sale",
   "topics": [
    "cs-payment-system",
    "cs-flash-sale"
   ],
   "minutes": 175,
   "tasks": [
    "Design \"Design a Payment System\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Design \"Design an E-commerce Flash Sale\" on paper with the 45-minute framework first (45 min), then read the walkthrough (30 min) and list what you missed.",
    "Go deeper (15 min): read \"UPI Product Overview (NPCI)\" (NPCI); take away: Official description of UPI participants and flow; context for payment-system questions in India. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 60,
   "title": "Trade-off Cheat Sheet + 3 more",
   "topics": [
    "tradeoff-cheat-sheet",
    "pattern-to-problem-map",
    "sde2-vs-sde1-vs-sde3",
    "final-week-revision"
   ],
   "minutes": 125,
   "tasks": [
    "Read \"Trade-off Cheat Sheet\" (25 min) and copy the key table into your own notes.",
    "Read \"Which Concept Shows Up in Which Problem\" (25 min) and copy the key table into your own notes.",
    "Read \"SDE-1 vs SDE-2 vs SDE-3: Where the Bar Moves\" (25 min) and copy the key table into your own notes.",
    "Read \"Final-Week Revision Plan\" (25 min) and copy the key table into your own notes.",
    "Go deeper (15 min): read \"Notes on Distributed Systems for Young Bloods\" (Jeff Hodges); take away: Short practical rules (coordination is expensive, metrics, back-pressure); good beginner mindset piece. Link in the Library.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  }
 ]
});

SDH.addPath({
 "id": "lld-focus-21",
 "title": "LLD Focus: 21 days",
 "days": 21,
 "audience": "Engineers facing machine-coding or low-level design rounds (common at Indian product companies and Amazon-style loops) who want OOP, patterns and problems with a few HLD basics on the side.",
 "description": "Principles and patterns first, then the LLD interview framework, then fifteen classic problems from easy to hard (parking lot to Splitwise), with just enough HLD basics (framework, caching, rate limiting, queues) to answer follow-up scale questions. Days 7, 14 and 21 are review days with a timed machine-coding mock.",
 "outcome": "You can model requirements into clean classes, apply SOLID and the right patterns, write thread-safe core logic in 45 to 60 minutes, and handle \"how would this scale?\" follow-ups.",
 "plan": [
  {
   "day": 1,
   "title": "What SDE-2 System Design Interviews Expect + 2 more",
   "topics": [
    "sde2-expectations",
    "core-concepts",
    "interview-framework"
   ],
   "minutes": 155,
   "tasks": [
    "Read \"What SDE-2 System Design Interviews Expect\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Core Concepts: Latency, Throughput, Availability, Scalability\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"The 45-Minute Interview Framework\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"donnemartin/system-design-primer\" (Donne Martin); take away: Most-starred system design resource; use the Anki decks and the case studies as revision material. Link in the Library.",
    "Apply (10 min): without notes, explain \"What SDE-2 System Design Interviews Expect\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 2,
   "title": "OOP Principles in Practice & SOLID Principles",
   "topics": [
    "oop-principles",
    "solid"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"OOP Principles in Practice\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"SOLID Principles\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Refactoring.Guru: Design Patterns\" (Alexander Shvets); take away: Clear diagrams and Java examples for all 23 GoF patterns plus when not to use them; keep open while solving LLD problems. Link in the Library.",
    "Apply (10 min): without notes, explain \"OOP Principles in Practice\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 3,
   "title": "Creational Patterns: Factory, Builder, Singleton, Prototype & Structural Patterns: Adapter, Decorator, Facade, Proxy, Composite",
   "topics": [
    "patterns-creational",
    "patterns-structural"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Creational Patterns: Factory, Builder, Singleton, Prototype\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Structural Patterns: Adapter, Decorator, Facade, Proxy, Composite\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"SourceMaking: Design Patterns\" (SourceMaking); take away: Pattern pages with intent, structure and checklists; second opinion to Refactoring.Guru. Link in the Library.",
    "Apply (10 min): without notes, explain \"Creational Patterns: Factory, Builder, Singleton, Prototype\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 4,
   "title": "Behavioral Patterns: Strategy, Observer, State, Command, Chain & UML & Modeling Entities from Requirements",
   "topics": [
    "patterns-behavioral",
    "uml-and-modeling"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Behavioral Patterns: Strategy, Observer, State, Command, Chain\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"UML & Modeling Entities from Requirements\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"draw.io (diagrams.net)\" (JGraph); take away: Free diagram tool with UML and cloud icon sets for clean class diagrams. Link in the Library.",
    "Apply (10 min): without notes, explain \"Behavioral Patterns: Strategy, Observer, State, Command, Chain\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 5,
   "title": "Concurrency Basics for LLD: Threads, Locks, Thread-Safety & The LLD Interview Framework",
   "topics": [
    "concurrency-basics",
    "lld-interview-framework"
   ],
   "minutes": 115,
   "tasks": [
    "Read \"Concurrency Basics for LLD: Threads, Locks, Thread-Safety\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"The LLD Interview Framework\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"ashishps1/awesome-low-level-design\" (Ashish Pratap Singh); take away: Curated LLD problems with Java/Python solutions; compare your answer after attempting. Link in the Library.",
    "Apply (10 min): without notes, explain \"Concurrency Basics for LLD: Threads, Locks, Thread-Safety\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 6,
   "title": "Functional vs Non-Functional Requirements & LLD: Parking Lot",
   "topics": [
    "requirements-gathering",
    "lld-parking-lot"
   ],
   "minutes": 130,
   "tasks": [
    "Read \"Functional vs Non-Functional Requirements\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Attempt \"LLD: Parking Lot\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"Hello Interview System Design in a Hurry\" (Hello Interview); take away: Concise delivery framework plus problem breakdowns written by ex-interviewers. Link in the Library.",
    "Apply (10 min): without notes, explain \"Functional vs Non-Functional Requirements\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 7,
   "title": "LLD review & machine-coding mock (day 7)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: What SDE-2 System Design Interviews Expect; Core Concepts: Latency, Throughput, Availability, Scalability; The 45-Minute Interview Framework; OOP Principles in Practice; SOLID Principles; Creational Patterns: Factory, Builder, Singleton, Prototype; Structural Patterns: Adapter, Decorator, Facade, Proxy, Composite; Behavioral Patterns: Strategy, Observer, State, Command, Chain.",
    "Machine-coding mock (75 min): pick one LLD problem you have not coded, spend 10 min on requirements and entities, 45 min writing compilable classes with one runnable demo, 20 min self-review against SOLID and the Mock Interview Playbook rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 8,
   "title": "LLD: Library Management & LLD: Vending Machine",
   "topics": [
    "lld-library-management",
    "lld-vending-machine"
   ],
   "minutes": 145,
   "tasks": [
    "Attempt \"LLD: Library Management\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Attempt \"LLD: Vending Machine\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"Object-Oriented Design Interview (Grokking OOD)\" (Educative); take away: Classic LLD problem set (parking lot, library, ATM) with UML; useful as extra practice after our walkthroughs. Link in the Library.",
    "Apply (10 min): without notes, explain \"LLD: Library Management\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 9,
   "title": "LLD: ATM & LLD: Snakes & Ladders / Tic-Tac-Toe",
   "topics": [
    "lld-atm",
    "lld-snake-ladder"
   ],
   "minutes": 145,
   "tasks": [
    "Attempt \"LLD: ATM\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Attempt \"LLD: Snakes & Ladders / Tic-Tac-Toe\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"prasadgujar/low-level-design-primer\" (Prasad Gujar); take away: LLD primer with problem list and design-pattern notes. Link in the Library.",
    "Apply (10 min): without notes, explain \"LLD: ATM\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 10,
   "title": "Caching Fundamentals + 2 more",
   "topics": [
    "caching-fundamentals",
    "cache-eviction",
    "lld-lru-cache"
   ],
   "minutes": 170,
   "tasks": [
    "Read \"Caching Fundamentals\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Read \"Cache Eviction: LRU, LFU, TTL\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"cache-eviction\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Attempt \"LLD: LRU Cache (thread-safe)\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"MDN: HTTP\" (Mozilla); take away: Plain-English reference for methods, status codes, caching headers and CORS. Link in the Library.",
    "Apply (10 min): without notes, explain \"Caching Fundamentals\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 11,
   "title": "LLD: In-Memory Key-Value Store with TTL",
   "topics": [
    "lld-kv-store"
   ],
   "minutes": 90,
   "tasks": [
    "Attempt \"LLD: In-Memory Key-Value Store with TTL\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"Oracle Java Tutorials: Concurrency\" (Oracle); take away: Official tutorial on threads, synchronisation, locks and executors. Link in the Library.",
    "Apply (10 min): without notes, explain \"LLD: In-Memory Key-Value Store with TTL\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 12,
   "title": "Rate Limiting Algorithms & LLD: Rate Limiter Library",
   "topics": [
    "rate-limiting-algorithms",
    "lld-rate-limiter"
   ],
   "minutes": 130,
   "tasks": [
    "Read \"Rate Limiting Algorithms\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"rate-limiter-algos\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Attempt \"LLD: Rate Limiter Library\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (15 min): read \"Scaling your API with rate limiters\" (Paul Tarjan (Stripe)); take away: Four limiter types (request, concurrent, fleet-usage, worker-utilisation load shedders); gold for rate limiter designs. Link in the Library.",
    "Apply (10 min): without notes, explain \"Rate Limiting Algorithms\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 13,
   "title": "LLD: Logging Framework & Message Queues",
   "topics": [
    "lld-logger",
    "message-queues"
   ],
   "minutes": 130,
   "tasks": [
    "Attempt \"LLD: Logging Framework\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Read \"Message Queues\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"RabbitMQ Tutorials\" (RabbitMQ); take away: Hello world to routing and RPC; the quickest way to feel queues, acks and DLQs. Link in the Library.",
    "Apply (10 min): without notes, explain \"LLD: Logging Framework\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 14,
   "title": "LLD review & machine-coding mock (day 14)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: LLD: Library Management; LLD: Vending Machine; LLD: ATM; LLD: Snakes & Ladders / Tic-Tac-Toe; Caching Fundamentals; Cache Eviction: LRU, LFU, TTL; LLD: LRU Cache; LLD: In-Memory Key-Value Store with TTL.",
    "Machine-coding mock (75 min): pick one LLD problem you have not coded, spend 10 min on requirements and entities, 45 min writing compilable classes with one runnable demo, 20 min self-review against SOLID and the Mock Interview Playbook rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  },
  {
   "day": 15,
   "title": "Publish-Subscribe & LLD: Notification Service",
   "topics": [
    "pub-sub",
    "lld-notification"
   ],
   "minutes": 135,
   "tasks": [
    "Read \"Publish-Subscribe\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Open the interactive \"pubsub-fanout\" visualization on that topic page and change one parameter at a time until you can predict the outcome.",
    "Attempt \"LLD: Notification Service\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Go deeper (20 min): read \"Kafka: a Distributed Messaging System for Log Processing\" (Kreps, Narkhede & Rao (LinkedIn)); take away: Original Kafka design: partitioned append-only logs and pull-based consumers; why it is fast. Link in the Library.",
    "Apply (10 min): without notes, explain \"Publish-Subscribe\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 16,
   "title": "LLD: Food Ordering",
   "topics": [
    "lld-food-ordering"
   ],
   "minutes": 75,
   "tasks": [
    "Attempt \"LLD: Food Ordering (Swiggy/Zomato)\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Apply (10 min): without notes, explain \"LLD: Food Ordering\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 17,
   "title": "LLD: Elevator System",
   "topics": [
    "lld-elevator"
   ],
   "minutes": 75,
   "tasks": [
    "Attempt \"LLD: Elevator System\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Apply (10 min): without notes, explain \"LLD: Elevator System\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 18,
   "title": "LLD: Chess",
   "topics": [
    "lld-chess"
   ],
   "minutes": 75,
   "tasks": [
    "Attempt \"LLD: Chess\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Apply (10 min): without notes, explain \"LLD: Chess\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 19,
   "title": "LLD: Movie Ticket Booking",
   "topics": [
    "lld-bookmyshow"
   ],
   "minutes": 75,
   "tasks": [
    "Attempt \"LLD: Movie Ticket Booking\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Apply (10 min): without notes, explain \"LLD: Movie Ticket Booking\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 20,
   "title": "LLD: Splitwise & Thinking and Communicating in Trade-offs",
   "topics": [
    "lld-splitwise",
    "tradeoff-thinking"
   ],
   "minutes": 130,
   "tasks": [
    "Attempt \"LLD: Splitwise (Expense Sharing)\" before reading (25 min): list requirements, entities and the patterns you would use; then read the walkthrough (30 min) and diff your class design.",
    "Read \"Thinking and Communicating in Trade-offs\" (40 min): write down the 3 key trade-offs and one failure mode.",
    "Go deeper (15 min): read \"Notes on Distributed Systems for Young Bloods\" (Jeff Hodges); take away: Short practical rules (coordination is expensive, metrics, back-pressure); good beginner mindset piece. Link in the Library.",
    "Apply (10 min): without notes, explain \"LLD: Splitwise\" aloud in 2 minutes as if to an interviewer, then name one situation where you would NOT use it.",
    "Review (10 min): take the quiz for each topic, then add every missed question to your flashcards."
   ]
  },
  {
   "day": 21,
   "title": "LLD review & machine-coding mock (day 21)",
   "topics": [],
   "minutes": 120,
   "tasks": [
    "Flashcards (30 min): clear every due card; any card you miss twice goes into a \"weak\" list.",
    "Recap (20 min): without notes, sketch the 1-line takeaway for each of: Publish-Subscribe; LLD: Notification Service; LLD: Food Ordering; LLD: Elevator System; LLD: Chess; LLD: Movie Ticket Booking; LLD: Splitwise; Thinking and Communicating in Trade-offs.",
    "Machine-coding mock (75 min): pick one LLD problem you have not coded, spend 10 min on requirements and entities, 45 min writing compilable classes with one runnable demo, 20 min self-review against SOLID and the Mock Interview Playbook rubric.",
    "Repair (10 min): re-take any quiz below 70 percent and log the one habit to fix next week."
   ]
  }
 ]
});
