SDH.addTopic({
  id: 'task-scheduling-workflows',
  track: 'messaging',
  kind: 'concept',
  title: 'Task Scheduling & Workflow Orchestration',
  subtitle: 'Run the right work at the right time, survive crashes in the middle, and never do it twice by accident.',
  level: 2,
  minutes: 35,
  importance: 2,
  tags: ['cron', 'scheduler', 'airflow', 'temporal', 'step-functions', 'workflow', 'durable-execution', 'retries', 'idempotency'],
  prereqs: ['message-queues', 'idempotency-exactly-once'],
  related: ['cs-job-scheduler', 'leader-election', 'distributed-locks', 'saga-pattern', 'retries-backoff-jitter', 'dead-letter-backpressure', 'batch-processing', 'delivery-semantics'],
  summary: 'Scheduling decides when work runs (cron expressions, delayed jobs, recurring triggers); orchestration decides in what order and with what recovery a multi-step process runs (DAGs in Airflow, durable workflows in Temporal, state machines in Step Functions). The hard parts are making triggers highly available without firing twice, retrying safely with idempotent tasks, and surviving crashes mid-workflow.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: cron works until it does not',
      blocks: [
        { t: 'p', text: "Every system grows scheduled work: send the daily digest at 8 a.m., expire unpaid orders after 30 minutes, retry the failed webhook in 5 minutes, rebuild the search index nightly, charge subscriptions on the 1st. The first implementation is a line in `crontab` on one server. It works for a year." },
        { t: 'p', text: "Then the problems show up, in roughly this order." },
        { t: 'list', ordered: false, items: [
          "**The server dies at 01:55.** The 02:00 job never ran, nobody noticed, and there is no record that it should have.",
          "**You add a second server for availability.** Now both run the job and every customer gets two emails and two charges.",
          "**The job takes longer than its interval.** The 10-minute job takes 14 minutes, so two copies overlap and corrupt shared state.",
          "**It fails halfway.** Cron does not retry, track state, or alert, and half the invoices went out.",
          "**There are now 15 jobs with dependencies.** The report must run after the import, which must run after the export, and cron only knows clock times, so people add sleeps and hope.",
          "**A step takes three days** (waiting for human approval) and the process holding the state restarted twice since."
        ] },
        { t: 'p', text: "The history of scheduling infrastructure is the history of fixing each of those: making triggers **reliable and highly available**, adding **delayed and recurring jobs** as first-class concepts, expressing **dependencies** as a DAG, and finally making long-running multi-step logic **durable** so a crash in the middle resumes rather than restarts." },
        { t: 'callout', kind: 'analogy', title: 'Alarm clock vs project manager', text: "A scheduler is an alarm clock: at 8:00 something rings. An orchestrator is a project manager: it knows that the concrete pour must finish before the framing starts, that if the lumber delivery fails you reorder, and that if the manager is sick the project does not forget where it was." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'Scheduling building blocks',
      blocks: [
        { t: 'h', text: 'Cron and its limits' },
        { t: 'p', text: "A cron expression such as `0 2 * * *` (minute, hour, day of month, month, day of week) says 'every day at 02:00'. It is a fine **trigger language**, and most schedulers keep it. What classic Unix cron lacks is everything around the trigger:" },
        { t: 'table', head: ['Limit', 'Consequence', 'What you need'], rows: [
          ['Single machine', 'No high availability; if the host is down at trigger time the run is lost', 'A scheduler cluster with failover'],
          ['No run history or state', 'Cannot tell what ran, what failed, or what is late', 'Persistent run records and a UI'],
          ['No retries or alerts', 'Failures are silent', 'Retry policy, alerting, SLAs'],
          ['No overlap control', 'Slow runs overlap with the next trigger', 'Concurrency policy: skip, queue or replace'],
          ['No dependencies', 'Ordering by guessing clock times', 'DAGs / workflows'],
          ['Local time zones and DST', '02:30 does not exist on spring-forward day and happens twice on fall-back day', 'Schedule in UTC, or a scheduler with explicit time-zone semantics'],
          ['Everyone picks :00', 'Thundering herd on shared dependencies at the top of the hour', 'Jitter and spread schedules']
        ] },
        { t: 'h', text: 'Delayed and one-off jobs' },
        { t: 'p', text: "Different from recurring cron: 'run this once, 30 minutes from now' (expire the unpaid order, send the reminder, retry with backoff). Common implementations:" },
        { t: 'list', ordered: false, items: [
          "**Database table polled by workers.** A `jobs(id, run_at, status, ...)` table; workers claim due rows with `SELECT ... WHERE run_at <= now() AND status = 'pending' FOR UPDATE SKIP LOCKED LIMIT 10`. Simple, transactional with your business data, and good to thousands of jobs per second with an index on `(status, run_at)`. This is the pragmatic default at moderate scale.",
          "**Redis sorted set.** Score = run timestamp; a poller takes members whose score is <= now and moves them to a work queue. Sidekiq's scheduled and retry sets work on this idea. Durability depends on Redis persistence, so it is weaker than a database.",
          "**Broker delay features.** Queues such as SQS have per-message delay up to a limited maximum (15 minutes), RabbitMQ has delayed-message plugins or dead-letter-with-TTL tricks, and Kafka has no native delay (use a retry-topic ladder or a scheduler in front). Check the limits for your broker ([[message-queues]]).",
          "**Timer wheels** inside a single process for millions of short in-memory timers; good for timeouts, not durable by themselves.",
          "**Managed schedulers** such as cloud scheduler services or workflow engines with durable timers."
        ] },
        { t: 'code', lang: 'sql', caption: 'Claiming due jobs safely with several workers. SKIP LOCKED prevents workers from blocking on each other.', code: "WITH due AS (\n  SELECT id FROM jobs\n  WHERE status = 'pending' AND run_at <= now()\n  ORDER BY run_at\n  LIMIT 10\n  FOR UPDATE SKIP LOCKED\n)\nUPDATE jobs j\nSET status = 'running', locked_by = :worker, locked_until = now() + interval '5 minutes'\nFROM due WHERE j.id = due.id\nRETURNING j.*;\n-- A reaper resets rows whose locked_until has passed: that is the lease that recovers crashed workers." },
        { t: 'p', text: "The `locked_until` column is a **lease**. If the worker crashes, the lease expires and another worker takes the job. That makes execution **at-least-once**: a slow but alive worker might still be running when a second worker starts the same job. Hold that thought; it is the heart of the 'exactly-once' section below." }
      ]
    },
    {
      id: 'distributed-schedulers',
      title: 'Distributed schedulers and leader election',
      blocks: [
        { t: 'p', text: "To make the trigger highly available you run several scheduler instances, and then must stop them all firing the same schedule. Three standard patterns:" },
        { t: 'compare', title: 'How multiple scheduler nodes avoid double-firing', items: [
          { name: 'Single active leader', pros: ['Simple mental model: one node evaluates all schedules', 'Easy to reason about ordering'], cons: ['Leader is a throughput bottleneck', 'Failover gap while a new leader is elected', 'Needs reliable election ([[leader-election]]) and fencing so an old leader that was paused does not keep firing'], useWhen: 'Moderate numbers of schedules; Kubernetes controllers, many in-house cron services.' },
          { name: 'Partitioned schedules', pros: ['Each node owns a shard of jobs by hash of job id, so scheduling scales horizontally', 'Failure only affects one partition until reassigned'], cons: ['Needs partition assignment and rebalancing', 'Hot partitions possible'], useWhen: 'Millions of schedules; large multi-tenant systems.' },
          { name: 'All nodes race with row locks or unique keys', pros: ['No explicit election: any node may fire a trigger, the database decides who wins', 'Quartz clustered mode works this way with database locks'], cons: ['Contention on the lock table', 'Clock skew between nodes can change which fires'], useWhen: 'Existing relational DB, modest scale.' }
        ] },
        { t: 'h', text: 'Leader election for cron' },
        { t: 'p', text: "The scheduler leader is typically elected with a lease in a coordination store (etcd, ZooKeeper, or a database row; see [[leader-election]] and [[distributed-locks]]). The leader renews its lease every few seconds. If it stops (crash, partition, long GC pause) the lease expires and another node takes over. The dangerous case is the **zombie leader**: a node paused for 30 seconds wakes up still believing it is leader. Defenses:" },
        { t: 'list', ordered: false, items: [
          "**Fencing tokens.** Each election yields a monotonically increasing number; downstream systems reject triggers carrying an older token.",
          "**Idempotent triggers.** Even with two leaders for a moment, the second trigger for the same (job, scheduled time) is rejected by a unique constraint.",
          "**Fire from durable state.** The scheduler computes the next run time and records it in the database; 'fire' means 'insert run record with unique key (job_id, scheduled_for)'. Whoever inserts first wins."
        ] },
        { t: 'code', lang: 'sql', caption: 'Dedupe at the trigger: creating the run is the decision, and the unique key makes it exactly one.', code: "CREATE TABLE job_runs (\n  job_id        TEXT        NOT NULL,\n  scheduled_for TIMESTAMPTZ NOT NULL,   -- the logical time, e.g. 2026-12-13 02:00:00+00\n  state         TEXT        NOT NULL DEFAULT 'queued',\n  PRIMARY KEY (job_id, scheduled_for)\n);\n-- Any scheduler node may attempt this; only one insert succeeds.\nINSERT INTO job_runs (job_id, scheduled_for) VALUES ('daily-digest', '2026-12-13 08:00+00')\nON CONFLICT DO NOTHING;" },
        { t: 'h', text: 'Missed runs and overlap policy' },
        { t: 'p', text: "After downtime, what should happen to the 02:00 run that was missed at 01:55? Options: **skip** (fine for a cache refresh), **run once now** (catch up a single run), or **run every missed instance** (needed when each run covers a distinct time interval, as in daily data loads). Kubernetes CronJobs expose this through settings such as the starting deadline and concurrency policy (allow, forbid or replace overlapping runs); Airflow exposes it as `catchup`. Always decide per job, and write it down." },
        { t: 'sequence', caption: 'A highly available scheduler: leader fires triggers by creating a unique run record; workers execute with a lease.',
          actors: [ { id: 'ld', label: 'Scheduler leader' }, { id: 'db', label: 'Metadata DB' }, { id: 'q', label: 'Work queue' }, { id: 'w', label: 'Worker' } ],
          steps: [
            { from: 'ld', to: 'db', text: 'renew leader lease (token 17)' },
            { from: 'ld', to: 'db', text: 'INSERT run (daily-digest, 08:00) ON CONFLICT DO NOTHING', note: 'only one node can create this run' },
            { from: 'ld', to: 'q', text: 'enqueue run with token 17' },
            { from: 'q', to: 'w', text: 'deliver run' },
            { from: 'w', to: 'db', text: 'mark running, lease 5 min' },
            { from: 'w', to: 'w', text: 'execute task (idempotent)', note: 'if the worker dies, lease expires and the run is requeued' },
            { from: 'w', to: 'db', text: 'mark success / failed + retry schedule' }
          ] },
        { t: 'p', text: "A complete design of this system, with sharding, priorities, large fan-out and observability, is the case study [[cs-job-scheduler]]." }
      ]
    },
    {
      id: 'dag-orchestration',
      title: 'DAG orchestration: Airflow',
      blocks: [
        { t: 'p', text: "When jobs depend on one another you describe them as a **DAG** (directed acyclic graph): tasks are nodes, dependencies are edges, and nothing may loop back. **Apache Airflow** (originally from Airbnb) is the most widely used open-source orchestrator for batch data pipelines. You define DAGs as Python code; a scheduler decides when each DAG run is due and which tasks are ready; an executor runs tasks on workers (local processes, Celery workers or Kubernetes pods); a metadata database stores every state." },
        { t: 'diagram', dir: 'LR', caption: 'A nightly pipeline as a DAG. Each box is a task with its own retries; arrows are "runs only after succeeded".',
          nodes: [
            { id: 'ext', label: 'extract_orders', kind: 'worker' },
            { id: 'ext2', label: 'extract_customers', kind: 'worker' },
            { id: 'val', label: 'validate_counts', kind: 'worker' },
            { id: 'tr', label: 'transform_spark', kind: 'worker' },
            { id: 'ld', label: 'load_warehouse', kind: 'db' },
            { id: 'rep', label: 'refresh_dashboard', kind: 'service' },
            { id: 'sch', label: 'Airflow scheduler', kind: 'cron' }
          ],
          edges: [
            { from: 'ext', to: 'val' },
            { from: 'ext2', to: 'val' },
            { from: 'val', to: 'tr' },
            { from: 'tr', to: 'ld' },
            { from: 'ld', to: 'rep' },
            { from: 'sch', to: 'ext', dashed: true },
            { from: 'sch', to: 'ext2', dashed: true }
          ] },
        { t: 'code', lang: 'python', caption: 'A minimal Airflow DAG. The logical date makes every run reproducible and backfillable.', code: "from datetime import datetime, timedelta\nfrom airflow import DAG\nfrom airflow.operators.python import PythonOperator\n\ndef load_orders(ds, **_):\n    # ds is the logical date, e.g. '2026-12-12' (data-interval scheduling).\n    # Idempotent: overwrite exactly that day's partition, never append.\n    overwrite_partition(table=\"orders\", day=ds)\n\nwith DAG(\n    dag_id=\"daily_orders\",\n    schedule=\"0 2 * * *\",               # 02:00 UTC daily\n    start_date=datetime(2026, 1, 1),\n    catchup=True,                       # run every missed interval after downtime\n    default_args={\"retries\": 3, \"retry_delay\": timedelta(minutes=5)},\n    max_active_runs=1,                  # no overlapping runs\n):\n    extract = PythonOperator(task_id=\"extract\", python_callable=load_orders)\n    # ... more tasks, wired with extract >> validate >> transform >> load" },
        { t: 'h', text: 'Concepts worth knowing' },
        { t: 'list', ordered: false, items: [
          "**Data interval and logical date.** With data-interval scheduling (the Airflow 2 default), a run that fires at 02:00 on Dec 13 covers the interval that began on Dec 12 and carries Dec 12 as its logical date. Airflow 3 by default treats a cron string as a trigger time (logical date Dec 13) unless `create_cron_data_intervals` is enabled, so check which you have. Either way the date comes from the schedule, not from when the task actually ran, which is what makes reruns and backfills deterministic.",
          "**Backfill and catchup.** Rerun the DAG for a past range of dates, for example after a bug fix. Safe only if tasks are idempotent.",
          "**Sensors.** Tasks that wait for an external condition (a file landing, a partition appearing) rather than guessing a time.",
          "**Retries, SLAs, alerts.** Per-task retry policy and failure callbacks.",
          "**Small metadata, not big data.** Tasks pass references (a path, a partition) between each other, not datasets. Heavy work happens in Spark, the warehouse or other systems the tasks trigger.",
          "**Scheduler as bottleneck.** Thousands of tasks per minute stress the scheduler and the metadata database. Know the limits of your deployment and keep DAGs reasonably sized."
        ] },
        { t: 'p', text: "Alternatives include **Dagster** and **Prefect** (more asset- or data-aware APIs), **Luigi**, and managed offerings. For purely batch pipelines the orchestrator pattern in [[batch-processing]] is the typical home for these tools." }
      ]
    },
    {
      id: 'durable-execution',
      title: 'Durable execution: Temporal, Cadence and Step Functions',
      blocks: [
        { t: 'p', text: "DAG tools are excellent for scheduled data pipelines. They are awkward for **long-running business processes written as ordinary code**: onboard a customer (create account, wait up to 7 days for KYC documents, then provision), process a refund with approvals, run a [[saga-pattern]] with compensations. These have loops, conditionals, human waits and external events that do not fit a static DAG, and they must survive deploys and crashes mid-flight." },
        { t: 'p', text: "**Durable execution** engines let you write the process as a normal function and guarantee that it runs to completion despite failures. **Temporal** (a fork and evolution of Uber's **Cadence**) is the best-known example." },
        { t: 'h', text: 'How Temporal works, in outline' },
        { t: 'list', ordered: false, items: [
          "**Workflow:** your orchestration code (Go, Java, TypeScript, Python and others). It must be **deterministic**: no direct clock reads, random numbers, or network calls inside it, because it will be replayed.",
          "**Activities:** the side-effecting steps (call the payment API, send an email). Each has its own **retry policy** and timeouts. Activities should be idempotent.",
          "**Event history:** the server durably records every step: workflow started, activity scheduled, activity completed with result, timer fired, signal received.",
          "**Replay:** when a worker crashes or the workflow is evicted from memory, another worker re-executes the workflow code from the start, **feeding it the recorded results** instead of re-running completed activities. The code fast-forwards to exactly where it left off. This is event sourcing ([[event-sourcing]]) applied to program execution.",
          "**Durable timers and signals:** `sleep(7 days)` costs nothing while waiting and survives restarts; external events can be delivered to a running workflow as signals.",
          "**Workers poll task queues.** The Temporal service holds state and dispatches tasks; your workers hold code. Deploying new code requires care with determinism (versioning APIs) for workflows already in flight."
        ] },
        { t: 'code', lang: 'java', caption: 'A durable workflow in Temporal Java style (illustrative). Sleeping for days is just a line of code.', code: "@WorkflowInterface\npublic interface OnboardingWorkflow {\n    @WorkflowMethod void run(String userId);\n    @SignalMethod void documentsUploaded();\n}\n\npublic class OnboardingWorkflowImpl implements OnboardingWorkflow {\n    private boolean docs = false;\n    private final Activities act = Workflow.newActivityStub(Activities.class,\n        ActivityOptions.newBuilder()\n            .setStartToCloseTimeout(Duration.ofSeconds(30))\n            .setRetryOptions(RetryOptions.newBuilder().setMaximumAttempts(5).build())\n            .build());\n\n    public void run(String userId) {\n        act.createAccount(userId);                         // retried automatically on failure\n        boolean arrived = Workflow.await(Duration.ofDays(7), () -> docs);  // durable wait\n        if (!arrived) { act.sendReminder(userId); Workflow.await(Duration.ofDays(3), () -> docs); }\n        if (docs) act.provision(userId); else act.closeAccount(userId);\n    }\n    public void documentsUploaded() { docs = true; }       // delivered as a signal\n}" },
        { t: 'h', text: 'AWS Step Functions' },
        { t: 'p', text: "Step Functions is a managed state-machine orchestrator: you define states (task, choice, parallel, map, wait, retry/catch) in a JSON-based language (Amazon States Language) and it calls Lambda functions and other AWS services. **Standard** workflows are durable and long-running (up to a year) with exactly-once workflow execution semantics and per-state-transition pricing; **Express** workflows are for high-volume, short executions (minutes) with at-least-once semantics. Compared with Temporal you trade code-level flexibility for zero servers to operate and tight AWS integration; complex logic can become sprawling JSON." },
        { t: 'table', head: ['Tool', 'Model', 'Best for', 'Watch out for'], rows: [
          ['cron / Kubernetes CronJob', 'Time trigger runs a command', 'Simple, independent periodic tasks', 'No dependencies, limited history, overlap and missed-run policy needs care'],
          ['Quartz (Java)', 'In-process scheduler library with optional clustered DB-backed mode', 'Scheduling inside JVM services', 'Clustering relies on database locks; you still run workers yourself'],
          ['Celery / Sidekiq', 'Task queue workers plus delayed/periodic scheduling (Celery beat, Sidekiq scheduled sets)', 'Background jobs and retries in Python / Ruby apps', 'Beat is a single scheduler instance; long ETA tasks and visibility timeouts need care; not a workflow engine'],
          ['Airflow', 'Python-defined DAGs on a schedule', 'Batch data pipelines, backfills', 'Not for low-latency or event-per-request work; scheduler scale limits'],
          ['Temporal / Cadence', 'Durable code-as-workflow with replay', 'Long-running business processes, sagas, human-in-loop', 'Determinism rules, workflow versioning, operating the service (or paying for cloud)'],
          ['AWS Step Functions', 'Managed state machines', 'AWS-centric orchestration without servers', 'JSON complexity, transition costs, vendor lock-in']
        ] }
      ]
    },
    {
      id: 'retries-idempotency',
      title: 'Retries, idempotency and the "exactly-once scheduling" problem',
      blocks: [
        { t: 'p', text: "Every scheduler faces the same impossibility as messaging: when a worker starts a task and then goes silent, you cannot tell whether it **crashed before doing the work**, **crashed after doing the work but before reporting**, or is **just slow**. You have two choices. Retry, and risk running twice (at-least-once). Do not retry, and risk never running (at-most-once). 'Exactly once' is therefore not a property of a scheduler. It is a property you build from **at-least-once execution plus idempotent effects** ([[idempotency-exactly-once]], [[delivery-semantics]])." },
        { t: 'sequence', caption: 'Why a retry can double-charge unless the effect is idempotent.',
          actors: [ { id: 'sc', label: 'Scheduler' }, { id: 'w', label: 'Worker' }, { id: 'pay', label: 'Payment API' } ],
          steps: [
            { from: 'sc', to: 'w', text: 'run charge(sub 55, 2026-12-01)' },
            { from: 'w', to: 'pay', text: 'POST /charges  Idempotency-Key: sub55-2026-12-01' },
            { from: 'pay', to: 'w', text: '200 charged', dashed: true, note: 'worker crashes before acknowledging' },
            { from: 'sc', to: 'sc', text: 'lease expires, no ack: retry' },
            { from: 'sc', to: 'w', text: 'run charge(sub 55, 2026-12-01) again' },
            { from: 'w', to: 'pay', text: 'POST /charges  same Idempotency-Key' },
            { from: 'pay', to: 'w', text: '200 with the original result, no second charge', dashed: true }
          ] },
        { t: 'h', text: 'Making tasks safe to retry' },
        { t: 'list', ordered: false, items: [
          "**Derive the idempotency key from the logical task, not the attempt.** `subscription_id + billing_period`, not a random UUID per attempt.",
          "**Record effect and completion atomically** where you can: insert into `charges` with a unique key on (subscription, period); a second attempt hits the constraint and returns the existing row.",
          "**Overwrite, do not append.** Write the day's output partition, not 'add today's rows'.",
          "**Check-then-act is not safe alone.** Two retries can both check 'not done' and both act. Use unique constraints or conditional writes.",
          "**Pass the key to external APIs** that support idempotency keys (payment providers do), and make your own endpoints support them ([[api-design-best-practices]]).",
          "**Make compensations idempotent too** ([[saga-pattern]])."
        ] },
        { t: 'h', text: 'Retry policy' },
        { t: 'p', text: "Retry with **exponential backoff and jitter** ([[retries-backoff-jitter]]) so a downstream outage is not hammered by synchronized retries. Cap attempts and total time. Classify errors: a validation error will never succeed and should fail fast; a timeout or 503 is retryable. After the final attempt, park the task in a **dead-letter** state with context for a human or an automated replay ([[dead-letter-backpressure]]), and alert. Distinguish **task timeout** (this attempt took too long) from **schedule-to-close timeout** (the whole unit of work must finish by a deadline)." },
        { t: 'callout', kind: 'warn', title: 'The overlapping-attempt trap', text: "A lease-based scheduler declares a slow worker dead and starts attempt 2 while attempt 1 is still running. Both then write. Fencing helps (reject writes from the older attempt), but the real defense is idempotent, order-independent effects. Never rely on 'the previous attempt must be dead by now'." },
        { t: 'h', text: 'Worked example: charge subscriptions on the 1st' },
        { t: 'p', text: "One million subscriptions bill on the 1st. A scheduler leader creates one `billing_run(2026-12-01)` record (unique key, so exactly one). A fan-out step inserts one `charge_task(subscription_id, period)` per subscription, again with a unique key, and enqueues them in batches. Workers pull tasks with leases, call the payment provider with an idempotency key derived from (subscription, period), and update the task to `done`. A crash repeats only the tasks that were in flight, which the key makes harmless. At, say, 2,000 charges per second, a million tasks take about 8 to 9 minutes; workers are limited by a rate limit toward the payment provider, so the queue acts as a buffer. Failures retry with backoff and finally land in a dead-letter table that finance reviews. Throughput numbers here are illustrative assumptions, not provider limits." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and when NOT to use heavy machinery',
      blocks: [
        { t: 'table', head: ['Situation', 'Reasonable choice', 'Why not more'], rows: [
          ['One periodic task, can tolerate a missed run, single instance', 'cron / Kubernetes CronJob', 'A workflow engine is overkill'],
          ['App background jobs with retries and delays', 'Queue workers: Sidekiq, Celery, a DB-backed job table', 'DAG tools are the wrong shape for per-request jobs'],
          ['Nightly multi-step data pipeline with dependencies and backfills', 'Airflow (or Dagster, Prefect)', 'Temporal can do it but you lose the data-pipeline ecosystem and backfill UX'],
          ['Multi-day business process with waits, approvals, compensations', 'Temporal / Cadence / Step Functions', 'Hand-rolled state machines in a DB table become a buggy workflow engine'],
          ['Millions of user-defined timers (reminders, expirations)', 'Partitioned DB or sorted-set scheduler, or durable timers in a workflow engine', 'One cron process per timer']
        ] },
        { t: 'list', ordered: false, items: [
          "**Do not build your own workflow engine** unless you are a scheduler company. The corner cases (leases, replay, versioning, timers) are where the years go.",
          "**Do not use a workflow engine for a single retry.** A queue with retry/backoff is simpler.",
          "**Do not put heavy data processing inside orchestrator tasks.** Orchestrate, delegate compute to Spark, the warehouse or workers.",
          "**Do not run one workflow instance per tiny event at huge scale** without checking history size and throughput limits of the engine; large histories and very high start rates need design.",
          "**Operational cost is real.** Airflow needs a database, scheduler and workers; Temporal needs its service and persistence (or a paid cloud). Weigh it against the simpler tool."
        ] },
        { t: 'h', text: 'Failure modes to design for' },
        { t: 'list', ordered: false, items: [
          "Scheduler down at trigger time: catch-up policy decides whether the run happens late, once or never.",
          "Thundering herd at :00: add jitter and spread schedules.",
          "Retry storms against a recovering dependency: backoff, jitter, circuit breaking, rate limits.",
          "Zombie workers and leaders: leases with fencing, idempotent effects.",
          "Poison tasks that always fail: attempt cap and dead-letter queue.",
          "Dependency on a clock: time zones, DST and leap seconds; store UTC, schedule from the metadata store, not local wall clocks.",
          "Backlog after an outage: process in priority order with throttling so the catch-up does not starve fresh work."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Scheduling shows up as a full problem ([[cs-job-scheduler]]) and as a component of reminders, notifications, billing, email digests, ETL, expiring reservations, delayed retries and saga timeouts. Start by classifying: recurring or one-off, how many, how precise, how long do tasks run, do they depend on each other, how costly is a duplicate or a miss?" },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "Cron alone is a single point of failure with no retries, history or dependencies. I would store schedules in a database, have a leader-elected or partitioned scheduler create a unique run record per job and scheduled time, then enqueue it for workers that take a lease. Execution is at-least-once, so tasks must be idempotent, using a key derived from the job and its logical time, with retries using exponential backoff and jitter and a dead-letter queue after the cap. For multi-step data pipelines I would use a DAG orchestrator like Airflow with backfills; for long-running business processes with waits and compensations I would use durable execution like Temporal or Step Functions." },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**How do you guarantee a job runs exactly once?** You do not; you get at-least-once and make effects idempotent with a unique key.",
          "**Two scheduler nodes both fire. What happens?** Unique run record on (job, scheduled time) so one wins; fencing tokens for the leader.",
          "**How do you schedule 100 million reminders?** Partition by time bucket and user hash in a durable store; a poller per partition loads the next minute into memory; workers send and mark done idempotently.",
          "**Scheduler crashed for an hour. What runs on recovery?** Depends on catch-up policy: skip, run once, or run all missed.",
          "**A worker dies mid-task?** Lease expiry returns the task to the queue; task retried idempotently.",
          "**Why Temporal over a queue?** State, timers, retries and compensations are code and survive crashes, instead of hand-built state machines across queues."
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Two cron hosts for HA** with no coordination, which doubles every run.",
          "**Local-time schedules** that skip or repeat across DST changes.",
          "**Non-idempotent tasks with retries**, the source of duplicate emails and charges.",
          "**Random per-attempt idempotency keys**, which defeat the purpose.",
          "**Appending instead of overwriting** in backfillable jobs.",
          "**Assuming `now()` equals the logical time** the job should process; a late run must still process its own interval.",
          "**Unbounded retries** with no dead-letter or alert, which hide a permanent failure.",
          "**Long tasks without heartbeats or lease renewal**, so they are declared dead and duplicated.",
          "**Nondeterministic code in Temporal workflows** (clock, random, direct I/O), which breaks replay.",
          "**Using the orchestrator as a data plane**, moving large payloads through task arguments or XComs.",
          "**Relying on broker delays beyond their limit** (SQS delay maximum, Celery ETA with short visibility timeouts causing repeated redelivery)."
        ] }
      ]
    }
  ],
  takeaways: [
    'Cron is a good trigger language but a poor system: single machine, no history, retries, dependencies or overlap control, and DST pitfalls. Use it only for simple, tolerant jobs.',
    'Delayed jobs are usually a DB table claimed with SKIP LOCKED and a lease, or a Redis sorted set by run time; broker delays have limits.',
    'To make triggers highly available, use a leader with fencing or partitioned schedulers, and make "fire" create a run record with a unique (job, scheduled time) key so double-firing cannot cause two runs.',
    'Airflow models batch pipelines as DAGs with logical dates, retries, catchup and backfill; it orchestrates work in other systems and is not for per-request jobs.',
    'Durable execution (Temporal, Cadence, Step Functions Standard) persists workflow progress so code with timers, waits and retries survives crashes; Temporal replays deterministic code from an event history.',
    'Exactly-once scheduling is not achievable at the scheduler; build it from at-least-once execution plus idempotent effects keyed by the logical task, not the attempt.',
    'Retry with exponential backoff and jitter, classify retryable errors, cap attempts, then dead-letter and alert.',
    'Choose the lightest tool that covers the failure modes you actually have; do not hand-roll a workflow engine, and do not deploy one for a single retry.'
  ],
  interviewQuestions: [
    { q: 'Design a reminder service that sends notifications at user-specified times, with millions of pending reminders.', level: 'SDE-2', hint: 'Time-bucketed storage, a poller, idempotent send.',
      answer: ['Store reminders (id, user, fire_at, status) in a partitioned/sharded database keyed by time bucket and user hash.', 'A scheduler per partition loads the upcoming minute\'s reminders into a delay queue or in-memory timer wheel; leader/lease per partition for HA.', 'Workers send with a lease and idempotency key (reminder id); mark done; retry with backoff; DLQ after cap.', 'Handle catch-up after downtime, time zones (store UTC), and cancellations or edits by status checks at send time.'] },
    { q: 'Two instances of your scheduler are running for HA and a job fired twice. How do you prevent it?', level: 'SDE-2', hint: 'Make the decision a unique write.',
      answer: ['Create a run record with a unique key on (job_id, scheduled_for); only one insert succeeds, only that node enqueues.', 'Or elect a single leader with a lease and fencing tokens so a paused old leader is rejected downstream.', 'Even so, make tasks idempotent because retries can still duplicate execution.'] },
    { q: 'When would you pick Temporal over Airflow, and over a message queue with workers?', level: 'SDE-3', hint: 'Shape of the work, not popularity.',
      answer: ['Airflow: scheduled, data-interval batch DAGs with backfills.', 'Queue + workers: independent short jobs with retries.', 'Temporal: long-running, stateful business processes with timers, signals, retries and compensations, written as code with automatic recovery by replay.', 'Constraints: workflow determinism and versioning, operating the service; Step Functions as the managed AWS alternative.'] },
    { q: 'How do you make a nightly billing job safe to retry and to backfill?', level: 'SDE-2', hint: 'Logical date and idempotency keys.',
      answer: ['Parameterize by logical billing period, not now().', 'Per-subscription charge task with a unique key (subscription, period) and the same idempotency key to the payment provider.', 'Overwrite or upsert outputs; never append blindly.', 'Retries with backoff and jitter; DLQ and alerts; reruns for a past period repeat harmlessly.'] }
  ],
  quiz: [
    { q: 'A team runs the same crontab on two servers for availability. Customers receive duplicate invoices. What is the best structural fix?', options: ['Stagger the servers by one minute', 'Run cron on three servers so a majority decides', 'Add sleep calls to the script', 'Use a scheduler that creates one run per (job, scheduled time) via a unique key or leader lease, and make the task idempotent'], answer: 3, explain: 'The decision to run must be made once, by a unique write or a leader with fencing, and effects should be idempotent anyway. Staggering and sleeping do not coordinate, and three uncoordinated crons triple the duplicates.' },
    { q: 'A worker calls the payment API, the charge succeeds, and the worker crashes before acknowledging. The scheduler retries after the lease expires. How do you avoid charging twice?', options: ['Set retries to zero', 'Increase the lease timeout to one hour', 'Send an idempotency key derived from the subscription and billing period so the provider returns the original result', 'Generate a fresh UUID for every attempt'], answer: 2, explain: 'A key derived from the logical task is identical on every attempt, so the provider deduplicates. Zero retries risks charges that never happen, a longer lease only delays detection, and a fresh UUID per attempt defeats dedupe entirely.' },
    { q: 'You deploy new code to a Temporal workflow that has been waiting 5 days for an approval. The new code reads `System.currentTimeMillis()` inside the workflow to branch. What risk does this create?', options: ['None, since the workflow is paused', 'Replay may produce a different decision than the original execution, causing a non-determinism failure', 'Temporal rejects all deploys', 'The timer restarts from zero'], answer: 1, explain: 'Workflow code is replayed from event history and must make the same decisions each time. Reading the raw clock changes on replay. Use the workflow-provided time API or an activity so the value is recorded in history.' },
    { q: 'An Airflow DAG bug miscomputed three weeks of daily revenue. The fix is deployed. How can you correct the data safely?', options: ['Delete the tables and wait for tomorrow\'s run', 'Backfill the DAG for those dates, which is safe if each task overwrites its date partition', 'Rerun only the last day', 'Edit the numbers by hand in the warehouse'], answer: 1, explain: 'Backfilling reruns each logical date with the fixed code. Idempotent overwrite-by-partition tasks make the repeat safe. Rerunning only one day leaves the rest wrong, and manual edits are unverifiable.' },
    { q: 'A leader-elected scheduler instance pauses for 40 seconds due to a long GC. A new leader takes over, then the old one resumes and fires triggers. Which defense most directly stops its stale triggers from taking effect?', options: ['A fencing token checked by downstream components, plus unique run keys', 'Making cron expressions more precise', 'Shortening the heartbeat interval to one millisecond', 'Running the scheduler on larger machines'], answer: 0, explain: 'A paused leader cannot know it was replaced. Monotonic fencing tokens let downstream reject stale actors, and unique run keys make duplicates harmless. Precision, shorter heartbeats or bigger machines do not remove the pause hazard.' },
    { q: 'A product needs to send a follow-up email 3 days after signup unless the user has verified in the meantime, across millions of users. Which design is most appropriate?', options: ['A cron job that runs every second scanning all users', 'A durable timer or delayed job per signup (workflow engine or scheduled-job table), checking verification status at fire time and sending idempotently', 'A thread that sleeps for 3 days in the web server', 'Run the check on each page view'], answer: 1, explain: 'A durable delayed job survives restarts and scales by indexing on run time; checking status at fire time handles verification in the interim. Sleeping threads vanish on deploys, and full scans or page-view checks are wasteful and unreliable.' }
  ],
  flashcards: [
    { front: 'Why not just cron?', back: 'Single host, no HA, history, retries, dependencies or overlap control; DST and herd problems. Fine only for simple tolerant jobs.' },
    { front: 'Claiming jobs from a DB table', back: 'SELECT due rows FOR UPDATE SKIP LOCKED, set status and a locked_until lease; a reaper reclaims expired leases.' },
    { front: 'Lease', back: 'A time-limited claim on a task or leadership. If not renewed it expires and someone else takes over, giving at-least-once execution.' },
    { front: 'Preventing double-fire', back: 'Create the run with a unique key (job, scheduled time), or elect a leader with fencing tokens; also make the task idempotent.' },
    { front: 'Fencing token', back: 'A monotonically increasing number issued per leadership term; downstream rejects requests carrying an older token, defeating zombie leaders.' },
    { front: 'Airflow logical date', back: 'The data interval a run represents, not when it started. Makes reruns and backfills deterministic.' },
    { front: 'Temporal replay', back: 'Workflow code is re-executed from the start against a recorded event history so it resumes where it left off; therefore it must be deterministic.' },
    { front: 'Temporal workflow vs activity', back: 'Workflow: deterministic orchestration code. Activity: side-effecting, retryable step (API call, email) that should be idempotent.' },
    { front: 'Step Functions Standard vs Express', back: 'Standard: durable, up to a year, exactly-once workflow execution. Express: high volume, short (minutes), at-least-once.' },
    { front: 'Exactly-once scheduling', back: 'Not a scheduler property. Achieve it with at-least-once execution plus idempotent effects keyed by the logical task, not the attempt.' },
    { front: 'Catch-up policy', back: 'What to do with runs missed during downtime: skip, run once now, or run every missed interval. Decide per job.' }
  ],
  resources: [
    { title: 'Airflow: DAGs', url: 'https://airflow.apache.org/docs/apache-airflow/stable/core-concepts/dags.html', type: 'docs', author: 'Apache Airflow', why: 'Core concepts: DAG runs, dependencies, retries, catchup and data intervals.', free: true },
    { title: 'Airflow architecture overview', url: 'https://airflow.apache.org/docs/apache-airflow/stable/core-concepts/overview.html', type: 'docs', author: 'Apache Airflow', why: 'How scheduler, executor, workers and metadata database fit together.', free: true },
    { title: 'Temporal: Workflows', url: 'https://docs.temporal.io/workflows', type: 'docs', author: 'Temporal', why: 'Durable execution, determinism, event history and replay explained by the authors.', free: true },
    { title: 'Cadence workflow', url: 'https://cadenceworkflow.io/', type: 'docs', author: 'Uber (Cadence)', why: 'The project Temporal descends from; similar model and good conceptual overviews.', free: true },
    { title: 'AWS Step Functions: Standard vs Express workflows', url: 'https://docs.aws.amazon.com/step-functions/latest/dg/concepts-standard-vs-express.html', type: 'docs', author: 'AWS', why: 'Exact semantics, duration limits and cost model of the two workflow types.', free: true },
    { title: 'Celery: Periodic tasks', url: 'https://docs.celeryq.dev/en/stable/userguide/periodic-tasks.html', type: 'docs', author: 'Celery project', why: 'How beat schedules tasks and the practical limits of that model.', free: true },
    { title: 'Sidekiq best practices', url: 'https://github.com/sidekiq/sidekiq/wiki/Best-Practices', type: 'article', author: 'Sidekiq', why: 'Idempotent, small, retry-safe jobs in practice.', free: true },
    { title: 'Quartz Scheduler documentation', url: 'https://www.quartz-scheduler.org/documentation/', type: 'docs', author: 'Quartz', why: 'Triggers, misfire handling and clustered scheduling in the JVM world.', free: true }
  ]
});
