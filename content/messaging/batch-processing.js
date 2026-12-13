SDH.addTopic({
  id: 'batch-processing',
  track: 'messaging',
  kind: 'concept',
  title: 'Batch Processing: MapReduce & Spark',
  subtitle: 'Process a huge, finished dataset by splitting it across many machines, moving data only when you must.',
  level: 2,
  minutes: 30,
  importance: 1,
  tags: ['batch', 'mapreduce', 'spark', 'hadoop', 'shuffle', 'dataframe', 'data-pipeline', 'etl'],
  prereqs: ['distributed-fundamentals'],
  related: ['stream-processing', 'lambda-kappa', 'task-scheduling-workflows', 'olap-data-warehouse', 'sharding-partitioning', 'object-storage'],
  summary: 'Batch processing runs a computation over a bounded, already-collected dataset, usually on a cluster. MapReduce introduced the model of independent map tasks, a shuffle that groups by key, and reduce tasks; Spark generalized it into in-memory DAGs of RDD or DataFrame operations. Batch is simpler, cheaper and easier to make correct than streaming whenever hours-old results are acceptable.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: counting votes in a stadium',
      blocks: [
        { t: 'p', text: "A country's election produces 100 million paper ballots. One clerk counting them takes years. The obvious fix is to split the ballots across 10,000 polling stations, each counting its own pile and reporting per-candidate subtotals, then add up the subtotals. That works because counting one pile **needs no knowledge of the other piles**. The only coordination is the final summation." },
        { t: 'p', text: "That is the whole of batch processing at scale: when a dataset is too large for one machine, split it into chunks, run the same function on each chunk in parallel, and combine the partial results. The data is **bounded**: it is complete, it has a size, and the job ends when the data is consumed. Typical examples are building the search index, computing every user's recommendations, nightly financial reconciliation, log analysis, training-data preparation and loading a data warehouse." },
        { t: 'h', text: 'Without a framework' },
        { t: 'p', text: "You can write this by hand: SSH into 100 machines, run scripts, collect files. Then a machine dies at 90% (rerun? which part?), one machine is slower than the rest and holds everything up, the data does not fit in the memory of the machine doing the combine step, and nobody knows where each chunk lives. Frameworks like Hadoop MapReduce and Spark exist to give you **fault tolerance, data locality, scheduling and a shuffle** so you only write the per-record logic." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How MapReduce works, with word count',
      blocks: [
        { t: 'p', text: "MapReduce (Google, 2004, by Jeffrey Dean and Sanjay Ghemawat; Hadoop is the open-source implementation) asks you to supply two functions over key-value pairs." },
        { t: 'list', ordered: false, items: [
          "**map(k1, v1) -> list of (k2, v2)**: runs independently on each input record, emitting zero or more intermediate pairs.",
          "**reduce(k2, list of v2) -> output**: receives all values for one intermediate key and combines them.",
          "Between them, the framework performs the **shuffle**: it moves every pair with the same key to the same reducer, sorted by key. You never write this part."
        ] },
        { t: 'h', text: 'Word count, step by step' },
        { t: 'p', text: "Input: three lines in a file stored across the cluster as blocks. Assume 3 map tasks (one per block) and 2 reduce tasks." },
        { t: 'table', head: ['Task', 'Input', 'Output of map'], rows: [
          ['Map 1', '"the cat sat"', '(the,1) (cat,1) (sat,1)'],
          ['Map 2', '"the dog sat"', '(the,1) (dog,1) (sat,1)'],
          ['Map 3', '"the cat ran"', '(the,1) (cat,1) (ran,1)']
        ], caption: 'Each map task works only on its own block and writes its output to its local disk.' },
        { t: 'p', text: "**Shuffle.** The framework partitions intermediate pairs by `hash(key) mod R` where R = 2 reducers. Say `the`, `dog` go to reducer 0 and `cat`, `sat`, `ran` go to reducer 1. Each reducer fetches its partition from every mapper over the network, then merge-sorts so equal keys are adjacent." },
        { t: 'table', head: ['Reducer', 'Grouped input after shuffle', 'Output'], rows: [
          ['Reduce 0', 'the: [1,1,1]   dog: [1]', '(the, 3) (dog, 1)'],
          ['Reduce 1', 'cat: [1,1]   ran: [1]   sat: [1,1]', '(cat, 2) (ran, 1) (sat, 2)']
        ] },
        { t: 'code', lang: 'python', caption: 'The two user functions for word count, in the style of Hadoop Streaming. The framework handles everything else.', code: "def map_fn(line):\n    for word in line.split():\n        yield (word, 1)\n\ndef reduce_fn(word, counts):\n    yield (word, sum(counts))\n\n# Local simulation of the whole model:\nfrom itertools import groupby\nlines = [\"the cat sat\", \"the dog sat\", \"the cat ran\"]\nmapped = [kv for line in lines for kv in map_fn(line)]\nmapped.sort(key=lambda kv: kv[0])                 # stands in for shuffle + sort\nfor word, grp in groupby(mapped, key=lambda kv: kv[0]):\n    print(next(reduce_fn(word, (v for _, v in grp))))\n# (cat, 2) (dog, 1) (ran, 1) (sat, 2) (the, 3)" },
        { t: 'diagram', dir: 'LR', caption: 'MapReduce data flow. The map-to-reduce edges are the shuffle: all-to-all traffic across the network.',
          nodes: [
            { id: 'in', label: 'HDFS input blocks', kind: 'storage' },
            { id: 'm1', label: 'Map task 1', kind: 'worker' },
            { id: 'm2', label: 'Map task 2', kind: 'worker' },
            { id: 'm3', label: 'Map task 3', kind: 'worker' },
            { id: 'r0', label: 'Reduce task 0', kind: 'worker' },
            { id: 'r1', label: 'Reduce task 1', kind: 'worker' },
            { id: 'out', label: 'HDFS output', kind: 'storage' }
          ],
          edges: [
            { from: 'in', to: 'm1' }, { from: 'in', to: 'm2' }, { from: 'in', to: 'm3' },
            { from: 'm1', to: 'r0', label: 'shuffle' }, { from: 'm1', to: 'r1' },
            { from: 'm2', to: 'r0' }, { from: 'm2', to: 'r1' },
            { from: 'm3', to: 'r0' }, { from: 'm3', to: 'r1' },
            { from: 'r0', to: 'out' }, { from: 'r1', to: 'out' }
          ] },
        { t: 'h', text: 'Combiners' },
        { t: 'p', text: "Map 1 for a real file would emit `(the,1)` millions of times. A **combiner** is a mini-reduce run on each mapper's local output before the shuffle, collapsing `(the,1) x 5,000` into `(the,5000)`. For associative and commutative operations such as sum, max and count it can cut shuffle volume by orders of magnitude. For averages, combine `(sum, count)` pairs, not averages, which are not associative." },
        { t: 'h', text: 'What the framework gives you' },
        { t: 'list', ordered: false, items: [
          "**Data locality.** The scheduler runs a map task on (or near) a machine holding its input block in HDFS, moving code to data rather than data to code. Blocks are typically replicated three times.",
          "**Fault tolerance by re-execution.** Tasks are deterministic and side-effect free, so a failed task is simply rerun elsewhere. Map output sits on the mapper's local disk; if that node dies after finishing, its map tasks are re-run. Reduce output is written to the distributed filesystem.",
          "**Stragglers and speculative execution.** One slow node can hold up the whole job, so the framework may launch a duplicate of a slow task and use whichever finishes first. This only works because tasks are idempotent.",
          "**Barrier between phases.** No reducer starts reducing until all mappers it depends on are done, since the last mapper could emit any key."
        ] },
        { t: 'callout', kind: 'note', title: 'Why disk, and why it got replaced', text: "Classic MapReduce writes to disk at every stage: map output to local disk, reduce output to HDFS, and each job in a multi-step pipeline reads the previous job's output back from HDFS. That makes it reliable for petabytes on cheap machines but slow for iterative work (machine learning, graph algorithms) where each iteration is a full job. Spark's key move was keeping intermediate data in memory." }
      ]
    },
    {
      id: 'spark',
      title: 'Spark: RDDs, DAGs and DataFrames',
      blocks: [
        { t: 'p', text: "Apache Spark (from Berkeley's AMPLab; the RDD paper by Matei Zaharia and colleagues appeared at NSDI 2012) generalizes MapReduce into a program of many chained transformations executed as a DAG, with intermediate results kept in memory where possible." },
        { t: 'h', text: 'RDDs and lineage' },
        { t: 'p', text: "An **RDD** (resilient distributed dataset) is an immutable, partitioned collection spread across the cluster. You build new RDDs by applying **transformations** (`map`, `filter`, `flatMap`, `reduceByKey`, `join`). These are **lazy**: Spark only records the lineage, the recipe of how each dataset derives from another. **Actions** (`count`, `collect`, `saveAsTextFile`) trigger execution. If a partition is lost, Spark recomputes just that partition from its lineage, so there is no need to replicate intermediate data. That is the fault-tolerance trick." },
        { t: 'code', lang: 'python', caption: 'Word count in PySpark. Only reduceByKey causes a shuffle.', code: "from pyspark import SparkContext\nsc = SparkContext(appName=\"wordcount\")\n\ncounts = (sc.textFile(\"hdfs:///logs/*.txt\")        # partitioned by block\n            .flatMap(lambda line: line.split())     # narrow: no data movement\n            .map(lambda w: (w, 1))                  # narrow\n            .reduceByKey(lambda a, b: a + b))       # WIDE: shuffle, with map-side combine\n\ncounts.saveAsTextFile(\"hdfs:///out/wc\")             # action: runs the job" },
        { t: 'h', text: 'Narrow vs wide dependencies, stages' },
        { t: 'p', text: "A **narrow** transformation (`map`, `filter`) lets each output partition be computed from one input partition, so Spark pipelines several in one pass in one task without touching the network. A **wide** transformation (`reduceByKey`, `groupByKey`, `join`, `repartition`) needs data from many input partitions and triggers a **shuffle**. Spark cuts the DAG into **stages** at each shuffle boundary. Stage boundaries are where data hits disk and network, so they are what you minimize when tuning." },
        { t: 'diagram', dir: 'LR', caption: 'The word count job above as Spark stages. Narrow steps are pipelined inside a stage; reduceByKey forces a shuffle, so the DAG is cut there. The action at the end is what triggers the run.',
          nodes: [
            { id: 'rd', label: 'textFile', kind: 'storage', sub: 'one partition per block' },
            { id: 'fm', label: 'flatMap + map', kind: 'worker', sub: 'narrow, pipelined' },
            { id: 'cb', label: 'Map-side combine', kind: 'worker', sub: 'part of reduceByKey' },
            { id: 'rs', label: 'Reduce by key', kind: 'worker', sub: 'merge partial sums' },
            { id: 'sv', label: 'saveAsTextFile', kind: 'storage', sub: 'action' }
          ],
          edges: [
            { from: 'rd', to: 'fm' },
            { from: 'fm', to: 'cb' },
            { from: 'cb', to: 'rs', label: 'shuffle' },
            { from: 'rs', to: 'sv' }
          ],
          groups: [
            { label: 'Stage 1', nodes: ['rd', 'fm', 'cb'] },
            { label: 'Stage 2', nodes: ['rs', 'sv'] }
          ] },
        { t: 'h', text: 'DataFrames and the optimizer' },
        { t: 'p', text: "Raw RDDs are opaque to Spark: it cannot see inside your lambdas. **DataFrames** (and Spark SQL) add schema: named, typed columns. Because operations are expressed declaratively (`filter`, `groupBy`, `agg`, or SQL), the **Catalyst optimizer** can reorder and rewrite the plan: push filters down to the data source, prune unneeded columns, choose a join strategy such as a broadcast join, and generate efficient code. In modern Spark you should almost always use DataFrames or SQL, and reserve RDDs for cases needing low-level control." },
        { t: 'code', lang: 'python', caption: 'The same idea with DataFrames: declarative, optimizable, columnar-friendly.', code: "from pyspark.sql import SparkSession, functions as F\nspark = SparkSession.builder.appName(\"orders\").getOrCreate()\n\norders = spark.read.parquet(\"s3://lake/orders/\")          # columnar, schema included\nrevenue = (orders\n    .filter(F.col(\"status\") == \"PAID\")                  # pushed down to the Parquet scan\n    .groupBy(\"country\", F.to_date(\"placed_at\").alias(\"day\"))\n    .agg(F.sum(\"amount\").alias(\"revenue\")))\nrevenue.write.mode(\"overwrite\").partitionBy(\"day\").parquet(\"s3://lake/revenue_daily/\")" },
        { t: 'compare', title: 'Hadoop MapReduce vs Spark', items: [
          { name: 'Hadoop MapReduce', pros: ['Very mature and robust for enormous, simple jobs', 'Low memory needs; disk-based stages tolerate huge data on modest nodes', 'Simple, strict programming model'], cons: ['Disk at every stage; multi-step pipelines are slow', 'Verbose API; poor fit for iterative algorithms', 'Largely superseded for new work'], useWhen: 'Legacy pipelines; you will mostly meet it in interviews as the conceptual model.' },
          { name: 'Apache Spark', pros: ['In-memory pipelines and DAG optimization, typically much faster for multi-stage and iterative work', 'One engine for SQL, DataFrames, ML, graphs and streaming', 'Rich APIs in Scala, Java, Python and R'], cons: ['Memory tuning matters: spills, GC, skew', 'Shuffles can still dominate cost', 'Cluster and job tuning is a skill'], useWhen: 'Default engine for new large-scale batch and ETL; also used with lakehouse table formats.' }
        ] },
        { t: 'h', text: 'Tuning in one paragraph' },
        { t: 'p', text: "Most Spark cost is the **shuffle** (network, disk spill, serialization). Reduce it by filtering and projecting early, preferring `reduceByKey` or `aggregate` (map-side combine) over `groupByKey`, using **broadcast joins** when one side is small, choosing a sensible number of partitions (too few leaves cores idle and spills memory, too many creates scheduling overhead), caching datasets reused several times, and fixing **data skew**: if one key (null, or a celebrity) holds 40% of rows, one task does 40% of the work. Salting the key or isolating the hot key spreads it. Modern Spark can also adapt some of these at runtime (adaptive query execution), but you still need to recognize skew." }
      ]
    },
    {
      id: 'when-batch',
      title: 'When batch beats streaming',
      blocks: [
        { t: 'p', text: "Streaming is not an upgrade over batch. It is a different tool that buys freshness at the cost of complexity ([[stream-processing]]). Choose batch when:" },
        { t: 'list', ordered: false, items: [
          "**Freshness of hours is fine.** Finance close, daily active users, weekly recommendations, model training. Nobody acts within seconds.",
          "**You need the complete dataset.** Global sorts, percentiles over all history, entity resolution, graph algorithms, joins between huge tables. These are natural over bounded data and awkward over a stream.",
          "**Correctness and reproducibility dominate.** A batch job reads immutable inputs, writes outputs to a fresh location and can simply be rerun. Debugging is: rerun one partition and look.",
          "**Cost matters.** Spin up 500 spot instances for 40 minutes at 2 a.m. and release them, versus paying for an always-on cluster. Utilization is high because the work is bursty and scheduled.",
          "**Backfills and reprocessing.** Fixing a logic bug means rerunning last year's data. Batch is built for that (streaming engines can too, but with care for state and ordering)."
        ] },
        { t: 'p', text: "Choose streaming when the **value decays quickly** (fraud blocking, surge pricing, alerts, live leaderboards) or when you want to avoid giant nightly spikes by processing incrementally. Many mature systems use both: streaming for a fast, approximate view and batch for an authoritative recompute. That arrangement and its modern simplifications is the subject of [[lambda-kappa]]." },
        { t: 'table', head: ['Question', 'Batch', 'Streaming'], rows: [
          ['Data', 'Bounded, complete', 'Unbounded, arriving'],
          ['Latency', 'Minutes to hours', 'Milliseconds to seconds'],
          ['Complexity', 'Lower: no event-time, watermarks or live state', 'Higher'],
          ['Failure recovery', 'Rerun the job or the failed partition', 'Checkpoints and replay'],
          ['Cost model', 'Pay for bursts; cluster can be ephemeral', 'Pay for always-on capacity'],
          ['Typical outputs', 'Reports, indexes, ML features, warehouse tables', 'Alerts, live counters, enrichments']
        ] }
      ]
    },
    {
      id: 'patterns',
      title: 'Batch pipeline patterns',
      blocks: [
        { t: 'diagram', dir: 'LR', caption: 'A typical batch pipeline: land raw data, transform in stages, publish curated tables.',
          nodes: [
            { id: 'src', label: 'Sources', kind: 'db', sub: 'DBs, logs, APIs' },
            { id: 'ing', label: 'Ingestion', kind: 'worker', sub: 'CDC / export' },
            { id: 'raw', label: 'Raw zone', kind: 'storage', sub: 'object storage' },
            { id: 'spark', label: 'Spark jobs', kind: 'worker', sub: 'clean, join, aggregate' },
            { id: 'cur', label: 'Curated tables', kind: 'storage', sub: 'Parquet partitions' },
            { id: 'wh', label: 'Warehouse / BI', kind: 'db' },
            { id: 'orch', label: 'Orchestrator', kind: 'cron', sub: 'Airflow' }
          ],
          edges: [
            { from: 'src', to: 'ing' },
            { from: 'ing', to: 'raw' },
            { from: 'raw', to: 'spark' },
            { from: 'spark', to: 'cur' },
            { from: 'cur', to: 'wh' },
            { from: 'orch', to: 'spark', label: 'schedules, retries', dashed: true },
            { from: 'orch', to: 'ing', dashed: true }
          ] },
        { t: 'list', ordered: false, items: [
          "**Immutable inputs, partitioned outputs.** Inputs are never modified. Outputs are written per date partition (`day=2026-12-12`) so a rerun can **overwrite exactly that partition** atomically (in Spark set `spark.sql.sources.partitionOverwriteMode=dynamic`, because the default static mode clears every partition under the path). This is what makes a job idempotent, which is what makes retries safe ([[task-scheduling-workflows]]).",
          "**Columnar formats.** Parquet or ORC lay data out by column with compression and min/max statistics, so a query reading 3 of 80 columns reads a small fraction of the bytes and can skip whole row groups.",
          "**ETL vs ELT.** ETL transforms before loading into the warehouse; ELT loads raw data first and transforms inside the warehouse with SQL. ELT is common with cloud warehouses ([[olap-data-warehouse]]).",
          "**Small-files problem.** Thousands of tiny files overwhelm the metadata and task scheduling. Compact them into larger files, typically hundreds of megabytes.",
          "**Data quality gates.** Row-count and null checks between stages, so a bad upstream day fails loudly instead of publishing garbage."
        ] },
        { t: 'callout', kind: 'tip', title: 'Make jobs rerunnable', text: "Parameterize by logical date, read only inputs for that date, write output by overwriting that date's partition, and never append blindly. Then 'rerun last Tuesday' is a safe, boring operation, and an orchestrator can retry without fear." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and failure modes',
      blocks: [
        { t: 'table', head: ['Gain', 'Pay'], rows: [
          ['Massive throughput over huge datasets with simple mental model', 'Latency in minutes to hours; results are stale between runs'],
          ['Deterministic, rerunnable, easy to reason about', 'Spiky resource usage; a failed 6-hour job costs a 6-hour delay'],
          ['Cheap ephemeral compute, columnar storage', 'Shuffles, skew and small files need expertise'],
          ['Natural for backfills and global computations', 'Not suitable for per-event reactions']
        ] },
        { t: 'h', text: 'Failure modes' },
        { t: 'list', ordered: false, items: [
          "**Data skew** produces one straggler task that runs ten times longer than the rest. Look for a few tasks far above the median runtime.",
          "**Out-of-memory and spill** from too-large partitions or wide rows; raise partitions, not just memory.",
          "**Late-arriving data** after the partition's job ran. Decide: rerun the partition when new data lands, or accept a reconciliation window.",
          "**Non-idempotent writes**, such as appending to a table on retry, which double-count.",
          "**Upstream schema change** that silently produces nulls. Add schema checks.",
          "**Cascading delays**: a late job at 2 a.m. pushes every dependent job. Orchestrators with SLAs and alerts catch this."
        ] },
        { t: 'callout', kind: 'warn', title: 'Do not use a cluster for small data', text: "If the dataset fits in memory on one machine, which now means hundreds of gigabytes, a single-node tool (SQL on a warehouse, DuckDB, pandas, a plain script) is simpler and often faster than a distributed framework with its startup and shuffle overhead." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Google MapReduce** powered web-scale indexing and log processing; its paper started the open-source data-engineering ecosystem. Google later moved on to successors, so treat MapReduce as the model that taught the industry the shape of the problem.",
          "**Hadoop** (HDFS storage, YARN resource scheduler, MapReduce) was the first widely adopted open-source stack; many companies still run HDFS or Hive jobs in some form.",
          "**Apache Spark** is the dominant general-purpose batch engine, available as a managed service on the major clouds and in platforms such as Databricks.",
          "**Hive, Presto/Trino and cloud warehouses** (BigQuery, Snowflake, Redshift) run SQL over large datasets; much of what was custom batch code is now SQL.",
          "**Object storage plus table formats** such as Apache Iceberg, Delta Lake and Hudi add transactions and schema evolution on top of Parquet files in S3-like storage, letting batch and streaming jobs share tables.",
          "**Orchestrators** such as Airflow schedule these jobs as DAGs ([[task-scheduling-workflows]])."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Batch comes up for offline components: building search indexes, computing recommendations, nightly aggregates for analytics, ad-click billing reconciliation, trending topics, generating reports, ML training data. It is often half of a hybrid answer: stream for freshness, batch for truth." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "Batch processing runs over a bounded dataset. MapReduce splits input into blocks, runs map tasks in parallel next to the data, shuffles intermediate pairs so each key reaches one reducer, and reducers aggregate. Word count: map emits (word, 1), shuffle groups by word, reduce sums. Failures are handled by re-running deterministic tasks. Spark improves on it with in-memory DAGs, lazy transformations with lineage for recovery, and DataFrames optimized by Catalyst. The expensive part is the shuffle, so I filter early, combine locally, broadcast small tables and watch for skew. I choose batch when hours of latency is fine, because it is simpler, cheaper and easier to rerun than streaming." },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**What is the shuffle and why is it expensive?** All-to-all network transfer plus sort, spilled to disk.",
          "**How do you handle a hot key?** Salt it, split into two-stage aggregation, or broadcast the small side.",
          "**How does Spark recover from a lost executor?** Recompute lost partitions from lineage; shuffle files may need regeneration.",
          "**groupByKey vs reduceByKey?** reduceByKey combines on the map side and shuffles less.",
          "**How do you make a nightly job safe to retry?** Immutable inputs, overwrite a date partition atomically, idempotent output.",
          "**Batch or stream for X?** Ask about the freshness requirement and consequences of stale data."
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Streaming by default.** Building a Flink pipeline for a report read once a day.",
          "**groupByKey on large data**, which ships every value over the network and can run out of memory for a hot key.",
          "**Non-deterministic tasks** (random, current time, external calls) in map functions, which break re-execution assumptions and make reruns differ.",
          "**Appending on retry** instead of overwriting a partition.",
          "**Collecting to the driver.** `collect()` on a large dataset pulls everything onto one machine and crashes it.",
          "**Too many tiny output files** from over-partitioned writes.",
          "**Ignoring skew** and scaling the cluster instead, which only buys more idle machines.",
          "**Treating the cluster as the answer to small data.**"
        ] }
      ]
    }
  ],
  takeaways: [
    'Batch processing runs over bounded, already-collected data; it splits the work into independent tasks, combines partial results, and ends when the data is consumed.',
    'MapReduce: map emits key-value pairs per record, the shuffle moves all values of a key to one reducer, and reduce aggregates. Word count is map (word,1), shuffle by word, reduce sum.',
    'The shuffle (all-to-all network transfer plus sort) dominates cost; combiners and map-side aggregation cut it, and skew creates stragglers.',
    'Fault tolerance comes from deterministic, side-effect-free tasks that can simply be rerun, plus data locality and speculative execution for slow tasks.',
    'Spark builds a lazy DAG of transformations with lineage for recovery, keeps data in memory, and cuts stages at wide (shuffle) dependencies; DataFrames let Catalyst optimize the plan.',
    'Design batch jobs to be idempotent: immutable inputs, per-date partitions, overwrite not append, so retries and backfills are safe.',
    'Choose batch when freshness of hours is fine, when you need full datasets, reproducibility, cheap ephemeral compute, or backfills; choose streaming only when value decays quickly.',
    'Do not reach for a cluster when the data fits on one machine.'
  ],
  interviewQuestions: [
    { q: 'Walk through MapReduce word count on a 1 TB corpus. What happens on the network?', level: 'SDE-2', hint: 'Map locally, shuffle all-to-all, reduce.',
      answer: ['Input split into HDFS blocks (about 128 MB each); one map task per block scheduled near its data.', 'Map emits (word, 1); combiner sums locally so each mapper sends far fewer pairs.', 'Shuffle partitions by hash(word) mod R; every reducer fetches its partition from every mapper, then sorts and groups.', 'Reducers sum counts and write to HDFS; failed tasks are rerun, slow ones speculatively duplicated.'] },
    { q: 'Why did Spark replace MapReduce for most workloads?', level: 'SDE-2', hint: 'Disk between stages, iterative work, APIs.',
      answer: ['MapReduce writes to disk after each job; multi-stage and iterative workloads pay that repeatedly.', 'Spark keeps intermediate data in memory, pipelines narrow operations, and plans the whole DAG.', 'Lineage gives fault tolerance without replicating intermediates.', 'DataFrame/SQL API with Catalyst optimizations and one engine for SQL, ML and streaming.'] },
    { q: 'A Spark job has 200 tasks; 199 finish in 2 minutes and one takes 50 minutes. Diagnose and fix.', level: 'SDE-3', hint: 'Look at the key distribution.',
      answer: ['Likely data skew: one key (or null) has a disproportionate share, so one partition is huge.', 'Confirm with task metrics (shuffle read size per task) and key counts.', 'Fixes: salt hot key then aggregate in two stages, broadcast the small join side, filter nulls, or enable adaptive skew handling.', 'More machines will not help; one task is the bottleneck.'] },
    { q: 'Design the nightly pipeline that computes yesterday\'s revenue per country. How do you make it safe to rerun?', level: 'SDE-2', hint: 'Idempotency and partitions.',
      answer: ['Orchestrator triggers the job with a logical date parameter after upstream data lands.', 'Read only that date\'s input partitions; compute aggregates with Spark; overwrite the output partition for that date atomically.', 'Run data-quality checks (row counts, null rates) before publishing; alert on failure.', 'Reruns and backfills just repeat the overwrite, so retries are safe.'] }
  ],
  quiz: [
    { q: 'In MapReduce word count, the map tasks emit billions of (the, 1) pairs and the shuffle saturates the network. What is the most direct fix?', options: ['Add more reducers only', 'Run a combiner on each mapper so partial sums are sent instead of individual pairs', 'Replace HDFS with a database', 'Sort the input file before the job'], answer: 1, explain: 'A combiner pre-aggregates on each mapper because addition is associative and commutative, shrinking shuffle volume massively. More reducers spreads load but does not reduce the data crossing the network.' },
    { q: 'A reduce task fails halfway through writing its output. What does MapReduce rely on to recover correctly?', options: ['Two-phase commit across all reducers', 'Tasks are deterministic and side-effect free, so the task is rerun and its output replaces the partial one', 'The user must write checkpoint code', 'The whole job must be restarted from scratch'], answer: 1, explain: 'Re-execution of deterministic tasks is the fault-tolerance model. Output is committed only when a task completes, so a partial result is discarded. Restarting the whole job is unnecessary.' },
    { q: 'In Spark, `rdd.map(f).filter(g).reduceByKey(h)` is executed. How many stages are there, and why?', options: ['Three, one per operation', 'One, because everything is lazy', 'Two: map and filter are pipelined as narrow operations, and reduceByKey introduces a shuffle boundary', 'Four, counting the action'], answer: 2, explain: 'Narrow transformations are fused into a single stage without data movement. A wide dependency such as reduceByKey needs a shuffle, which ends the stage. Laziness affects when execution starts, not the stage count.' },
    { q: 'A team needs a daily dashboard of the previous day\'s sales and proposes a Flink streaming job with exactly-once sinks. Which advice is best?', options: ['Streaming gives more accurate numbers, proceed', 'Use a scheduled batch job; it is simpler and cheaper, and streaming is only warranted if the business needs fresher results', 'Use both batch and streaming in a Lambda architecture', 'Poll the OLTP database every second'], answer: 1, explain: 'A freshness requirement of a day is easily served by batch, which is simpler to build, rerun and backfill. Streaming and Lambda add cost and complexity without a requirement driving them.' },
    { q: 'A nightly job appends its output to a table. A transient failure causes the orchestrator to retry the job, and revenue is doubled for that day. What design prevents this?', options: ['Disable retries', 'Write output by overwriting the day\'s partition so reruns produce the same final state', 'Run the job twice and average the results', 'Add more executors'], answer: 1, explain: 'Idempotent output, replacing the logical date partition, makes retries safe. Disabling retries trades correctness for fragility, and more executors changes nothing about duplicated writes.' },
    { q: 'A DataFrame job joins a 2 TB fact table with a 50 MB dimension table and shuffles 2 TB across the network. Which optimization is most effective?', options: ['Broadcast the small dimension table to every executor so the large table is not shuffled', 'Increase the number of shuffle partitions to 10,000', 'Convert the DataFrames to RDDs', 'Cache the fact table in memory'], answer: 0, explain: 'A broadcast join ships 50 MB to each executor and joins locally, avoiding the shuffle of the big side. More partitions or RDDs do not remove the shuffle, and 2 TB may not fit in cache.' }
  ],
  flashcards: [
    { front: 'Batch processing', back: 'Running a computation over a bounded, complete dataset, typically parallelized across a cluster; the job ends when the data is processed.' },
    { front: 'MapReduce phases', back: 'Map (per record, emit key-value pairs), shuffle (group all values for a key onto one reducer, sorted), reduce (aggregate each key).' },
    { front: 'Combiner', back: 'A local reduce on each mapper\'s output before the shuffle to cut network volume; valid for associative, commutative operations.' },
    { front: 'Shuffle', back: 'All-to-all transfer and sort that moves intermediate data so equal keys meet. Usually the dominant cost in a batch job.' },
    { front: 'Data locality', back: 'Scheduling tasks on or near the node holding their input block, moving code to data instead of data to code.' },
    { front: 'Speculative execution', back: 'Launching duplicate copies of slow tasks (stragglers) and taking the first to finish; safe because tasks are idempotent.' },
    { front: 'Spark RDD and lineage', back: 'An immutable partitioned collection with a recorded recipe of how it was derived; lost partitions are recomputed from lineage.' },
    { front: 'Narrow vs wide dependency', back: 'Narrow: output partition depends on one input partition (map, filter), no shuffle. Wide: depends on many (reduceByKey, join), needs a shuffle and starts a new stage.' },
    { front: 'Why DataFrames over RDDs', back: 'Schema and declarative operations let the Catalyst optimizer push down filters, prune columns, pick join strategies and generate efficient code.' },
    { front: 'Data skew', back: 'One key holds a disproportionate share of data so one task runs far longer. Fix with salting, broadcast joins or isolating the hot key.' },
    { front: 'Making a batch job idempotent', back: 'Immutable inputs, parameterize by logical date, overwrite that date\'s output partition, never blindly append.' }
  ],
  resources: [
    { title: 'MapReduce: Simplified Data Processing on Large Clusters', url: 'https://research.google/pubs/mapreduce-simplified-data-processing-on-large-clusters/', type: 'paper', author: 'Jeffrey Dean, Sanjay Ghemawat', why: 'The original paper; short and readable, the source of map, shuffle, reduce and stragglers.', free: true },
    { title: 'Hadoop MapReduce Tutorial (WordCount)', url: 'https://hadoop.apache.org/docs/stable/hadoop-mapreduce-client/hadoop-mapreduce-client-core/MapReduceTutorial.html', type: 'docs', author: 'Apache Hadoop', why: 'The canonical word count walk-through with combiners and partitioners.', free: true },
    { title: 'Spark RDD Programming Guide', url: 'https://spark.apache.org/docs/latest/rdd-programming-guide.html', type: 'docs', author: 'Apache Spark', why: 'Transformations, actions, lazy evaluation, shuffle and persistence explained.', free: true },
    { title: 'Spark SQL, DataFrames and Datasets Guide', url: 'https://spark.apache.org/docs/latest/sql-programming-guide.html', type: 'docs', author: 'Apache Spark', why: 'The modern API most Spark code uses, with data sources and tuning.', free: true },
    { title: 'Resilient Distributed Datasets (NSDI 2012)', url: 'https://www.usenix.org/conference/nsdi12/technical-sessions/presentation/zaharia', type: 'paper', author: 'Matei Zaharia et al.', why: 'Lineage-based fault tolerance and why in-memory beat disk-based iterations.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net/', type: 'book', author: 'Martin Kleppmann', why: 'Chapter 10 on batch processing, from Unix pipes to MapReduce to dataflow engines.', free: false }
  ]
});
