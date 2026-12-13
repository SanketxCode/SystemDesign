SDH.addTopic({
  id: 'cloud-primitives',
  track: 'architecture',
  kind: 'cheatsheet',
  title: 'Cloud Primitives Cheat Sheet (AWS/GCP/Azure Mapping)',
  subtitle: 'The generic building blocks of every design and the managed services that implement them on the three big clouds.',
  level: 1,
  minutes: 20,
  importance: 2,
  tags: ['aws', 'gcp', 'azure', 'cloud', 'cheat-sheet', 'building-blocks', 'managed-services'],
  prereqs: ['core-concepts'],
  related: ['serverless', 'object-storage', 'message-queues', 'pub-sub', 'kafka-deep-dive', 'sql-vs-nosql', 'nosql-types', 'caching-fundamentals', 'cdn', 'load-balancing', 'api-gateway', 'search-engines', 'olap-data-warehouse', 'authn-authz', 'multi-region-architecture'],
  summary: 'System design interviews talk in generic building blocks (object store, queue, cache, load balancer) while real teams buy them as named cloud services. This cheat sheet maps each primitive to the AWS, Google Cloud and Azure service, notes what differs in behaviour, and tells you how to name them in an interview without drowning in product names. Service names change; verify against current documentation before relying on one.',
  sections: [
    {
      id: 'how-to-use',
      title: 'How to use this sheet',
      blocks: [
        { t: 'p', text: "In an interview, draw **generic boxes** first: object store, queue, cache, relational database, search index. Name a concrete product only when asked, or when its specific behaviour is the point (DynamoDB's single-digit-millisecond key-value access, Kafka's partitioned log, Spanner's global consistency). Naming one cloud's service for every box, in a candidate whose experience is another cloud, reads as memorised. Naming the right **primitive** and its trade-offs reads as understanding." },
        { t: 'p', text: "Use the tables below as a translation layer: if you know AWS and the interviewer's company runs on GCP, you can say 'I would use a managed key-value store, DynamoDB on AWS or Bigtable and Firestore on GCP'. Equivalence is **approximate**: the services differ in consistency, limits, pricing model and operations, and the notes column flags the differences that matter for design." },
        { t: 'callout', kind: 'warn', title: 'Names change', text: "Cloud providers rename and retire products regularly. Examples: Azure Active Directory became Microsoft Entra ID; Azure Cognitive Search became Azure AI Search; Google Cloud Functions was folded into Cloud Run as 'Cloud Run functions'; AWS has announced the retirement of App Mesh; Azure's Redis offering is moving toward Azure Managed Redis. The tables use the names we are confident were current at the time of writing, with hedges where change is in progress. Always check the docs, and in an interview it is fine to say 'the AWS equivalent of that is called ...' with a small hedge." },
        { t: 'diagram', dir: 'LR', caption: 'A generic request path with the primitive names used in this sheet. Replace each box with the provider\'s product.', nodes: [
          { id: 'u', label: 'Users', kind: 'client' },
          { id: 'dns', label: 'DNS', kind: 'dns' },
          { id: 'cdn', label: 'CDN', kind: 'cdn' },
          { id: 'lb', label: 'Load balancer / API gateway', kind: 'lb' },
          { id: 'app', label: 'Compute', kind: 'service', sub: 'VMs, containers, functions' },
          { id: 'cache', label: 'Cache', kind: 'cache' },
          { id: 'db', label: 'Relational / NoSQL DB', kind: 'db' },
          { id: 'q', label: 'Queue / stream', kind: 'queue' },
          { id: 'obj', label: 'Object store', kind: 'storage' }
        ], edges: [
          { from: 'u', to: 'dns' },
          { from: 'u', to: 'cdn' },
          { from: 'cdn', to: 'lb', label: 'cache miss' },
          { from: 'lb', to: 'app' },
          { from: 'app', to: 'cache' },
          { from: 'app', to: 'db' },
          { from: 'app', to: 'q', label: 'async work' },
          { from: 'app', to: 'obj', label: 'blobs' }
        ] }
      ]
    },
    {
      id: 'compute-network',
      title: 'Compute, containers and networking',
      blocks: [
        { t: 'table', head: ['Primitive', 'AWS', 'Google Cloud', 'Azure', 'Design notes'], rows: [
          ['Virtual machines', 'EC2', 'Compute Engine', 'Virtual Machines', 'The base layer; autoscaling groups (AWS), managed instance groups (GCP), scale sets (Azure) add elasticity ([[auto-scaling]])'],
          ['Container orchestration (Kubernetes)', 'EKS', 'GKE', 'AKS', 'Managed control plane; you still run worker capacity (or use the autopilot-style modes)'],
          ['Proprietary container orchestration', 'ECS (on EC2 or Fargate)', '-', '-', 'AWS-specific, simpler than Kubernetes'],
          ['Serverless containers', 'Fargate (with ECS or EKS), App Runner', 'Cloud Run', 'Container Apps', 'Run a container without managing nodes; some scale to zero ([[serverless]])'],
          ['Functions (FaaS)', 'Lambda', 'Cloud Run functions (formerly Cloud Functions)', 'Azure Functions', 'Event-driven short-lived code; limits on duration and memory differ by provider'],
          ['Batch compute', 'AWS Batch', 'Batch', 'Azure Batch', 'Queue of jobs scheduled onto managed compute'],
          ['Layer 7 load balancer', 'Application Load Balancer', 'External/Internal Application Load Balancer (Cloud Load Balancing)', 'Application Gateway (regional); Front Door (global)', 'Path and host routing, TLS termination ([[load-balancing]])'],
          ['Layer 4 load balancer', 'Network Load Balancer', 'Network / passthrough Load Balancer', 'Azure Load Balancer', 'TCP/UDP, very high throughput, static IPs'],
          ['Global traffic entry', 'CloudFront, Global Accelerator, Route 53', 'Global external Application Load Balancer (anycast IP)', 'Front Door, Traffic Manager (DNS-based)', 'Anycast vs DNS-based steering: see [[multi-region-architecture]]'],
          ['DNS', 'Route 53', 'Cloud DNS', 'Azure DNS', 'Weighted, latency, geo and failover routing policies differ by provider ([[dns]])'],
          ['CDN', 'CloudFront', 'Cloud CDN, Media CDN', 'Azure Front Door (CDN capabilities), Azure CDN (older SKUs being retired)', 'Edge caching of static and cacheable dynamic content ([[cdn]])'],
          ['API gateway', 'Amazon API Gateway (REST, HTTP, WebSocket APIs)', 'API Gateway, Apigee (full API management)', 'API Management', 'Auth, throttling, transformation, usage plans ([[api-gateway]])'],
          ['Virtual network', 'VPC (subnets per AZ)', 'VPC (global; subnets are regional)', 'Virtual Network (VNet)', 'GCP VPCs span regions; AWS and Azure networks are regional'],
          ['Private connectivity to on-premises', 'Direct Connect', 'Cloud Interconnect', 'ExpressRoute', 'Dedicated links for predictable latency and bandwidth'],
          ['Service-to-service networking / mesh', 'VPC Lattice, ECS Service Connect (App Mesh reached end of support in September 2026)', 'Cloud Service Mesh (Istio-based)', 'Istio-based add-on for AKS', 'See [[service-mesh]]; verify current names']
        ], caption: 'Compute and network. Equivalents are approximate; check limits and pricing models.' }
      ]
    },
    {
      id: 'data',
      title: 'Storage and databases',
      blocks: [
        { t: 'table', head: ['Primitive', 'AWS', 'Google Cloud', 'Azure', 'Design notes'], rows: [
          ['Object store', 'S3', 'Cloud Storage', 'Blob Storage (in a Storage Account)', 'Flat keyspace of immutable blobs, very high durability, cheap; S3 offers strong read-after-write consistency ([[object-storage]])'],
          ['Block volumes', 'EBS', 'Persistent Disk / Hyperdisk', 'Managed Disks', 'Attach to one VM (mostly); zonal'],
          ['Shared file system', 'EFS (NFS), FSx', 'Filestore', 'Azure Files', 'POSIX or SMB shared file semantics for lift-and-shift'],
          ['Relational (managed MySQL/PostgreSQL, etc.)', 'RDS; Aurora (MySQL- and PostgreSQL-compatible)', 'Cloud SQL; AlloyDB (PostgreSQL-compatible)', 'Azure SQL Database; Azure Database for PostgreSQL / MySQL', 'Single-primary with read replicas and multi-AZ failover ([[replication]], [[relational-modeling]])'],
          ['Globally distributed relational', 'Aurora Global Database (single writer region); Aurora DSQL (newer, multi-region active-active; verify status)', 'Spanner', 'No direct Spanner equivalent; Cosmos DB offers multi-region writes with tunable consistency (non-relational)', 'Spanner provides externally consistent multi-region transactions; Aurora Global is async cross-region ([[multi-region-architecture]])'],
          ['Key-value / wide NoSQL', 'DynamoDB', 'Bigtable (wide-column); Firestore (document)', 'Cosmos DB (NoSQL API); Table Storage', 'Partition-key access, horizontal scaling by design; DynamoDB single-digit-ms reads; Bigtable for huge sequential/time-series ([[nosql-types]])'],
          ['Document store', 'DocumentDB (MongoDB-compatible); DynamoDB', 'Firestore; MongoDB Atlas on GCP (third party)', 'Cosmos DB (NoSQL and MongoDB APIs)', 'Flexible schema, secondary indexes'],
          ['In-memory cache', 'ElastiCache (Redis OSS/Valkey, Memcached); MemoryDB (durable Redis-compatible)', 'Memorystore (Redis/Valkey, Memcached)', 'Azure Cache for Redis, moving to Azure Managed Redis (verify)', 'Sub-millisecond reads; cluster mode for sharding ([[distributed-cache]], [[caching-fundamentals]])'],
          ['Search', 'OpenSearch Service (Elasticsearch fork); CloudSearch (legacy)', 'No first-party Elasticsearch; Vertex AI Search for managed search, or Elastic Cloud on GCP (third party)', 'Azure AI Search (formerly Cognitive Search)', 'Inverted index with relevance ranking ([[search-engines]])'],
          ['Data warehouse (OLAP)', 'Redshift (clusters and serverless)', 'BigQuery (serverless)', 'Azure Synapse Analytics; Microsoft Fabric', 'Columnar, massively parallel analytics ([[olap-data-warehouse]])'],
          ['Time-series', 'Timestream', 'Bigtable or BigQuery patterns; Cloud Monitoring for metrics', 'Azure Data Explorer', 'Specialised engines for append-heavy timestamped data ([[time-series-dbs]])'],
          ['Data lake query', 'Athena (over S3), Lake Formation', 'BigQuery external tables, Dataproc', 'Synapse serverless, Data Lake Storage Gen2', 'Query files in object storage in place']
        ], caption: 'Storage and databases. For a decision guide see [[sql-vs-nosql]] and [[db-selection-guide]].' },
        { t: 'h', text: 'Behavioural differences that matter in a design' },
        { t: 'list', ordered: false, items: [
          "**S3 / GCS / Blob:** all three now give strong read-after-write consistency for objects (S3 since December 2020, including listings); cross-region replication is still asynchronous. None supports in-place partial updates; you replace whole objects. Multipart upload and pre-signed URLs are the standard way to upload large files directly from clients.",
          "**DynamoDB:** you design tables from access patterns; a partition key spreads load and a hot key throttles; on-demand versus provisioned capacity; global tables replicate multi-active with last-writer-wins ([[sharding-partitioning]]).",
          "**Aurora:** a MySQL- or PostgreSQL-compatible engine with a distributed storage layer that keeps six copies across three availability zones; failover within a region is fast, cross-region needs Global Database.",
          "**Spanner:** relational API with horizontal scaling and synchronous replication across zones or regions; strongest consistency model of the managed options, at higher cost and with schema design constraints (interleaving, key choice).",
          "**Cosmos DB:** multiple APIs (NoSQL, MongoDB, Cassandra, Gremlin, Table) and five tunable consistency levels from strong to eventual ([[consistency-models]]).",
          "**BigQuery:** serverless, you pay by data scanned or by reserved slots; partition and cluster tables to control cost. Redshift: you size clusters or use serverless RPUs.",
          "**Caches:** managed Redis offers failover and cluster sharding but is not a durable system of record (MemoryDB is the exception, designed for durability)."
        ] }
      ]
    },
    {
      id: 'messaging-ops',
      title: 'Messaging, streaming, security and operations',
      blocks: [
        { t: 'table', head: ['Primitive', 'AWS', 'Google Cloud', 'Azure', 'Design notes'], rows: [
          ['Message queue (point-to-point)', 'SQS (standard and FIFO)', 'Cloud Tasks (task dispatch); Pub/Sub with pull subscriptions', 'Service Bus queues; Storage Queues', 'Competing consumers, visibility timeout and dead-letter queues; SQS standard is at-least-once with best-effort ordering ([[message-queues]])'],
          ['Pub/sub fan-out', 'SNS', 'Pub/Sub', 'Service Bus topics; Event Grid', 'Many subscribers per topic; SNS often fans out into SQS queues ([[pub-sub]])'],
          ['Event bus and routing', 'EventBridge', 'Eventarc', 'Event Grid', 'Rule-based routing of events between services and SaaS sources ([[event-driven-architecture]])'],
          ['Streaming log', 'Kinesis Data Streams; MSK (managed Apache Kafka)', 'Pub/Sub (ordered with ordering keys); Managed Service for Apache Kafka', 'Event Hubs (with a Kafka-compatible endpoint)', 'Partitioned, replayable logs; Kinesis shard handles about 1 MB/s in and 2 MB/s out ([[kafka-deep-dive]])'],
          ['Stream processing', 'Managed Service for Apache Flink; Kinesis analytics; Lambda consumers', 'Dataflow (Apache Beam)', 'Stream Analytics; Fabric and Databricks options', 'Windows, joins and stateful processing ([[stream-processing]])'],
          ['Workflow orchestration', 'Step Functions', 'Workflows; Cloud Composer (Apache Airflow)', 'Logic Apps; Durable Functions', 'Sagas and durable multi-step flows ([[saga-pattern]], [[task-scheduling-workflows]])'],
          ['Secrets', 'Secrets Manager; Systems Manager Parameter Store', 'Secret Manager', 'Key Vault (secrets, keys, certificates)', 'Rotation, access by IAM, audit logging'],
          ['Key management (KMS)', 'KMS (and CloudHSM)', 'Cloud KMS (and Cloud HSM)', 'Key Vault / Managed HSM', 'Envelope encryption: data keys wrapped by master keys ([[security-fundamentals]])'],
          ['Identity and access (workloads and staff)', 'IAM (roles, policies); IAM Identity Center', 'Cloud IAM', 'Microsoft Entra ID with Azure RBAC (managed identities for workloads)', 'Least privilege, short-lived credentials via roles or managed identities ([[authn-authz]])'],
          ['Customer identity (end-user login)', 'Cognito', 'Identity Platform / Firebase Authentication', 'Entra External ID (successor to Azure AD B2C; verify)', 'Sign-up, OIDC and social login for your app\'s users'],
          ['Email, push, SMS', 'SES, SNS mobile push, End User Messaging', 'Firebase Cloud Messaging (push); third-party email', 'Communication Services, Notification Hubs', 'Notification delivery ([[cs-notification-system]])'],
          ['Monitoring, logging, tracing', 'CloudWatch, X-Ray, CloudTrail (audit)', 'Cloud Monitoring, Cloud Logging, Cloud Trace, Audit Logs', 'Azure Monitor, Application Insights, Activity Log', 'The three pillars; see [[observability]]'],
          ['Container registry', 'ECR', 'Artifact Registry', 'Azure Container Registry', 'Image storage and scanning'],
          ['Infrastructure as code (native)', 'CloudFormation, CDK', 'Deployment Manager (being replaced), Infrastructure Manager; Terraform widely used', 'ARM templates, Bicep', 'Terraform and OpenTofu work across all three']
        ], caption: 'Messaging, streaming, security and operations.' },
        { t: 'h', text: 'Semantics worth remembering' },
        { t: 'list', ordered: false, items: [
          "**Queue vs topic vs log:** a **queue** delivers each message to one consumer and deletes it on ack (SQS, Service Bus queues). A **topic** pushes a copy to every subscriber (SNS, Pub/Sub, Event Grid). A **log** keeps ordered, replayable records per partition and consumers track their offset (Kinesis, Kafka, Event Hubs). Mixing them up is the most common interview slip ([[delivery-semantics]]).",
          "**Ordering:** SQS standard and plain Pub/Sub give no strict ordering; SQS FIFO (message group ids), Pub/Sub ordering keys, Service Bus sessions and per-partition order in logs give ordering within a key.",
          "**Delivery:** assume at-least-once everywhere and design idempotent consumers ([[idempotency-exactly-once]]); FIFO queues and Service Bus offer duplicate detection windows, not true end-to-end exactly-once.",
          "**Limits matter:** message size (SQS allows up to 1 MiB per message since August 2025, previously 256 KiB; larger payloads go to S3 with a pointer), throughput per shard or partition, and retention windows differ. Check them when the design depends on them.",
          "**IAM model:** AWS and GCP attach roles and policies to resources and principals; Azure uses Entra ID with role-based access at scopes (subscription, resource group, resource). Workloads should authenticate with **roles or managed identities**, not long-lived keys."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews: choosing and naming primitives',
      blocks: [
        { t: 'p', text: "Interviewers care that you choose the right **kind** of storage, queue or database for the access pattern, and can justify it. A product name is a bonus, never a substitute. The mapping below is a compact decision guide." },
        { t: 'table', head: ['If you need...', 'Reach for the primitive...', 'Typical product', 'Because'], rows: [
          ['Store user uploads, images, videos, backups', 'Object store + CDN', 'S3 / Cloud Storage / Blob + CloudFront / Cloud CDN / Front Door', 'Cheap, durable, scales without limit; serve through a CDN; upload via pre-signed URLs'],
          ['Look up by key at huge scale, simple access pattern', 'Key-value / wide-column store', 'DynamoDB / Bigtable / Cosmos DB', 'Horizontally partitioned, predictable latency; design keys from access patterns'],
          ['Transactions, joins, constraints, moderate scale', 'Relational database', 'Aurora or RDS / Cloud SQL or AlloyDB / Azure SQL', 'Mature ACID model; scale reads with replicas, then shard ([[sharding-partitioning]])'],
          ['Relational semantics across continents', 'Globally distributed SQL', 'Spanner (or CockroachDB)', 'Consensus replication, strong consistency; pays cross-region latency'],
          ['Cut read latency and database load', 'Cache', 'ElastiCache / Memorystore / Azure Cache for Redis', 'Sub-millisecond reads; needs an invalidation plan ([[cache-strategies]])'],
          ['Decouple a slow task from the request', 'Queue + workers', 'SQS + Lambda or containers / Pub/Sub / Service Bus', 'Absorbs bursts, retries, DLQ'],
          ['Notify many independent consumers', 'Pub/sub topic', 'SNS (+ SQS) / Pub/Sub / Event Grid or Service Bus topics', 'Fan-out and loose coupling'],
          ['High-volume ordered event feed with replay', 'Partitioned log', 'Kafka (MSK) / Kinesis / Event Hubs', 'Retention and replay, many consumer groups'],
          ['Full-text search, filters, ranking', 'Search index', 'OpenSearch / Azure AI Search / Elastic', 'Inverted index; fed from the source of truth by CDC ([[change-data-capture]])'],
          ['Analytics over terabytes', 'Columnar warehouse', 'Redshift / BigQuery / Synapse or Fabric', 'Scan and aggregate cheaply; keep out of the OLTP database'],
          ['Edge entry and protection', 'CDN + WAF + global LB', 'CloudFront + AWS WAF / Cloud CDN + Cloud Armor / Front Door + WAF', 'Absorb traffic and attacks near users'],
          ['Run code in response to events', 'Functions', 'Lambda / Cloud Run functions / Azure Functions', 'No capacity management for spiky work ([[serverless]])'],
          ['Long-running multi-step process', 'Workflow engine', 'Step Functions / Workflows / Durable Functions', 'Persisted state, retries, timers']
        ] },
        { t: 'callout', kind: 'interview', title: 'How to say it in 30 seconds', text: "I design with generic primitives and name managed services as needed. Uploads go to an object store like S3 behind a CDN. Metadata lives in a relational database such as Aurora or Cloud SQL, or in a key-value store like DynamoDB when access is by key at scale. A Redis cache absorbs hot reads. Slow work goes through a queue such as SQS, fan-out goes through a topic like SNS or Pub/Sub, and high-volume ordered events go to Kafka or Kinesis. Search is OpenSearch fed by change data capture, analytics goes to a warehouse such as BigQuery or Redshift, and everything authenticates through IAM roles with secrets in a secrets manager." },
        { t: 'h', text: 'Pitfalls' },
        { t: 'list', ordered: false, items: [
          "**Treating equivalents as identical.** Spanner is not Aurora; SQS is not Kafka; Cloud Run is not Lambda. State the property you rely on.",
          "**Using a product name as the reason.** 'Use DynamoDB' is not a justification; 'point lookups by user id at 100k QPS with predictable latency' is.",
          "**Quoting numbers for limits from memory.** Limits change; say 'on the order of' and note that you would check the current quota.",
          "**Forgetting managed does not mean unlimited.** Quotas, hot partitions and throttling exist everywhere. Design for them ([[capacity-planning]]).",
          "**Ignoring cost shapes.** Egress, cross-AZ traffic, NAT gateways and per-request API gateway fees often dominate; mention them.",
          "**Lock-in blindness.** Be able to say which parts are portable (Postgres, Kafka, Kubernetes, Redis, containers) and which are proprietary (DynamoDB, Lambda event shapes, BigQuery SQL dialect)."
        ] }
      ]
    }
  ],
  takeaways: [
    "Design with generic primitives (object store, queue, topic, log, cache, relational, key-value, search, warehouse); name cloud services only when asked or when their specific behaviour is the point.",
    "Core mapping: S3 / Cloud Storage / Blob; SQS / Cloud Tasks or Pub/Sub / Service Bus; SNS / Pub/Sub / Event Grid; DynamoDB / Bigtable and Firestore / Cosmos DB; RDS and Aurora / Cloud SQL and AlloyDB / Azure SQL; ElastiCache / Memorystore / Azure Cache for Redis.",
    "Edge and compute: CloudFront / Cloud CDN / Front Door; ALB and NLB / Cloud Load Balancing / Application Gateway and Load Balancer; Lambda / Cloud Run functions / Azure Functions; EKS / GKE / AKS.",
    "Queue, topic and log are different primitives: one consumer, every subscriber, and replayable partitions respectively. Assume at-least-once delivery and idempotent consumers everywhere.",
    "Equivalents are approximate: consistency models, limits, scaling units and pricing differ (Spanner vs Aurora Global, Kinesis shards vs Pub/Sub, S3 vs others).",
    "Product names and offerings change; hedge and verify (Entra ID, Azure AI Search, Cloud Run functions, App Mesh retirement).",
    "Workloads authenticate with IAM roles or managed identities and fetch secrets from a secrets manager, never from long-lived keys in code."
  ],
  interviewQuestions: [
    { q: 'Map the main building blocks of a photo-sharing app to AWS, GCP or Azure services and justify each.', level: 'SDE-2', hint: 'Object store, CDN, metadata DB, queue, cache, search.', answer: [
      'Photos in an object store (S3 / Cloud Storage / Blob) with pre-signed uploads, served through a CDN (CloudFront / Cloud CDN / Front Door).',
      'Metadata and social graph in a relational or key-value database (Aurora / DynamoDB, or Cloud SQL / Bigtable, or Azure SQL / Cosmos DB) depending on access patterns; Redis cache for hot reads.',
      'Thumbnailing via object-created events to a queue and functions or containers; notifications through a topic; search through OpenSearch or Azure AI Search fed by CDC.',
      'Auth through IAM roles for services and a customer identity service for users; secrets in a secrets manager.'
    ] },
    { q: 'SQS, SNS, Kinesis and Kafka: when would you pick each?', level: 'SDE-2', hint: 'Queue, topic, log.', answer: [
      'SQS: a queue for decoupling work, one consumer group per message, retries and DLQ, no replay.',
      'SNS: pub/sub fan-out to many subscribers, often into one SQS queue per consumer.',
      'Kinesis or Kafka (MSK): partitioned, ordered, replayable logs for high-volume streams with multiple independent consumers and retention.',
      'Kafka gives more ecosystem and control; Kinesis is simpler to operate on AWS but has per-shard limits.'
    ] },
    { q: 'You are told to use GCP but you know AWS. How do you approach the design discussion?', level: 'SDE-2', hint: 'Primitives first, then the mapping with hedges.', answer: [
      'Lead with generic primitives and their properties, and state the AWS service you know as an example, then name the GCP equivalent with a hedge (for example Cloud Storage, Pub/Sub, Cloud SQL, Spanner, Bigtable, BigQuery, GKE, Cloud Run).',
      'Call out differences that affect the design: global VPCs and global load balancer, Pub/Sub as both queue and topic, Spanner for global consistency, BigQuery being serverless.',
      'Ask if the interviewer has a preferred stack, and avoid pretending to know exact quotas.'
    ] }
  ],
  quiz: [
    { q: 'You need a managed, replayable, partitioned event log with multiple independent consumer groups on AWS. Which service family fits best?', options: ['SQS standard queue', 'SNS topic with email subscribers', 'ElastiCache', 'Kinesis Data Streams or MSK (managed Kafka)'], answer: 3, explain: 'A log retains ordered records per partition or shard so several consumers can read independently and replay. SQS deletes messages once processed, SNS pushes ephemeral copies, and a cache is not an event log.' },
    { q: 'Which pairing correctly maps a Google Cloud service to its closest AWS purpose?', options: ['Bigtable to S3', 'BigQuery to SQS', 'Memorystore to ElastiCache', 'Cloud Run to Route 53'], answer: 2, explain: 'Memorystore and ElastiCache are managed in-memory caches (Redis, Memcached). Bigtable is a wide-column NoSQL store (closer to DynamoDB), BigQuery a warehouse (closer to Redshift) and Cloud Run runs containers.' },
    { q: 'Which statement about Spanner versus Aurora Global Database is most accurate?', options: ['Aurora Global uses a single writer region with asynchronous cross-region replicas, while Spanner replicates synchronously with consensus for strongly consistent multi-region transactions', 'They are identical in consistency and replication', 'Spanner is a cache', 'Aurora Global provides external consistency worldwide'], answer: 0, explain: 'Aurora Global Database is built for low-lag read replicas and disaster recovery with one writer region. Spanner uses Paxos-based replication with TrueTime to provide externally consistent transactions across regions, at higher latency cost for writes.' },
    { q: 'A design needs fan-out of an order event to billing, shipping and analytics, each consuming at its own pace with retries. What is the standard AWS arrangement?', options: ['One SQS queue shared by all three consumers', 'Three copies of the producer code', 'An SNS topic with one SQS queue per consumer subscribed to it', 'A shared database table polled by all'], answer: 2, explain: 'A shared queue would give each message to only one consumer. Topic plus per-consumer queues delivers every event to every consumer, with each queue providing independent buffering, retries and a dead-letter queue.' },
    { q: 'An interviewer asks how services authenticate to a database and API keys. Which answer reflects cloud best practice?', options: ['Store long-lived access keys in environment variables in the repository', 'Use IAM roles or managed identities for workloads and fetch secrets from a secrets manager with rotation', 'Share one admin account across all services', 'Hardcode passwords in container images'], answer: 1, explain: 'Roles and managed identities give short-lived credentials with least privilege and audit trails. Secrets managers add rotation and access control. Long-lived keys in code or images leak and are hard to rotate.' }
  ],
  flashcards: [
    { front: 'Object store equivalents', back: 'AWS S3, Google Cloud Storage, Azure Blob Storage. Durable immutable blobs, cheap, served via CDN, uploaded with pre-signed URLs.' },
    { front: 'Queue / topic / log equivalents', back: 'Queue: SQS, Service Bus queues, Cloud Tasks. Topic: SNS, Pub/Sub, Event Grid or Service Bus topics. Log: Kinesis or MSK, Event Hubs, Pub/Sub or managed Kafka.' },
    { front: 'Key-value / NoSQL equivalents', back: 'AWS DynamoDB; GCP Bigtable (wide-column) and Firestore (document); Azure Cosmos DB. All scale horizontally by partition key.' },
    { front: 'Managed relational equivalents', back: 'AWS RDS and Aurora; GCP Cloud SQL and AlloyDB; Azure SQL Database and Azure Database for PostgreSQL/MySQL. Spanner is GCP globally distributed SQL.' },
    { front: 'Cache equivalents', back: 'AWS ElastiCache (and MemoryDB, durable); GCP Memorystore; Azure Cache for Redis (moving to Azure Managed Redis).' },
    { front: 'CDN and load balancers', back: 'CDN: CloudFront, Cloud CDN, Azure Front Door. L7 LB: ALB, Application Load Balancer, Application Gateway. L4 LB: NLB, Network LB, Azure Load Balancer.' },
    { front: 'Compute equivalents', back: 'VMs: EC2, Compute Engine, Azure VMs. Kubernetes: EKS, GKE, AKS. Serverless containers: Fargate, Cloud Run, Container Apps. Functions: Lambda, Cloud Run functions, Azure Functions.' },
    { front: 'Warehouse and search equivalents', back: 'Warehouse: Redshift, BigQuery, Synapse or Fabric. Search: OpenSearch Service, Vertex AI Search or Elastic Cloud, Azure AI Search.' },
    { front: 'Secrets, KMS and IAM equivalents', back: 'Secrets Manager / Secret Manager / Key Vault; KMS / Cloud KMS / Key Vault; IAM / Cloud IAM / Microsoft Entra ID with Azure RBAC.' },
    { front: 'Why name primitives before products?', back: 'Interviews test whether you pick the right kind of component for the access pattern; products are interchangeable examples with differing consistency, limits and pricing.' }
  ],
  resources: [
    { title: 'AWS, Azure and Google Cloud service comparison', url: 'https://cloud.google.com/docs/get-started/aws-azure-gcp-service-comparison', type: 'docs', author: 'Google Cloud', why: 'Official side-by-side mapping across the three clouds; the best starting point for names.', free: true },
    { title: 'Azure for AWS professionals', url: 'https://learn.microsoft.com/en-us/azure/architecture/aws-professional/', type: 'docs', author: 'Microsoft', why: 'Detailed service-by-service comparison and architectural differences between AWS and Azure.', free: true },
    { title: 'Amazon Builders\' Library', url: 'https://aws.amazon.com/builders-library/', type: 'article', author: 'AWS', why: 'How these primitives are used and operated at scale, beyond the product pages.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net', type: 'book', author: 'Martin Kleppmann', why: 'Understand the primitives (logs, replication, partitioning) that the managed products wrap.', free: false }
  ]
});
