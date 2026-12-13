SDH.addTopic({
  id: 'multi-tenancy',
  track: 'architecture',
  kind: 'concept',
  title: 'Multi-Tenancy',
  subtitle: 'Serve many customers from one system without letting them see, slow down or break each other.',
  level: 2,
  minutes: 30,
  importance: 1,
  tags: ['multi-tenancy', 'saas', 'tenant-isolation', 'noisy-neighbor', 'silo-pool-bridge', 'row-level-security', 'sharding'],
  prereqs: ['sharding-partitioning', 'rate-limiting-algorithms'],
  related: ['authn-authz', 'security-fundamentals', 'multi-region-architecture', 'resharding-hotspots', 'capacity-planning', 'api-gateway', 'observability', 'relational-modeling', 'circuit-breaker-bulkhead'],
  summary: 'A multi-tenant system serves many customers (tenants) from shared infrastructure, trading isolation for efficiency. The core design choices are the isolation model (silo, pool or bridge), how tenant identity flows through every request and query, how to stop one tenant starving the rest (noisy neighbor, per-tenant limits), how to shard data per tenant, and how much customization each tenant may have.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: apartments, houses and hotels',
      blocks: [
        { t: 'p', text: "A SaaS company sells a project-management tool to 5,000 companies. Each company (a **tenant**) has its own users, data and settings, and expects that nobody outside the company can ever see them. There are two naive ways to build this. Give every tenant its own full copy of the stack (own database, own servers): isolation is excellent, but 5,000 copies cost a fortune, and every deploy and migration happens 5,000 times. Or put everyone in one set of tables and trust the code to always filter by tenant: efficiency is excellent, but one forgotten `WHERE tenant_id = ?` leaks one company's data to another, and one customer running a giant report slows everyone down." },
        { t: 'p', text: "**Multi-tenancy** is the discipline of choosing a point between those extremes on purpose. It is a real estate problem: a **detached house** per tenant is private and expensive; an **apartment building** shares walls, plumbing and the lift, which is cheap but needs rules about noise and locks on every door; a **hotel with floors for different guests** sits in between." },
        { t: 'callout', kind: 'note', title: 'Tenant is not user', text: "A tenant is the unit of isolation, billing and administration: a company, a workspace, an organisation. A tenant contains many users. A user may belong to several tenants (one email, three workspaces). Getting this distinction right in the data model on day one saves a painful migration later." },
        { t: 'h', text: 'Why it is a system-design topic' },
        { t: 'list', ordered: false, items: [
          "**Cost:** sharing infrastructure is the economic basis of SaaS. Utilisation of a pooled fleet can be several times higher than per-tenant fleets.",
          "**Security:** cross-tenant data exposure is among the worst failures a B2B product can have; isolation must not rely on developer memory.",
          "**Fairness and performance:** tenants are wildly unequal. A handful of enterprise tenants are often 100x bigger than the median; shared systems must survive that skew.",
          "**Operations:** upgrades, migrations, backups, compliance and support all have to work for thousands of tenants at once, and sometimes for one tenant alone (restore, export, delete).",
          "**Product:** enterprises want custom domains, custom fields, single sign-on, data residency and dedicated capacity, which stresses a one-size-fits-all design."
        ] }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: silo, pool and bridge models',
      blocks: [
        { t: 'p', text: "The vocabulary below is widely used in AWS's SaaS guidance and by many architects; the same ideas appear under other names (dedicated, shared, hybrid). Isolation can be decided **per layer**: compute and storage can sit at different points." },
        { t: 'h', text: 'Silo: dedicated resources per tenant' },
        { t: 'p', text: "Each tenant gets its own stack: separate database (or even separate cloud account or VPC), separate compute. Isolation is strong and simple to explain to an auditor; per-tenant tuning, versions and data residency are easy; noisy neighbours cannot exist. The price is cost (idle capacity multiplied by tenants), operational scale (N deployments, N migrations, N dashboards) and slow onboarding unless fully automated." },
        { t: 'h', text: 'Pool: everyone shares everything' },
        { t: 'p', text: "All tenants share the same compute and the same database tables, distinguished by a `tenant_id` column. This has the best utilisation and the simplest operations: one deployment, one migration. The cost is weak built-in isolation: security depends on every query being tenant-scoped, and performance isolation must be built (limits, quotas, fair scheduling)." },
        { t: 'h', text: 'Bridge: a deliberate mix' },
        { t: 'p', text: "Most real systems are hybrid. A common bridge: shared stateless compute and a shared database for the thousands of small tenants (pool), with large or regulated tenants moved to dedicated databases or whole dedicated stacks (silo), selected by tier. A tenant directory maps each tenant to where its data and traffic live." },
        { t: 'diagram', dir: 'LR', caption: 'A bridge model. Requests carry a tenant identity; a router consults a tenant directory to find the cell or database for that tenant.', nodes: [
          { id: 'c', label: 'Tenant users', kind: 'client' },
          { id: 'gw', label: 'Gateway + tenant resolver', kind: 'gateway', sub: 'auth, tenant id, limits' },
          { id: 'dir', label: 'Tenant directory', kind: 'db', sub: 'tenant to tier to location' },
          { id: 'app', label: 'Shared app tier', kind: 'service', sub: 'pooled compute' },
          { id: 'pool', label: 'Pooled DB', kind: 'db', sub: 'tenant_id column, RLS' },
          { id: 'big', label: 'Dedicated DB (Acme Corp)', kind: 'db', sub: 'silo for a large tenant' }
        ], edges: [
          { from: 'c', to: 'gw', label: 'HTTPS' },
          { from: 'gw', to: 'dir', label: 'lookup', dashed: true },
          { from: 'gw', to: 'app', label: 'tenant context' },
          { from: 'app', to: 'pool', label: 'small tenants' },
          { from: 'app', to: 'big', label: 'large tenant' }
        ] },
        { t: 'compare', title: 'Silo vs pool vs bridge', items: [
          { name: 'Silo', pros: ['Strongest isolation (data, performance, blast radius).', 'Per-tenant version, config, region and backups are easy.', 'Easy compliance story and easy tenant export or deletion.'], cons: ['Highest cost; idle capacity per tenant.', 'N deployments to patch and monitor; onboarding needs automation.', 'Hard to analyse across tenants.'], useWhen: 'Few, large, regulated tenants (banks, healthcare, government), or contractually required isolation.' },
          { name: 'Pool', pros: ['Best utilisation and lowest cost per tenant.', 'One deployment, one schema migration, instant onboarding.', 'Easy cross-tenant analytics for the vendor.'], cons: ['Cross-tenant leakage is one bug away.', 'Noisy neighbours need explicit controls.', 'Per-tenant restore, residency and customization are harder.'], useWhen: 'Many small tenants (thousands to millions), low per-tenant value, uniform product.' },
          { name: 'Bridge', pros: ['Match isolation to tenant value and risk.', 'Graduate a tenant from pool to silo when it grows or demands it.'], cons: ['Two or more code paths and operational modes.', 'Needs a reliable tenant directory and routing layer.'], useWhen: 'Most real SaaS: a long tail of small tenants plus a few enterprise ones.' }
        ] },
        { t: 'h', text: 'Data isolation in a shared relational database' },
        { t: 'p', text: "Inside a database there are three common layouts, from weakest to strongest isolation:" },
        { t: 'table', head: ['Layout', 'How', 'Isolation', 'Scaling limit and operations'], rows: [
          ['Shared tables with a `tenant_id` column', 'Every table has `tenant_id`; every query filters on it; usually part of the primary key and of every index prefix', 'Logical only; depends on correct filtering', 'Scales to very many tenants; one migration; but one huge table per entity, and per-tenant restore is hard'],
          ['Schema per tenant', 'One database, one schema (namespace) per tenant with identical tables', 'Stronger separation, per-tenant permissions possible', 'Catalog bloat beyond a few thousand schemas; migrations loop over all schemas'],
          ['Database per tenant', 'Each tenant gets its own database (or instance)', 'Strongest; independent backup, restore, tuning, placement', 'Connection and instance management at scale; costly for tiny tenants']
        ] },
        { t: 'p', text: "For the shared-table layout, do not rely on developers adding the filter by hand. Make it structurally hard to forget: put the tenant id into the data access layer so every query is scoped automatically, and add **defence in depth** in the database. PostgreSQL's **row-level security (RLS)** attaches a policy to a table so the database itself filters rows by a session variable the application sets per request." },
        { t: 'code', lang: 'sql', caption: 'PostgreSQL row-level security: even a query with a missing WHERE clause only sees the current tenant\'s rows (the application role must not be the table owner or a superuser, or it bypasses RLS).', code: "ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;\n\nCREATE POLICY tenant_isolation ON tasks\n  USING (tenant_id = current_setting('app.tenant_id')::bigint)\n  WITH CHECK (tenant_id = current_setting('app.tenant_id')::bigint);\n\n-- per request, inside the transaction:\nSET LOCAL app.tenant_id = '4217';\nSELECT * FROM tasks;           -- only tenant 4217 rows\n\n-- composite keys and indexes lead with the tenant:\nCREATE INDEX tasks_tenant_created ON tasks (tenant_id, created_at DESC);" },
        { t: 'h', text: 'Carrying tenant identity through the system' },
        { t: 'p', text: "Every request must carry a trustworthy tenant identity from the edge to the last query. The tenant id should come from a **verified credential** (a claim in the signed JWT, or the API key's owner), never from a client-supplied header or a URL parameter alone ([[authn-authz]])." },
        { t: 'sequence', caption: 'Tenant context travels from the token to every data access, so cross-tenant access is blocked by construction.', actors: [{ id: 'u', label: 'User' }, { id: 'g', label: 'Gateway' }, { id: 'a', label: 'App service' }, { id: 'd', label: 'Database' }], steps: [
          { from: 'u', to: 'g', text: 'GET /tasks (Bearer JWT)' },
          { from: 'g', to: 'g', text: 'verify JWT, read tenant_id=4217', note: 'tenant id comes from the signed token, not a header' },
          { from: 'g', to: 'g', text: 'check tenant rate limit and quota', note: 'token bucket keyed by tenant' },
          { from: 'g', to: 'a', text: 'forward + tenant context' },
          { from: 'a', to: 'd', text: 'SET LOCAL app.tenant_id; SELECT ...', note: 'RLS + ORM scoping' },
          { from: 'd', to: 'a', text: 'rows of tenant 4217 only', dashed: true },
          { from: 'a', to: 'u', text: '200 OK', dashed: true }
        ] },
        { t: 'p', text: "The same context should flow into logs, metrics and traces (a `tenant` label, within cardinality limits, see [[observability]]), caches (key prefix `t:4217:`), queues and background jobs (a job carries its tenant id and runs with that scope), object storage paths (`s3://bucket/tenants/4217/...`) and search indexes (a filter or an index per tenant)." }
      ]
    },
    {
      id: 'noisy-neighbor',
      title: 'Noisy neighbors, fairness and per-tenant limits',
      blocks: [
        { t: 'p', text: "In a pooled system, tenant skew is the main performance risk. Tenant 4217 launches a bulk import of 10 million rows, or an integration goes into a retry loop, and the shared connection pool, CPU or database IOPS are consumed. Every other tenant sees timeouts although they did nothing. This is the **noisy neighbor** problem." },
        { t: 'h', text: 'Tools, from cheapest to strongest' },
        { t: 'list', ordered: false, items: [
          "**Per-tenant rate limits and quotas at the edge.** Limit requests per second per tenant (and per API key within it) with a token bucket or sliding window ([[rate-limiting-algorithms]]). Key the limiter on tenant id, not on IP, because one tenant's users may come from one corporate NAT address while an attacker's come from many. Return `429` with `Retry-After`.",
          "**Tiered limits.** Free, standard and enterprise tenants get different rates; burst allowances smooth normal spikes; limits are config in the tenant directory, not code.",
          "**Weighted fair queuing for background work.** One shared job queue lets a tenant that enqueues a million jobs delay everyone. Use per-tenant queues or sharded queues with round-robin or weighted draining, plus per-tenant concurrency caps ([[message-queues]]).",
          "**Bulkheads: separate pools for separate tenant classes.** Give large tenants and small tenants separate worker pools, connection pools or even clusters so a flood in one class cannot take the other ([[circuit-breaker-bulkhead]]).",
          "**Query governors.** Statement timeouts, row limits, maximum page size, cost-based limits on expensive endpoints (exports, reports, search), and routing heavy reads to replicas or an analytics store ([[replication]]).",
          "**Resource isolation at the platform level.** Kubernetes CPU and memory requests and limits per workload, separate node pools, namespaces with resource quotas for siloed tenants.",
          "**Shuffle sharding.** Assign each tenant a small random subset of the fleet's workers; a poisoned tenant takes out only its subset, and the chance two tenants share the whole subset is tiny. AWS has described this technique in its Builders' Library.",
          "**Detect and attribute.** Per-tenant dashboards for request rate, latency, error rate and resource consumption, so on-call can say within a minute which tenant is hot."
        ] },
        { t: 'diagram', dir: 'LR', caption: 'Per-tenant admission control and fair queuing. A burst from tenant A is throttled and queued separately; tenants B and C keep their share.', nodes: [
          { id: 'ta', label: 'Tenant A (burst)', kind: 'client' },
          { id: 'tb', label: 'Tenant B', kind: 'client' },
          { id: 'tc', label: 'Tenant C', kind: 'client' },
          { id: 'rl', label: 'Per-tenant limiter', kind: 'gateway', sub: 'token bucket per tenant' },
          { id: 'q', label: 'Fair queue', kind: 'queue', sub: 'one sub-queue per tenant' },
          { id: 'w', label: 'Worker pool', kind: 'worker', sub: 'round-robin, concurrency cap' },
          { id: 'db', label: 'Shared DB', kind: 'db' }
        ], edges: [
          { from: 'ta', to: 'rl', label: '5000 rps' },
          { from: 'tb', to: 'rl', label: '40 rps' },
          { from: 'tc', to: 'rl', label: '25 rps' },
          { from: 'rl', to: 'q', label: 'admitted' },
          { from: 'q', to: 'w' },
          { from: 'w', to: 'db' }
        ] },
        { t: 'calc', title: 'Back-of-envelope: why skew matters', lines: [
          { label: 'Tenants', expr: '5,000', result: '5000' },
          { label: 'Median tenant load', expr: '2 rps', result: '2' },
          { label: 'Top 10 tenants (enterprise)', expr: '10 x 400 rps', result: '4000' },
          { label: 'Rest of tenants', expr: '4,990 x ~2 rps', result: '~10,000' },
          { label: 'Sum, average', expr: '4,000 + 10,000', result: '~14,000 rps' },
          { label: 'One tenant gone wrong at 10x', expr: '400 rps x 10', result: '4000 rps' }
        ], note: "Averages hide the risk. A single enterprise tenant at 10x its normal rate adds about 3,600 rps, roughly 25% on top of total load, instantly, which is more than many headroom budgets. Per-tenant limits turn an unbounded risk into a bounded one. The numbers are illustrative." },
        { t: 'h', text: 'Sharding data per tenant' },
        { t: 'p', text: "Tenant id is usually an excellent shard key ([[sharding-partitioning]]): almost all queries are scoped to one tenant, so each query touches one shard, and tenant-level operations (backup, export, delete, move) are shard-local. The directory maps tenants to shards rather than hashing blindly, so you can **move** a tenant." },
        { t: 'list', ordered: false, items: [
          "**Hash by tenant id** gives even distribution of tenants but not of load; one giant tenant can overload its shard.",
          "**Directory-based placement** (a lookup table: tenant to shard) lets you place heavy tenants alone, rebalance by migrating a tenant, and pin tenants to a region for residency. The directory is small, cached heavily and highly available.",
          "**Hot tenant escape hatch:** if one tenant outgrows a shard, give it a dedicated shard or silo, or sub-shard its data by a second key (project id, workspace id) within the tenant ([[resharding-hotspots]]).",
          "**Cross-tenant queries are the casualty:** global search, vendor analytics and admin reports must come from a separate pipeline (CDC to a warehouse, see [[change-data-capture]], [[olap-data-warehouse]]), not by scatter-gather over production shards."
        ] },
        { t: 'h', text: 'Customization without forking the product' },
        { t: 'p', text: "Enterprises ask for custom fields, workflows, branding, domains and integrations. Per-tenant code branches do not scale. The approaches, in order of preference:" },
        { t: 'list', ordered: false, items: [
          "**Configuration over code:** feature flags and settings per tenant, stored in the tenant directory, evaluated at request time ([[deployment-strategies]]).",
          "**Metadata-driven customization:** custom fields stored as data, not schema changes. Options are a JSON column per row, an entity-attribute-value table, or a wide generic table with typed slots. Salesforce is the best-known example of a platform built on tenant metadata, with enforced per-tenant governor limits on computation.",
          "**Extension points:** webhooks, plug-in APIs, sandboxed scripts or workflow builders, so tenants customise behaviour without touching core code ([[webhooks]]).",
          "**Tenant-specific infrastructure only where unavoidable:** custom domains with automatically provisioned TLS certificates, dedicated tenants for those who pay for it (bridge).",
          "**Versioning:** a tenant-specific release ring (canary tenants first, then all) lets you roll out safely; contractually frozen tenants are expensive, so make it a priced option."
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs, failure modes and tenant lifecycle',
      blocks: [
        { t: 'table', head: ['Concern', 'Silo pays', 'Pool pays'], rows: [
          ['Cost', 'High per-tenant fixed cost', 'Low, but needs engineering for isolation and limits'],
          ['Security blast radius', 'One tenant per breach', 'A single bug can expose all tenants'],
          ['Noisy neighbor', 'None by design', 'Constant concern; limits, queues, bulkheads'],
          ['Operations', 'N stacks to patch; needs strong automation', 'One stack; migrations must be online and fast for the whole table'],
          ['Onboarding', 'Provisioning minutes to hours unless fully automated', 'Insert a row'],
          ['Per-tenant restore, export, delete', 'Easy', 'Hard: filter, extract or delete a tenant from shared tables; backups mix all tenants'],
          ['Compliance and residency', 'Straightforward', 'Needs tenant-to-region routing, still shares fate within a region ([[multi-region-architecture]])']
        ] },
        { t: 'h', text: 'What goes wrong' },
        { t: 'list', ordered: false, items: [
          "**Missing tenant filter.** The classic leak. Mitigate with automatic scoping in the data layer, RLS, and tests that run each endpoint as tenant A and assert nothing of tenant B appears.",
          "**Cache key without tenant.** `cache.get('project:17')` returns another tenant's project when ids collide or are guessable. Prefix every key with the tenant ([[caching-fundamentals]]).",
          "**Background jobs without tenant context.** A job that runs as 'system' touches every tenant's data and cannot be rate limited per tenant.",
          "**Shared resources that cannot be partitioned:** global locks, a single connection pool, a shared sequence, a global unique index on email across tenants.",
          "**Unbounded tenant growth:** one tenant's table partition becomes 40% of the database. Plan the escape to a dedicated shard.",
          "**Online schema migration on a table shared by thousands of tenants** takes hours and can lock all of them; use expand-and-contract migrations.",
          "**Per-tenant metrics with unbounded label cardinality** that overwhelm the monitoring system; aggregate by tier and drill down on demand."
        ] },
        { t: 'h', text: 'Tenant lifecycle operations to design for' },
        { t: 'list', ordered: false, items: [
          "**Onboarding:** automated provisioning of directory entry, defaults, keys and, for silos, infrastructure.",
          "**Offboarding and deletion:** a tenant leaves and demands deletion (legal obligations such as GDPR erasure). In a pool this means deleting rows across many tables, caches, search indexes, object storage and backups (via crypto-shredding: encrypt per tenant and destroy the key).",
          "**Export and portability:** a documented per-tenant export.",
          "**Moving a tenant:** between shards, tiers or regions with minimal downtime (copy, dual-write or CDC catch-up, flip the directory entry).",
          "**Billing and metering:** usage events tagged by tenant, aggregated reliably, feeding limits and invoices."
        ] },
        { t: 'callout', kind: 'sde2', title: 'Decision rule', text: "Default to a pooled app tier with tenant id in every key, directory-based tenant placement and per-tenant limits from day one. Keep the door open to silo for the few tenants that need it (bridge). Choose full silo for a small number of high-value or regulated customers. The strongest design is the one that lets you move a tenant between modes without a rewrite." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world use',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Salesforce** is the canonical metadata-driven multi-tenant platform: tenants share infrastructure, customization is stored as metadata, and strict governor limits stop one tenant's code from monopolising shared resources.",
          "**Shopify** has described its architecture as 'pods': each pod is an isolated slice of the platform with its own database and capacity, hosting a set of shops. A problem in one pod does not affect shops in others, and shops can be moved between pods. This is a pooled-within-a-pod, siloed-across-pods hybrid, and an example of cell-based thinking ([[multi-region-architecture]]).",
          "**Slack** sharded its workspace data by workspace (team) in its early MySQL architecture and later moved to Vitess; the workspace is the natural tenant and shard key. Treat details as approximate.",
          "**AWS** publishes SaaS guidance (the SaaS Lens and SaaS Factory material) describing the silo, pool and bridge models and tenant isolation with IAM policies and per-tenant credentials. Many AWS services are themselves multi-tenant with per-account throttling limits, a daily illustration of tenant-aware rate limits.",
          "**Cloud services as tenants:** DynamoDB, S3 and Lambda all apply per-account and per-resource quotas, and AWS has written about shuffle sharding in Route 53 to limit the blast radius of a bad customer.",
          "**GitHub, Atlassian and others** apply per-organisation and per-token API rate limits, a user-visible form of tenant-aware throttling."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Multi-tenancy comes up explicitly in designs of SaaS products (a CRM, a chat workspace, a ticketing system, a payments platform serving merchants) and implicitly in any system with API customers (rate limiting per API key, quotas). Raise it early: 'who are the tenants, how unequal are they, and what isolation do they need?' That one question changes the data model, the shard key and the rate limiter." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "Multi-tenancy means serving many customers from shared infrastructure. I choose an isolation model: silo gives each tenant dedicated resources, pool shares everything with a tenant id on every row, and bridge mixes them by tenant tier. In a pooled design I carry a verified tenant id from the token through every query, cache key and job, add row-level security as defence in depth, rate limit and queue per tenant to stop noisy neighbors, and shard by tenant id using a directory so I can move big tenants to dedicated shards. Customization is configuration and metadata, not forks. The trade-off is cost versus isolation and blast radius." },
        { t: 'h', text: 'Follow-ups to expect' },
        { t: 'list', ordered: false, items: [
          "**'How do you prevent one tenant seeing another\'s data?'** Tenant id from the verified token, automatic query scoping, RLS, tenant-prefixed cache keys, per-tenant encryption keys, and automated cross-tenant tests.",
          "**'How do you handle a tenant that is 100x bigger?'** Directory-based placement to a dedicated shard or silo, a separate worker pool, higher limits as a priced tier, and sub-sharding within the tenant.",
          "**'Rate limit design?'** Token bucket keyed by tenant (and API key), tiered limits from the directory, `429` with `Retry-After`, plus per-tenant concurrency limits for expensive endpoints.",
          "**'How do you migrate schema across 10,000 tenants?'** Expand-and-contract online migrations on shared tables; for schema-per-tenant, a controlled rollout with progress tracking and canary tenants.",
          "**'How do you delete a tenant?'** Inventory every store (DB, cache, search, blobs, backups, logs), delete or crypto-shred, and prove it with an audit trail.",
          "**'Data residency?'** Pin tenant to a region in the directory; route at the edge; keep PII within that region ([[multi-region-architecture]])."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What distinguishes a strong answer', text: "Naming tenant skew as the main performance risk, putting defences in the database as well as the app, and giving a plan for moving tenants (directory). Weak answers say 'add a tenant_id column' and stop." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Trusting a client-supplied tenant id.** Derive it from the authenticated credential and ignore the header, or verify they match.",
          "**Relying on developers to remember the filter.** Centralise scoping in the data layer and test it; add RLS.",
          "**Auto-increment ids exposed in URLs.** Guessable ids make enumeration attacks easy; authorise by tenant on every lookup, and prefer opaque ids.",
          "**IP-based rate limits.** They punish a whole company behind a NAT and miss distributed abuse; limit by tenant and token.",
          "**One global queue and one global connection pool.** A single noisy tenant starves them. Partition or cap per tenant.",
          "**Hash sharding without a directory.** You cannot move a hot tenant or honour residency without a mapping you control.",
          "**Per-tenant forks and special cases in code.** Each 'just for Acme' branch is permanent maintenance debt. Use configuration and extension points.",
          "**Forgetting tenant context in async paths.** Events, jobs and webhooks must carry tenant ids and re-establish the scope.",
          "**No plan for tenant deletion and export.** It turns into a fire drill at the first enterprise audit."
        ] }
      ]
    }
  ],
  takeaways: [
    "Multi-tenancy trades isolation for efficiency; choose silo (dedicated), pool (shared, tenant_id) or bridge (tiered mix) per layer and per tenant class.",
    "Tenant identity must come from a verified credential and flow into every query, cache key, queue message, job, log line and blob path.",
    "Defend in depth: automatic scoping in the data layer plus database row-level security, plus tests that act as one tenant and look for another's data.",
    "Noisy neighbors are the main performance risk: per-tenant rate limits and quotas, fair queues, bulkheads, query governors, shuffle sharding.",
    "Shard by tenant id with a directory so tenants can be moved, large tenants isolated and data pinned to regions.",
    "Customise through configuration, metadata and extension points, not per-tenant code branches.",
    "Design the tenant lifecycle early: onboarding, export, move, deletion (crypto-shredding), billing and metering.",
    "A bridge model that lets a tenant graduate from pool to silo is usually the right answer for real SaaS."
  ],
  interviewQuestions: [
    { q: 'Design the data layer and isolation for a B2B SaaS with 10,000 tenants, a few of which are very large.', level: 'SDE-2', hint: 'Bridge model, directory, defence in depth.', answer: [
      'Bridge model: pooled app tier and shared databases with tenant_id as the leading column of keys and indexes for the long tail; dedicated shards or silos for the large or regulated tenants.',
      'A tenant directory maps tenant to tier, shard and region; it is cached and lets us move a tenant between shards.',
      'Isolation: tenant id from the signed token, scoped data-access layer, PostgreSQL RLS as defence in depth, tenant-prefixed cache keys and blob paths.',
      'Cross-tenant analytics via CDC into a warehouse rather than production scatter-gather.'
    ] },
    { q: 'One tenant runs a huge export that slows everyone else. What do you do now and structurally?', level: 'SDE-2', hint: 'Detect, cap, isolate.', answer: [
      'Immediate: identify the tenant via per-tenant metrics, throttle or pause the export, and kill runaway queries with statement timeouts.',
      'Structural: per-tenant rate limits and concurrency caps, run exports as background jobs on a separate worker pool with fair per-tenant queues, serve heavy reads from replicas or an analytics store.',
      'Offer big tenants dedicated capacity as a priced tier; consider shuffle sharding to bound blast radius.'
    ] },
    { q: 'How would you implement tenant-aware rate limiting at the API gateway?', level: 'SDE-2', hint: 'Key, algorithm, store, response.', answer: [
      'Resolve the tenant from the verified token or API key; keep a token bucket per tenant (and a second one per key) with limits from the tenant tier in the directory.',
      'Store counters in a shared fast store such as Redis, with atomic Lua scripts or local approximations that sync periodically to keep latency low.',
      'Return 429 with Retry-After and rate-limit headers; add a concurrency limit for expensive endpoints and burst allowance for normal spikes.',
      'Alert on tenants repeatedly hitting limits so account teams can respond.'
    ] },
    { q: 'A tenant requests deletion of all its data. How do you do it in a pooled system?', level: 'SDE-3', hint: 'Inventory every store; crypto-shredding.', answer: [
      'Inventory all stores: primary DB tables, caches, search indexes, object storage, data warehouse, logs and backups.',
      'Soft-delete and block access immediately; delete asynchronously with a tenant-scoped job per store and an audit trail.',
      'Backups and immutable stores: per-tenant encryption keys let you destroy the key (crypto-shredding) instead of rewriting backups.',
      'Verify with a completeness check and confirm to the customer within the compliance window.'
    ] }
  ],
  quiz: [
    { q: 'A pooled SaaS database has a tenant_id column on every table. A developer writes a report query and forgets the tenant filter. Which design best prevents a data leak?', options: ['Code review checklists', 'Row-level security policy keyed on a per-request tenant setting, plus automatic scoping in the data layer', 'A comment in the schema', 'Hiding the tenant_id from URLs'], answer: 1, explain: 'Human memory is not a control. RLS makes the database enforce the filter even when the application query is wrong, and automatic scoping removes the chance of forgetting. Review checklists help but do not guarantee anything.' },
    { q: 'Which rate-limit key is most appropriate for a multi-tenant API?', options: ['Client IP address', 'Tenant id (and API key within it)', 'Request path', 'User agent string'], answer: 1, explain: 'Fairness is defined per tenant. IP-based limits punish an entire company behind one NAT address and are easily bypassed by distributed clients, while tenant or key limits attach cost to the accountable party.' },
    { q: 'Tenant 12 has grown so large that its shard is overloaded, and all tenants are placed by hash(tenant_id) % N. What is the key problem with this placement?', options: ['Hashing is too slow', 'There is no directory you control, so you cannot move one tenant to a dedicated shard without resharding everyone', 'Hash placement cannot be used with SQL', 'Tenant ids cannot be hashed'], answer: 1, explain: 'A directory (tenant to shard mapping) lets you relocate a single tenant, isolate heavy ones and pin regions. Pure hash placement ties location to the hash function and hot tenants cannot be moved individually.' },
    { q: 'A shared job queue serves all tenants. Tenant A enqueues 2 million jobs, and every other tenant\'s jobs are delayed for hours. What is the best fix?', options: ['Add more consumers to the single queue', 'Delete tenant A\'s jobs', 'Switch to a LIFO queue', 'Use per-tenant (or sharded) sub-queues with round-robin or weighted draining and per-tenant concurrency caps'], answer: 3, explain: 'A FIFO queue is fair per message, not per tenant. Fair queuing gives every tenant a share regardless of backlog size. More consumers only delays the starvation.' },
    { q: 'A SaaS company has 20,000 small customers and 15 large banks that require dedicated databases and data residency. Which model fits best?', options: ['Pure pool for everyone', 'Pure silo for everyone', 'A different product per customer', 'Bridge: pooled infrastructure for the long tail, silos for the banks, selected via a tenant directory'], answer: 3, explain: 'Costs of silo for 20,000 small tenants would be prohibitive, while pooling cannot meet the banks\' isolation and residency requirements. A bridge model with a routing directory serves both.' },
    { q: 'An application caches `GET /projects/17` under the key `project:17`. Two tenants each have a project with id 17. What happens?', options: ['Nothing; ids are globally unique', 'The cache evicts the key every time', 'The second tenant may receive the first tenant\'s cached project, a cross-tenant leak; keys must include the tenant id', 'The database rejects the second write'], answer: 2, explain: 'Per-tenant sequences and imported ids collide, and cache keys without a tenant prefix cause cross-tenant reads. Every cache, queue and blob key must be tenant-scoped.' }
  ],
  flashcards: [
    { front: 'Tenant', back: 'The unit of isolation, billing and administration in a SaaS system (a company or workspace); contains many users, and a user may belong to several tenants.' },
    { front: 'Silo vs pool vs bridge', back: 'Silo: dedicated resources per tenant. Pool: shared resources with tenant_id. Bridge: mix by tenant tier, with a directory routing each tenant.' },
    { front: 'Noisy neighbor', back: 'One tenant consuming shared resources (CPU, IOPS, connections, queue capacity) and degrading others. Fix with per-tenant limits, fair queues, bulkheads and governors.' },
    { front: 'Row-level security (RLS)', back: 'Database-enforced row filtering by policy (for example PostgreSQL), keyed on a per-request setting such as tenant id; defence in depth against missing WHERE clauses.' },
    { front: 'Tenant directory', back: 'A small, highly available lookup mapping tenant to tier, shard, region and limits; enables moving tenants, residency and per-tier behaviour.' },
    { front: 'Shuffle sharding', back: 'Assign each tenant a small random subset of workers so a bad tenant only impacts its subset; overlap between two tenants\' subsets is very unlikely.' },
    { front: 'Why tenant id makes a good shard key', back: 'Most queries are tenant-scoped, so they hit one shard; tenant-level backup, export, delete and move are shard-local. Cost: hot tenants and cross-tenant queries.' },
    { front: 'Crypto-shredding', back: 'Encrypt each tenant\'s data with its own key, and delete the key to make all copies (including backups) unreadable, simplifying deletion.' },
    { front: 'How to customise per tenant without forks', back: 'Configuration and feature flags, metadata-driven custom fields, extension points (webhooks, plug-ins), and dedicated infrastructure only where necessary.' }
  ],
  resources: [
    { title: 'Architectural approaches for multitenant solutions (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/overview', type: 'docs', author: 'Microsoft', why: 'Broad, vendor-neutral guide to tenancy models, isolation and tradeoffs.', free: true },
    { title: 'Noisy Neighbor antipattern', url: 'https://learn.microsoft.com/en-us/azure/architecture/antipatterns/noisy-neighbor/noisy-neighbor', type: 'docs', author: 'Microsoft', why: 'Symptoms, causes and mitigations for resource contention between tenants.', free: true },
    { title: 'SaaS Architecture Fundamentals (AWS whitepaper)', url: 'https://docs.aws.amazon.com/whitepapers/latest/saas-architecture-fundamentals/saas-architecture-fundamentals.html', type: 'docs', author: 'AWS', why: 'Defines silo, pool and bridge models and tenant isolation strategies.', free: true },
    { title: 'Workload isolation using shuffle-sharding', url: 'https://aws.amazon.com/builders-library/workload-isolation-using-shuffle-sharding/', type: 'article', author: 'Colm MacCarthaigh, AWS', why: 'A clear explanation of shuffle sharding to contain a noisy or poisonous tenant.', free: true },
    { title: 'Deployment Stamps pattern', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/deployment-stamp', type: 'docs', author: 'Microsoft', why: 'Replicating a self-contained stack per group of tenants; the basis of pods and cells.', free: true }
  ]
});
