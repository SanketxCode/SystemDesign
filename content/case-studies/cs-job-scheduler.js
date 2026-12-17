SDH.addTopic({
  id: "cs-job-scheduler",
  track: "case-studies",
  kind: "case-study",
  title: "Design a Distributed Job Scheduler",
  subtitle: "Run ten million scheduled and on-demand jobs on time, without losing any or running them twice in a way that hurts, even when schedulers and workers crash at midnight.",
  level: 3,
  minutes: 55,
  importance: 3,
  tags: ["job-scheduler", "cron", "leases", "fencing", "idempotency", "delay-queue", "dag", "retries", "multi-tenancy"],
  prereqs: ["task-scheduling-workflows", "message-queues", "leader-election", "distributed-locks"],
  related: ["idempotency-exactly-once", "retries-backoff-jitter", "dead-letter-backpressure", "sharding-partitioning", "failure-detection", "time-and-clocks", "multi-tenancy", "rate-limiting-algorithms", "observability", "cs-message-queue", "cs-notification-system", "cs-web-crawler", "consistent-hashing", "consensus-raft-paxos", "outbox-pattern"],
  summary: "A distributed job scheduler stores job definitions, decides when each run is due, dispatches runs to a worker fleet and tracks them to completion. The hard parts are finding due jobs efficiently at scale, making exactly one scheduler act on each one, surviving worker crashes with leases and fencing, retrying safely with idempotent workers, handling the midnight spike, and DAG dependencies across multiple tenants.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "Every company has work that must happen later or repeatedly: send the daily report at 08:00, expire unpaid orders after 30 minutes, rebuild a search index nightly, retry a webhook in an hour, run a chain of data jobs in order. A single machine with `cron` works until it dies, runs out of capacity, or nobody knows whether last night's job ran. We are designing a **multi-tenant scheduling service**: users register jobs (one-off, delayed or recurring), the service runs them on a worker fleet at the right time, retries failures, and shows what happened." },
        { t: "p", text: "The reference points are Airflow, Temporal, Quartz clustered mode, Kubernetes CronJobs and Google's distributed cron. The interview is about correctness under failure: a scheduler that **skips** a job loses money quietly, one that **runs it twice** charges a customer twice, and one that runs it **late** breaks an SLA. You must say which of those you can prevent and which you push to the job's author." },
        { t: "callout", kind: "interview", title: "State the guarantee first", text: "Say: 'I will guarantee every due run is executed **at least once**, make duplicate execution rare, and give jobs a stable run id so their side effects can be idempotent. Exactly-once execution of arbitrary user code is impossible, and I will not pretend otherwise.' Then design to that promise." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Why it matters"], rows: [
          ["Functional", "Create, update, pause and delete jobs: one-off at a time, delayed by N seconds, or recurring via cron expression with time zone", "The core product"],
          ["Functional", "Execute a job by calling a target (HTTP endpoint, queue message, or a registered worker handler) with a payload", "Decouple scheduling from execution"],
          ["Functional", "Retries with exponential backoff, maximum attempts, timeouts, and dead-lettering", "Failures are normal"],
          ["Functional", "Priorities, per-tenant concurrency limits and rate limits", "Fairness and protection"],
          ["Functional", "Missed-run policy (skip, run once, run all) and overlap policy (allow, skip, queue)", "Behaviour after downtime must be defined"],
          ["Functional", "DAG dependencies: run B after A and C succeed", "Data pipelines"],
          ["Functional", "Run history, logs link, alerts on failure or delay", "Operability"],
          ["Non-functional", "10M job definitions, 100M runs/day, spikes at minute and hour boundaries", "Sizing"],
          ["Non-functional", "Scheduling precision: 99% of runs start within 5 s of due time", "The SLO users feel"],
          ["Non-functional", "At-least-once execution, never silently lost; duplicates only on failures", "Correctness contract"],
          ["Non-functional", "No single point of failure; survive loss of a node or AZ", "Availability"],
          ["Non-functional", "Tenant isolation: one tenant cannot delay others", "Multi-tenancy"]
        ], caption: "Requirements for a general-purpose scheduler service." },
        { t: "h", text: "Out of scope" },
        { t: "list", ordered: false, items: [
          "A full workflow engine with durable code execution (Temporal style); we support DAGs of jobs, and discuss the difference.",
          "Container scheduling and bin packing across machines (that is the resource manager, such as Kubernetes or Borg; we assume workers exist).",
          "Sub-second precision timers for trading or control systems.",
          "Building the log search and dashboards themselves."
        ] },
        { t: "h", text: "Clarifying questions" },
        { t: "list", ordered: false, items: [
          "What precision is needed? Seconds lets us poll; milliseconds requires in-memory timers.",
          "Are jobs our code (handlers) or customers' endpoints (webhooks)? (Trust and timeout model.)",
          "Typical and maximum job duration? (Lease length and heartbeat design.)",
          "If the scheduler is down for an hour, should hourly jobs run 1 time or not at all?",
          "Are job authors able to make side effects idempotent? (Determines how careful we must be.)"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **10 million** job definitions; **100 million** runs/day; at midnight UTC **5 million** runs fall due in the same minute (humans love `0 0 * * *`) and should be dispatched within 60 seconds; average run duration **30 s**; a worker process node runs **100** concurrent jobs; a run record with history is about **1 KB**; a definition about **2 KB**; history retained **30 days**; each run costs about **5 database writes** (create, claim, heartbeat or two, complete); running jobs heartbeat every **10 s**; **64 scheduler partitions**." },
        { t: "calc", title: "Scheduler: rates, concurrency, storage", lines: [
          { label: "Average run rate", expr: "1e8 / 86,400", result: "~1,160 runs/s" },
          { label: "Midnight spike", expr: "5e6 runs / 60 s", result: "~83,000 runs/s (72x average)" },
          { label: "Running jobs on average", expr: "1,160/s x 30 s (Little's law)", result: "~35,000 concurrent" },
          { label: "Worker nodes on average", expr: "35,000 / 100 per node", result: "~350 nodes" },
          { label: "Worker nodes to clear the spike in 60 s", expr: "83,000/s x 30 s = 2.5e6 concurrent / 100", result: "25,000 nodes, so we queue and relax the SLO for spikes, or jitter schedules" },
          { label: "Same spike smeared over 5 minutes", expr: "5e6 / 300 x 30 s / 100", result: "~5,000 nodes" },
          { label: "Average DB writes", expr: "1,160 x 5", result: "~5,800 writes/s" },
          { label: "Spike DB writes without smoothing", expr: "83,000 x 5", result: "~415,000 writes/s: must batch and shard" },
          { label: "Heartbeat writes", expr: "35,000 / 10 s", result: "~3,500 /s" },
          { label: "Definition storage", expr: "1e7 x 2 KB", result: "20 GB" },
          { label: "Run history per day", expr: "1e8 x 1 KB", result: "100 GB/day" },
          { label: "Run history, 30 days", expr: "100 GB x 30", result: "3 TB" },
          { label: "Spike per scheduler partition", expr: "83,000 / 64", result: "~1,300 runs/s per partition (comfortable)" }
        ], note: "Averages are tiny and the spike is everything. The single most valuable design lever is not more servers but spreading load: add jitter to schedules that do not need the exact second, and admit that midnight work queues up." },
        { t: "viz", id: "estimation-calculator", caption: "Vary the spike size and run duration and watch the concurrency needed by Little's law." },
        { t: "h", text: "Design consequences" },
        { t: "list", ordered: false, items: [
          "**Separate deciding from doing.** The scheduler only decides 'this run is due' and puts it on a queue; execution capacity can lag without losing runs.",
          "**Partition the due-job search.** One process scanning 10M definitions every second cannot work; 64 partitions each look at their own slice through an index on next run time.",
          "**Batch writes** (claim and enqueue hundreds at once) and shard the store by job id.",
          "**Offer jitter** (a few minutes) by default for recurring jobs that do not need exact times.",
          "**Autoscaling cannot react fast enough** to a midnight spike of seconds; pre-scale on schedule, which the scheduler itself knows ([[auto-scaling]])."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "code", lang: "json", code: `POST /v1/jobs            Authorization: Bearer <tenant key>     Idempotency-Key: 7f9c...
{
  "name": "daily-sales-report",
  "schedule": { "type": "cron", "expr": "0 8 * * *", "timezone": "Asia/Kolkata", "jitter_s": 60 },
  "target": { "type": "http", "url": "https://reports.internal/run", "method": "POST" },
  "payload": { "region": "south" },
  "retry": { "max_attempts": 5, "backoff": "exponential", "base_s": 10, "max_s": 3600 },
  "timeout_s": 900,
  "overlap_policy": "skip",          // allow | skip | queue
  "misfire_policy": "run_once",      // skip | run_once | run_all
  "priority": "normal"               // high | normal | low
}
201 { "job_id": "job_8a1", "next_run_at": "2026-12-14T02:30:00Z" }

GET    /v1/jobs/{id}
PATCH  /v1/jobs/{id}            { "state": "paused" }
POST   /v1/jobs/{id}/runs       // trigger now (manual run)
GET    /v1/jobs/{id}/runs?status=failed&cursor=...&limit=50
POST   /v1/runs/{run_id}/cancel
POST   /v1/dags                 { "nodes": [ {"id":"a","job":"extract"}, {"id":"b","job":"load","after":["a"]} ], "schedule": {...} }`, caption: "Note the timezone: cron expressions are meaningful only with one, and daylight-saving changes must be defined (skip the missing hour, run once on the repeated hour)." },
        { t: "h", text: "Worker protocol (for registered handlers)" },
        { t: "code", lang: "text", code: `LeaseRuns(queue, worker_id, max=20, lease_s=60)
   -> [ { run_id, job_id, scheduled_for, attempt, fencing_token, payload, deadline } ]
Heartbeat(run_id, worker_id, fencing_token)        -> { lease_extended_to, cancel_requested }
Complete(run_id, fencing_token, status, output)    -> ok | stale_token
Fail(run_id, fencing_token, error, retryable)      -> ok`, caption: "Workers pull, so they take only what they can run. Every mutation carries the fencing token issued with the lease, and Complete and Fail also require the run to still be `running`: after the reaper requeues a run but before the next claim, the old token is still the current one." },
        { t: "list", ordered: false, items: [
          "**HTTP targets** receive headers `X-Run-Id`, `X-Attempt`, `X-Scheduled-For` and a signature; a 2xx within the timeout means success, 429/5xx are retried, other 4xx are not.",
          "**Idempotency**: job creation accepts an idempotency key; each run has a stable `run_id` derived from `(job_id, scheduled_for)` so retries are identifiable ([[idempotency-exactly-once]]).",
          "**Pagination** is cursor-based on `(scheduled_for, run_id)`."
        ] }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage",
      blocks: [
        { t: "p", text: "The source of truth needs transactions (claim a job exactly once), indexed range scans (which jobs are due), and horizontal scale. A sharded relational database is the pragmatic choice; a queue carries work between components but is never the only copy." },
        { t: "code", lang: "sql", code: `CREATE TABLE jobs (
  job_id        BIGINT PRIMARY KEY,
  tenant_id     BIGINT NOT NULL,
  partition_id  SMALLINT NOT NULL,          -- hash(job_id) mod 64
  schedule      JSONB NOT NULL,             -- cron expr, timezone, jitter
  target        JSONB NOT NULL,
  retry_policy  JSONB NOT NULL,
  state         VARCHAR(10) NOT NULL,       -- active | paused | deleted
  next_run_at   TIMESTAMPTZ,                -- precomputed next due time
  version       INT NOT NULL                -- optimistic concurrency on updates
);
CREATE INDEX due_idx ON jobs (partition_id, next_run_at) WHERE state = 'active';

CREATE TABLE runs (
  run_id        BIGINT PRIMARY KEY,
  job_id        BIGINT NOT NULL,
  scheduled_for TIMESTAMPTZ NOT NULL,
  attempt       INT NOT NULL DEFAULT 1,
  status        VARCHAR(10) NOT NULL,       -- pending | queued | running | succeeded | failed | dead
  lease_owner   TEXT,
  lease_until   TIMESTAMPTZ,
  fencing_token BIGINT NOT NULL DEFAULT 0,
  not_before    TIMESTAMPTZ,                -- used for retry delays
  UNIQUE (job_id, scheduled_for)            -- a schedule fires exactly one run row
);
CREATE INDEX runs_lease_idx ON runs (status, lease_until);   -- reaper
CREATE INDEX runs_ready_idx ON runs (status, not_before);    -- sweeper and delayed retries`, caption: "The UNIQUE constraint is the cheapest and strongest duplicate defence: two schedulers that both notice the same due time can create only one run row." },
        { t: "compare", title: "Where to keep job state", items: [
          { name: "Sharded relational DB (Postgres/MySQL)", pros: ["Transactions, unique constraints, partial indexes, `SKIP LOCKED` for concurrent claiming", "Easy to query history"], cons: ["Write throughput per node is limited, so shard by job_id; index churn on next_run_at"], useWhen: "Our choice; correctness features are what a scheduler needs." },
          { name: "Wide-column store (Cassandra)", pros: ["Huge write throughput; partition by time bucket for due jobs"], cons: ["No multi-row transactions; claiming needs lightweight transactions that are slow; tombstones from queue-like use"], useWhen: "Extreme write volume with simple semantics." },
          { name: "Redis sorted set only", pros: ["Very fast due-time pop"], cons: ["Durability and failover can lose entries; no rich queries"], useWhen: "A cache or index of due times on top of a durable store, never the only copy." }
        ] },
        { t: "h", text: "Partitioning" },
        { t: "list", ordered: false, items: [
          "**Scheduler partition** = `hash(job_id) mod 64`. Each partition is owned by exactly one scheduler instance at a time via a lease; 64 is large enough to rebalance across many schedulers ([[consistent-hashing]] or a simple assignment table).",
          "**Database shard** is chosen by partition id (several partitions per shard), so a job and its runs live together, a partition's due scan hits one shard, and claiming needs no cross-shard transaction. DAG state is the exception: all `node_runs` of one DAG run are sharded by `dag_run_id`, even though the nodes are different jobs.",
          "**Run history** is time-partitioned by the day of `scheduled_for` so retention is dropping partitions (the unique key includes that column, so it stays enforceable; in PostgreSQL the primary key must include it too); older runs move to [[object-storage]].",
          "**Tenant data** is queried by `(tenant_id, job_id)`: keep a secondary index or a separate lookup so tenant listings do not scatter to all shards."
        ] }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "steps", title: "Evolving the design", items: [
          { title: "Version 0: cron on one machine", text: "Simple and reliable until the machine dies, and then nothing runs and nobody knows." },
          { title: "Version 1: database plus one scheduler loop", text: "Jobs live in a table; a process queries `next_run_at <= now()` every second and runs them inline. Now durable, but one process is both scheduler and executor." },
          { title: "Version 2: queue between scheduler and workers", text: "The scheduler only creates runs and enqueues them. Workers scale independently and slow jobs no longer delay scheduling ([[message-queues]])." },
          { title: "Version 3: leases, heartbeats and a reaper", text: "Workers that die mid-job are detected and their runs re-queued, with fencing to block zombies." },
          { title: "Version 4: partitioned schedulers with leader leases", text: "Schedulers split the job space; each partition has one owner, and ownership moves on failure." },
          { title: "Version 5: retries, DAGs, quotas, observability", text: "Delayed re-queue with backoff, a dependency engine, per-tenant fairness and metrics." }
        ] },
        { t: "diagram", dir: "LR", caption: "Scheduling (decide) is separated from execution (do) by a durable queue.", nodes: [
          { id: "c", label: "Clients / UI", kind: "client" },
          { id: "api", label: "Job API", kind: "service", sub: "validate, auth, quotas" },
          { id: "db", label: "Job + run store", kind: "db", sub: "sharded SQL" },
          { id: "co", label: "Coordinator", kind: "service", sub: "etcd: partition leases" },
          { id: "sch", label: "Schedulers", kind: "cron", sub: "one owner per partition" },
          { id: "q", label: "Ready queues", kind: "queue", sub: "by priority / tenant" },
          { id: "w", label: "Workers", kind: "worker", sub: "lease, run, heartbeat" },
          { id: "t", label: "Targets", kind: "external", sub: "HTTP, handlers" },
          { id: "rp", label: "Reaper", kind: "cron", sub: "expired leases" },
          { id: "dag", label: "DAG engine", kind: "service", sub: "on run completion" },
          { id: "obs", label: "Metrics, logs, alerts", kind: "external" }
        ], edges: [
          { from: "c", to: "api", label: "manage jobs" },
          { from: "api", to: "db", label: "definitions" },
          { from: "sch", to: "co", label: "own partitions", bidir: true },
          { from: "sch", to: "db", label: "due scan, create run" },
          { from: "sch", to: "q", label: "enqueue" },
          { from: "w", to: "q", label: "pull" },
          { from: "w", to: "db", label: "claim, heartbeat, done" },
          { from: "w", to: "t", label: "invoke" },
          { from: "rp", to: "db", label: "reclaim" },
          { from: "rp", to: "q", label: "requeue" },
          { from: "dag", to: "db", label: "children", dashed: true },
          { from: "w", to: "obs", label: "events", dashed: true }
        ] },
        { t: "h", text: "Core flow 1: a recurring job becomes a run" },
        { t: "sequence", caption: "The due scan and run creation are one transaction, so a crash cannot lose or duplicate the run.", actors: [{ id: "s", label: "Scheduler P7" }, { id: "d", label: "DB shard" }, { id: "q", label: "Ready queue" }, { id: "w", label: "Worker" }, { id: "t", label: "Target" }], steps: [
          { from: "s", to: "d", text: "Read jobs in partition 7 with next_run_at <= now + 60 s; load them into the timing wheel", note: "A plain indexed read; nothing is changed yet" },
          { from: "s", to: "d", text: "When the timer fires, one transaction: re-check job version, INSERT run status=pending, UPDATE job next_run_at", note: "Commit is the point where the run exists. UNIQUE constraint guards duplicates." },
          { from: "s", to: "q", text: "Publish run_id; mark status=queued only if still pending", note: "If the scheduler dies between commit and publish, a sweeper republishes pending runs (outbox pattern)" },
          { from: "w", to: "q", text: "Pull run_id" },
          { from: "w", to: "d", text: "Claim: UPDATE run SET running, lease_owner, lease_until=now+60s, fencing_token+1 WHERE status IN ('pending','queued') AND not_before has passed", note: "Zero rows updated means someone else has it: drop the message" },
          { from: "w", to: "t", text: "Invoke with run_id and attempt" },
          { from: "w", to: "d", text: "Heartbeat every 10 s: extend lease if token still matches" },
          { from: "t", to: "w", text: "200 OK", dashed: true },
          { from: "w", to: "d", text: "Complete(status=succeeded, token)" }
        ] },
        { t: "h", text: "Core flow 2: a worker dies mid-job" },
        { t: "sequence", caption: "Lease expiry, requeue, and fencing that rejects the zombie.", actors: [{ id: "a", label: "Worker A" }, { id: "d", label: "DB" }, { id: "r", label: "Reaper" }, { id: "b", label: "Worker B" }], steps: [
          { from: "a", to: "d", text: "Claim run 42, token=1, lease 60 s" },
          { from: "a", to: "a", text: "Long GC pause / network partition: heartbeats stop" },
          { from: "r", to: "d", text: "Find running runs with lease_until < now; set status=queued, attempt+1 (if attempts left)" },
          { from: "b", to: "d", text: "Claim run 42, token=2" },
          { from: "a", to: "d", text: "Wakes up, Complete(token=1)", note: "Rejected: token is stale" },
          { from: "d", to: "a", text: "stale_token: abandon", dashed: true },
          { from: "b", to: "d", text: "Complete(token=2): succeeded" }
        ] },
        { t: "p", text: "**Narrative.** The database is the single source of truth and the queue is only a delivery mechanism that may duplicate or lose a message without harm: a duplicate fails the claim, a loss is repaired by a sweeper that re-enqueues `pending` or `queued` runs older than a threshold. The same sweeper publishes delayed retries once their `not_before` time arrives. Schedulers decide; workers execute; the reaper cleans up after crashes. None of them holds state that cannot be rebuilt from the store." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: finding due jobs and owning them",
      blocks: [
        { t: "h", text: "How to trigger at a time" },
        { t: "compare", title: "Time-triggering techniques", items: [
          { name: "Poll the database for due rows", pros: ["Durable, simple, correct after restarts", "Index `(partition, next_run_at)` makes it cheap: only due rows are read"], cons: ["Precision bounded by poll interval; load on the database every tick", "Hot range in the index when many jobs share a time"], useWhen: "Precision of seconds; our base mechanism." },
          { name: "Delay queue (Redis sorted set, SQS delay, RabbitMQ TTL+DLX)", pros: ["Cheap time-ordered pop; no table scanning"], cons: ["Must be kept consistent with definitions (edits and deletes need removal); SQS delay is capped at 15 minutes; Redis persistence can lose recent writes"], useWhen: "Short delays such as retries and timeouts, backed by the DB." },
          { name: "In-memory hierarchical timing wheel", pros: ["O(1) insert and delete; precision is set by the tick size"], cons: ["Volatile: must be reloaded from the store; timers must be tracked per owner"], useWhen: "High precision: load the next few minutes from the DB into a wheel." }
        ] },
        { t: "p", text: "**Decision: two levels.** Each partition owner queries the database every few seconds for jobs due in the next **60 seconds** (the lookahead), puts them in an in-memory timing wheel or delay heap, and fires them at their exact times. The database is the truth; memory is a cache of the near future. Updates to a job inside the lookahead window bump its `version`; when the timer fires, the scheduler re-checks the version inside the run-creating transaction and discards stale timers." },
        { t: "code", lang: "text", code: `timing wheel: 60 slots of 1 s each (second-level wheel), overflow wheel for minutes
  insert job due at t:  slot = t mod 60  (if t - now < 60 else overflow)
  tick every second:    pop slot, fire all; cascade overflow entries into the fine wheel when their minute begins
Insert and fire are O(1), compared with O(log n) for a heap.`, caption: "Kafka uses hierarchical timing wheels internally for delayed operations; the idea is reusable here." },
        { t: "h", text: "Who scans which partition" },
        { t: "compare", title: "Ensuring one owner per due job", items: [
          { name: "Single leader scheduler with standbys", pros: ["Simplest to reason about; no overlap"], cons: ["One process is the throughput ceiling and the failover pause delays everything"], useWhen: "Small scale." },
          { name: "All schedulers compete with `FOR UPDATE SKIP LOCKED`", pros: ["No coordination service; natural load balancing; correct through row locks"], cons: ["Contention and wasted reads on the hot head of the index; every node hammers the same shard"], useWhen: "Moderate scale, very effective and often underrated." },
          { name: "Partitioned ownership with leases (chosen)", pros: ["Each partition has one owner with its own index range; linear scale; no contention", "Failover moves only the dead owner's partitions"], cons: ["Needs a coordinator (etcd/ZooKeeper) and fencing on ownership"], useWhen: "Our scale." }
        ] },
        { t: "p", text: "**Lease mechanics** ([[leader-election]], [[distributed-locks]]): a scheduler holds a lease (TTL 10 s, renewed every 3 s) on each partition it owns. If it dies, the lease expires and another claims it. A lease holder may be paused rather than dead and act after its lease is gone, so the lease carries an **epoch**. A new owner first writes its epoch into the partition's row on the database shard, and every run-creating transaction checks its epoch against that row, and the UNIQUE run key makes a double scan harmless even if that check is missed. We use both; defence in depth is cheap here." },
        { t: "h", text: "Clocks and time zones" },
        { t: "list", ordered: false, items: [
          "Compute `next_run_at` in UTC from the cron expression plus time zone at write time, and recompute after each firing. Never compute 'next' from the current clock alone: compute from the previous scheduled time so a delay does not drift the schedule.",
          "Schedulers synchronise with NTP; small skew between them means runs fire a few milliseconds early or late, not twice, because run creation is guarded by the database ([[time-and-clocks]]).",
          "Daylight saving: a local time that does not exist is skipped or shifted forward; a repeated local time runs once. Document the choice."
        ] },
        { t: "h", text: "Missed-run (misfire) policy" },
        { t: "p", text: "After an outage, `next_run_at` is far in the past. Options: **skip** (advance to the next future time, right for 'send the current metrics'), **run_once** (execute one catch-up run, right for 'rebuild the index'), **run_all** (create every missed run, right for per-interval data processing where each window matters, but rate limited so a 24-hour backlog does not flood). Make it per job, default run_once, and cap run_all backfill concurrency." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: exactly-once-ish execution and worker failure",
      blocks: [
        { t: "h", text: "Why exactly once is not available" },
        { t: "p", text: "Consider a worker that charged a card and crashed before recording success. Did the charge happen? The scheduler cannot know. It must either run again (possible double charge) or not (possible missed charge). This is the two generals problem in miniature ([[idempotency-exactly-once]], [[delivery-semantics]]). We choose **at-least-once** and give the job the tools to make repeats harmless." },
        { t: "table", head: ["Layer", "Mechanism", "What it prevents"], rows: [
          ["Run creation", "UNIQUE(job_id, scheduled_for)", "Two schedulers creating two runs for one due time"],
          ["Claim", "Conditional update from pending or queued to running", "Two workers taking the same queued message"],
          ["Lease and heartbeat", "lease_until extended while alive", "A dead worker holding a run forever"],
          ["Fencing token", "Token increments on each claim; writes require current token", "A zombie worker overwriting a newer attempt's result"],
          ["Idempotency key to the target", "run_id (stable across attempts) sent to the job", "Repeated side effects in the business system"],
          ["Sweeper", "Re-enqueue pending or queued runs stuck too long", "Lost queue messages"]
        ], caption: "Six layers, each covering a failure the others do not." },
        { t: "h", text: "The job author's part" },
        { t: "code", lang: "java", code: `// A handler that is safe to run twice
void charge(RunContext ctx, Invoice inv) {
    // The payment provider dedups on this key; the same run retries with the same key
    String key = "run-" + ctx.runId();
    PaymentResult r = payments.charge(inv.amount(), inv.customer(), key);

    // Record the outcome idempotently; a repeat is a no-op
    db.update("INSERT INTO charges(run_id, result) VALUES (?, ?) ON CONFLICT (run_id) DO NOTHING",
              ctx.runId(), r.status());
}`, caption: "The scheduler provides a stable run id; the handler turns it into an idempotency key at every side-effect boundary. For database-only work, commit the effect and the 'done' marker in one transaction." },
        { t: "p", text: "Note the difference between **run id** and **attempt**. The idempotency key must be the run id, not the attempt number, or each retry looks like new work." },
        { t: "h", text: "Lease length and heartbeats" },
        { t: "p", text: "A short lease recovers quickly from crashes but punishes pauses (GC, slow network) with false re-execution. A long lease is safe but slow. Use a **short lease (60 s) renewed by heartbeats (every 10 s)**: a healthy long job runs for hours, a dead one is detected within about a minute ([[failure-detection]]). If the heartbeat is rejected (stale token or cancel requested), the worker must stop. For jobs that cannot heartbeat (a blocking HTTP call), set lease to timeout plus margin." },
        { t: "h", text: "Cancellation, timeouts and poison jobs" },
        { t: "list", ordered: false, items: [
          "**Timeout**: the worker enforces a deadline; the scheduler's reaper also marks runs over their timeout. A cooperative cancel flag is returned on heartbeat; for external HTTP targets we can only stop waiting, so the remote work may still finish, another reason for idempotency.",
          "**Poison job**: one that crashes workers. Count crashes per run; after N lease expiries move it to `dead` instead of passing it around the fleet ([[dead-letter-backpressure]]).",
          "**Overlap policy**: before creating a run, check for an unfinished run of the same job; `skip` records a skipped run, `queue` holds it, `allow` proceeds."
        ] }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: retries, priorities, multi-tenancy and DAGs",
      blocks: [
        { t: "h", text: "Retries with backoff and jitter" },
        { t: "viz", id: "retry-backoff", caption: "Compare fixed, exponential and jittered retries when many clients fail at once, and watch how jitter flattens the retry wave." },
        { t: "p", text: "On a retryable failure, set `not_before = now + delay`, status `pending`, attempt + 1. Delay grows exponentially with full jitter: `random(0, min(max, base * 2^(attempt-1)))`. With base 10 s the ceilings for attempts 1-5 are 10, 20, 40, 80, 160 s. Jitter stops thousands of jobs that failed together from retrying together and killing the recovering target ([[retries-backoff-jitter]]). Non-retryable errors (400, validation) go straight to failed. After `max_attempts`, mark `dead`, alert, and allow manual replay." },
        { t: "h", text: "Queues, priority and fairness" },
        { t: "compare", title: "Dispatching runs fairly", items: [
          { name: "One FIFO queue", pros: ["Simple, maximum throughput"], cons: ["A tenant enqueuing 1M jobs delays everyone; urgent jobs wait behind bulk"], useWhen: "Single tenant." },
          { name: "Priority queues (high, normal, low) with weighted consumption", pros: ["Urgent work jumps ahead", "Weights such as 8:3:1 prevent low from starving"], cons: ["Does not isolate tenants"], useWhen: "Add as the first level." },
          { name: "Per-tenant queues with round-robin or weighted fair dispatch and concurrency caps", pros: ["One tenant's backlog only delays itself; quotas are enforceable"], cons: ["Many queues to manage; dispatcher must be smart", "Needs per-tenant running counters"], useWhen: "Multi-tenant SaaS. Our choice, on top of priorities." }
        ] },
        { t: "p", text: "Enforce limits at two points: **rate** (runs started per second per tenant, a token bucket in Redis, [[rate-limiting-algorithms]]) and **concurrency** (running runs per tenant). When a tenant is at its cap, its runs stay queued and a metric shows 'throttled', which is better than silently slow. For outbound HTTP targets, limit concurrency per destination host so our spike does not become their outage ([[multi-tenancy]])." },
        { t: "h", text: "DAG dependencies" },
        { t: "p", text: "A DAG run creates one node-run per task with a `remaining_parents` counter (all node-runs of a DAG run live on one shard, chosen by `dag_run_id`). When a node succeeds, in the same transaction as recording success, decrement each child's counter; a child that reaches zero becomes `pending` and is enqueued. A failure marks descendants `upstream_failed` unless the edge says otherwise. Validate acyclicity at submission with a topological sort." },
        { t: "code", lang: "sql", code: `-- on success of node n in dag run r, in one transaction
UPDATE node_runs SET status='succeeded' WHERE dag_run_id = :r AND node = :n AND status='running';
UPDATE node_runs SET remaining_parents = remaining_parents - 1
 WHERE dag_run_id = :r AND node IN (SELECT child FROM edges WHERE dag_id = :d AND parent = :n);
UPDATE node_runs SET status='pending'
 WHERE dag_run_id = :r AND remaining_parents = 0 AND status='blocked';`, caption: "Because the success and the counter updates commit together, a crash cannot lose a trigger. The first statement's row count guards against double decrementing on a duplicate completion: only proceed if it changed a row." },
        { t: "p", text: "**DAG scheduler versus durable workflow engine.** A DAG describes dependencies between independent jobs. Temporal-style engines persist the execution history of code so a long workflow (waits of weeks, compensation logic) resumes mid-function. If the interviewer asks for sagas and human approvals, that is the workflow engine shape ([[saga-pattern]])." },
        { t: "h", text: "Observability" },
        { t: "list", ordered: false, items: [
          "**Scheduling lag** (actual start minus scheduled time), per priority and tenant: the SLI that matches the SLO.",
          "Queue depth and oldest message age, running count, success and failure rate, retry and dead-letter counts, lease expiries.",
          "A **canary job** scheduled every minute whose absence pages: it verifies the whole path ([[observability]]).",
          "Per run: status history, logs link and the trace id propagated to the target."
        ] }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["Bottleneck", "Symptom", "Mitigation"], rows: [
          ["Midnight thundering herd", "Start lag spikes to minutes", "Default jitter, pre-scaled workers, pre-created runs a minute ahead, priority so important jobs go first"],
          ["Due scan hot range", "Slow scheduler queries", "Partitioned index by (partition, next_run_at), batch claims, lookahead into memory"],
          ["DB write throughput", "Claims and heartbeats queue up", "Shard by job id; batch heartbeats per worker; keep heartbeats in a fast store (Redis) with periodic DB checkpoint (the reaper must then check Redis, not only the lagging database column)"],
          ["Run history growth", "Table bloat", "Daily partitions, drop or archive"],
          ["Queue backlog", "Workers cannot keep up", "Autoscale on queue age, shed or defer low priority ([[timeouts-load-shedding]])"],
          ["Scheduler failover gap", "Seconds of missed timers", "Short leases, standby warm with the lookahead loaded; on takeover scan for overdue jobs immediately"],
          ["Slow targets", "Worker slots exhausted by one destination", "Per-destination concurrency caps, timeouts, circuit breakers ([[circuit-breaker-bulkhead]])"],
          ["Region loss", "All scheduling stops", "Replicated store with a standby region; make only one region active per partition to avoid double firing; accept replication-lag loss window or use synchronous replication"]
        ] },
        { t: "h", text: "10x and 100x" },
        { t: "p", text: "**10x (1B runs/day):** 11,600 runs/s average and close to a million per second at the spike, so sharded stores, more partitions (1024), heartbeats out of the database, and heavy reliance on jitter. **100x** pushes toward cells: independent scheduler stacks per tenant group or region, each with its own database and queues, with a router in front, limiting the blast radius." },
        { t: "h", text: "Consistency choices" },
        { t: "p", text: "Run creation, claim and completion need strong consistency (a single shard's transactions are enough). History dashboards can be served from replicas and may lag seconds ([[replication-lag-patterns]]). During a partition between schedulers and the database, stop firing rather than fire blind: delayed is better than duplicated beyond our guarantees." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why"], rows: [
          ["Execution guarantee", "At-least-once with idempotent jobs", "At-most-once (never retry)", "At-most-once silently drops work; offer it only as an explicit per-job option for non-repeatable actions"],
          ["Source of truth", "Database; queue only delivers", "Queue as the store", "Queues cannot express edit, pause, unique constraints or history"],
          ["Due detection", "Poll with lookahead plus timing wheel", "Delay queue only", "Survives edits, deletes and restarts"],
          ["Ownership", "Partition leases", "Single leader; or competing SKIP LOCKED", "Single leader is a ceiling; competing consumers contend at large scale but are fine smaller"],
          ["Worker model", "Pull with leases", "Push to workers", "Pull gives backpressure; push needs load knowledge"],
          ["Delivery to third parties", "HTTP with signature, retries and run id", "Exactly-once claims", "Impossible across a network"],
          ["DAGs", "Counter-based dependency engine", "External orchestrator", "Adequate for job graphs; long stateful workflows need a workflow engine"]
        ] },
        { t: "p", text: "**Should you build it?** Kubernetes CronJobs, AWS EventBridge Scheduler with Step Functions, Airflow and Temporal cover much of this. In an interview, mention them, then design it because the question is about the mechanisms. See [[task-scheduling-workflows]] for where each fits." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions interviewers ask",
      blocks: [
        { t: "h", text: "1. Two schedulers think they own the same partition. What happens?" },
        { t: "p", text: "Possible during a long pause or partition. Both may try to create the run; the UNIQUE (job_id, scheduled_for) constraint lets one succeed and the other get a conflict and skip. The partition epoch check additionally rejects writes from the stale owner. Nothing runs twice from this cause." },
        { t: "h", text: "2. How do you schedule a job '30 minutes from now' 100,000 times a second?" },
        { t: "p", text: "These are delayed one-off jobs (order expiry). Write the run directly with `not_before`, sharded by id, and use a delay structure per shard (timing wheel loaded from an index on `not_before`). Batch the inserts. If they are fire-and-forget with no editing, a partitioned delay topic (per-minute buckets consumed when due) is cheaper ([[cs-message-queue]])." },
        { t: "h", text: "3. A user edits a job while it is about to fire. Which version runs?" },
        { t: "p", text: "Define it: the version that is current when the run row is created. The scheduler's transaction re-reads the job with its version; a stale in-memory timer is discarded. Runs already created keep a snapshot of target and payload so history is truthful and retries are consistent." },
        { t: "h", text: "4. How do you stop one tenant's cron storm from delaying everyone?" },
        { t: "p", text: "Per-tenant queues with fair dispatch, rate and concurrency caps, admission limits on job creation (minimum interval, maximum jobs), separate worker pools for priority classes, and alerting on tenant-level lag. Quotas must be enforced by the dispatcher, not merely documented." },
        { t: "h", text: "5. Your queue loses a message. Is the job lost?" },
        { t: "p", text: "No, because the run row exists. A sweeper finds runs stuck in `pending` or `queued` longer than a threshold and re-publishes them. This may create a duplicate message, which the conditional claim absorbs. That is the reason the database, not the queue, is authoritative (compare [[outbox-pattern]])." },
        { t: "h", text: "6. How do you support 'run at most once', for example a one-time email blast?" },
        { t: "p", text: "Mark the job non-retryable and record the claim before invoking; if the worker dies, leave it in `unknown` and ask a human rather than retry. State clearly that you trade a possible miss for no duplicates, and that the job should still dedup recipients using the run id." },
        { t: "h", text: "7. How would you deploy a new version of workers while jobs are running?" },
        { t: "p", text: "Workers drain: stop leasing new runs, finish current ones within a grace period, then exit. Long jobs that exceed the grace period release or let the lease expire and re-run, so they should checkpoint progress. Use rolling or blue-green deployment of worker pools ([[deployment-strategies]])." },
        { t: "h", text: "8. How do you handle a job that takes longer than its interval?" },
        { t: "p", text: "That is the overlap policy. `skip` records 'skipped due to overlap' and alerts if persistent; `queue` keeps one pending follow-up (not an unbounded pile); `allow` runs concurrently and the handler must tolerate it. Default skip." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "compare", title: "Adequate versus strong", items: [
          { name: "Adequate answer", pros: ["Database of jobs, a scheduler that polls, a queue and workers", "Mentions retries", "Says 'leader election' for the scheduler"], cons: ["Cannot explain what happens when a worker dies or a queue duplicates", "Claims exactly-once", "Ignores the top-of-hour spike", "One scheduler with no partitioning story"], useWhen: "A pass, probed hard on failure." },
          { name: "Strong answer", pros: ["Quantifies the spike (83k/s versus 1.2k/s average) and designs for it with jitter and pre-scaling", "Unique run key, conditional claims, leases, heartbeats, fencing tokens and idempotency keys, each mapped to a failure", "Separates scheduling from execution; database is the truth", "Partitioned schedulers with leases and in-memory lookahead", "Defines misfire and overlap policies and time-zone handling", "Fair multi-tenant dispatch, priorities, DAG triggering in one transaction", "Monitors scheduling lag and uses canary jobs"], cons: [], useWhen: "Strong hire." }
        ] },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "'Use a distributed lock so it runs exactly once' with no fencing.",
          "Running jobs inside the scheduler process.",
          "No plan for runs lost between scheduler and queue.",
          "Retries without backoff or jitter.",
          "No answer for missed runs after downtime."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second pitch", text: "'Jobs live in sharded SQL with a precomputed next_run_at. Partitioned schedulers, each holding a lease, load the next minute of due jobs into a timing wheel and at fire time create a run row, unique on job and scheduled time, then publish it to per-tenant priority queues. Workers pull, claim with a conditional update, heartbeat a short lease and report with a fencing token; a reaper requeues expired leases and a sweeper republishes stuck runs. Execution is at least once with a stable run id as the idempotency key. Retries use exponential backoff with jitter, DAGs trigger children in the success transaction, and the top-of-hour spike is handled with jitter, pre-scaling and priorities.'" }
      ]
    }
  ],
  takeaways: [
    "Separate deciding (schedulers) from doing (workers) with a queue, and keep the database as the only source of truth.",
    "The average is about 1,160 runs/s but midnight can demand 83,000/s: jitter schedules, pre-scale, prioritise.",
    "Partition the due-job search and give each partition one owner with a lease; load the near future into a timing wheel.",
    "Exactly-once execution is impossible: run at least once, give each run a stable id, and make handlers idempotent.",
    "Layer defences: unique run key, conditional claim, short lease with heartbeats, fencing token, sweeper for lost messages.",
    "Define misfire, overlap, timezone and retry policies explicitly; they are product decisions.",
    "Fairness needs per-tenant queues and caps, not just priority levels.",
    "Trigger DAG children in the same transaction that records the parent's success."
  ],
  interviewQuestions: [
    { q: "A worker finishes a job but crashes before acknowledging. What happens and how do you keep it safe?", level: "SDE-2", hint: "At-least-once plus idempotency.", answer: ["The lease expires, the reaper requeues the run, and another worker executes it: at-least-once.", "The handler uses the stable run id as an idempotency key at each side effect (payment provider, unique DB row).", "The original worker, if it returns, is rejected by the fencing token."] },
    { q: "How do you find due jobs among 10 million without scanning all of them?", level: "SDE-2", hint: "Index on next run time and partition it.", answer: ["Store next_run_at and index (partition, next_run_at) for active jobs; query only due rows.", "Each partition owner loads the next minute into a timing wheel for precise firing.", "Recompute next_run_at from the previous scheduled time in the same transaction that creates the run."] },
    { q: "Ten percent of all jobs are scheduled at exactly midnight. How do you keep the SLO?", level: "SDE-2", hint: "Spread load and prioritise.", answer: ["Offer jitter or smearing for jobs that do not need the exact second, and make it the default.", "Pre-scale workers from the known schedule and prioritise latency-sensitive runs; queue the rest.", "Batch database operations and shard so the run-creation burst is spread; report lag honestly."] },
    { q: "Design retries for a webhook job that fails when the customer's server is down for an hour.", level: "SDE-2", hint: "Backoff, jitter, caps, dead letter.", answer: ["Exponential backoff with full jitter, capped (for example 1 hour), with a maximum total retry window.", "Limit concurrency per destination and use a circuit breaker so one dead target does not exhaust workers.", "After exhaustion move to dead state, alert the owner, and allow replay."] }
  ],
  quiz: [
    { q: "Two scheduler instances briefly both believe they own partition 3 and both see job 9 due at 10:00. What prevents two runs?", options: ["Their clocks are synchronised", "A UNIQUE constraint on (job_id, scheduled_for) in the run table", "The queue deduplicates messages automatically", "Workers notice duplicates by reading logs"], answer: 1, explain: "The database rejects the second insert atomically, regardless of what each scheduler believes. Clock sync does not create mutual exclusion, most queues deliver at least once, and logs are not a correctness mechanism." },
    { q: "Worker A's lease expired during a long GC pause; worker B now holds the run. A wakes and marks it succeeded. What stops A from overwriting B's state?", options: ["A checks its local lease timer", "B deletes A's process", "The reaper restarts A", "The fencing token: A's token is older than the current one, so the write is rejected"], answer: 3, explain: "A paused process cannot reliably know time has passed, so the store must enforce it: each claim increments the token and writes require the current token. Self-checks can happen before the pause and act after it." },
    { q: "The scheduler was down for 6 hours. A job runs hourly to rebuild a cache from the latest data. Which misfire policy fits?", options: ["run_once: execute a single catch-up run", "run_all: execute all six missed runs", "Never run it again", "skip with no alert"], answer: 0, explain: "The rebuild uses the latest data, so six executions repeat identical work and one is enough. run_all suits jobs that process a specific time window each. Silently skipping may leave the cache stale until the next tick." },
    { q: "A job side effect is a card charge. What should the handler use as the idempotency key?", options: ["The attempt number", "A new random UUID on each execution", "The run id, which stays the same across retries of that run", "The worker id"], answer: 2, explain: "The key must be identical for every retry of the same logical work, so the provider recognises it. A fresh UUID or the attempt number looks like new work on every retry and permits double charges." },
    { q: "1,000 runs/s average, each lasting 20 s. How many concurrent slots does Little's law say you need on average?", options: ["50", "20,000", "1,000", "200,000"], answer: 1, explain: "Concurrency equals arrival rate times duration: 1,000 x 20 = 20,000. Sizing by arrival rate alone (1,000) or dividing (50) ignores that each run holds a slot for its duration." },
    { q: "A tenant submits a million jobs all due now and others' jobs are delayed. What is the structural fix?", options: ["Per-tenant queues with fair dispatch and concurrency and rate caps", "Increase the retry limit", "One larger FIFO queue", "Raise everyone's priority"], answer: 0, explain: "Fair queuing makes the offender's backlog delay only itself. A bigger FIFO preserves the problem, and raising all priorities makes priority meaningless." }
  ],
  flashcards: [
    { front: "At-least-once plus idempotency", back: "The scheduler may run a job again after a failure; the job uses a stable run id so the repeated side effect has no additional effect." },
    { front: "Lease", back: "Time-limited ownership renewed by heartbeats; if it expires, the work is given to someone else." },
    { front: "Fencing token", back: "A number that increases with each lease grant; the store rejects writes carrying an older token, stopping zombie workers." },
    { front: "Timing wheel", back: "Circular array of time slots giving O(1) timer insertion and expiry; hierarchical wheels cover long delays." },
    { front: "Misfire policy", back: "What to do with runs missed during downtime: skip, run once, or run all (backfill)." },
    { front: "Overlap policy", back: "What to do when the previous run is still active: allow, skip or queue." },
    { front: "Why DB and not queue as truth?", back: "Queues may lose or duplicate and cannot express edits, unique keys or history; the database holds state and the queue only delivers." },
    { front: "Little's law", back: "Concurrency = arrival rate x duration; 1,160 runs/s x 30 s is about 35,000 running jobs." },
    { front: "Full jitter backoff", back: "delay = random(0, min(cap, base x 2^(attempt-1))); spreads retries so a recovering target is not stampeded." },
    { front: "DAG trigger rule", back: "Each node tracks remaining parents; success of a parent decrements children in the same transaction; zero means ready." }
  ],
  resources: [
    { title: "Distributed Periodic Scheduling with Cron (SRE Book)", url: "https://sre.google/sre-book/distributed-periodic-scheduling/", type: "book", author: "Google SRE", why: "How Google runs cron reliably with leader election and why double and missed launches matter.", free: true },
    { title: "Apache Airflow documentation", url: "https://airflow.apache.org/docs/apache-airflow/stable/index.html", type: "docs", author: "Apache Airflow", why: "DAG scheduling, retries, backfill and misfire-like behaviour in a widely used system.", free: true },
    { title: "Temporal: Workflows", url: "https://docs.temporal.io/workflows", type: "docs", author: "Temporal", why: "The durable execution alternative for long stateful workflows, to contrast with a job scheduler.", free: true },
    { title: "How to do distributed locking", url: "https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html", type: "article", author: "Martin Kleppmann", why: "Why leases need fencing tokens, with the paused-process example.", free: true },
    { title: "Quartz Scheduler documentation", url: "https://www.quartz-scheduler.org/documentation/", type: "docs", author: "Quartz", why: "Misfire instructions, triggers and clustering in a classic JVM scheduler.", free: true }
  ],
  sources: [
    { title: 'Google SRE book: Distributed Periodic Scheduling with Cron', url: 'https://sre.google/sre-book/distributed-periodic-scheduling/', supports: 'Google\'s distributed cron runs replicas with a single Paxos-elected leader that alone launches jobs, and it prefers skipping a launch over risking a double launch.' },
    { title: 'Martin Kleppmann: How to do distributed locking', url: 'https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html', supports: 'A lock or lease needs a monotonically increasing fencing token checked on every write to protect against a paused process acting late.' },
    { title: 'Quartz docs: JDBC-JobStore clustering', url: 'https://www.quartz-scheduler.org/documentation/quartz-2.3.0/configuration/ConfigJDBCJobStoreClustering.html', supports: 'Quartz clustering shares one database across nodes for fail-over and load balancing; the first node to acquire a trigger fires it.' },
    { title: 'Quartz docs: Triggers (lesson 4)', url: 'https://www.quartz-scheduler.org/documentation/quartz-2.3.0/tutorials/tutorial-lesson-04.html', supports: 'A misfire happens when a persistent trigger misses its fire time, and each trigger type offers misfire instructions.' },
    { title: 'Amazon SQS docs: Delay queues', url: 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-delay-queues.html', supports: 'The maximum SQS delay is 15 minutes.' },
    { title: 'PostgreSQL docs: SELECT (locking clause)', url: 'https://www.postgresql.org/docs/current/sql-select.html', supports: 'SELECT ... FOR UPDATE supports a SKIP LOCKED option.' },
    { title: 'PostgreSQL docs: Table partitioning, limitations', url: 'https://www.postgresql.org/docs/current/ddl-partitioning.html', supports: 'A unique or primary key constraint on a partitioned table must include all partition key columns.' },
    { title: 'Confluent blog: Apache Kafka, Purgatory and Hierarchical Timing Wheels', url: 'https://www.confluent.io/blog/apache-kafka-purgatory-hierarchical-timing-wheels/', supports: 'A timing wheel has O(1) insert and delete, whereas priority-queue timers cost O(log n).' },
    { title: 'Redis docs: Persistence', url: 'https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/', supports: 'With the default fsync-every-second AOF policy, up to about a second of writes can be lost on a crash.' }
  ],
  checked: '2026-12-15',
  viz: ["estimation-calculator", "retry-backoff"]
});
