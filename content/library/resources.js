// Curated resource library. URLs verified with curl (see _verification.txt). Plain browser JS.
SDH.addResources([
 {
  "id": "ddia",
  "title": "Designing Data-Intensive Applications (2nd ed.)",
  "url": "https://dataintensive.net/",
  "type": "book",
  "author": "Martin Kleppmann & Chris Riccomini",
  "why": "The single best book on storage, replication, transactions and streams; read chapters 3, 5, 6, 7, 9 alongside the matching topics and skim the rest.",
  "level": 2,
  "topics": [
   "sql-vs-nosql",
   "replication",
   "sharding-partitioning",
   "isolation-levels-mvcc",
   "consistency-models",
   "consensus-raft-paxos"
  ],
  "free": false,
  "tags": [
   "book",
   "foundational",
   "databases",
   "distributed"
  ],
  "must": true
 },
 {
  "id": "sdi-vol1",
  "title": "System Design Interview: An Insider's Guide (Vol. 1)",
  "url": "https://bytebytego.com/",
  "type": "book",
  "author": "Alex Xu",
  "why": "Gives the 4-step interview framework and 13 worked designs; use it as the checklist for how to structure your 45 minutes.",
  "level": 1,
  "topics": [
   "interview-framework",
   "back-of-envelope",
   "cs-url-shortener",
   "cs-rate-limiter",
   "cs-news-feed",
   "cs-chat-system"
  ],
  "free": false,
  "tags": [
   "book",
   "interview",
   "framework"
  ],
  "must": true
 },
 {
  "id": "sdi-vol2",
  "title": "System Design Interview Vol. 2 (Xu & Lam)",
  "url": "https://bytebytego.com/",
  "type": "book",
  "author": "Alex Xu & Sahn Lam",
  "why": "Harder follow-up designs (proximity, payments, wallet, exchange); read after you can do volume 1 problems unaided.",
  "level": 2,
  "topics": [
   "cs-proximity-service",
   "cs-metrics-monitoring",
   "cs-ad-click-aggregator",
   "cs-hotel-booking",
   "cs-payment-system",
   "cs-digital-wallet"
  ],
  "free": false,
  "tags": [
   "book",
   "case-studies"
  ]
 },
 {
  "id": "understanding-distributed-systems",
  "title": "Understanding Distributed Systems",
  "url": "https://understandingdistributed.systems/",
  "type": "book",
  "author": "Roberto Vitillo",
  "why": "The most approachable tour of communication, coordination, scalability and resiliency; ideal first distributed-systems book before DDIA.",
  "level": 1,
  "topics": [
   "distributed-fundamentals",
   "consensus-raft-paxos",
   "replication",
   "load-balancing",
   "retries-backoff-jitter",
   "observability"
  ],
  "free": false,
  "tags": [
   "book",
   "distributed",
   "beginner"
  ],
  "must": true
 },
 {
  "id": "database-internals",
  "title": "Database Internals",
  "url": "https://www.databass.dev/",
  "type": "book",
  "author": "Alex Petrov",
  "why": "Part I explains B-Trees and LSM storage engines in depth and Part II distributed consensus; read when you want to answer \"how does it actually work\".",
  "level": 3,
  "topics": [
   "b-tree-vs-lsm",
   "indexing",
   "transactions-acid",
   "consensus-raft-paxos",
   "replication"
  ],
  "free": false,
  "tags": [
   "book",
   "storage-engines",
   "advanced"
  ]
 },
 {
  "id": "sre-book",
  "title": "Site Reliability Engineering (Google SRE Book)",
  "url": "https://sre.google/sre-book/table-of-contents/",
  "type": "book",
  "author": "Betsy Beyer et al.",
  "why": "Free and canonical; take the SLO, monitoring, overload and cascading-failure chapters for any reliability discussion.",
  "level": 2,
  "topics": [
   "slo-sla-sli",
   "observability",
   "failure-modes-spof",
   "timeouts-load-shedding",
   "capacity-planning",
   "disaster-recovery"
  ],
  "free": true,
  "tags": [
   "book",
   "sre",
   "reliability",
   "free"
  ],
  "must": true
 },
 {
  "id": "sre-workbook",
  "title": "The Site Reliability Workbook",
  "url": "https://sre.google/workbook/table-of-contents/",
  "type": "book",
  "author": "Betsy Beyer et al.",
  "why": "Practical companion to the SRE book with worked SLO examples and alerting on SLOs; read after the SRE book chapters.",
  "level": 2,
  "topics": [
   "slo-sla-sli",
   "observability",
   "deployment-strategies",
   "capacity-planning"
  ],
  "free": true,
  "tags": [
   "book",
   "sre",
   "practice",
   "free"
  ]
 },
 {
  "id": "release-it",
  "title": "Release It! (2nd ed.)",
  "url": "https://pragprog.com/titles/mnee2/release-it-second-edition/",
  "type": "book",
  "author": "Michael T. Nygard",
  "why": "Origin of circuit breaker and bulkhead patterns with real outage stories; read to learn how production systems really fail.",
  "level": 2,
  "topics": [
   "circuit-breaker-bulkhead",
   "timeouts-load-shedding",
   "failure-modes-spof",
   "retries-backoff-jitter",
   "chaos-engineering"
  ],
  "free": false,
  "tags": [
   "book",
   "stability",
   "patterns"
  ],
  "must": true
 },
 {
  "id": "fundamentals-software-architecture",
  "title": "Fundamentals of Software Architecture",
  "url": "https://www.oreilly.com/library/view/fundamentals-of-software/9781492043447/",
  "type": "book",
  "author": "Mark Richards & Neal Ford",
  "why": "Compares architecture styles with a trade-off lens (-ilities); useful for the \"monolith vs microservices\" discussions.",
  "level": 2,
  "topics": [
   "monolith-vs-microservices",
   "tradeoff-thinking",
   "microservice-patterns",
   "event-driven-architecture",
   "tradeoff-cheat-sheet",
   "sde2-vs-sde1-vs-sde3"
  ],
  "free": false,
  "tags": [
   "book",
   "architecture",
   "styles"
  ]
 },
 {
  "id": "building-microservices",
  "title": "Building Microservices (2nd ed.)",
  "url": "https://samnewman.io/books/building_microservices_2nd_edition/",
  "type": "book",
  "author": "Sam Newman",
  "why": "Pragmatic guide covering decomposition, data ownership, testing and deployment; read when designing service boundaries.",
  "level": 2,
  "topics": [
   "monolith-vs-microservices",
   "microservice-patterns",
   "data-management-microservices",
   "service-discovery",
   "deployment-strategies"
  ],
  "free": false,
  "tags": [
   "book",
   "microservices"
  ]
 },
 {
  "id": "clean-architecture",
  "title": "Clean Architecture",
  "url": "https://www.oreilly.com/library/view/clean-architecture-a/9780134494272/",
  "type": "book",
  "author": "Robert C. Martin",
  "why": "Dependency rule and component principles that extend SOLID to system boundaries; read once you know SOLID.",
  "level": 2,
  "topics": [
   "solid",
   "oop-principles",
   "domain-driven-design"
  ],
  "free": false,
  "tags": [
   "book",
   "architecture",
   "solid"
  ]
 },
 {
  "id": "head-first-design-patterns",
  "title": "Head First Design Patterns (2nd ed.)",
  "url": "https://www.oreilly.com/library/view/head-first-design/9781492077992/",
  "type": "book",
  "author": "Eric Freeman & Elisabeth Robson",
  "why": "Visual, beginner-friendly Java introduction to the GoF patterns; the best first read for LLD.",
  "level": 1,
  "topics": [
   "patterns-creational",
   "patterns-structural",
   "patterns-behavioral",
   "oop-principles"
  ],
  "free": false,
  "tags": [
   "book",
   "patterns",
   "java",
   "beginner"
  ]
 },
 {
  "id": "refactoring-guru-patterns",
  "title": "Refactoring.Guru: Design Patterns",
  "url": "https://refactoring.guru/design-patterns",
  "type": "article",
  "author": "Alexander Shvets",
  "why": "Clear diagrams and Java examples for all 23 GoF patterns plus when not to use them; keep open while solving LLD problems.",
  "level": 1,
  "topics": [
   "patterns-creational",
   "patterns-structural",
   "patterns-behavioral",
   "oop-principles",
   "solid"
  ],
  "free": true,
  "tags": [
   "patterns",
   "lld",
   "reference"
  ],
  "must": true
 },
 {
  "id": "aosa",
  "title": "The Architecture of Open Source Applications",
  "url": "https://aosabook.org/en/",
  "type": "book",
  "author": "Amy Brown & Greg Wilson (eds.)",
  "why": "Free chapters by the authors of nginx, Redis-like systems, HDFS, Riak, ZeroMQ and more; pick one per week for real-world design depth.",
  "level": 3,
  "topics": [
   "monolith-vs-microservices",
   "distributed-fundamentals",
   "db-selection-guide"
  ],
  "free": true,
  "tags": [
   "book",
   "architecture",
   "case-studies",
   "free"
  ]
 },
 {
  "id": "distsys-fun-profit",
  "title": "Distributed Systems for Fun and Profit",
  "url": "http://book.mixu.net/distsys/",
  "type": "book",
  "author": "Mikito Takada",
  "why": "Short free book that builds intuition for time, replication and consistency; a great weekend read before the papers.",
  "level": 2,
  "topics": [
   "distributed-fundamentals",
   "cap-theorem",
   "consistency-models",
   "time-and-clocks",
   "replication-lag-patterns"
  ],
  "free": true,
  "tags": [
   "book",
   "distributed",
   "free"
  ]
 },
 {
  "id": "hpbn",
  "title": "High Performance Browser Networking",
  "url": "https://hpbn.co/",
  "type": "book",
  "author": "Ilya Grigorik",
  "why": "Free online; the clearest explanation of TCP, TLS, HTTP/2 and WebSockets performance in one place.",
  "level": 2,
  "topics": [
   "tcp-udp",
   "http-evolution",
   "https-tls",
   "realtime-comms",
   "dns",
   "cs-video-conferencing"
  ],
  "free": true,
  "tags": [
   "book",
   "networking",
   "free"
  ]
 },
 {
  "id": "use-the-index-luke",
  "title": "Use The Index, Luke",
  "url": "https://use-the-index-luke.com/",
  "type": "book",
  "author": "Markus Winand",
  "why": "Free guide to how B-tree indexes work and why queries are slow; the best practical read for the indexing topic.",
  "level": 1,
  "topics": [
   "indexing",
   "sql-vs-nosql",
   "relational-modeling"
  ],
  "free": true,
  "tags": [
   "book",
   "sql",
   "indexes",
   "free"
  ],
  "must": true
 },
 {
  "id": "ostep",
  "title": "Operating Systems: Three Easy Pieces",
  "url": "https://pages.cs.wisc.edu/~remzi/OSTEP/",
  "type": "book",
  "author": "Remzi & Andrea Arpaci-Dusseau",
  "why": "Free; the concurrency section (locks, condition variables, deadlock) is the foundation for LLD thread-safety questions.",
  "level": 2,
  "topics": [
   "concurrency-basics",
   "distributed-file-systems"
  ],
  "free": true,
  "tags": [
   "book",
   "concurrency",
   "os",
   "free"
  ]
 },
 {
  "id": "jcip",
  "title": "Java Concurrency in Practice",
  "url": "https://jcip.net/",
  "type": "book",
  "author": "Brian Goetz et al.",
  "why": "Canonical reference for thread-safety, visibility and locks in Java; read before implementing thread-safe LLD answers.",
  "level": 2,
  "topics": [
   "concurrency-basics",
   "lld-lru-cache",
   "lld-rate-limiter",
   "lld-kv-store"
  ],
  "free": false,
  "tags": [
   "book",
   "java",
   "concurrency"
  ]
 },
 {
  "id": "refactoring-book",
  "title": "Refactoring (2nd ed.)",
  "url": "https://refactoring.com/",
  "type": "book",
  "author": "Martin Fowler",
  "why": "Catalogue of refactorings that shows how to move from messy to SOLID code; helps you explain design improvements.",
  "level": 2,
  "topics": [
   "oop-principles",
   "solid"
  ],
  "free": false,
  "tags": [
   "book",
   "clean-code"
  ]
 },
 {
  "id": "poeaa",
  "title": "Patterns of Enterprise Application Architecture",
  "url": "https://martinfowler.com/books/eaa.html",
  "type": "book",
  "author": "Martin Fowler",
  "why": "Repository, Unit of Work and Data Mapper patterns that underpin most layered backends.",
  "level": 3,
  "topics": [
   "relational-modeling",
   "domain-driven-design",
   "patterns-structural"
  ],
  "free": false,
  "tags": [
   "book",
   "enterprise",
   "patterns"
  ]
 },
 {
  "id": "eip",
  "title": "Enterprise Integration Patterns",
  "url": "https://www.enterpriseintegrationpatterns.com/",
  "type": "book",
  "author": "Gregor Hohpe & Bobby Woolf",
  "why": "Vocabulary for messaging (dead letter channel, idempotent receiver, routers); the pattern catalogue is free online.",
  "level": 3,
  "topics": [
   "message-queues",
   "pub-sub",
   "event-driven-architecture",
   "dead-letter-backpressure"
  ],
  "free": true,
  "tags": [
   "book",
   "messaging",
   "patterns"
  ]
 },
 {
  "id": "kafka-definitive-guide",
  "title": "Kafka: The Definitive Guide (2nd ed.)",
  "url": "https://www.confluent.io/resources/kafka-the-definitive-guide-v2/",
  "type": "book",
  "author": "Shapira, Palino, Sivaram & Petty",
  "why": "Free ebook from Confluent; read the producer, consumer-group and reliability chapters for the Kafka topic.",
  "level": 2,
  "topics": [
   "kafka-deep-dive",
   "delivery-semantics",
   "message-queues",
   "stream-processing"
  ],
  "free": true,
  "tags": [
   "book",
   "kafka",
   "free"
  ]
 },
 {
  "id": "domain-driven-design-ref",
  "title": "Domain-Driven Design Reference (Eric Evans)",
  "url": "https://www.domainlanguage.com/ddd/reference/",
  "type": "article",
  "author": "Eric Evans",
  "why": "Evans' own free summary of the pattern language: bounded context, aggregate, ubiquitous language.",
  "level": 3,
  "topics": [
   "domain-driven-design",
   "microservice-patterns",
   "data-management-microservices"
  ],
  "free": true,
  "tags": [
   "ddd",
   "architecture",
   "reference"
  ]
 },
 {
  "id": "alex-xu-lld",
  "title": "Object-Oriented Design Interview (Grokking OOD)",
  "url": "https://www.educative.io/courses/grokking-the-object-oriented-design-interview",
  "type": "course",
  "author": "Educative",
  "why": "Classic LLD problem set (parking lot, library, ATM) with UML; useful as extra practice after our walkthroughs.",
  "level": 1,
  "topics": [
   "lld-interview-framework",
   "lld-parking-lot",
   "lld-library-management",
   "lld-atm",
   "lld-vending-machine",
   "uml-and-modeling"
  ],
  "free": false,
  "tags": [
   "course",
   "lld",
   "interview"
  ]
 },
 {
  "id": "dynamo-paper",
  "title": "Dynamo: Amazon's Highly Available Key-value Store",
  "url": "https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf",
  "type": "paper",
  "author": "DeCandia et al. (Amazon)",
  "why": "Source of consistent hashing with vnodes, sloppy quorums, hinted handoff and vector clocks; essential for the key-value store design.",
  "level": 3,
  "topics": [
   "quorums",
   "consistent-hashing",
   "merkle-anti-entropy",
   "gossip-protocol",
   "time-and-clocks",
   "cs-key-value-store"
  ],
  "free": true,
  "tags": [
   "paper",
   "dynamo",
   "kv-store"
  ],
  "must": true
 },
 {
  "id": "bigtable-paper",
  "title": "Bigtable: A Distributed Storage System for Structured Data",
  "url": "https://research.google/pubs/bigtable-a-distributed-storage-system-for-structured-data/",
  "type": "paper",
  "author": "Chang et al. (Google)",
  "why": "Introduces the wide-column model, SSTables and memtables; basis of HBase and Cassandra storage design.",
  "level": 3,
  "topics": [
   "nosql-types",
   "b-tree-vs-lsm",
   "sharding-partitioning",
   "distributed-file-systems"
  ],
  "free": true,
  "tags": [
   "paper",
   "wide-column",
   "lsm"
  ]
 },
 {
  "id": "gfs-paper",
  "title": "The Google File System",
  "url": "https://research.google/pubs/the-google-file-system/",
  "type": "paper",
  "author": "Ghemawat, Gobioff & Leung",
  "why": "Single master, chunk replication and relaxed consistency; the blueprint for HDFS and object stores.",
  "level": 3,
  "topics": [
   "distributed-file-systems",
   "replication",
   "object-storage",
   "cs-object-store"
  ],
  "free": true,
  "tags": [
   "paper",
   "gfs",
   "hdfs"
  ]
 },
 {
  "id": "mapreduce-paper",
  "title": "MapReduce: Simplified Data Processing on Large Clusters",
  "url": "https://research.google/pubs/mapreduce-simplified-data-processing-on-large-clusters/",
  "type": "paper",
  "author": "Dean & Ghemawat",
  "why": "The model behind Hadoop and Spark; read it to understand batch fault tolerance via re-execution.",
  "level": 2,
  "topics": [
   "batch-processing",
   "lambda-kappa",
   "distributed-file-systems"
  ],
  "free": true,
  "tags": [
   "paper",
   "batch",
   "mapreduce"
  ]
 },
 {
  "id": "spanner-paper",
  "title": "Spanner: Google's Globally-Distributed Database",
  "url": "https://research.google/pubs/spanner-googles-globally-distributed-database-2/",
  "type": "paper",
  "author": "Corbett et al. (Google)",
  "why": "TrueTime-based external consistency and 2PC over Paxos groups; the reference for global strongly-consistent databases.",
  "level": 3,
  "topics": [
   "consistency-models",
   "time-and-clocks",
   "distributed-transactions",
   "multi-region-architecture"
  ],
  "free": true,
  "tags": [
   "paper",
   "spanner",
   "truetime"
  ],
  "must": true
 },
 {
  "id": "raft-paper",
  "title": "In Search of an Understandable Consensus Algorithm (Raft)",
  "url": "https://raft.github.io/raft.pdf",
  "type": "paper",
  "author": "Ongaro & Ousterhout",
  "why": "Readable consensus paper; focus on leader election, log replication and safety figure 2.",
  "level": 3,
  "topics": [
   "consensus-raft-paxos",
   "leader-election",
   "replication"
  ],
  "free": true,
  "tags": [
   "paper",
   "raft",
   "consensus"
  ],
  "must": true
 },
 {
  "id": "raft-site",
  "title": "The Raft Consensus Algorithm (visualisation and resources)",
  "url": "https://raft.github.io/",
  "type": "tool",
  "author": "Diego Ongaro",
  "why": "Interactive RaftScope visualisation and a list of implementations; play with it before reading the paper.",
  "level": 2,
  "topics": [
   "consensus-raft-paxos",
   "leader-election"
  ],
  "free": true,
  "tags": [
   "raft",
   "visualization"
  ]
 },
 {
  "id": "paxos-simple",
  "title": "Paxos Made Simple",
  "url": "https://lamport.azurewebsites.net/pubs/paxos-simple.pdf",
  "type": "paper",
  "author": "Leslie Lamport",
  "why": "Short Paxos explanation by its author; read after Raft to see the relationship.",
  "level": 3,
  "topics": [
   "consensus-raft-paxos",
   "distributed-fundamentals"
  ],
  "free": true,
  "tags": [
   "paper",
   "paxos",
   "consensus"
  ]
 },
 {
  "id": "kafka-paper",
  "title": "Kafka: a Distributed Messaging System for Log Processing",
  "url": "https://www.microsoft.com/en-us/research/wp-content/uploads/2017/09/Kafka.pdf",
  "type": "paper",
  "author": "Kreps, Narkhede & Rao (LinkedIn)",
  "why": "Original Kafka design: partitioned append-only logs and pull-based consumers; why it is fast.",
  "level": 2,
  "topics": [
   "kafka-deep-dive",
   "message-queues",
   "pub-sub"
  ],
  "free": true,
  "tags": [
   "paper",
   "kafka",
   "log"
  ]
 },
 {
  "id": "chubby-paper",
  "title": "The Chubby Lock Service for Loosely-Coupled Distributed Systems",
  "url": "https://research.google/pubs/the-chubby-lock-service-for-loosely-coupled-distributed-systems/",
  "type": "paper",
  "author": "Mike Burrows",
  "why": "Foundation of ZooKeeper/etcd-style coordination; see why locks and leader election are offered as a service.",
  "level": 3,
  "topics": [
   "distributed-locks",
   "leader-election",
   "service-discovery",
   "consensus-raft-paxos"
  ],
  "free": true,
  "tags": [
   "paper",
   "locks",
   "coordination"
  ]
 },
 {
  "id": "cassandra-paper",
  "title": "Cassandra: A Decentralized Structured Storage System",
  "url": "https://www.cs.cornell.edu/projects/ladis2009/papers/lakshman-ladis2009.pdf",
  "type": "paper",
  "author": "Lakshman & Malik (Facebook)",
  "why": "Marries Dynamo's distribution with Bigtable's data model; read for the write path and membership design.",
  "level": 3,
  "topics": [
   "nosql-types",
   "gossip-protocol",
   "quorums",
   "consistent-hashing",
   "b-tree-vs-lsm"
  ],
  "free": true,
  "tags": [
   "paper",
   "cassandra",
   "wide-column"
  ]
 },
 {
  "id": "tao-paper",
  "title": "TAO: Facebook's Distributed Data Store for the Social Graph",
  "url": "https://www.usenix.org/conference/atc13/technical-sessions/presentation/bronson",
  "type": "paper",
  "author": "Bronson et al. (Meta)",
  "why": "Read-optimised graph store with cache tiers over MySQL; shows cache-as-a-product at scale.",
  "level": 3,
  "topics": [
   "cache-strategies",
   "distributed-cache",
   "nosql-types",
   "cs-news-feed",
   "cs-instagram"
  ],
  "free": true,
  "tags": [
   "paper",
   "meta",
   "graph",
   "cache"
  ]
 },
 {
  "id": "memcache-paper",
  "title": "Scaling Memcache at Facebook",
  "url": "https://www.usenix.org/conference/nsdi13/technical-sessions/presentation/nishtala",
  "type": "paper",
  "author": "Nishtala et al. (Meta)",
  "why": "Leases, thundering-herd control and cross-region invalidation; the definitive caching-at-scale paper.",
  "level": 3,
  "topics": [
   "distributed-cache",
   "cache-pitfalls",
   "cache-strategies",
   "replication-lag-patterns",
   "multi-region-architecture",
   "cs-distributed-cache"
  ],
  "free": true,
  "tags": [
   "paper",
   "memcache",
   "cache"
  ],
  "must": true
 },
 {
  "id": "borg-paper",
  "title": "Large-scale cluster management at Google with Borg",
  "url": "https://research.google/pubs/large-scale-cluster-management-at-google-with-borg/",
  "type": "paper",
  "author": "Verma et al. (Google)",
  "why": "Ancestor of Kubernetes; learn scheduling, bin-packing and failure handling for cluster managers.",
  "level": 3,
  "topics": [
   "auto-scaling",
   "cloud-primitives",
   "task-scheduling-workflows",
   "service-discovery"
  ],
  "free": true,
  "tags": [
   "paper",
   "borg",
   "kubernetes"
  ]
 },
 {
  "id": "aurora-paper",
  "title": "Amazon Aurora: Design Considerations for High Throughput Cloud-Native Relational Databases",
  "url": "https://www.amazon.science/publications/amazon-aurora-design-considerations-for-high-throughput-cloud-native-relational-databases",
  "type": "paper",
  "author": "Verbitski et al. (AWS)",
  "why": "\"The log is the database\": quorum-replicated storage layer; helps explain modern cloud database architecture.",
  "level": 3,
  "topics": [
   "replication",
   "transactions-acid",
   "quorums",
   "b-tree-vs-lsm"
  ],
  "free": true,
  "tags": [
   "paper",
   "aurora",
   "cloud-db"
  ]
 },
 {
  "id": "zanzibar-paper",
  "title": "Zanzibar: Google's Consistent, Global Authorization System",
  "url": "https://research.google/pubs/zanzibar-googles-consistent-global-authorization-system/",
  "type": "paper",
  "author": "Pang et al. (Google)",
  "why": "Relationship-based access control at scale and the \"new enemy\" problem; useful for permissions design.",
  "level": 3,
  "topics": [
   "authn-authz",
   "consistency-models",
   "multi-region-architecture"
  ],
  "free": true,
  "tags": [
   "paper",
   "authorization"
  ]
 },
 {
  "id": "haystack-paper",
  "title": "Finding a Needle in Haystack: Facebook's Photo Storage",
  "url": "https://www.usenix.org/legacy/event/osdi10/tech/full_papers/Beaver.pdf",
  "type": "paper",
  "author": "Beaver et al. (Meta)",
  "why": "Why small-file metadata overhead kills filesystems and how packed volumes fix it; classic photo storage design.",
  "level": 3,
  "topics": [
   "object-storage",
   "cdn",
   "cs-instagram",
   "cs-object-store"
  ],
  "free": true,
  "tags": [
   "paper",
   "photo-storage"
  ]
 },
 {
  "id": "f4-paper",
  "title": "f4: Facebook's Warm BLOB Storage System",
  "url": "https://www.usenix.org/conference/osdi14/technical-sessions/presentation/muralidhar",
  "type": "paper",
  "author": "Muralidhar et al. (Meta)",
  "why": "Hot vs warm storage tiering with erasure coding; cost-driven storage design.",
  "level": 3,
  "topics": [
   "object-storage",
   "cs-object-store",
   "cs-instagram"
  ],
  "free": true,
  "tags": [
   "paper",
   "blob",
   "erasure-coding"
  ]
 },
 {
  "id": "dapper-paper",
  "title": "Dapper, a Large-Scale Distributed Systems Tracing Infrastructure",
  "url": "https://research.google/pubs/dapper-a-large-scale-distributed-systems-tracing-infrastructure/",
  "type": "paper",
  "author": "Sigelman et al. (Google)",
  "why": "The origin of distributed tracing (spans, sampling); basis for Zipkin and OpenTelemetry.",
  "level": 2,
  "topics": [
   "observability",
   "cs-metrics-monitoring"
  ],
  "free": true,
  "tags": [
   "paper",
   "tracing"
  ]
 },
 {
  "id": "crdt-study",
  "title": "A Comprehensive Study of Convergent and Commutative Replicated Data Types",
  "url": "https://inria.hal.science/inria-00555588",
  "type": "paper",
  "author": "Shapiro et al.",
  "why": "The CRDT survey: counters, sets, registers and sequences with proofs; read for the vocabulary only if needed.",
  "level": 3,
  "topics": [
   "crdts",
   "consistency-models",
   "cs-google-docs"
  ],
  "free": true,
  "tags": [
   "paper",
   "crdt"
  ]
 },
 {
  "id": "lamport-clocks",
  "title": "Time, Clocks, and the Ordering of Events in a Distributed System",
  "url": "https://lamport.azurewebsites.net/pubs/time-clocks.pdf",
  "type": "paper",
  "author": "Leslie Lamport",
  "why": "Defines happened-before and logical clocks; short and foundational.",
  "level": 3,
  "topics": [
   "time-and-clocks",
   "distributed-fundamentals"
  ],
  "free": true,
  "tags": [
   "paper",
   "clocks",
   "ordering"
  ]
 },
 {
  "id": "flp-paper",
  "title": "Impossibility of Distributed Consensus with One Faulty Process (FLP)",
  "url": "https://groups.csail.mit.edu/tds/papers/Lynch/jacm85.pdf",
  "type": "paper",
  "author": "Fischer, Lynch & Paterson",
  "why": "Optional theory: why consensus cannot be guaranteed in asynchronous systems and why timeouts matter.",
  "level": 3,
  "topics": [
   "consensus-raft-paxos",
   "failure-detection"
  ],
  "free": true,
  "tags": [
   "paper",
   "theory",
   "optional"
  ]
 },
 {
  "id": "tail-at-scale",
  "title": "The Tail at Scale",
  "url": "https://research.google/pubs/the-tail-at-scale/",
  "type": "paper",
  "author": "Dean & Barroso",
  "why": "Why p99 dominates in fan-out systems and tools like hedged requests; great for latency percentiles.",
  "level": 2,
  "topics": [
   "core-concepts",
   "load-balancing",
   "timeouts-load-shedding",
   "observability"
  ],
  "free": true,
  "tags": [
   "paper",
   "latency",
   "p99"
  ],
  "must": true
 },
 {
  "id": "life-beyond-dtx",
  "title": "Life beyond Distributed Transactions: an Apostate's Opinion",
  "url": "https://www.ics.uci.edu/~cs223/papers/cidr07p15.pdf",
  "type": "paper",
  "author": "Pat Helland",
  "why": "Argues for entity-scoped transactions and idempotent messaging, the intellectual root of sagas.",
  "level": 3,
  "topics": [
   "distributed-transactions",
   "saga-pattern",
   "idempotency-exactly-once",
   "data-management-microservices"
  ],
  "free": true,
  "tags": [
   "paper",
   "transactions",
   "entity"
  ]
 },
 {
  "id": "percolator-paper",
  "title": "Large-scale Incremental Processing Using Distributed Transactions and Notifications (Percolator)",
  "url": "https://research.google/pubs/large-scale-incremental-processing-using-distributed-transactions-and-notifications/",
  "type": "paper",
  "author": "Peng & Dabek (Google)",
  "why": "Snapshot-isolation transactions on top of Bigtable; the model behind TiDB-style systems.",
  "level": 3,
  "topics": [
   "distributed-transactions",
   "isolation-levels-mvcc"
  ],
  "free": true,
  "tags": [
   "paper",
   "transactions",
   "snapshot-isolation"
  ]
 },
 {
  "id": "ansi-sql-critique",
  "title": "A Critique of ANSI SQL Isolation Levels",
  "url": "https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/tr-95-51.pdf",
  "type": "paper",
  "author": "Berenson et al.",
  "why": "Where snapshot isolation and write skew were formally named; optional deep dive on anomalies.",
  "level": 3,
  "topics": [
   "isolation-levels-mvcc",
   "transactions-acid"
  ],
  "free": true,
  "tags": [
   "paper",
   "isolation",
   "snapshot-isolation"
  ]
 },
 {
  "id": "hyperloglog-practice",
  "title": "HyperLogLog in Practice",
  "url": "https://research.google/pubs/hyperloglog-in-practice-algorithmic-engineering-of-a-state-of-the-art-cardinality-estimation-algorithm/",
  "type": "paper",
  "author": "Heule, Nunkesser & Hall (Google)",
  "why": "Engineering of HLL++ for cardinality estimation; read for how counting uniques cheaply works.",
  "level": 3,
  "topics": [
   "probabilistic-structures",
   "cs-ad-click-aggregator"
  ],
  "free": true,
  "tags": [
   "paper",
   "hll",
   "sketches"
  ]
 },
 {
  "id": "spanner-truetime-cap",
  "title": "Spanner, TrueTime and the CAP Theorem",
  "url": "https://research.google/pubs/spanner-truetime-and-the-cap-theorem/",
  "type": "paper",
  "author": "Eric Brewer",
  "why": "Brewer explains why Spanner is \"effectively CA\" while still being CP; sharpens your CAP answers.",
  "level": 3,
  "topics": [
   "cap-theorem",
   "pacelc",
   "consistency-models"
  ],
  "free": true,
  "tags": [
   "paper",
   "cap",
   "spanner"
  ]
 },
 {
  "id": "cap-twelve-years",
  "title": "CAP Twelve Years Later: How the \"Rules\" Have Changed",
  "url": "https://www.infoq.com/articles/cap-twelve-years-later-how-the-rules-have-changed/",
  "type": "paper",
  "author": "Eric Brewer",
  "why": "Brewer himself clarifies that CAP is about behaviour during partitions, not a pick-two slogan.",
  "level": 2,
  "topics": [
   "cap-theorem",
   "pacelc",
   "consistency-models"
  ],
  "free": true,
  "tags": [
   "article",
   "cap"
  ]
 },
 {
  "id": "eventually-consistent",
  "title": "Eventually Consistent",
  "url": "https://www.allthingsdistributed.com/2008/12/eventually_consistent.html",
  "type": "article",
  "author": "Werner Vogels",
  "why": "Amazon CTO's vocabulary for read-your-writes, monotonic reads and eventual consistency.",
  "level": 1,
  "topics": [
   "consistency-models",
   "replication-lag-patterns",
   "cap-theorem"
  ],
  "free": true,
  "tags": [
   "article",
   "consistency"
  ]
 },
 {
  "id": "notes-young-bloods",
  "title": "Notes on Distributed Systems for Young Bloods",
  "url": "https://www.somethingsimilar.com/2013/01/14/notes-on-distributed-systems-for-young-bloods/",
  "type": "article",
  "author": "Jeff Hodges",
  "why": "Short practical rules (coordination is expensive, metrics, back-pressure); good beginner mindset piece.",
  "level": 1,
  "topics": [
   "distributed-fundamentals",
   "failure-modes-spof",
   "tradeoff-thinking",
   "sde2-vs-sde1-vs-sde3"
  ],
  "free": true,
  "tags": [
   "article",
   "distributed",
   "practical"
  ]
 },
 {
  "id": "kleppmann-cp-ap",
  "title": "Please stop calling databases CP or AP",
  "url": "https://martin.kleppmann.com/2015/05/11/please-stop-calling-databases-cp-or-ap.html",
  "type": "article",
  "author": "Martin Kleppmann",
  "why": "Why CAP labels are misleading and what to say instead in interviews.",
  "level": 2,
  "topics": [
   "cap-theorem",
   "consistency-models",
   "pacelc"
  ],
  "free": true,
  "tags": [
   "article",
   "cap"
  ],
  "must": true
 },
 {
  "id": "kleppmann-locking",
  "title": "How to do distributed locking",
  "url": "https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html",
  "type": "article",
  "author": "Martin Kleppmann",
  "why": "The definitive explanation of fencing tokens and why leases alone are unsafe.",
  "level": 3,
  "topics": [
   "distributed-locks",
   "leader-election",
   "time-and-clocks"
  ],
  "free": true,
  "tags": [
   "article",
   "locks",
   "fencing"
  ],
  "must": true
 },
 {
  "id": "redlock-antirez",
  "title": "Is Redlock safe? (reply to Kleppmann)",
  "url": "http://antirez.com/news/101",
  "type": "article",
  "author": "Salvatore Sanfilippo",
  "why": "The other side of the Redlock debate; read after the Kleppmann post to argue both sides.",
  "level": 3,
  "topics": [
   "distributed-locks"
  ],
  "free": true,
  "tags": [
   "article",
   "redis",
   "locks"
  ]
 },
 {
  "id": "redis-distributed-locks",
  "title": "Distributed Locks with Redis",
  "url": "https://redis.io/docs/latest/develop/use/patterns/distributed-locks/",
  "type": "docs",
  "author": "Redis",
  "why": "Official description of SET NX PX and the Redlock algorithm with caveats.",
  "level": 2,
  "topics": [
   "distributed-locks",
   "distributed-cache"
  ],
  "free": true,
  "tags": [
   "docs",
   "redis",
   "locks"
  ]
 },
 {
  "id": "fowler-microservices",
  "title": "Microservices (Lewis & Fowler)",
  "url": "https://martinfowler.com/articles/microservices.html",
  "type": "article",
  "author": "James Lewis & Martin Fowler",
  "why": "The essay that defined the term; read the characteristics and the trade-offs section.",
  "level": 2,
  "topics": [
   "monolith-vs-microservices",
   "microservice-patterns",
   "data-management-microservices"
  ],
  "free": true,
  "tags": [
   "article",
   "microservices"
  ]
 },
 {
  "id": "fowler-monolith-first",
  "title": "MonolithFirst",
  "url": "https://martinfowler.com/bliki/MonolithFirst.html",
  "type": "article",
  "author": "Martin Fowler",
  "why": "Short argument for starting with a monolith; gives you a balanced interview stance.",
  "level": 1,
  "topics": [
   "monolith-vs-microservices",
   "tradeoff-thinking"
  ],
  "free": true,
  "tags": [
   "article",
   "microservices"
  ]
 },
 {
  "id": "fowler-cqrs",
  "title": "CQRS",
  "url": "https://martinfowler.com/bliki/CQRS.html",
  "type": "article",
  "author": "Martin Fowler",
  "why": "Concise definition and warnings about when CQRS is overkill.",
  "level": 3,
  "topics": [
   "cqrs",
   "event-sourcing"
  ],
  "free": true,
  "tags": [
   "article",
   "cqrs"
  ]
 },
 {
  "id": "fowler-event-sourcing",
  "title": "Event Sourcing",
  "url": "https://martinfowler.com/eaaDev/EventSourcing.html",
  "type": "article",
  "author": "Martin Fowler",
  "why": "Classic definition: store state changes as an event log and rebuild by replay.",
  "level": 3,
  "topics": [
   "event-sourcing",
   "cqrs"
  ],
  "free": true,
  "tags": [
   "article",
   "events"
  ]
 },
 {
  "id": "fowler-event-driven",
  "title": "What do you mean by \"Event-Driven\"?",
  "url": "https://martinfowler.com/articles/201701-event-driven.html",
  "type": "article",
  "author": "Martin Fowler",
  "why": "Separates event notification, event-carried state transfer, event sourcing and CQRS.",
  "level": 2,
  "topics": [
   "event-driven-architecture",
   "pub-sub",
   "event-sourcing",
   "cqrs"
  ],
  "free": true,
  "tags": [
   "article",
   "events"
  ]
 },
 {
  "id": "fowler-circuit-breaker",
  "title": "CircuitBreaker",
  "url": "https://martinfowler.com/bliki/CircuitBreaker.html",
  "type": "article",
  "author": "Martin Fowler",
  "why": "Short state-machine explanation of closed, open and half-open.",
  "level": 2,
  "topics": [
   "circuit-breaker-bulkhead",
   "timeouts-load-shedding"
  ],
  "free": true,
  "tags": [
   "article",
   "resilience"
  ]
 },
 {
  "id": "fowler-bluegreen",
  "title": "BlueGreenDeployment",
  "url": "https://martinfowler.com/bliki/BlueGreenDeployment.html",
  "type": "article",
  "author": "Martin Fowler",
  "why": "Two-line idea, with database caveats; pair with the canary note.",
  "level": 1,
  "topics": [
   "deployment-strategies",
   "disaster-recovery"
  ],
  "free": true,
  "tags": [
   "article",
   "deployment"
  ]
 },
 {
  "id": "fowler-canary",
  "title": "CanaryRelease",
  "url": "https://martinfowler.com/bliki/CanaryRelease.html",
  "type": "article",
  "author": "Danilo Sato",
  "why": "Gradual rollout to a subset of users and how to watch it.",
  "level": 1,
  "topics": [
   "deployment-strategies"
  ],
  "free": true,
  "tags": [
   "article",
   "deployment"
  ]
 },
 {
  "id": "fowler-strangler",
  "title": "StranglerFigApplication",
  "url": "https://martinfowler.com/bliki/StranglerFigApplication.html",
  "type": "article",
  "author": "Martin Fowler",
  "why": "Incremental migration pattern for monolith decomposition.",
  "level": 2,
  "topics": [
   "microservice-patterns",
   "monolith-vs-microservices"
  ],
  "free": true,
  "tags": [
   "article",
   "migration"
  ]
 },
 {
  "id": "fowler-patterns-distributed",
  "title": "Patterns of Distributed Systems",
  "url": "https://martinfowler.com/articles/patterns-of-distributed-systems/",
  "type": "article",
  "author": "Unmesh Joshi",
  "why": "Catalogue of patterns (write-ahead log, high-water mark, lease, hybrid clock) used inside Kafka, Cassandra and etcd.",
  "level": 3,
  "topics": [
   "consensus-raft-paxos",
   "leader-election",
   "replication",
   "gossip-protocol",
   "failure-detection",
   "time-and-clocks"
  ],
  "free": true,
  "tags": [
   "article",
   "distributed",
   "patterns"
  ],
  "must": true
 },
 {
  "id": "microservices-io",
  "title": "Microservices.io Pattern Language",
  "url": "https://microservices.io/patterns/index.html",
  "type": "article",
  "author": "Chris Richardson",
  "why": "Reference for API gateway, saga, CQRS, outbox and others with forces and consequences.",
  "level": 2,
  "topics": [
   "microservice-patterns",
   "data-management-microservices",
   "saga-pattern",
   "outbox-pattern",
   "api-gateway"
  ],
  "free": true,
  "tags": [
   "article",
   "microservices",
   "patterns"
  ],
  "must": true
 },
 {
  "id": "saga-pattern-io",
  "title": "Pattern: Saga",
  "url": "https://microservices.io/patterns/data/saga.html",
  "type": "article",
  "author": "Chris Richardson",
  "why": "Choreography vs orchestration with compensation examples.",
  "level": 3,
  "topics": [
   "saga-pattern",
   "distributed-transactions",
   "data-management-microservices"
  ],
  "free": true,
  "tags": [
   "article",
   "saga"
  ]
 },
 {
  "id": "outbox-io",
  "title": "Pattern: Transactional outbox",
  "url": "https://microservices.io/patterns/data/transactional-outbox.html",
  "type": "article",
  "author": "Chris Richardson",
  "why": "Why dual writes fail and how to publish events atomically via an outbox table.",
  "level": 3,
  "topics": [
   "outbox-pattern",
   "change-data-capture",
   "delivery-semantics"
  ],
  "free": true,
  "tags": [
   "article",
   "outbox"
  ]
 },
 {
  "id": "bff-newman",
  "title": "Pattern: Backends For Frontends",
  "url": "https://samnewman.io/patterns/architectural/bff/",
  "type": "article",
  "author": "Sam Newman",
  "why": "Origin of the BFF pattern with trade-offs vs a shared gateway.",
  "level": 2,
  "topics": [
   "microservice-patterns",
   "api-gateway"
  ],
  "free": true,
  "tags": [
   "article",
   "bff"
  ]
 },
 {
  "id": "hohpe-starbucks",
  "title": "Starbucks Does Not Use Two-Phase Commit",
  "url": "https://www.enterpriseintegrationpatterns.com/ramblings/18_starbucks.html",
  "type": "article",
  "author": "Gregor Hohpe",
  "why": "Intuitive coffee-shop analogy for asynchronous, compensating workflows.",
  "level": 2,
  "topics": [
   "distributed-transactions",
   "saga-pattern",
   "idempotency-exactly-once"
  ],
  "free": true,
  "tags": [
   "article",
   "transactions"
  ]
 },
 {
  "id": "twelve-factor",
  "title": "The Twelve-Factor App",
  "url": "https://12factor.net/",
  "type": "article",
  "author": "Adam Wiggins",
  "why": "Concise rules for stateless, config-driven, scalable services.",
  "level": 1,
  "topics": [
   "stateless-vs-stateful",
   "deployment-strategies",
   "cloud-primitives",
   "vertical-vs-horizontal"
  ],
  "free": true,
  "tags": [
   "article",
   "cloud-native"
  ]
 },
 {
  "id": "principles-of-chaos",
  "title": "Principles of Chaos Engineering",
  "url": "https://principlesofchaos.org/",
  "type": "article",
  "author": "Netflix et al.",
  "why": "Short manifesto on steady-state hypotheses and experiments in production.",
  "level": 2,
  "topics": [
   "chaos-engineering",
   "failure-modes-spof"
  ],
  "free": true,
  "tags": [
   "article",
   "chaos"
  ]
 },
 {
  "id": "jepsen-consistency",
  "title": "Jepsen: Consistency Models Map",
  "url": "https://jepsen.io/consistency",
  "type": "docs",
  "author": "Kyle Kingsbury",
  "why": "The clickable hierarchy of consistency models with formal definitions; keep as the reference map.",
  "level": 3,
  "topics": [
   "consistency-models",
   "isolation-levels-mvcc",
   "cap-theorem"
  ],
  "free": true,
  "tags": [
   "docs",
   "jepsen",
   "consistency"
  ],
  "must": true
 },
 {
  "id": "jepsen-analyses",
  "title": "Jepsen Analyses",
  "url": "https://jepsen.io/analyses",
  "type": "docs",
  "author": "Kyle Kingsbury",
  "why": "Reports on real databases breaking their promises; read two to learn what vendors claim vs deliver.",
  "level": 3,
  "topics": [
   "consistency-models",
   "isolation-levels-mvcc",
   "replication",
   "db-selection-guide"
  ],
  "free": true,
  "tags": [
   "docs",
   "jepsen",
   "testing"
  ]
 },
 {
  "id": "hermitage",
  "title": "Hermitage: Testing Transaction Isolation Levels",
  "url": "https://github.com/ept/hermitage",
  "type": "repo",
  "author": "Martin Kleppmann",
  "why": "Table of which anomalies each database permits at each isolation level.",
  "level": 3,
  "topics": [
   "isolation-levels-mvcc",
   "transactions-acid"
  ],
  "free": true,
  "tags": [
   "repo",
   "isolation"
  ]
 },
 {
  "id": "tail-numbers-colin",
  "title": "Interactive Latency Numbers (Colin Scott)",
  "url": "https://colin-scott.github.io/personal_website/research/interactive_latency.html",
  "type": "tool",
  "author": "Colin Scott",
  "why": "Slider through years to see how latency numbers evolved; memorise the orders of magnitude.",
  "level": 1,
  "topics": [
   "numbers-every-engineer-knows",
   "back-of-envelope",
   "core-concepts"
  ],
  "free": true,
  "tags": [
   "tool",
   "latency",
   "numbers"
  ]
 },
 {
  "id": "latency-numbers-gist",
  "title": "Latency Numbers Every Programmer Should Know",
  "url": "https://gist.github.com/jboner/2841832",
  "type": "article",
  "author": "Jeff Dean / Peter Norvig / Jonas Bonér",
  "why": "The original list; use it for estimation (memory vs SSD vs network round trip).",
  "level": 1,
  "topics": [
   "numbers-every-engineer-knows",
   "back-of-envelope"
  ],
  "free": true,
  "tags": [
   "article",
   "numbers",
   "cheatsheet"
  ],
  "must": true
 },
 {
  "id": "highscalability-numbers",
  "title": "Numbers Everyone Should Know",
  "url": "https://highscalability.com/numbers-everyone-should-know/",
  "type": "article",
  "author": "High Scalability",
  "why": "Jeff Dean's table with the context on how to apply it to estimates.",
  "level": 1,
  "topics": [
   "numbers-every-engineer-knows",
   "back-of-envelope"
  ],
  "free": true,
  "tags": [
   "article",
   "numbers"
  ]
 },
 {
  "id": "highscalability",
  "title": "High Scalability",
  "url": "https://highscalability.com/",
  "type": "article",
  "author": "Todd Hoff",
  "why": "Archive of \"how X scaled to N users\" posts; search by company when preparing a case study.",
  "level": 2,
  "topics": [
   "cs-twitter",
   "cs-youtube-netflix",
   "cs-uber",
   "cs-instagram",
   "tradeoff-thinking",
   "pattern-to-problem-map"
  ],
  "free": true,
  "tags": [
   "blog",
   "case-studies"
  ]
 },
 {
  "id": "morning-paper",
  "title": "The Morning Paper (archive)",
  "url": "https://blog.acolyer.org/",
  "type": "article",
  "author": "Adrian Colyer",
  "why": "Readable summaries of hundreds of systems papers; use when a paper is too dense.",
  "level": 3,
  "topics": [
   "distributed-fundamentals",
   "consistency-models"
  ],
  "free": true,
  "tags": [
   "blog",
   "papers"
  ]
 },
 {
  "id": "papers-we-love",
  "title": "Papers We Love",
  "url": "https://github.com/papers-we-love/papers-we-love",
  "type": "repo",
  "author": "Papers We Love community",
  "why": "Curated paper collection by topic; browse distributed systems and databases folders.",
  "level": 3,
  "topics": [
   "distributed-fundamentals",
   "consensus-raft-paxos"
  ],
  "free": true,
  "tags": [
   "repo",
   "papers"
  ]
 },
 {
  "id": "stripe-idempotency",
  "title": "Designing robust and predictable APIs with idempotency",
  "url": "https://stripe.com/blog/idempotency",
  "type": "article",
  "author": "Brandur Leach (Stripe)",
  "why": "Idempotency keys explained with retry semantics; use it in every payment or order-creation design.",
  "level": 2,
  "topics": [
   "idempotency-exactly-once",
   "api-design-best-practices",
   "retries-backoff-jitter",
   "cs-payment-system",
   "webhooks"
  ],
  "free": true,
  "tags": [
   "blog",
   "stripe",
   "idempotency"
  ],
  "must": true
 },
 {
  "id": "stripe-rate-limiters",
  "title": "Scaling your API with rate limiters",
  "url": "https://stripe.com/blog/rate-limiters",
  "type": "article",
  "author": "Paul Tarjan (Stripe)",
  "why": "Four limiter types (request, concurrent, fleet-usage, worker-utilisation load shedders); gold for rate limiter designs.",
  "level": 2,
  "topics": [
   "rate-limiting-algorithms",
   "cs-rate-limiter",
   "timeouts-load-shedding",
   "lld-rate-limiter"
  ],
  "free": true,
  "tags": [
   "blog",
   "stripe",
   "rate-limiting"
  ],
  "must": true
 },
 {
  "id": "stripe-api-versioning",
  "title": "APIs as infrastructure: future-proofing Stripe with versioning",
  "url": "https://stripe.com/blog/api-versioning",
  "type": "article",
  "author": "Brandur Leach (Stripe)",
  "why": "Date-based versioning with request transformation modules; practical API evolution.",
  "level": 2,
  "topics": [
   "api-design-best-practices",
   "rest-api-design"
  ],
  "free": true,
  "tags": [
   "blog",
   "stripe",
   "api-versioning"
  ]
 },
 {
  "id": "discord-trillions",
  "title": "How Discord Stores Trillions of Messages",
  "url": "https://discord.com/blog/how-discord-stores-trillions-of-messages",
  "type": "article",
  "author": "Discord Engineering",
  "why": "Migration from Cassandra to ScyllaDB, hot partitions and data services; shows real hot-shard pain.",
  "level": 3,
  "topics": [
   "nosql-types",
   "b-tree-vs-lsm",
   "resharding-hotspots",
   "sharding-partitioning",
   "cs-chat-system"
  ],
  "free": true,
  "tags": [
   "blog",
   "discord",
   "cassandra",
   "scylladb"
  ],
  "must": true
 },
 {
  "id": "discord-billions",
  "title": "How Discord Stores Billions of Messages",
  "url": "https://discord.com/blog/how-discord-stores-billions-of-messages",
  "type": "article",
  "author": "Discord Engineering",
  "why": "Why they moved MongoDB to Cassandra and how partition keys were chosen; chat storage model.",
  "level": 2,
  "topics": [
   "nosql-types",
   "sharding-partitioning",
   "db-selection-guide",
   "cs-chat-system"
  ],
  "free": true,
  "tags": [
   "blog",
   "discord",
   "cassandra"
  ]
 },
 {
  "id": "discord-elixir",
  "title": "How Discord Scaled Elixir to 5,000,000 Concurrent Users",
  "url": "https://discord.com/blog/how-discord-scaled-elixir-to-5-000-000-concurrent-users",
  "type": "article",
  "author": "Discord Engineering",
  "why": "Fan-out of presence and guild events with Erlang processes; realtime gateway design.",
  "level": 3,
  "topics": [
   "realtime-comms",
   "cs-chat-system",
   "pub-sub"
  ],
  "free": true,
  "tags": [
   "blog",
   "discord",
   "realtime"
  ]
 },
 {
  "id": "cloudflare-blog",
  "title": "The Cloudflare Blog",
  "url": "https://blog.cloudflare.com/",
  "type": "article",
  "author": "Cloudflare",
  "why": "Search for QUIC, DDoS and post-mortem posts; unusually deep explanations of the edge.",
  "level": 2,
  "topics": [
   "cdn",
   "dns",
   "http-evolution",
   "security-fundamentals"
  ],
  "free": true,
  "tags": [
   "blog",
   "cloudflare"
  ]
 },
 {
  "id": "cloudflare-regex-outage",
  "title": "Details of the Cloudflare outage on July 2, 2019",
  "url": "https://blog.cloudflare.com/details-of-the-cloudflare-outage-on-july-2-2019/",
  "type": "article",
  "author": "John Graham-Cumming (Cloudflare)",
  "why": "Model post-mortem: a regex took down the edge; learn staged rollout and kill-switch lessons.",
  "level": 2,
  "topics": [
   "failure-modes-spof",
   "deployment-strategies",
   "observability"
  ],
  "free": true,
  "tags": [
   "blog",
   "postmortem",
   "outage"
  ]
 },
 {
  "id": "cloudflare-counting",
  "title": "How we built rate limiting capable of scaling to millions of domains",
  "url": "https://blog.cloudflare.com/counting-things-a-lot-of-different-things/",
  "type": "article",
  "author": "Cloudflare",
  "why": "Sliding window counter approximation used at the edge with tiny memory; take it to the limiter deep dive.",
  "level": 3,
  "topics": [
   "rate-limiting-algorithms",
   "probabilistic-structures",
   "cs-rate-limiter"
  ],
  "free": true,
  "tags": [
   "blog",
   "cloudflare",
   "rate-limiting"
  ]
 },
 {
  "id": "cloudflare-learning",
  "title": "Cloudflare Learning Center",
  "url": "https://www.cloudflare.com/learning/",
  "type": "docs",
  "author": "Cloudflare",
  "why": "Beginner-friendly explainers on DNS, CDN, DDoS, TLS, load balancing; use when a networking topic feels dense.",
  "level": 1,
  "topics": [
   "dns",
   "cdn",
   "https-tls",
   "security-fundamentals",
   "proxies",
   "load-balancing"
  ],
  "free": true,
  "tags": [
   "docs",
   "cloudflare",
   "beginner"
  ]
 },
 {
  "id": "cloudflare-dns",
  "title": "What is DNS?",
  "url": "https://www.cloudflare.com/learning/dns/what-is-dns/",
  "type": "docs",
  "author": "Cloudflare",
  "why": "Clear walkthrough of recursive resolvers, root, TLD and authoritative servers.",
  "level": 1,
  "topics": [
   "dns",
   "client-server-model"
  ],
  "free": true,
  "tags": [
   "docs",
   "dns",
   "beginner"
  ]
 },
 {
  "id": "cloudflare-cdn",
  "title": "What is a CDN?",
  "url": "https://www.cloudflare.com/learning/cdn/what-is-a-cdn/",
  "type": "docs",
  "author": "Cloudflare",
  "why": "Plain explanation of edge caching, PoPs and origin shielding.",
  "level": 1,
  "topics": [
   "cdn",
   "caching-fundamentals"
  ],
  "free": true,
  "tags": [
   "docs",
   "cdn",
   "beginner"
  ]
 },
 {
  "id": "cloudflare-tls",
  "title": "What happens in a TLS handshake?",
  "url": "https://www.cloudflare.com/learning/ssl/what-happens-in-a-tls-handshake/",
  "type": "docs",
  "author": "Cloudflare",
  "why": "Step-by-step handshake including key exchange and session resumption.",
  "level": 2,
  "topics": [
   "https-tls"
  ],
  "free": true,
  "tags": [
   "docs",
   "tls"
  ]
 },
 {
  "id": "cloudflare-ddos",
  "title": "What is a DDoS attack?",
  "url": "https://www.cloudflare.com/learning/ddos/what-is-a-ddos-attack/",
  "type": "docs",
  "author": "Cloudflare",
  "why": "Types of DDoS and mitigation approaches for the security section of designs.",
  "level": 1,
  "topics": [
   "security-fundamentals",
   "rate-limiting-algorithms"
  ],
  "free": true,
  "tags": [
   "docs",
   "ddos"
  ]
 },
 {
  "id": "dropbox-magic-pocket",
  "title": "Inside the Magic Pocket",
  "url": "https://dropbox.tech/infrastructure/inside-the-magic-pocket",
  "type": "article",
  "author": "Dropbox Engineering",
  "why": "How Dropbox built its own exabyte-scale block store; ties to Drive/Dropbox design.",
  "level": 3,
  "topics": [
   "object-storage",
   "cs-dropbox",
   "cs-object-store"
  ],
  "free": true,
  "tags": [
   "blog",
   "dropbox",
   "storage"
  ]
 },
 {
  "id": "dropbox-sync",
  "title": "Rewriting the heart of our sync engine",
  "url": "https://dropbox.tech/infrastructure/rewriting-the-heart-of-our-sync-engine",
  "type": "article",
  "author": "Dropbox Engineering",
  "why": "Sync correctness with strong testing; relevant to client-server sync and conflict handling.",
  "level": 3,
  "topics": [
   "cs-dropbox",
   "cs-google-docs",
   "consistency-models"
  ],
  "free": true,
  "tags": [
   "blog",
   "dropbox",
   "sync"
  ]
 },
 {
  "id": "pinterest-sharding",
  "title": "Sharding Pinterest: How we scaled our MySQL fleet",
  "url": "https://medium.com/pinterest-engineering/sharding-pinterest-how-we-scaled-our-mysql-fleet-3f341e96ca6f",
  "type": "article",
  "author": "Pinterest Engineering",
  "why": "Practical sharding with embedded shard id in object ids; excellent interview material.",
  "level": 2,
  "topics": [
   "sharding-partitioning",
   "id-generation",
   "resharding-hotspots"
  ],
  "free": true,
  "tags": [
   "blog",
   "pinterest",
   "sharding"
  ]
 },
 {
  "id": "twitter-snowflake",
  "title": "Announcing Snowflake",
  "url": "https://blog.x.com/engineering/en_us/a/2010/announcing-snowflake",
  "type": "article",
  "author": "Twitter Engineering",
  "why": "Origin of the 64-bit time-ordered ID layout; essential for unique ID generator designs.",
  "level": 2,
  "topics": [
   "id-generation",
   "cs-unique-id-generator",
   "time-and-clocks"
  ],
  "free": true,
  "tags": [
   "blog",
   "twitter",
   "ids"
  ]
 },
 {
  "id": "twitter-infra",
  "title": "The Infrastructure Behind Twitter: Scale",
  "url": "https://blog.x.com/engineering/en_us/topics/infrastructure/2017/the-infrastructure-behind-twitter-scale",
  "type": "article",
  "author": "Twitter Engineering",
  "why": "Timeline fan-out, storage and services overview in Twitter's own words.",
  "level": 2,
  "topics": [
   "cs-twitter",
   "cs-news-feed",
   "cloud-primitives"
  ],
  "free": true,
  "tags": [
   "blog",
   "twitter",
   "scale"
  ]
 },
 {
  "id": "twitter-the-algorithm",
  "title": "twitter/the-algorithm (open-sourced recommendation code)",
  "url": "https://github.com/twitter/the-algorithm",
  "type": "repo",
  "author": "Twitter",
  "why": "Real home-timeline pipeline source; skim the architecture README for candidate generation and ranking.",
  "level": 3,
  "topics": [
   "cs-news-feed",
   "cs-twitter"
  ],
  "free": true,
  "tags": [
   "repo",
   "twitter",
   "feed"
  ]
 },
 {
  "id": "linkedin-engineering",
  "title": "LinkedIn Engineering Blog",
  "url": "https://engineering.linkedin.com/blog",
  "type": "article",
  "author": "LinkedIn Engineering",
  "why": "Origin of Kafka, Samza and feed systems; search Kafka and Venice posts.",
  "level": 2,
  "topics": [
   "kafka-deep-dive",
   "stream-processing",
   "cs-news-feed"
  ],
  "free": true,
  "tags": [
   "blog",
   "linkedin",
   "kafka"
  ]
 },
 {
  "id": "netflix-techblog",
  "title": "Netflix TechBlog",
  "url": "https://netflixtechblog.com/",
  "type": "article",
  "author": "Netflix Engineering",
  "why": "Streaming, resilience and multi-region architecture write-ups; start with chaos and active-active posts.",
  "level": 2,
  "topics": [
   "cs-youtube-netflix",
   "chaos-engineering",
   "multi-region-architecture",
   "circuit-breaker-bulkhead"
  ],
  "free": true,
  "tags": [
   "blog",
   "netflix"
  ]
 },
 {
  "id": "netflix-active-active",
  "title": "Active-Active for Multi-Regional Resiliency",
  "url": "https://netflixtechblog.com/active-active-for-multi-regional-resiliency-c47719f6685b",
  "type": "article",
  "author": "Netflix Engineering",
  "why": "How Netflix evacuates a region in minutes; benchmark for multi-region answers.",
  "level": 3,
  "topics": [
   "multi-region-architecture",
   "disaster-recovery",
   "cs-youtube-netflix"
  ],
  "free": true,
  "tags": [
   "blog",
   "netflix",
   "multi-region"
  ]
 },
 {
  "id": "netflix-simian-army",
  "title": "The Netflix Simian Army",
  "url": "https://netflixtechblog.com/the-netflix-simian-army-16e57fbab116",
  "type": "article",
  "author": "Netflix Engineering",
  "why": "Chaos Monkey and friends: why deliberately killing instances builds resilience.",
  "level": 2,
  "topics": [
   "chaos-engineering",
   "failure-modes-spof"
  ],
  "free": true,
  "tags": [
   "blog",
   "netflix",
   "chaos"
  ]
 },
 {
  "id": "netflix-open-connect",
  "title": "Netflix Open Connect",
  "url": "https://openconnect.netflix.com/",
  "type": "docs",
  "author": "Netflix",
  "why": "Netflix's own CDN appliances embedded in ISPs; use as an example of pushing content near users.",
  "level": 2,
  "topics": [
   "cdn",
   "cs-youtube-netflix"
  ],
  "free": true,
  "tags": [
   "docs",
   "netflix",
   "cdn"
  ]
 },
 {
  "id": "hystrix",
  "title": "Netflix Hystrix (circuit breaker library)",
  "url": "https://github.com/Netflix/Hystrix",
  "type": "repo",
  "author": "Netflix",
  "why": "Read the wiki \"How it works\" for thread-pool bulkheads and breaker states (library is in maintenance mode).",
  "level": 2,
  "topics": [
   "circuit-breaker-bulkhead",
   "timeouts-load-shedding"
  ],
  "free": true,
  "tags": [
   "repo",
   "resilience"
  ]
 },
 {
  "id": "resilience4j",
  "title": "Resilience4j",
  "url": "https://github.com/resilience4j/resilience4j",
  "type": "repo",
  "author": "Resilience4j",
  "why": "Modern Java fault-tolerance library; its source is a good model for retry, rate limiter and breaker classes.",
  "level": 2,
  "topics": [
   "circuit-breaker-bulkhead",
   "retries-backoff-jitter",
   "timeouts-load-shedding",
   "lld-rate-limiter"
  ],
  "free": true,
  "tags": [
   "repo",
   "resilience",
   "java"
  ]
 },
 {
  "id": "uber-engineering",
  "title": "Uber Engineering Blog",
  "url": "https://www.uber.com/blog/engineering/",
  "type": "article",
  "author": "Uber Engineering",
  "why": "Dispatch, H3, Schemaless and Cadence posts; the primary source for ride-hailing design.",
  "level": 3,
  "topics": [
   "cs-uber",
   "geospatial-indexing",
   "cs-food-delivery"
  ],
  "free": true,
  "tags": [
   "blog",
   "uber"
  ]
 },
 {
  "id": "uber-h3",
  "title": "H3: Uber's Hexagonal Hierarchical Spatial Index",
  "url": "https://www.uber.com/blog/h3/",
  "type": "article",
  "author": "Uber Engineering",
  "why": "Why hexagons: uniform neighbour distances for supply/demand and surge pricing.",
  "level": 3,
  "topics": [
   "geospatial-indexing",
   "cs-uber",
   "cs-proximity-service"
  ],
  "free": true,
  "tags": [
   "blog",
   "uber",
   "geo",
   "h3"
  ]
 },
 {
  "id": "uber-schemaless",
  "title": "Designing Schemaless, Uber Engineering's Scalable Datastore",
  "url": "https://www.uber.com/blog/schemaless-part-one-mysql-datastore/",
  "type": "article",
  "author": "Uber Engineering",
  "why": "Append-only cell store on sharded MySQL; shows building NoSQL on SQL.",
  "level": 3,
  "topics": [
   "nosql-types",
   "sharding-partitioning",
   "event-sourcing"
  ],
  "free": true,
  "tags": [
   "blog",
   "uber",
   "mysql"
  ]
 },
 {
  "id": "meta-engineering",
  "title": "Engineering at Meta",
  "url": "https://engineering.fb.com/",
  "type": "article",
  "author": "Meta Engineering",
  "why": "Posts on Memcache, TAO, Cassandra successors, Messenger and RocksDB.",
  "level": 3,
  "topics": [
   "cs-news-feed",
   "cs-instagram",
   "distributed-cache",
   "cs-chat-system"
  ],
  "free": true,
  "tags": [
   "blog",
   "meta"
  ]
 },
 {
  "id": "airbnb-engineering",
  "title": "Airbnb Engineering & Data Science",
  "url": "https://medium.com/airbnb-engineering",
  "type": "article",
  "author": "Airbnb Engineering",
  "why": "Search ranking, booking consistency and service architecture posts.",
  "level": 2,
  "topics": [
   "cs-hotel-booking",
   "search-engines",
   "data-management-microservices"
  ],
  "free": true,
  "tags": [
   "blog",
   "airbnb"
  ]
 },
 {
  "id": "shopify-engineering",
  "title": "Shopify Engineering",
  "url": "https://shopify.engineering/",
  "type": "article",
  "author": "Shopify Engineering",
  "why": "Modular monolith and flash-sale scaling (Black Friday) stories; useful for multi-tenancy and sale designs.",
  "level": 2,
  "topics": [
   "cs-flash-sale",
   "multi-tenancy",
   "monolith-vs-microservices"
  ],
  "free": true,
  "tags": [
   "blog",
   "shopify"
  ]
 },
 {
  "id": "shopify-monolith",
  "title": "Under Deconstruction: The State of Shopify's Monolith",
  "url": "https://shopify.engineering/shopify-monolith",
  "type": "article",
  "author": "Shopify Engineering",
  "why": "Counterpoint to microservice hype: modularity inside a monolith and pods for isolation.",
  "level": 2,
  "topics": [
   "monolith-vs-microservices",
   "microservice-patterns",
   "multi-tenancy"
  ],
  "free": true,
  "tags": [
   "blog",
   "shopify",
   "monolith"
  ]
 },
 {
  "id": "slack-engineering",
  "title": "Slack Engineering",
  "url": "https://slack.engineering/",
  "type": "article",
  "author": "Slack Engineering",
  "why": "Real-time messaging, job queue and Vitess migration posts.",
  "level": 2,
  "topics": [
   "realtime-comms",
   "cs-chat-system",
   "cs-notification-system"
  ],
  "free": true,
  "tags": [
   "blog",
   "slack"
  ]
 },
 {
  "id": "figma-multiplayer",
  "title": "How Figma's multiplayer technology works",
  "url": "https://www.figma.com/blog/how-figmas-multiplayer-technology-works/",
  "type": "article",
  "author": "Evan Wallace (Figma)",
  "why": "CRDT-inspired, server-authoritative multiplayer design; a model answer for collaborative editing.",
  "level": 3,
  "topics": [
   "crdts",
   "cs-google-docs",
   "realtime-comms",
   "consistency-models"
  ],
  "free": true,
  "tags": [
   "blog",
   "figma",
   "collaboration"
  ]
 },
 {
  "id": "notion-sharding",
  "title": "Herding elephants: lessons learned from sharding Postgres at Notion",
  "url": "https://www.notion.com/blog/sharding-postgres-at-notion",
  "type": "article",
  "author": "Notion Engineering",
  "why": "Application-level sharding by workspace id and the migration playbook.",
  "level": 3,
  "topics": [
   "sharding-partitioning",
   "resharding-hotspots",
   "multi-tenancy"
  ],
  "free": true,
  "tags": [
   "blog",
   "notion",
   "postgres"
  ]
 },
 {
  "id": "segment-microservices",
  "title": "Goodbye Microservices: From 100s of problem children to 1 superstar",
  "url": "https://segment.com/blog/goodbye-microservices/",
  "type": "article",
  "author": "Alexandra Noonan (Segment)",
  "why": "Cautionary tale about premature microservices; grounds the trade-off discussion.",
  "level": 2,
  "topics": [
   "monolith-vs-microservices",
   "tradeoff-thinking"
  ],
  "free": true,
  "tags": [
   "blog",
   "segment",
   "microservices"
  ]
 },
 {
  "id": "primevideo-monolith",
  "title": "Scaling up the Prime Video audio/video monitoring service",
  "url": "https://www.primevideotech.com/video-streaming/scaling-up-the-prime-video-audio-video-monitoring-service-and-reducing-costs-by-90",
  "type": "article",
  "author": "Prime Video Tech",
  "why": "Why they moved from serverless to a monolith for cost; an example of context-driven trade-offs.",
  "level": 2,
  "topics": [
   "monolith-vs-microservices",
   "serverless",
   "tradeoff-thinking"
  ],
  "free": true,
  "tags": [
   "blog",
   "amazon",
   "serverless"
  ]
 },
 {
  "id": "cockroach-atomic-clocks",
  "title": "Living without atomic clocks",
  "url": "https://www.cockroachlabs.com/blog/living-without-atomic-clocks/",
  "type": "article",
  "author": "Spencer Kimball (Cockroach Labs)",
  "why": "Hybrid logical clocks and uncertainty intervals without TrueTime.",
  "level": 3,
  "topics": [
   "time-and-clocks",
   "consistency-models",
   "distributed-transactions"
  ],
  "free": true,
  "tags": [
   "blog",
   "cockroach",
   "clocks"
  ]
 },
 {
  "id": "confluent-exactly-once",
  "title": "Exactly-once Semantics are Possible: Here's How Kafka Does it",
  "url": "https://www.confluent.io/blog/exactly-once-semantics-are-possible-heres-how-apache-kafka-does-it/",
  "type": "article",
  "author": "Neha Narkhede (Confluent)",
  "why": "Idempotent producers and transactions explained; answers the \"is exactly-once real?\" question.",
  "level": 3,
  "topics": [
   "delivery-semantics",
   "kafka-deep-dive",
   "idempotency-exactly-once"
  ],
  "free": true,
  "tags": [
   "blog",
   "kafka",
   "eos"
  ]
 },
 {
  "id": "kreps-lambda",
  "title": "Questioning the Lambda Architecture",
  "url": "https://www.oreilly.com/radar/questioning-the-lambda-architecture/",
  "type": "article",
  "author": "Jay Kreps",
  "why": "The argument that led to the Kappa architecture.",
  "level": 3,
  "topics": [
   "lambda-kappa",
   "stream-processing",
   "batch-processing"
  ],
  "free": true,
  "tags": [
   "article",
   "lambda",
   "kappa"
  ]
 },
 {
  "id": "streaming-101",
  "title": "The world beyond batch: Streaming 101",
  "url": "https://www.oreilly.com/radar/the-world-beyond-batch-streaming-101/",
  "type": "article",
  "author": "Tyler Akidau",
  "why": "Event time vs processing time, windows and watermarks explained clearly.",
  "level": 3,
  "topics": [
   "stream-processing",
   "batch-processing",
   "lambda-kappa"
  ],
  "free": true,
  "tags": [
   "article",
   "streaming",
   "watermarks"
  ]
 },
 {
  "id": "amazon-builders-library",
  "title": "Amazon Builders' Library",
  "url": "https://aws.amazon.com/builders-library/",
  "type": "article",
  "author": "Amazon",
  "why": "Senior-engineer essays on load shedding, retries, static stability and safe deployments.",
  "level": 3,
  "topics": [
   "timeouts-load-shedding",
   "retries-backoff-jitter",
   "deployment-strategies",
   "observability",
   "failure-modes-spof"
  ],
  "free": true,
  "tags": [
   "blog",
   "amazon",
   "reliability"
  ],
  "must": true
 },
 {
  "id": "aws-backoff-jitter",
  "title": "Exponential Backoff And Jitter",
  "url": "https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/",
  "type": "article",
  "author": "Marc Brooker (AWS)",
  "why": "Simulation-backed comparison of full, equal and decorrelated jitter.",
  "level": 2,
  "topics": [
   "retries-backoff-jitter",
   "timeouts-load-shedding"
  ],
  "free": true,
  "tags": [
   "blog",
   "aws",
   "retries"
  ],
  "must": true
 },
 {
  "id": "aws-timeouts-retries",
  "title": "Timeouts, retries and backoff with jitter",
  "url": "https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/",
  "type": "article",
  "author": "Marc Brooker (AWS)",
  "why": "Practical rules for timeout choice, retry budgets and avoiding retry storms.",
  "level": 2,
  "topics": [
   "retries-backoff-jitter",
   "timeouts-load-shedding",
   "circuit-breaker-bulkhead"
  ],
  "free": true,
  "tags": [
   "blog",
   "aws",
   "retries"
  ]
 },
 {
  "id": "aws-load-shedding",
  "title": "Using load shedding to avoid overload",
  "url": "https://aws.amazon.com/builders-library/using-load-shedding-to-avoid-overload/",
  "type": "article",
  "author": "David Yanacek (AWS)",
  "why": "How Amazon sheds load and prioritises traffic to stay healthy.",
  "level": 3,
  "topics": [
   "timeouts-load-shedding",
   "dead-letter-backpressure",
   "auto-scaling"
  ],
  "free": true,
  "tags": [
   "blog",
   "aws",
   "overload"
  ]
 },
 {
  "id": "aws-idempotent-apis",
  "title": "Making retries safe with idempotent APIs",
  "url": "https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/",
  "type": "article",
  "author": "Malcolm Featonby (AWS)",
  "why": "Client tokens and semantic equivalence for idempotent create calls.",
  "level": 2,
  "topics": [
   "idempotency-exactly-once",
   "api-design-best-practices",
   "retries-backoff-jitter"
  ],
  "free": true,
  "tags": [
   "blog",
   "aws",
   "idempotency"
  ]
 },
 {
  "id": "sre-slo",
  "title": "SRE Book: Service Level Objectives",
  "url": "https://sre.google/sre-book/service-level-objectives/",
  "type": "article",
  "author": "Chris Jones et al. (Google)",
  "why": "Definitions of SLI, SLO, SLA with picking targets; use for the SLO topic.",
  "level": 2,
  "topics": [
   "slo-sla-sli",
   "availability-nines"
  ],
  "free": true,
  "tags": [
   "sre",
   "slo"
  ]
 },
 {
  "id": "sre-monitoring",
  "title": "SRE Book: Monitoring Distributed Systems",
  "url": "https://sre.google/sre-book/monitoring-distributed-systems/",
  "type": "article",
  "author": "Rob Ewaschuk (Google)",
  "why": "The four golden signals and alerting philosophy.",
  "level": 2,
  "topics": [
   "observability",
   "slo-sla-sli",
   "cs-metrics-monitoring"
  ],
  "free": true,
  "tags": [
   "sre",
   "monitoring"
  ]
 },
 {
  "id": "sre-overload",
  "title": "SRE Book: Handling Overload",
  "url": "https://sre.google/sre-book/handling-overload/",
  "type": "article",
  "author": "Alejandro Forero Cuervo (Google)",
  "why": "Per-client quotas, criticality and client-side throttling.",
  "level": 3,
  "topics": [
   "timeouts-load-shedding",
   "load-balancing",
   "dead-letter-backpressure"
  ],
  "free": true,
  "tags": [
   "sre",
   "overload"
  ]
 },
 {
  "id": "sre-cascading",
  "title": "SRE Book: Addressing Cascading Failures",
  "url": "https://sre.google/sre-book/addressing-cascading-failures/",
  "type": "article",
  "author": "Mike Ulrich (Google)",
  "why": "Why overload spreads and how to stop it; superb for failure discussions.",
  "level": 3,
  "topics": [
   "failure-modes-spof",
   "circuit-breaker-bulkhead",
   "timeouts-load-shedding",
   "retries-backoff-jitter"
  ],
  "free": true,
  "tags": [
   "sre",
   "failures"
  ]
 },
 {
  "id": "sre-consensus",
  "title": "SRE Book: Managing Critical State: Distributed Consensus",
  "url": "https://sre.google/sre-book/managing-critical-state/",
  "type": "article",
  "author": "Laura Nolan (Google)",
  "why": "Where consensus is used in production: leader election, locks, queues.",
  "level": 3,
  "topics": [
   "consensus-raft-paxos",
   "leader-election",
   "distributed-locks"
  ],
  "free": true,
  "tags": [
   "sre",
   "consensus"
  ]
 },
 {
  "id": "sre-cron",
  "title": "SRE Book: Distributed Periodic Scheduling with Cron",
  "url": "https://sre.google/sre-book/distributed-periodic-scheduling/",
  "type": "article",
  "author": "Štěpán Davidovič (Google)",
  "why": "Google's reliable cron design; direct input to job scheduler designs.",
  "level": 3,
  "topics": [
   "task-scheduling-workflows",
   "cs-job-scheduler",
   "leader-election"
  ],
  "free": true,
  "tags": [
   "sre",
   "scheduling"
  ]
 },
 {
  "id": "sre-postmortem",
  "title": "SRE Book: Postmortem Culture",
  "url": "https://sre.google/sre-book/postmortem-culture/",
  "type": "article",
  "author": "Google SRE",
  "why": "Blameless post-mortems; useful when asked how you handle incidents.",
  "level": 1,
  "topics": [
   "failure-modes-spof",
   "observability"
  ],
  "free": true,
  "tags": [
   "sre",
   "postmortem"
  ]
 },
 {
  "id": "sre-lb-datacenter",
  "title": "SRE Book: Load Balancing in the Datacenter",
  "url": "https://sre.google/sre-book/load-balancing-datacenter/",
  "type": "article",
  "author": "Google SRE",
  "why": "Subsetting, weighted round robin and least-loaded in depth.",
  "level": 3,
  "topics": [
   "load-balancing",
   "service-discovery"
  ],
  "free": true,
  "tags": [
   "sre",
   "load-balancing"
  ]
 },
 {
  "id": "aws-well-architected",
  "title": "AWS Well-Architected Framework",
  "url": "https://aws.amazon.com/architecture/well-architected/",
  "type": "docs",
  "author": "AWS",
  "why": "Six pillars as a checklist for non-functional requirements.",
  "level": 2,
  "topics": [
   "cloud-primitives",
   "availability-nines",
   "security-fundamentals",
   "capacity-planning"
  ],
  "free": true,
  "tags": [
   "docs",
   "aws",
   "pillars"
  ]
 },
 {
  "id": "gcp-architecture-center",
  "title": "Google Cloud Architecture Center",
  "url": "https://cloud.google.com/architecture",
  "type": "docs",
  "author": "Google Cloud",
  "why": "Reference architectures and DR guides; useful for cloud-mapped answers.",
  "level": 2,
  "topics": [
   "cloud-primitives",
   "multi-region-architecture",
   "disaster-recovery"
  ],
  "free": true,
  "tags": [
   "docs",
   "gcp",
   "reference"
  ]
 },
 {
  "id": "azure-architecture-center",
  "title": "Azure Architecture Center",
  "url": "https://learn.microsoft.com/en-us/azure/architecture/",
  "type": "docs",
  "author": "Microsoft",
  "why": "Reference architectures, plus the cloud design patterns catalogue.",
  "level": 2,
  "topics": [
   "cloud-primitives",
   "microservice-patterns",
   "data-management-microservices"
  ],
  "free": true,
  "tags": [
   "docs",
   "azure",
   "reference"
  ]
 },
 {
  "id": "azure-cloud-patterns",
  "title": "Cloud Design Patterns (Azure)",
  "url": "https://learn.microsoft.com/en-us/azure/architecture/patterns/",
  "type": "docs",
  "author": "Microsoft",
  "why": "Catalogue of ~40 patterns with context, problem, solution and when not to use.",
  "level": 2,
  "topics": [
   "microservice-patterns",
   "circuit-breaker-bulkhead",
   "cqrs",
   "event-sourcing",
   "saga-pattern",
   "api-gateway"
  ],
  "free": true,
  "tags": [
   "docs",
   "patterns"
  ]
 },
 {
  "id": "aws-gcp-azure-map",
  "title": "AWS, Azure and Google Cloud service comparison",
  "url": "https://cloud.google.com/docs/get-started/aws-azure-gcp-service-comparison",
  "type": "docs",
  "author": "Google Cloud",
  "why": "Side-by-side mapping of equivalent services across the three clouds.",
  "level": 1,
  "topics": [
   "cloud-primitives"
  ],
  "free": true,
  "tags": [
   "docs",
   "cloud",
   "mapping"
  ]
 },
 {
  "id": "aws-dr-whitepaper",
  "title": "Disaster Recovery of Workloads on AWS",
  "url": "https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-workloads-on-aws.html",
  "type": "docs",
  "author": "AWS",
  "why": "Backup/restore, pilot light, warm standby and active-active with RPO/RTO.",
  "level": 2,
  "topics": [
   "disaster-recovery",
   "multi-region-architecture",
   "availability-nines"
  ],
  "free": true,
  "tags": [
   "docs",
   "aws",
   "dr"
  ]
 },
 {
  "id": "redis-docs",
  "title": "Redis Documentation",
  "url": "https://redis.io/docs/latest/",
  "type": "docs",
  "author": "Redis",
  "why": "Data structures, persistence, replication and eviction policies from the source.",
  "level": 1,
  "topics": [
   "distributed-cache",
   "cache-strategies",
   "cache-eviction",
   "cs-leaderboard",
   "cs-distributed-cache"
  ],
  "free": true,
  "tags": [
   "docs",
   "redis"
  ]
 },
 {
  "id": "redis-data-types",
  "title": "Redis data types",
  "url": "https://redis.io/docs/latest/develop/data-types/",
  "type": "docs",
  "author": "Redis",
  "why": "Sorted sets, streams, HyperLogLog; map each to a design use (leaderboards, rate limits).",
  "level": 1,
  "topics": [
   "distributed-cache",
   "cs-leaderboard",
   "probabilistic-structures"
  ],
  "free": true,
  "tags": [
   "docs",
   "redis"
  ]
 },
 {
  "id": "kafka-docs",
  "title": "Apache Kafka Documentation",
  "url": "https://kafka.apache.org/documentation/",
  "type": "docs",
  "author": "Apache Kafka",
  "why": "The \"Design\" and \"Implementation\" sections explain log, replication and ISR.",
  "level": 2,
  "topics": [
   "kafka-deep-dive",
   "delivery-semantics",
   "message-queues",
   "cs-message-queue"
  ],
  "free": true,
  "tags": [
   "docs",
   "kafka"
  ]
 },
 {
  "id": "postgres-docs",
  "title": "PostgreSQL Documentation",
  "url": "https://www.postgresql.org/docs/current/",
  "type": "docs",
  "author": "PostgreSQL Global Development Group",
  "why": "Authoritative reference for indexing, query planning and transactions.",
  "level": 2,
  "topics": [
   "indexing",
   "transactions-acid",
   "sql-vs-nosql"
  ],
  "free": true,
  "tags": [
   "docs",
   "postgres"
  ]
 },
 {
  "id": "postgres-mvcc",
  "title": "PostgreSQL: Concurrency Control (MVCC)",
  "url": "https://www.postgresql.org/docs/current/mvcc.html",
  "type": "docs",
  "author": "PostgreSQL",
  "why": "Concise definitions of anomalies and each isolation level as implemented.",
  "level": 3,
  "topics": [
   "isolation-levels-mvcc",
   "transactions-acid"
  ],
  "free": true,
  "tags": [
   "docs",
   "postgres",
   "isolation"
  ]
 },
 {
  "id": "postgres-indexes",
  "title": "PostgreSQL: Indexes",
  "url": "https://www.postgresql.org/docs/current/indexes.html",
  "type": "docs",
  "author": "PostgreSQL",
  "why": "B-tree, hash, GIN, GiST; know which index suits which query.",
  "level": 2,
  "topics": [
   "indexing",
   "search-engines",
   "geospatial-indexing"
  ],
  "free": true,
  "tags": [
   "docs",
   "postgres",
   "indexes"
  ]
 },
 {
  "id": "cassandra-docs",
  "title": "Apache Cassandra Documentation",
  "url": "https://cassandra.apache.org/doc/latest/",
  "type": "docs",
  "author": "Apache Cassandra",
  "why": "Architecture pages cover gossip, hinted handoff and the LSM write path.",
  "level": 2,
  "topics": [
   "nosql-types",
   "quorums",
   "gossip-protocol",
   "b-tree-vs-lsm"
  ],
  "free": true,
  "tags": [
   "docs",
   "cassandra"
  ]
 },
 {
  "id": "elasticsearch-docs",
  "title": "Elasticsearch Reference",
  "url": "https://www.elastic.co/guide/en/elasticsearch/reference/current/index.html",
  "type": "docs",
  "author": "Elastic",
  "why": "Mapping, analysis, shards and relevance basics from the vendor.",
  "level": 2,
  "topics": [
   "search-engines",
   "indexing",
   "cs-search-engine",
   "cs-typeahead"
  ],
  "free": true,
  "tags": [
   "docs",
   "elasticsearch"
  ]
 },
 {
  "id": "rabbitmq-tutorials",
  "title": "RabbitMQ Tutorials",
  "url": "https://www.rabbitmq.com/tutorials",
  "type": "docs",
  "author": "RabbitMQ",
  "why": "Hello world to routing and RPC; the quickest way to feel queues, acks and DLQs.",
  "level": 1,
  "topics": [
   "message-queues",
   "pub-sub",
   "dead-letter-backpressure",
   "delivery-semantics",
   "cs-message-queue"
  ],
  "free": true,
  "tags": [
   "docs",
   "rabbitmq"
  ]
 },
 {
  "id": "etcd-docs",
  "title": "etcd Documentation",
  "url": "https://etcd.io/docs/",
  "type": "docs",
  "author": "etcd",
  "why": "Production Raft system; read the learning section on leases, watch and the data model.",
  "level": 3,
  "topics": [
   "consensus-raft-paxos",
   "service-discovery",
   "leader-election",
   "distributed-locks"
  ],
  "free": true,
  "tags": [
   "docs",
   "etcd",
   "raft"
  ]
 },
 {
  "id": "zookeeper-docs",
  "title": "Apache ZooKeeper Documentation",
  "url": "https://zookeeper.apache.org/doc/current/",
  "type": "docs",
  "author": "Apache ZooKeeper",
  "why": "Recipes for locks and leader election with ephemeral nodes.",
  "level": 3,
  "topics": [
   "leader-election",
   "distributed-locks",
   "service-discovery"
  ],
  "free": true,
  "tags": [
   "docs",
   "zookeeper"
  ]
 },
 {
  "id": "kubernetes-concepts",
  "title": "Kubernetes Concepts",
  "url": "https://kubernetes.io/docs/concepts/",
  "type": "docs",
  "author": "Kubernetes",
  "why": "Pods, services, deployments and HPA; the reference for orchestration vocabulary.",
  "level": 2,
  "topics": [
   "auto-scaling",
   "service-discovery",
   "deployment-strategies",
   "cloud-primitives"
  ],
  "free": true,
  "tags": [
   "docs",
   "kubernetes"
  ]
 },
 {
  "id": "envoy-docs",
  "title": "Envoy Proxy Documentation",
  "url": "https://www.envoyproxy.io/docs/envoy/latest/",
  "type": "docs",
  "author": "Envoy",
  "why": "Load balancing, outlier detection and circuit breaking in the data plane of most meshes.",
  "level": 3,
  "topics": [
   "service-mesh",
   "load-balancing",
   "proxies",
   "circuit-breaker-bulkhead"
  ],
  "free": true,
  "tags": [
   "docs",
   "envoy"
  ]
 },
 {
  "id": "grpc-docs",
  "title": "gRPC Documentation",
  "url": "https://grpc.io/docs/",
  "type": "docs",
  "author": "gRPC",
  "why": "Core concepts: unary vs streaming, deadlines, metadata.",
  "level": 2,
  "topics": [
   "grpc-protobuf",
   "http-evolution"
  ],
  "free": true,
  "tags": [
   "docs",
   "grpc"
  ]
 },
 {
  "id": "protobuf-docs",
  "title": "Protocol Buffers Documentation",
  "url": "https://protobuf.dev/",
  "type": "docs",
  "author": "Google",
  "why": "Schema evolution rules (field numbers, optional) are the main takeaway.",
  "level": 2,
  "topics": [
   "grpc-protobuf",
   "api-design-best-practices"
  ],
  "free": true,
  "tags": [
   "docs",
   "protobuf"
  ]
 },
 {
  "id": "graphql-learn",
  "title": "Introduction to GraphQL",
  "url": "https://graphql.org/learn/",
  "type": "docs",
  "author": "GraphQL Foundation",
  "why": "Queries, schemas and resolvers; read with the N+1 caveats in mind.",
  "level": 1,
  "topics": [
   "graphql",
   "rest-api-design"
  ],
  "free": true,
  "tags": [
   "docs",
   "graphql"
  ]
 },
 {
  "id": "mdn-http",
  "title": "MDN: HTTP",
  "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP",
  "type": "docs",
  "author": "Mozilla",
  "why": "Plain-English reference for methods, status codes, caching headers and CORS.",
  "level": 1,
  "topics": [
   "client-server-model",
   "http-evolution",
   "rest-api-design",
   "caching-fundamentals"
  ],
  "free": true,
  "tags": [
   "docs",
   "http",
   "beginner"
  ],
  "must": true
 },
 {
  "id": "mdn-websockets",
  "title": "MDN: WebSockets API",
  "url": "https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API",
  "type": "docs",
  "author": "Mozilla",
  "why": "How WebSockets differ from HTTP and when SSE is simpler.",
  "level": 1,
  "topics": [
   "realtime-comms"
  ],
  "free": true,
  "tags": [
   "docs",
   "websockets"
  ]
 },
 {
  "id": "rfc-9000",
  "title": "RFC 9000: QUIC",
  "url": "https://www.rfc-editor.org/rfc/rfc9000",
  "type": "docs",
  "author": "IETF",
  "why": "Primary source for QUIC; skim the intro and stream sections only.",
  "level": 3,
  "topics": [
   "http-evolution",
   "tcp-udp"
  ],
  "free": true,
  "tags": [
   "docs",
   "rfc",
   "quic"
  ]
 },
 {
  "id": "http3-explained",
  "title": "HTTP/3 Explained",
  "url": "https://http3-explained.haxx.se/",
  "type": "book",
  "author": "Daniel Stenberg",
  "why": "Free, readable book on HTTP/3 and QUIC motivations.",
  "level": 2,
  "topics": [
   "http-evolution",
   "tcp-udp"
  ],
  "free": true,
  "tags": [
   "book",
   "http3",
   "quic",
   "free"
  ]
 },
 {
  "id": "tls13-xargs",
  "title": "The Illustrated TLS 1.3 Connection",
  "url": "https://tls13.xargs.org/",
  "type": "tool",
  "author": "Michael Driscoll",
  "why": "Every byte of a TLS 1.3 handshake annotated.",
  "level": 2,
  "topics": [
   "https-tls"
  ],
  "free": true,
  "tags": [
   "tool",
   "tls",
   "visual"
  ]
 },
 {
  "id": "how-dns-works",
  "title": "How DNS Works (comic)",
  "url": "https://howdns.works/",
  "type": "article",
  "author": "DNSimple",
  "why": "Fun illustrated comic of resolver, root, TLD and authoritative lookups.",
  "level": 1,
  "topics": [
   "dns"
  ],
  "free": true,
  "tags": [
   "article",
   "dns",
   "beginner"
  ]
 },
 {
  "id": "google-api-design",
  "title": "Google API Design Guide",
  "url": "https://cloud.google.com/apis/design",
  "type": "docs",
  "author": "Google Cloud",
  "why": "Resource-oriented design, naming, pagination and errors from Google.",
  "level": 2,
  "topics": [
   "rest-api-design",
   "api-design-best-practices",
   "grpc-protobuf",
   "webhooks"
  ],
  "free": true,
  "tags": [
   "docs",
   "api"
  ]
 },
 {
  "id": "ms-api-guidelines",
  "title": "Microsoft REST API Guidelines",
  "url": "https://github.com/microsoft/api-guidelines",
  "type": "repo",
  "author": "Microsoft",
  "why": "Opinionated guidance on versioning, long-running operations and filtering.",
  "level": 2,
  "topics": [
   "rest-api-design",
   "api-design-best-practices"
  ],
  "free": true,
  "tags": [
   "repo",
   "api"
  ]
 },
 {
  "id": "zalando-api-guidelines",
  "title": "Zalando RESTful API Guidelines",
  "url": "https://opensource.zalando.com/restful-api-guidelines/",
  "type": "docs",
  "author": "Zalando",
  "why": "Readable rulebook on pagination, idempotency headers and naming.",
  "level": 2,
  "topics": [
   "rest-api-design",
   "api-design-best-practices"
  ],
  "free": true,
  "tags": [
   "docs",
   "api"
  ]
 },
 {
  "id": "oauth-com",
  "title": "OAuth 2.0 Simplified",
  "url": "https://www.oauth.com/",
  "type": "book",
  "author": "Aaron Parecki",
  "why": "Free guide to flows, PKCE and tokens; best OAuth primer.",
  "level": 2,
  "topics": [
   "authn-authz",
   "security-fundamentals"
  ],
  "free": true,
  "tags": [
   "book",
   "oauth",
   "free"
  ]
 },
 {
  "id": "jwt-intro",
  "title": "Introduction to JSON Web Tokens",
  "url": "https://jwt.io/introduction",
  "type": "docs",
  "author": "Auth0",
  "why": "Structure of JWTs and when they are appropriate.",
  "level": 1,
  "topics": [
   "authn-authz"
  ],
  "free": true,
  "tags": [
   "docs",
   "jwt"
  ]
 },
 {
  "id": "owasp-top10",
  "title": "OWASP Top Ten",
  "url": "https://owasp.org/www-project-top-ten/",
  "type": "docs",
  "author": "OWASP",
  "why": "The list of web risks to name in the security section of a design.",
  "level": 1,
  "topics": [
   "security-fundamentals",
   "authn-authz"
  ],
  "free": true,
  "tags": [
   "docs",
   "security"
  ]
 },
 {
  "id": "owasp-cheatsheets",
  "title": "OWASP Cheat Sheet Series",
  "url": "https://cheatsheetseries.owasp.org/",
  "type": "docs",
  "author": "OWASP",
  "why": "Concise how-to for sessions, password storage, CSRF and more.",
  "level": 2,
  "topics": [
   "security-fundamentals",
   "authn-authz"
  ],
  "free": true,
  "tags": [
   "docs",
   "security"
  ]
 },
 {
  "id": "opentelemetry-docs",
  "title": "OpenTelemetry Documentation",
  "url": "https://opentelemetry.io/docs/",
  "type": "docs",
  "author": "CNCF",
  "why": "Vocabulary of traces, spans, metrics, logs and context propagation.",
  "level": 2,
  "topics": [
   "observability",
   "cs-metrics-monitoring"
  ],
  "free": true,
  "tags": [
   "docs",
   "tracing"
  ]
 },
 {
  "id": "prometheus-docs",
  "title": "Prometheus Overview",
  "url": "https://prometheus.io/docs/introduction/overview/",
  "type": "docs",
  "author": "Prometheus",
  "why": "Pull model, labels and time-series data model; basis for monitoring designs.",
  "level": 2,
  "topics": [
   "observability",
   "cs-metrics-monitoring",
   "time-series-dbs"
  ],
  "free": true,
  "tags": [
   "docs",
   "prometheus"
  ]
 },
 {
  "id": "debezium-docs",
  "title": "Debezium Documentation",
  "url": "https://debezium.io/documentation/",
  "type": "docs",
  "author": "Debezium",
  "why": "How log-based CDC streams row changes into Kafka.",
  "level": 3,
  "topics": [
   "change-data-capture",
   "outbox-pattern"
  ],
  "free": true,
  "tags": [
   "docs",
   "cdc"
  ]
 },
 {
  "id": "flink-docs",
  "title": "Apache Flink Documentation",
  "url": "https://nightlies.apache.org/flink/flink-docs-stable/",
  "type": "docs",
  "author": "Apache Flink",
  "why": "Concepts: time, watermarks, windows and checkpoints.",
  "level": 3,
  "topics": [
   "stream-processing"
  ],
  "free": true,
  "tags": [
   "docs",
   "flink"
  ]
 },
 {
  "id": "airflow-docs",
  "title": "Apache Airflow Documentation",
  "url": "https://airflow.apache.org/docs/",
  "type": "docs",
  "author": "Apache Airflow",
  "why": "DAGs, schedulers and executors, as a worked example of workflow orchestration.",
  "level": 2,
  "topics": [
   "task-scheduling-workflows",
   "cs-job-scheduler"
  ],
  "free": true,
  "tags": [
   "docs",
   "airflow"
  ]
 },
 {
  "id": "temporal-docs",
  "title": "Temporal Documentation",
  "url": "https://docs.temporal.io/",
  "type": "docs",
  "author": "Temporal",
  "why": "Durable execution and sagas as code; read the concepts section.",
  "level": 3,
  "topics": [
   "task-scheduling-workflows",
   "saga-pattern",
   "idempotency-exactly-once"
  ],
  "free": true,
  "tags": [
   "docs",
   "temporal"
  ]
 },
 {
  "id": "s2-geometry",
  "title": "S2 Geometry",
  "url": "http://s2geometry.io/",
  "type": "docs",
  "author": "Google",
  "why": "Spherical cells and the Hilbert curve; compare with geohash and H3.",
  "level": 3,
  "topics": [
   "geospatial-indexing",
   "cs-proximity-service",
   "cs-uber"
  ],
  "free": true,
  "tags": [
   "docs",
   "geo",
   "s2"
  ]
 },
 {
  "id": "geohash-movable",
  "title": "Geohash encoder and visualiser",
  "url": "https://www.movable-type.co.uk/scripts/geohash.html",
  "type": "tool",
  "author": "Chris Veness",
  "why": "Type coordinates to see geohash cells and neighbours; helps explain edge cases.",
  "level": 1,
  "topics": [
   "geospatial-indexing",
   "cs-proximity-service"
  ],
  "free": true,
  "tags": [
   "tool",
   "geohash"
  ]
 },
 {
  "id": "crdt-tech",
  "title": "CRDT.tech",
  "url": "https://crdt.tech/",
  "type": "docs",
  "author": "Kleppmann et al.",
  "why": "Curated papers, talks and implementations (Automerge, Yjs).",
  "level": 3,
  "topics": [
   "crdts",
   "cs-google-docs"
  ],
  "free": true,
  "tags": [
   "docs",
   "crdt"
  ]
 },
 {
  "id": "bloom-tutorial",
  "title": "Bloom Filters by Example",
  "url": "https://llimllib.github.io/bloomfilter-tutorial/",
  "type": "tool",
  "author": "Bill Mill",
  "why": "Interactive bloom filter to build intuition about false positives.",
  "level": 1,
  "topics": [
   "probabilistic-structures",
   "cache-pitfalls"
  ],
  "free": true,
  "tags": [
   "tool",
   "bloom",
   "visual"
  ]
 },
 {
  "id": "thesecretlivesofdata-raft",
  "title": "The Secret Lives of Data: Raft",
  "url": "https://thesecretlivesofdata.com/raft/",
  "type": "tool",
  "author": "Ben Johnson",
  "why": "Step-by-step animation of leader election and log replication; best first Raft intro.",
  "level": 1,
  "topics": [
   "consensus-raft-paxos",
   "leader-election"
  ],
  "free": true,
  "tags": [
   "tool",
   "raft",
   "visual"
  ],
  "must": true
 },
 {
  "id": "visualgo",
  "title": "VisuAlgo",
  "url": "https://visualgo.net/",
  "type": "tool",
  "author": "Steven Halim",
  "why": "Visual data-structure explorer (heaps, trees, hash tables) for refreshing basics.",
  "level": 1,
  "topics": [
   "indexing",
   "lld-lru-cache"
  ],
  "free": true,
  "tags": [
   "tool",
   "algorithms",
   "visual"
  ]
 },
 {
  "id": "excalidraw",
  "title": "Excalidraw",
  "url": "https://excalidraw.com/",
  "type": "tool",
  "author": "Excalidraw",
  "why": "Free whiteboard to practise drawing designs quickly under time pressure.",
  "level": 1,
  "topics": [
   "interview-framework",
   "mock-interview-playbook",
   "final-week-revision"
  ],
  "free": true,
  "tags": [
   "tool",
   "whiteboard"
  ]
 },
 {
  "id": "drawio",
  "title": "draw.io (diagrams.net)",
  "url": "https://app.diagrams.net/",
  "type": "tool",
  "author": "JGraph",
  "why": "Free diagram tool with UML and cloud icon sets for clean class diagrams.",
  "level": 1,
  "topics": [
   "uml-and-modeling",
   "lld-interview-framework"
  ],
  "free": true,
  "tags": [
   "tool",
   "diagram",
   "uml"
  ]
 },
 {
  "id": "mermaid-live",
  "title": "Mermaid Live Editor",
  "url": "https://mermaid.live/",
  "type": "tool",
  "author": "Mermaid",
  "why": "Text-to-diagram for sequence and class diagrams; quick LLD practice.",
  "level": 1,
  "topics": [
   "uml-and-modeling",
   "lld-interview-framework"
  ],
  "free": true,
  "tags": [
   "tool",
   "diagram"
  ]
 },
 {
  "id": "plantuml",
  "title": "PlantUML",
  "url": "https://plantuml.com/",
  "type": "tool",
  "author": "PlantUML",
  "why": "Text-based UML class and sequence diagrams.",
  "level": 1,
  "topics": [
   "uml-and-modeling"
  ],
  "free": true,
  "tags": [
   "tool",
   "uml"
  ]
 },
 {
  "id": "uml-diagrams",
  "title": "UML Diagrams Reference",
  "url": "https://www.uml-diagrams.org/",
  "type": "docs",
  "author": "uml-diagrams.org",
  "why": "Reference for relationships (association, aggregation, composition) in class diagrams.",
  "level": 1,
  "topics": [
   "uml-and-modeling",
   "lld-interview-framework"
  ],
  "free": true,
  "tags": [
   "docs",
   "uml"
  ]
 },
 {
  "id": "sourcemaking-patterns",
  "title": "SourceMaking: Design Patterns",
  "url": "https://sourcemaking.com/design_patterns",
  "type": "article",
  "author": "SourceMaking",
  "why": "Pattern pages with intent, structure and checklists; second opinion to Refactoring.Guru.",
  "level": 1,
  "topics": [
   "patterns-creational",
   "patterns-structural",
   "patterns-behavioral",
   "lld-notification"
  ],
  "free": true,
  "tags": [
   "patterns",
   "lld",
   "reference"
  ]
 },
 {
  "id": "baeldung-solid",
  "title": "SOLID Principles (Baeldung)",
  "url": "https://www.baeldung.com/solid-principles",
  "type": "article",
  "author": "Baeldung",
  "why": "Short Java examples of each SOLID principle.",
  "level": 1,
  "topics": [
   "solid",
   "oop-principles"
  ],
  "free": true,
  "tags": [
   "article",
   "solid",
   "java"
  ]
 },
 {
  "id": "oracle-concurrency",
  "title": "Oracle Java Tutorials: Concurrency",
  "url": "https://docs.oracle.com/javase/tutorial/essential/concurrency/",
  "type": "docs",
  "author": "Oracle",
  "why": "Official tutorial on threads, synchronisation, locks and executors.",
  "level": 1,
  "topics": [
   "concurrency-basics",
   "lld-lru-cache",
   "lld-kv-store"
  ],
  "free": true,
  "tags": [
   "docs",
   "java",
   "concurrency"
  ]
 },
 {
  "id": "design-patterns-humans",
  "title": "Design Patterns for Humans",
  "url": "https://github.com/kamranahmedse/design-patterns-for-humans",
  "type": "repo",
  "author": "Kamran Ahmed",
  "why": "Plain-language pattern explanations with analogies; great before the formal references.",
  "level": 1,
  "topics": [
   "patterns-creational",
   "patterns-structural",
   "patterns-behavioral"
  ],
  "free": true,
  "tags": [
   "repo",
   "patterns",
   "beginner"
  ]
 },
 {
  "id": "java-design-patterns",
  "title": "iluwatar/java-design-patterns",
  "url": "https://github.com/iluwatar/java-design-patterns",
  "type": "repo",
  "author": "Ilkka Seppälä",
  "why": "Large collection of runnable Java implementations of patterns.",
  "level": 2,
  "topics": [
   "patterns-creational",
   "patterns-structural",
   "patterns-behavioral",
   "solid",
   "lld-logger",
   "lld-notification"
  ],
  "free": true,
  "tags": [
   "repo",
   "patterns",
   "java"
  ]
 },
 {
  "id": "python-patterns",
  "title": "faif/python-patterns",
  "url": "https://github.com/faif/python-patterns",
  "type": "repo",
  "author": "faif",
  "why": "Idiomatic Python versions of patterns if you code the LLD round in Python.",
  "level": 1,
  "topics": [
   "patterns-creational",
   "patterns-structural",
   "patterns-behavioral"
  ],
  "free": true,
  "tags": [
   "repo",
   "patterns",
   "python"
  ]
 },
 {
  "id": "awesome-lld",
  "title": "ashishps1/awesome-low-level-design",
  "url": "https://github.com/ashishps1/awesome-low-level-design",
  "type": "repo",
  "author": "Ashish Pratap Singh",
  "why": "Curated LLD problems with Java/Python solutions; compare your answer after attempting.",
  "level": 1,
  "topics": [
   "lld-interview-framework",
   "lld-parking-lot",
   "lld-bookmyshow",
   "lld-splitwise",
   "lld-food-ordering",
   "lld-elevator"
  ],
  "free": true,
  "tags": [
   "repo",
   "lld",
   "java"
  ],
  "must": true
 },
 {
  "id": "lld-primer",
  "title": "prasadgujar/low-level-design-primer",
  "url": "https://github.com/prasadgujar/low-level-design-primer",
  "type": "repo",
  "author": "Prasad Gujar",
  "why": "LLD primer with problem list and design-pattern notes.",
  "level": 1,
  "topics": [
   "lld-interview-framework",
   "oop-principles",
   "solid",
   "lld-chess",
   "lld-snake-ladder"
  ],
  "free": true,
  "tags": [
   "repo",
   "lld"
  ]
 },
 {
  "id": "system-design-primer",
  "title": "donnemartin/system-design-primer",
  "url": "https://github.com/donnemartin/system-design-primer",
  "type": "repo",
  "author": "Donne Martin",
  "why": "Most-starred system design resource; use the Anki decks and the case studies as revision material.",
  "level": 1,
  "topics": [
   "interview-framework",
   "core-concepts",
   "back-of-envelope",
   "load-balancing",
   "cs-pastebin",
   "cs-web-crawler"
  ],
  "free": true,
  "tags": [
   "repo",
   "primer",
   "flashcards"
  ],
  "must": true
 },
 {
  "id": "system-design-101",
  "title": "ByteByteGoHq/system-design-101",
  "url": "https://github.com/ByteByteGoHq/system-design-101",
  "type": "repo",
  "author": "ByteByteGo",
  "why": "Hundreds of diagrams explaining protocols, databases and architectures in one picture each.",
  "level": 1,
  "topics": [
   "core-concepts",
   "api-design-best-practices",
   "cache-strategies",
   "cloud-primitives"
  ],
  "free": true,
  "tags": [
   "repo",
   "visual",
   "cheatsheet"
  ],
  "must": true
 },
 {
  "id": "awesome-scalability",
  "title": "binhnguyennus/awesome-scalability",
  "url": "https://github.com/binhnguyennus/awesome-scalability",
  "type": "repo",
  "author": "Binh Nguyen",
  "why": "Organised list of real architecture articles by company and by topic.",
  "level": 2,
  "topics": [
   "tradeoff-thinking",
   "cs-twitter",
   "cs-uber",
   "pattern-to-problem-map"
  ],
  "free": true,
  "tags": [
   "repo",
   "scalability",
   "blogs"
  ]
 },
 {
  "id": "checkcheckzz-sdi",
  "title": "checkcheckzz/system-design-interview",
  "url": "https://github.com/checkcheckzz/system-design-interview",
  "type": "repo",
  "author": "checkcheckzz",
  "why": "Collection of design questions, articles and videos.",
  "level": 2,
  "topics": [
   "interview-framework",
   "mock-interview-playbook",
   "final-week-revision"
  ],
  "free": true,
  "tags": [
   "repo",
   "interview"
  ]
 },
 {
  "id": "karan-system-design",
  "title": "karanpratapsingh/system-design",
  "url": "https://github.com/karanpratapsingh/system-design",
  "type": "repo",
  "author": "Karan Pratap Singh",
  "why": "Free handbook-style notes plus designs for URL shortener, WhatsApp, Twitter, Netflix and Uber.",
  "level": 1,
  "topics": [
   "core-concepts",
   "load-balancing",
   "sharding-partitioning",
   "cs-url-shortener",
   "cs-twitter",
   "vertical-vs-horizontal"
  ],
  "free": true,
  "tags": [
   "repo",
   "concepts"
  ]
 },
 {
  "id": "engineering-blogs",
  "title": "kilimchoi/engineering-blogs",
  "url": "https://github.com/kilimchoi/engineering-blogs",
  "type": "repo",
  "author": "kilimchoi",
  "why": "Huge directory of company engineering blogs; bookmark the ones for your target employers.",
  "level": 2,
  "topics": [
   "tradeoff-thinking"
  ],
  "free": true,
  "tags": [
   "repo",
   "blogs"
  ]
 },
 {
  "id": "shashank-system-design",
  "title": "shashank88/system_design",
  "url": "https://github.com/shashank88/system_design",
  "type": "repo",
  "author": "shashank88",
  "why": "Compact notes and case study index.",
  "level": 2,
  "topics": [
   "interview-framework",
   "core-concepts"
  ],
  "free": true,
  "tags": [
   "repo",
   "notes"
  ]
 },
 {
  "id": "awesome-distributed-systems",
  "title": "theanalyst/awesome-distributed-systems",
  "url": "https://github.com/theanalyst/awesome-distributed-systems",
  "type": "repo",
  "author": "theanalyst",
  "why": "Curated reading list for distributed systems theory and practice.",
  "level": 3,
  "topics": [
   "distributed-fundamentals",
   "consensus-raft-paxos"
  ],
  "free": true,
  "tags": [
   "repo",
   "distributed"
  ]
 },
 {
  "id": "awesome-software-architecture",
  "title": "mehdihadeli/awesome-software-architecture",
  "url": "https://github.com/mehdihadeli/awesome-software-architecture",
  "type": "repo",
  "author": "Mehdi Hadeli",
  "why": "Architecture articles by pattern: microservices, DDD, CQRS, events.",
  "level": 2,
  "topics": [
   "monolith-vs-microservices",
   "domain-driven-design",
   "event-driven-architecture"
  ],
  "free": true,
  "tags": [
   "repo",
   "architecture"
  ]
 },
 {
  "id": "build-your-own-x",
  "title": "codecrafters-io/build-your-own-x",
  "url": "https://github.com/codecrafters-io/build-your-own-x",
  "type": "repo",
  "author": "CodeCrafters",
  "why": "Tutorials for building a Redis, database or Git yourself; best way to make concepts stick.",
  "level": 2,
  "topics": [
   "distributed-fundamentals",
   "lld-kv-store"
  ],
  "free": true,
  "tags": [
   "repo",
   "projects"
  ]
 },
 {
  "id": "mit-6824",
  "title": "MIT 6.824/6.5840 Distributed Systems",
  "url": "https://pdos.csail.mit.edu/6.824/",
  "type": "course",
  "author": "Robert Morris, MIT",
  "why": "Lecture notes, papers and Raft labs; the best deep course if you have time for it.",
  "level": 3,
  "topics": [
   "consensus-raft-paxos",
   "replication",
   "distributed-fundamentals",
   "consistency-models"
  ],
  "free": true,
  "tags": [
   "course",
   "lectures",
   "labs"
  ],
  "must": true
 },
 {
  "id": "kleppmann-lectures",
  "title": "Distributed Systems lecture series (Cambridge)",
  "url": "https://martin.kleppmann.com/2020/11/18/distributed-systems-and-elliptic-curves.html",
  "type": "course",
  "author": "Martin Kleppmann",
  "why": "Announcement and links to the free 8-lecture video series and notes; ideal companion to DDIA.",
  "level": 2,
  "topics": [
   "distributed-fundamentals",
   "time-and-clocks",
   "replication-lag-patterns",
   "consensus-raft-paxos",
   "crdts"
  ],
  "free": true,
  "tags": [
   "course",
   "video",
   "distributed"
  ]
 },
 {
  "id": "cmu-15445",
  "title": "CMU 15-445/645 Intro to Database Systems",
  "url": "https://15445.courses.cs.cmu.edu/",
  "type": "course",
  "author": "Andy Pavlo",
  "why": "Free lecture videos on storage, indexing, concurrency control and recovery.",
  "level": 2,
  "topics": [
   "indexing",
   "b-tree-vs-lsm",
   "transactions-acid",
   "isolation-levels-mvcc"
  ],
  "free": true,
  "tags": [
   "course",
   "database",
   "lectures"
  ],
  "must": true
 },
 {
  "id": "cmu-15721",
  "title": "CMU 15-721 Advanced Database Systems",
  "url": "https://15721.courses.cs.cmu.edu/",
  "type": "course",
  "author": "Andy Pavlo",
  "why": "In-memory, columnar and MVCC internals with paper readings.",
  "level": 3,
  "topics": [
   "olap-data-warehouse",
   "isolation-levels-mvcc",
   "b-tree-vs-lsm"
  ],
  "free": true,
  "tags": [
   "course",
   "database",
   "advanced"
  ]
 },
 {
  "id": "cmu-db-youtube",
  "title": "CMU Database Group (YouTube)",
  "url": "https://www.youtube.com/@CMUDatabaseGroup",
  "type": "video",
  "author": "CMU Database Group",
  "why": "Channel with all course lectures and database seminar talks.",
  "level": 2,
  "topics": [
   "indexing",
   "b-tree-vs-lsm",
   "transactions-acid"
  ],
  "free": true,
  "tags": [
   "video",
   "database"
  ]
 },
 {
  "id": "gaurav-sen",
  "title": "Gaurav Sen (YouTube)",
  "url": "https://www.youtube.com/@gkcs",
  "type": "video",
  "author": "Gaurav Sen",
  "why": "Whiteboard-style walkthroughs on consistent hashing, designs and interview technique; popular in the Indian market.",
  "level": 1,
  "topics": [
   "interview-framework",
   "cs-url-shortener",
   "consistent-hashing",
   "cs-chat-system",
   "common-mistakes"
  ],
  "free": true,
  "tags": [
   "video",
   "interview",
   "india"
  ],
  "must": true
 },
 {
  "id": "hussein-nasser",
  "title": "Hussein Nasser (YouTube)",
  "url": "https://www.youtube.com/@hnasr",
  "type": "video",
  "author": "Hussein Nasser",
  "why": "Back-end engineering deep dives on protocols, proxies and database internals.",
  "level": 2,
  "topics": [
   "tcp-udp",
   "http-evolution",
   "https-tls",
   "indexing",
   "realtime-comms"
  ],
  "free": true,
  "tags": [
   "video",
   "backend",
   "networking",
   "databases"
  ]
 },
 {
  "id": "bytebytego-yt",
  "title": "ByteByteGo (YouTube)",
  "url": "https://www.youtube.com/@ByteByteGo",
  "type": "video",
  "author": "Alex Xu & Sahn Lam",
  "why": "Short animated explainers of common system design topics; good for first exposure.",
  "level": 1,
  "topics": [
   "core-concepts",
   "api-design-best-practices",
   "cache-strategies",
   "tradeoff-cheat-sheet"
  ],
  "free": true,
  "tags": [
   "video",
   "visual"
  ]
 },
 {
  "id": "bytebytego-newsletter",
  "title": "ByteByteGo Newsletter",
  "url": "https://blog.bytebytego.com/",
  "type": "article",
  "author": "Alex Xu",
  "why": "Weekly diagram-rich posts on systems and real company architectures.",
  "level": 1,
  "topics": [
   "core-concepts",
   "cs-url-shortener"
  ],
  "free": true,
  "tags": [
   "blog",
   "newsletter"
  ]
 },
 {
  "id": "neetcode-sd",
  "title": "NeetCode System Design for Beginners",
  "url": "https://neetcode.io/courses/system-design-for-beginners",
  "type": "course",
  "author": "NeetCode",
  "why": "Beginner course focused on fundamentals and a repeatable approach.",
  "level": 1,
  "topics": [
   "core-concepts",
   "interview-framework"
  ],
  "free": false,
  "tags": [
   "course",
   "beginner"
  ]
 },
 {
  "id": "neetcode-yt",
  "title": "NeetCode (YouTube)",
  "url": "https://www.youtube.com/@NeetCode",
  "type": "video",
  "author": "NeetCode",
  "why": "Free DSA and system design explainers.",
  "level": 1,
  "topics": [
   "interview-framework"
  ],
  "free": true,
  "tags": [
   "video",
   "interview"
  ]
 },
 {
  "id": "tech-dummies",
  "title": "Tech Dummies Narendra L (YouTube)",
  "url": "https://www.youtube.com/@TechDummiesNarendraL",
  "type": "video",
  "author": "Narendra L",
  "why": "Detailed Indian-English explainers of Kafka, Hotstar, WhatsApp style scale; good for depth.",
  "level": 2,
  "topics": [
   "cs-url-shortener",
   "kafka-deep-dive",
   "distributed-fundamentals"
  ],
  "free": true,
  "tags": [
   "video",
   "india",
   "deep-dive"
  ]
 },
 {
  "id": "interviewready",
  "title": "InterviewReady",
  "url": "https://interviewready.io/",
  "type": "course",
  "author": "Gaurav Sen",
  "why": "Gaurav Sen's structured paid system design course with feedback.",
  "level": 2,
  "topics": [
   "interview-framework",
   "cs-news-feed",
   "cs-youtube-netflix"
  ],
  "free": false,
  "tags": [
   "course",
   "interview",
   "india"
  ]
 },
 {
  "id": "jordan-no-life",
  "title": "Jordan Has No Life (YouTube)",
  "url": "https://www.youtube.com/@jordanhasnolife5163",
  "type": "video",
  "author": "Jordan",
  "why": "Long, dense design walkthroughs with deep trade-off discussion for senior levels.",
  "level": 3,
  "topics": [
   "sharding-partitioning",
   "kafka-deep-dive",
   "stream-processing",
   "cs-news-feed",
   "cs-video-conferencing"
  ],
  "free": true,
  "tags": [
   "video",
   "deep-dive"
  ]
 },
 {
  "id": "sed",
  "title": "Software Engineering Daily",
  "url": "https://softwareengineeringdaily.com/",
  "type": "article",
  "author": "Software Engineering Daily",
  "why": "Podcast of interviews with engineers about real systems; listen during commutes.",
  "level": 2,
  "topics": [
   "tradeoff-thinking",
   "cloud-primitives"
  ],
  "free": true,
  "tags": [
   "podcast"
  ]
 },
 {
  "id": "infoq-architecture",
  "title": "InfoQ Architecture & Design",
  "url": "https://www.infoq.com/architecture-design/",
  "type": "article",
  "author": "InfoQ",
  "why": "News and conference talks (QCon) on architecture; search for a technology to see real talks.",
  "level": 2,
  "topics": [
   "monolith-vs-microservices",
   "event-driven-architecture",
   "tradeoff-thinking"
  ],
  "free": true,
  "tags": [
   "news",
   "talks"
  ]
 },
 {
  "id": "infoq-presentations",
  "title": "InfoQ Presentations",
  "url": "https://www.infoq.com/presentations/",
  "type": "video",
  "author": "InfoQ",
  "why": "Searchable archive of QCon talks by Netflix, Uber, LinkedIn engineers.",
  "level": 3,
  "topics": [
   "cs-twitter",
   "cs-uber",
   "multi-region-architecture"
  ],
  "free": true,
  "tags": [
   "video",
   "talks"
  ]
 },
 {
  "id": "hello-interview",
  "title": "Hello Interview System Design in a Hurry",
  "url": "https://www.hellointerview.com/learn/system-design/in-a-hurry/introduction",
  "type": "article",
  "author": "Hello Interview",
  "why": "Concise delivery framework plus problem breakdowns written by ex-interviewers.",
  "level": 1,
  "topics": [
   "interview-framework",
   "requirements-gathering",
   "sde2-expectations",
   "cs-url-shortener",
   "cs-ticket-booking",
   "common-mistakes"
  ],
  "free": true,
  "tags": [
   "article",
   "interview"
  ],
  "must": true
 },
 {
  "id": "codemia",
  "title": "Codemia System Design Practice",
  "url": "https://codemia.io/",
  "type": "tool",
  "author": "Codemia",
  "why": "Practice platform with prompts and AI feedback on designs (free tier).",
  "level": 2,
  "topics": [
   "mock-interview-playbook",
   "cs-url-shortener",
   "final-week-revision"
  ],
  "free": false,
  "tags": [
   "tool",
   "practice"
  ]
 },
 {
  "id": "designgurus",
  "title": "DesignGurus (Grokking courses)",
  "url": "https://www.designgurus.io/",
  "type": "course",
  "author": "DesignGurus",
  "why": "Grokking the System Design Interview and coding patterns courses.",
  "level": 1,
  "topics": [
   "interview-framework",
   "core-concepts"
  ],
  "free": false,
  "tags": [
   "course",
   "interview"
  ]
 },
 {
  "id": "educative-modern-sdi",
  "title": "Grokking the Modern System Design Interview",
  "url": "https://www.educative.io/courses/grokking-modern-system-design-interview-for-engineers-managers",
  "type": "course",
  "author": "Educative",
  "why": "Text-based course by ex-Meta engineers covering building blocks and problems.",
  "level": 2,
  "topics": [
   "interview-framework",
   "cs-youtube-netflix",
   "cs-payment-system",
   "cs-ticket-booking"
  ],
  "free": false,
  "tags": [
   "course",
   "interview"
  ]
 },
 {
  "id": "systemdesign-one",
  "title": "systemdesign.one",
  "url": "https://systemdesign.one/",
  "type": "article",
  "author": "Neo Kim",
  "why": "Newsletter with long illustrated articles on scaling and real systems.",
  "level": 2,
  "topics": [
   "core-concepts",
   "cs-news-feed",
   "cs-chat-system"
  ],
  "free": true,
  "tags": [
   "blog",
   "newsletter"
  ]
 },
 {
  "id": "arpit-bhayani",
  "title": "Arpit Bhayani's Blog",
  "url": "https://arpitbhayani.me/blogs",
  "type": "article",
  "author": "Arpit Bhayani",
  "why": "Short, original deep dives on data structures and DB internals by an Indian engineer-educator.",
  "level": 3,
  "topics": [
   "probabilistic-structures",
   "b-tree-vs-lsm",
   "cache-eviction",
   "consistent-hashing"
  ],
  "free": true,
  "tags": [
   "blog",
   "india",
   "deep-dive"
  ]
 },
 {
  "id": "gfg-system-design",
  "title": "GeeksforGeeks System Design Tutorial",
  "url": "https://www.geeksforgeeks.org/system-design-tutorial/",
  "type": "article",
  "author": "GeeksforGeeks",
  "why": "Broad index of HLD and LLD topics and past interview questions; use for breadth, not depth.",
  "level": 1,
  "topics": [
   "core-concepts",
   "lld-interview-framework",
   "solid"
  ],
  "free": true,
  "tags": [
   "tutorial",
   "india",
   "beginner"
  ]
 },
 {
  "id": "interviewbit-sd",
  "title": "InterviewBit System Design",
  "url": "https://www.interviewbit.com/courses/system-design/",
  "type": "course",
  "author": "InterviewBit",
  "why": "Free structured system design course widely used in India.",
  "level": 1,
  "topics": [
   "core-concepts",
   "interview-framework"
  ],
  "free": true,
  "tags": [
   "course",
   "india"
  ]
 },
 {
  "id": "swiggy-bytes",
  "title": "Swiggy Bytes (engineering blog)",
  "url": "https://medium.com/swiggy-bits-and-bytes",
  "type": "article",
  "author": "Swiggy Engineering",
  "why": "Real delivery, search and ETA systems from an Indian scale-up; ties to the food delivery case study.",
  "level": 2,
  "topics": [
   "cs-food-delivery",
   "geospatial-indexing",
   "cs-notification-system"
  ],
  "free": true,
  "tags": [
   "blog",
   "india",
   "swiggy"
  ]
 },
 {
  "id": "flipkart-tech",
  "title": "Flipkart Engineering Blog",
  "url": "https://blog.flipkart.tech/",
  "type": "article",
  "author": "Flipkart Engineering",
  "why": "Big Billion Days scaling, search and supply chain; relevant to flash sale designs.",
  "level": 2,
  "topics": [
   "cs-flash-sale",
   "cs-search-engine",
   "caching-fundamentals"
  ],
  "free": true,
  "tags": [
   "blog",
   "india",
   "flipkart"
  ]
 },
 {
  "id": "razorpay-engineering",
  "title": "Razorpay Engineering",
  "url": "https://engineering.razorpay.com/",
  "type": "article",
  "author": "Razorpay Engineering",
  "why": "Payments gateway reliability and scaling posts from India.",
  "level": 2,
  "topics": [
   "cs-payment-system",
   "idempotency-exactly-once",
   "cs-digital-wallet"
  ],
  "free": true,
  "tags": [
   "blog",
   "india",
   "payments"
  ]
 },
 {
  "id": "zerodha-tech",
  "title": "Zerodha Tech",
  "url": "https://zerodha.tech/",
  "type": "article",
  "author": "Zerodha",
  "why": "Lean Postgres-centred architecture of a broker handling market-open spikes.",
  "level": 2,
  "topics": [
   "cs-stock-exchange",
   "cs-leaderboard",
   "db-selection-guide"
  ],
  "free": true,
  "tags": [
   "blog",
   "india",
   "trading"
  ]
 },
 {
  "id": "npci-upi",
  "title": "UPI Product Overview (NPCI)",
  "url": "https://www.npci.org.in/what-we-do/upi/product-overview",
  "type": "docs",
  "author": "NPCI",
  "why": "Official description of UPI participants and flow; context for payment-system questions in India.",
  "level": 1,
  "topics": [
   "cs-payment-system",
   "cs-digital-wallet"
  ],
  "free": true,
  "tags": [
   "docs",
   "india",
   "payments",
   "upi"
  ]
 }
]);
