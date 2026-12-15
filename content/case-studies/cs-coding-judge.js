SDH.addTopic({
  id: 'cs-coding-judge',
  track: 'case-studies',
  kind: 'case-study',
  title: 'Design a Coding Judge (LeetCode)',
  subtitle: 'Run strangers\' code safely, give the same verdict every time, survive the first minute of a contest, and keep a live standings table honest.',
  level: 3,
  minutes: 50,
  importance: 2,
  tags: ['sandboxing', 'untrusted-code', 'queue', 'worker-pool', 'contest', 'leaderboard', 'determinism', 'rate-limiting'],
  prereqs: ['message-queues', 'rate-limiting-algorithms', 'back-of-envelope'],
  related: ['cs-leaderboard', 'cs-job-scheduler', 'realtime-comms', 'dead-letter-backpressure', 'timeouts-load-shedding', 'auto-scaling', 'idempotency-exactly-once', 'security-fundamentals', 'circuit-breaker-bulkhead', 'object-storage'],
  summary: 'An online judge accepts source code, compiles and runs it against hidden tests inside a locked-down sandbox, and returns a verdict. This walkthrough covers the submission API and schema, sandboxing with namespaces, cgroups and seccomp (and when to use microVMs), a queue with per-language worker pools, fair scheduling and burst handling in contests, deterministic verdicts, push versus polling for results, a contest standings table built on a sorted index, plagiarism checks and rate limits.',
  sections: [
    {
      id: 'problem',
      title: 'The problem',
      blocks: [
        { t: 'p', text: "Build a website where people read programming problems, write a solution in a language of their choice, submit it, and learn within a few seconds whether it is correct and fast enough. The platform also runs timed contests: thousands of people solve the same problem set at once, and a standings table ranks them by problems solved and time penalty." },
        { t: 'p', text: "The hard part is not the web tier, which is ordinary CRUD plus a queue. The hard part is that every submission is **arbitrary code written by an anonymous user**. It may loop forever, allocate all memory, fork until the machine dies, read other users' files, open a network connection, or try to exploit the kernel. The judge must run it anyway, measure it fairly, and reach the same verdict if the same code is run again tomorrow." }
      ]
    },
    {
      id: 'requirements',
      title: 'Requirements',
      blocks: [
        { t: 'table', head: ['Area', 'Requirement'], rows: [
          ['Functional', 'Browse and read problems (statement, examples, limits, supported languages).'],
          ['Functional', 'Submit source code for a problem in a chosen language; see the verdict (Accepted, Wrong Answer, Time Limit Exceeded, Memory Limit Exceeded, Runtime Error, Compile Error) with the first failing test summary.'],
          ['Functional', '"Run" against custom or sample input without creating a graded submission.'],
          ['Functional', 'Contests with a start and end time, a problem set, and a live standings table (solved count, penalty time, per-problem status).'],
          ['Functional', 'Submission history per user and per problem.'],
          ['Non-functional: safety', 'Untrusted code can never read other users\' data or the judge\'s hidden tests, never reach the network, never outlive its limits, and never affect the host or other submissions.'],
          ['Non-functional: latency', 'Median time from submit to verdict under about 5 seconds at normal load; under about 15 seconds at the 99th percentile during a contest (assumption, tune to product need).'],
          ['Non-functional: fairness and determinism', 'Same code, same tests, same limits give the same verdict on rerun, regardless of which machine ran it or how busy it was.'],
          ['Non-functional: availability', 'Judging may degrade (slower verdicts) but must not lose a submission. Submissions are durable before we acknowledge them.'],
          ['Non-functional: consistency', 'A user must always see their own latest verdict. Standings may lag by a second or two but must converge to the exact answer, and a rejudge must be able to correct them.'],
          ['Out of scope', 'The code editor, interactive problems, special-judge authoring tools, payments, discussion forums, video editorials.']
        ], caption: 'Clarify early whether contests are a first-class feature. They drive the burst, fairness and consistency requirements.' },
        { t: 'callout', kind: 'interview', title: 'Questions to ask', text: 'How many contest participants at peak? Are languages interpreted, compiled, or both? Are tests public after the contest? Do we judge all tests or stop at the first failure? Is score per problem all-or-nothing or partial? Those answers decide queue sizing and the standings schema.' }
      ]
    },
    {
      id: 'estimation',
      title: 'Capacity estimation',
      blocks: [
        { t: 'p', text: "Every number below follows from stated assumptions. The assumptions are guesses chosen to be plausible, not measurements of any real site, so say so out loud in an interview and let the interviewer change them." },
        { t: 'calc', title: 'Back-of-envelope: coding judge', lines: [
          { label: 'Daily active users', expr: 'assumption', result: '1M = 1e6' },
          { label: 'Submissions per active user per day', expr: 'assumption', result: '5' },
          { label: 'Submissions per day', expr: '1e6 x 5', result: '5e6' },
          { label: 'Average submission rate', expr: '5e6 / 86,400', result: '~58 /s' },
          { label: 'Peak factor for a normal day (evenings)', expr: 'assumption', result: '10x' },
          { label: 'Normal-day peak', expr: '58 x 10', result: '~580 /s' },
          { label: 'Contest: participants, submissions each, duration', expr: 'assumption', result: '20,000; 8; 2 h = 7,200 s' },
          { label: 'Contest average rate', expr: '20,000 x 8 / 7,200', result: '~22 /s' },
          { label: 'Contest peak (10x average near the end and after each problem opens)', expr: '22 x 10', result: '~220 /s' },
          { label: 'Planning peak (take the larger, round up)', expr: 'max(580, 220)', result: '~600 /s' },
          { label: 'Judge cost per submission (compile, sandbox setup, ~20 tests), one core', expr: 'assumption', result: '3 s of core time' },
          { label: 'Concurrent judge slots at peak (Little\'s law: rate x time)', expr: '600 x 3', result: '1,800 slots = 1,800 cores' },
          { label: 'Headroom for retries, rejudges and noisy problems (30%)', expr: '1,800 x 1.3', result: '2,340 cores' },
          { label: 'Judge machines at 64 cores each', expr: '2,340 / 64', result: '~37 machines' },
          { label: 'Source code stored (5 KB average)', expr: '5e6 x 5 KB', result: '25 GB /day, ~9.1 TB /year' },
          { label: 'Verdict row (300 B including per-test summary)', expr: '5e6 x 300 B', result: '1.5 GB /day' },
          { label: 'Problem and test data (10,000 problems, 2 MB tests on average)', expr: '1e4 x 2 MB', result: '20 GB total (cached on every worker)' },
          { label: 'Polling load if every waiting client polls once per second for ~5 s', expr: '600 x 5', result: '~3,000 polls /s at peak' },
          { label: 'Push load for the same peak (one event per verdict)', expr: '600 x 1', result: '~600 events /s' },
          { label: 'Standings page refreshed every 10 s by all contestants, uncached', expr: '20,000 / 10', result: '2,000 req /s' },
          { label: 'Same page served from a 1-second shared snapshot', expr: '1 render / s per region', result: '~1 /s of real work' }
        ], note: "Consequences: (1) The binding resource is CPU, not storage or network. A few dozen machines cover this load, so the design problem is isolation and scheduling, not sharding data. (2) One core per running submission is deliberate: oversubscribing cores makes timings noisy and verdicts unfair, which we return to in the determinism section. (3) Polling costs about five times more requests than push for the same peak, and the standings page needs a shared snapshot because per-user refreshes would dominate everything else. (4) Storage is dominated by source code, around 9 TB a year, which is object-store territory ([[object-storage]]) rather than a hot database concern." },
        { t: 'viz', id: 'estimation-calculator', caption: 'Change submissions per day and the per-submission core time to see the machine count move.' }
      ]
    },
    {
      id: 'api',
      title: 'API design',
      blocks: [
        { t: 'p', text: "Submissions are asynchronous: the request creates a durable record and returns immediately, and the verdict arrives later. This keeps web servers free of long-running work and lets the queue absorb bursts." },
        { t: 'code', lang: 'text', caption: 'Core endpoints (JSON over HTTPS; user identity from the session token)', code: "POST /v1/problems/{problem_id}/submissions\n  headers: Idempotency-Key: <client uuid>\n  body: { language: 'cpp17', source: '...', contest_id?: 'c_88' }\n  -> 202 { submission_id: 's_91f3', status: 'queued', position_hint: 14 }\n  errors: 400 source too large (limit e.g. 64 KB), 403 contest not running or not registered,\n          409 same Idempotency-Key with a different body, 429 rate limited\n\nGET  /v1/submissions/{id}\n  -> 200 { status: 'queued'|'compiling'|'running'|'done',\n           verdict?: 'AC'|'WA'|'TLE'|'MLE'|'RE'|'CE'|'SYSTEM_ERROR',\n           first_failed_test?: 7, time_ms?: 412, memory_kb?: 18200,\n           compile_log?: '...' }          // owner or admin only\n\nGET  /v1/submissions/{id}/events        // server-sent events: status changes then the verdict\n\nPOST /v1/problems/{problem_id}/run       // custom input, not graded, tighter rate limit\n  body: { language, source, stdin } -> 202 { run_id }\n\nGET  /v1/contests/{id}/standings?page_token=...&limit=50\n  -> 200 { as_of: '2026-12-15T10:31:02Z', rows: [ { rank, user, solved, penalty_min,\n           problems: { A: { state: 'solved', at_min: 12, wrong: 1 } } } ], next_page_token }\n\nGET  /v1/contests/{id}/standings/me      // own rank and the rows around it" },
        { t: 'list', items: [
          "**Idempotency**: the `Idempotency-Key` is stored with the submission. A double click or a client retry after a timeout returns the original `submission_id` instead of queueing the code twice ([[idempotency-exactly-once]]). Reusing the key with a different body is a 409.",
          "**Auth and authorisation**: only the owner and admins can read source and compile logs. Verdicts for a running contest never expose hidden test data, only the test index and a coarse category.",
          "**Pagination**: standings use opaque page tokens (a rank position plus a snapshot id), not offsets, so a page does not shift while a user scrolls. Submission history is keyed by time with a cursor.",
          "**Rate limits**: a submission cap per user per minute, a smaller cap on custom runs, and a global per-IP cap, enforced at the gateway with the algorithms in [[rate-limiting-algorithms]]."
        ] }
      ]
    },
    {
      id: 'data-model',
      title: 'Data model and storage',
      blocks: [
        { t: 'table', head: ['Entity', 'Key fields', 'Notes'], rows: [
          ['problems', 'problem_id, title, statement_ref, time_limit_ms, memory_limit_kb, checker_type, test_set_version', 'Small and read-heavy. Statements and test files live in object storage, referenced by version.'],
          ['test_sets', 'problem_id, version, test_index, input_ref, expected_ref, checksum', 'Immutable per version. A change creates a new version, never edits in place.'],
          ['submissions', 'submission_id (PK), user_id, problem_id, contest_id?, language, source_ref, toolchain_image, test_set_version, status, created_at, idempotency_key', 'Source is stored in object storage; the row holds a pointer. Records which image and test version were used, which makes rejudges explainable.'],
          ['verdicts', 'submission_id, verdict, time_ms, memory_kb, first_failed_test, compile_log_ref, judged_by, attempt, judged_at', 'One row per judging attempt. The latest attempt is the official one; earlier attempts are kept for audit.'],
          ['contests', 'contest_id, start_at, end_at, problem_ids, penalty_rule, freeze_at?', 'Tiny.'],
          ['contest_results', 'contest_id, user_id, problem_id, solved_at, wrong_before_solve, best_score', 'The durable source for standings; written when a verdict lands.']
        ], caption: 'Relational schema. Foreign keys are logical, not enforced across shards.' },
        { t: 'p', text: "**Why a relational database for the metadata.** Submissions, verdicts and contest results are small structured rows with clear keys and a need for transactions (a verdict update and its contest result must commit together). A sharded relational store fits ([[sql-vs-nosql]], [[relational-modeling]]). Shard `submissions` by `user_id`, which keeps a user's history and rate-limit counters on one shard; contest standings do not query the table across users on the hot path, they read a derived index. Source code and test files go to an object store, because they are large blobs read by workers by key ([[object-storage]])." },
        { t: 'p', text: "Indexes: `(user_id, created_at desc)` for history, `(problem_id, created_at)` for problem-level pages, and `(contest_id, user_id, problem_id)` on contest results. The queue is not the database: the queue carries only `submission_id` and routing hints, and the submission row is the record of truth." }
      ]
    },
    {
      id: 'high-level-design',
      title: 'High-level design',
      blocks: [
        { t: 'diagram', caption: 'Submit path: durable first, then queued per language, judged in sandboxes, results fan out.', dir: 'LR',
          nodes: [
            { id: 'cl', label: 'Browser', kind: 'client' },
            { id: 'gw', label: 'API gateway', kind: 'gateway', sub: 'auth, rate limit' },
            { id: 'sub', label: 'Submission service', kind: 'service', sub: 'validate, persist' },
            { id: 'db', label: 'Metadata DB', kind: 'db', sub: 'submissions, verdicts' },
            { id: 'os', label: 'Object store', kind: 'storage', sub: 'source, tests' },
            { id: 'q', label: 'Judge queues', kind: 'queue', sub: 'per language and tier' },
            { id: 'w', label: 'Judge workers', kind: 'worker', sub: 'sandbox per run' },
            { id: 'res', label: 'Result service', kind: 'service', sub: 'store verdict' },
            { id: 'lb', label: 'Standings index', kind: 'cache', sub: 'sorted set per contest' },
            { id: 'ps', label: 'Push channel', kind: 'service', sub: 'SSE or websocket' }
          ],
          edges: [
            { from: 'cl', to: 'gw', label: 'POST submission' },
            { from: 'gw', to: 'sub' },
            { from: 'sub', to: 'os', label: 'put source' },
            { from: 'sub', to: 'db', label: 'insert queued' },
            { from: 'sub', to: 'q', label: 'enqueue id' },
            { from: 'q', to: 'w', label: 'pull' },
            { from: 'w', to: 'os', label: 'get source and tests', dashed: true },
            { from: 'w', to: 'res', label: 'verdict' },
            { from: 'res', to: 'db' },
            { from: 'res', to: 'lb', label: 'contest result' },
            { from: 'res', to: 'ps' },
            { from: 'ps', to: 'cl', label: 'event', dashed: true }
          ] },
        { t: 'sequence', caption: 'One submission from click to verdict.', actors: [
          { id: 'c', label: 'Client' }, { id: 's', label: 'Submission svc' }, { id: 'd', label: 'Database' }, { id: 'q', label: 'Queue' }, { id: 'w', label: 'Judge worker' }, { id: 'r', label: 'Result svc' }, { id: 'p', label: 'Push channel' }
        ], steps: [
          { from: 'c', to: 's', text: 'POST submission (Idempotency-Key)' },
          { from: 's', to: 'd', text: 'store source, insert row status=queued', note: 'durable before we answer; duplicate key returns the old id' },
          { from: 's', to: 'q', text: 'enqueue submission_id to the queue for this language' },
          { from: 's', to: 'c', text: '202 submission_id', dashed: true },
          { from: 'c', to: 'p', text: 'subscribe to events for submission_id' },
          { from: 'q', to: 'w', text: 'deliver message (visibility timeout starts)' },
          { from: 'w', to: 'w', text: 'fetch source and tests, compile, run each test in a fresh sandbox', note: 'limits enforced by the kernel, not by the program' },
          { from: 'w', to: 'r', text: 'verdict, time, memory, attempt number' },
          { from: 'r', to: 'd', text: 'upsert verdict for (id, attempt); update contest result in the same transaction' },
          { from: 'r', to: 'p', text: 'publish status=done' },
          { from: 'p', to: 'c', text: 'event: verdict', dashed: true },
          { from: 'w', to: 'q', text: 'ack message', dashed: true, note: 'ack only after the verdict is stored; a crash before this redelivers' }
        ] },
        { t: 'steps', title: 'Walkthrough', items: [
          { title: 'Persist before anything else', text: 'The submission service writes the source to object storage and a `queued` row to the database, then enqueues only the id. If the queue is down we still hold the submission and a sweeper can enqueue stragglers. We never acknowledge a submission we could lose.' },
          { title: 'Queue per language and tier', text: 'Each language has its own queue because toolchains, memory needs and compile costs differ (see deep dive 2). Workers for a language only pull from that queue.' },
          { title: 'Worker judges in a sandbox', text: 'The worker downloads the source and the pinned test version (cached on local disk), compiles inside a sandbox, then runs each test in a fresh, limited sandbox and compares output with a checker.' },
          { title: 'Result service is the single writer of verdicts', text: 'Workers do not write the database directly. The result service validates the message, writes the verdict idempotently by `(submission_id, attempt)`, updates contest results and the standings index, then publishes the event.' },
          { title: 'Client learns the result by push, with polling as a fallback', text: 'A server-sent-events stream carries status changes; if it drops, `GET /submissions/{id}` returns the stored state.' }
        ] },
        { t: 'p', text: "The queue is a standard work queue with acknowledgements and redelivery ([[message-queues]]). Poison submissions that repeatedly crash a worker go to a dead-letter queue and are marked `SYSTEM_ERROR` for a human, not retried forever ([[dead-letter-backpressure]])." }
      ]
    },
    {
      id: 'deep-dive-1',
      title: 'Deep dive 1: running untrusted code safely',
      blocks: [
        { t: 'p', text: "Assume the code is hostile. A single missed hole means a user reads hidden tests (and cheats the whole platform), takes down a worker, or pivots into your network. The standard answer is **defence in depth**: several independent layers so one failure does not give full access. No layer is trusted alone." },
        { t: 'h', text: 'The layers' },
        { t: 'table', head: ['Layer', 'Mechanism', 'What it stops'], rows: [
          ['Isolation of view', 'Linux namespaces: separate PID, mount, network, IPC and user namespaces; a private root filesystem mounted read-only with a small writable scratch directory', 'Seeing other processes or files, reaching the network, signalling the judge. A new network namespace contains no devices except a loopback, so there is nothing to connect to.'],
          ['Resource limits', 'cgroups v2: `memory.max` (hard memory limit), `pids.max` (process and thread count), `cpu.max` (CPU bandwidth); plus rlimits for file size and open files', 'Memory bombs, fork bombs, disk fills, CPU hogging that disturbs neighbours.'],
          ['Syscall filter', 'seccomp-bpf allowlist; the process first sets no-new-privileges, which the kernel requires before an unprivileged process can install a filter', 'Exploits that need rarely used syscalls (mount, ptrace, keyctl, bpf, many network calls). A violation can kill the process or return an error code.'],
          ['Privilege', 'Run as an unprivileged user inside a user namespace, drop all capabilities, never run as root', 'A sandbox escape then lands as a nobody user.'],
          ['Time', 'CPU-time limit and a larger wall-clock limit, enforced by the supervisor that is outside the sandbox', 'Infinite loops and programs that sleep or block on input.'],
          ['Stronger boundary (optional)', 'A user-space kernel such as gVisor, or a hardware-virtualised microVM such as Firecracker', 'Kernel exploits: a bug in the shared host kernel no longer exposes the host.']
        ], caption: 'Layers are cumulative. Namespaces and cgroups are the baseline; the last row is the upgrade when the threat model demands it.' },
        { t: 'p', text: "Facts worth knowing precisely, because interviewers probe them. In cgroup v2, `memory.max` is the main hard limit and the kernel's OOM killer acts inside the group when usage cannot be reduced; `pids.max` caps the number of tasks; `cpu.max` takes a quota and a period. The kernel requires `no_new_privs` (or a privileged caller) before it lets a task install a seccomp filter, so that filters cannot be used against more privileged children. Seccomp actions include killing the whole process or returning a chosen errno without executing the call. Docker's default seccomp profile blocks only a few dozen system calls out of several hundred, so it is a sane default for general containers but far too loose for an online judge, which should use its own allowlist." },
        { t: 'h', text: 'Containers or microVMs?' },
        { t: 'compare', title: 'Sandbox boundary options', items: [
          { name: 'Namespaces + cgroups + seccomp (process sandbox, for example IOI Isolate)', pros: ['Millisecond start, very low overhead, thousands of runs per machine', 'Purpose built for judging: CPU time, wall time, memory, processes and file-size limits in one tool', 'Simple to reason about and to reproduce'], cons: ['All sandboxes share the host kernel, so a kernel vulnerability is an escape', 'Needs careful configuration; a wrong mount or a missed syscall is a hole'], useWhen: 'Default for a judge: the threat model is a curious student, and the workers are disposable machines holding no secrets.' },
          { name: 'Containers (Docker or OCI runtime) with tight limits', pros: ['Familiar tooling, images pin the toolchain, easy to ship per-language environments', 'Same kernel primitives as above, with packaging on top'], cons: ['Container start and filesystem setup cost tens to hundreds of milliseconds; heavier per run', 'Default profiles are permissive; you must add a custom seccomp profile, drop capabilities and disable the network', 'Same shared-kernel risk'], useWhen: 'Use containers as the packaging of the per-language environment (the image), with a process sandbox or a stricter profile on top.' },
          { name: 'User-space kernel (gVisor)', pros: ['An application kernel written in a memory-safe language intercepts syscalls, so the host kernel sees far fewer of them', 'Works with ordinary container images'], cons: ['Syscall-heavy programs run slower and some syscalls are unsupported', 'Overhead can distort timing'], useWhen: 'You run less-trusted code on shared hardware and can afford some slowdown.' },
          { name: 'MicroVM (Firecracker on KVM)', pros: ['Hardware virtualisation boundary: each submission gets its own guest kernel', 'Minimal device model keeps attack surface and start time small compared to a full VM'], cons: ['Heavier than a process: guest boot or snapshot restore per run, memory per guest', 'More operational complexity; needs virtualisation support on the hosts'], useWhen: 'Multi-tenant code execution where a kernel escape is unacceptable, such as running customer-supplied programs for money, or a judge that also runs arbitrary build scripts.' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'The sentence to say', text: 'A process sandbox is the baseline and the fast path. If we must defend against kernel exploits, we place each worker or each run inside a microVM and keep the process sandbox inside it. Either way workers are disposable, hold no credentials, sit in an isolated network segment with no route to internal services, and are recycled regularly.' },
        { t: 'h', text: 'Limits, in detail' },
        { t: 'list', items: [
          "**Time**: measure **CPU time** (user plus system) for the verdict and also enforce a **wall-clock** cap, usually a few times larger, to kill programs that sleep, block on input or wait on each other. CPU time excludes time spent waiting for the processor, which is what makes verdicts less sensitive to a busy machine. A short extra grace period lets the program die and flush before the final kill.",
          "**Memory**: set the cgroup memory limit to the problem limit plus a small allowance for the runtime. Read peak usage from the cgroup after the run to report `memory_kb`. When the limit is hit and the program dies, report MLE rather than a generic runtime error; the cgroup's event counters distinguish an OOM kill from a normal crash. Swap should be disabled for the group so a program cannot hide inside swap.",
          "**Processes and threads**: a very small `pids.max` for single-threaded languages, a larger one for runtimes that start helper threads (the JVM and Go need some). Note that per-process time and memory accounting does not work if the program spawns processes, which is one reason to account at the cgroup level.",
          "**Output and disk**: cap stdout size (for example a few times the expected output), cap file size, and give the program only a small tmpfs to write. Otherwise a loop that prints forever fills the disk and the judge's pipe buffers.",
          "**Network**: none. A fresh network namespace with no interfaces beyond loopback is simpler and safer than firewall rules. Compilers must not fetch packages at judge time either: dependencies are baked into the image.",
          "**Input**: feed the test input on stdin from a file the sandbox cannot modify; the expected output never enters the sandbox."
        ] },
        { t: 'h', text: 'The compile step' },
        { t: 'p', text: "Compiling is also running untrusted input: compilers can be tricked into reading files (`#include \"/etc/passwd\"`), expanding templates until memory runs out, or running for minutes. Treat compile as its own sandboxed run with its own limits: a longer time limit, a larger memory limit, a cap on the size of the produced binary, and no network. The output is a binary stored in a per-submission directory and reused for every test, so we pay compile cost once, not twenty times. A failure returns `CE` with the compile log truncated to a few kilobytes. Interpreted languages skip compile, but a syntax check is often run to produce the same early verdict." },
        { t: 'p', text: "The runtime image is part of the contract: each language has a versioned image with a pinned compiler or interpreter and fixed flags. The `toolchain_image` is stored on the submission. Upgrading a compiler is a deliberate event that can change verdicts and therefore triggers a rejudge decision, not a silent change." },
        { t: 'h', text: 'Judging a test' },
        { t: 'steps', items: [
          { title: 'Prepare', text: 'Create a fresh sandbox directory and cgroup; mount the language image read-only; copy in the binary; set limits.' },
          { title: 'Run', text: 'Start the program with stdin from the test file and stdout and stderr captured to size-capped files. The supervisor runs outside the sandbox and owns the timers.' },
          { title: 'Classify', text: 'Exit signal or exit code: killed by the time limit means TLE; OOM event means MLE; non-zero exit or a fatal signal means RE; otherwise compare output.' },
          { title: 'Check', text: 'Compare with the expected output using a checker. Exact compare after trimming trailing whitespace is the default; problems with many valid answers use a **special checker**, itself a program run in a sandbox with its own limits.' },
          { title: 'Clean up', text: 'Kill every process in the cgroup, delete the directory and the cgroup. Nothing from one run may be visible to the next.' }
        ] },
        { t: 'p', text: "Stop at the first failing test for ordinary problems: it saves CPU and is what most users want. Contests with partial scoring run all tests. Run the cheapest or most likely-to-fail tests first (sample tests, then small tests) to shorten the median." }
      ]
    },
    {
      id: 'deep-dive-2',
      title: 'Deep dive 2: queues, worker pools, fairness and determinism',
      blocks: [
        { t: 'h', text: 'Worker pools per language' },
        { t: 'p', text: "One queue per language (or per resource class) lets each pool scale independently: Python submissions are cheap to start but run slowly; Java and C++ need a compile step; some languages need more memory for the runtime. A shared queue with mixed jobs lets one expensive language starve the rest, and prevents tailoring machines. Workers are stateless processes that pull a job when a slot is free, so the pool grows and shrinks with queue depth ([[auto-scaling]]). Pulling rather than being pushed to is deliberate: the worker decides when it has a free core, which gives natural backpressure." },
        { t: 'p', text: "Each worker has as many slots as physical cores, minus a couple for the supervisor and I/O. One core per running submission is the fairness rule. Hyper-threads count as half a core for this purpose, because two sibling threads compete for the same execution units and the measured time of one depends on its neighbour." },
        { t: 'h', text: 'Burst handling during a contest' },
        { t: 'p', text: "At the start of a contest every problem opens at once, and in the last ten minutes submission rate spikes. From the estimate, the contest peak of about 220 per second is below the normal-day peak, but the shape is different: it arrives all at once, from users who are all sensitive to latency. Options, in the order to use them:" },
        { t: 'list', ordered: true, items: [
          "**Pre-warm**: scale the pool for the contest before it starts, using the schedule (a contest has a known start time), rather than waiting for autoscaling to react. Reserve contest capacity so ordinary practice traffic cannot take it.",
          "**Separate queues by tier**: a contest queue with a reserved pool and a practice queue that may use idle contest capacity but is preempted by it. Custom \"Run\" requests go to the lowest tier. This is a bulkhead ([[circuit-breaker-bulkhead]]).",
          "**Fair ordering within the queue**: a plain FIFO lets one user who spams submissions delay everyone. Use per-user fairness: a small cap on in-flight submissions per user, and an ordering by the user's number of queued items (shortest backlog first) or round-robin across users.",
          "**Backpressure and shedding**: if the queue's age exceeds a bound, tell the client the queue position and an estimate, reject custom runs first, and tighten per-user rate limits. Never drop a graded contest submission silently ([[timeouts-load-shedding]]).",
          "**Cheap rejection early**: submissions that are empty, too large, in the wrong language for the problem, or identical to a previous submission by the same user for the same problem within a short time can be answered at the API without using a core."
        ] },
        { t: 'callout', kind: 'tip', title: 'Fairness is a product decision', text: 'In a contest, order by submission time so everyone is judged in the order they pressed submit, and the verdict timestamp used for penalty is the time of submission, not the time the verdict came back. A slow queue then delays the answer but does not cost anyone penalty minutes.' },
        { t: 'h', text: 'Retries and exactly-once-feeling verdicts' },
        { t: 'p', text: "The queue gives at-least-once delivery. A worker may crash after judging but before acknowledging, so the same submission can be judged twice. That is acceptable only if the verdict write is idempotent and deterministic: the result service upserts by `(submission_id, attempt)`, and the standings update is a function of the stored verdict, not an increment ([[delivery-semantics]]). A visibility timeout (longer than the maximum judging time of the problem) hides in-flight jobs; if a worker dies, the job reappears. After a small number of failed attempts the job goes to the dead-letter queue." },
        { t: 'h', text: 'Deterministic judging: same verdict on rerun' },
        { t: 'p', text: "Determinism has three parts: the inputs are fixed, the environment is fixed, and the measurement is robust to noise." },
        { t: 'table', head: ['Source of variance', 'What goes wrong', 'Control'], rows: [
          ['Test data changes', 'A fixed test or a new test changes the verdict', 'Immutable test versions; the submission records `test_set_version`. A rejudge against a new version is an explicit action.'],
          ['Toolchain drift', 'A compiler update changes behaviour or speed', 'Pinned, versioned images referenced by digest; record `toolchain_image` per submission.'],
          ['Wall-clock timing', 'A busy machine makes a correct solution look slow', 'Use CPU time, one core per run, no oversubscription, and the same instance type for the pool.'],
          ['Noisy measurement near the limit', 'A solution that takes 99% of the limit passes sometimes and fails sometimes', 'Pick the limit with slack (problem setters often set the limit at a multiple of the reference solution\'s time). For a TLE verdict, rerun once on a different worker and accept the best result, so a one-off stall does not decide the outcome.'],
          ['Program randomness', 'Random seeds, hash iteration order, time-of-day, uninitialised memory', 'Fresh sandbox with fixed environment variables and a fixed clock-independent setup; programs that depend on undefined behaviour or uninitialised memory can still differ, and a rejudge may legitimately change that verdict. Document it.'],
          ['Environment differences', 'Cache warmth, file layout, locale', 'Same image, same mounts, same environment variables, locale fixed; cold and warm runs measured equally (for instance always discard a warm-up, or never do one).'],
          ['Concurrency inside the program', 'Threads race and give different output', 'Disallow or limit threads; the answer must not depend on scheduling for the problem to be well posed.']
        ] },
        { t: 'p', text: "Be honest about the limit: deterministic for **correctness** is achievable; deterministic for **time** is only approximately achievable, because physical hardware has noise. The practical goal is that the verdict is stable for any submission not within a few percent of a limit, and that the borderline cases are resolved by a documented policy (rerun, take the best) instead of by luck." }
      ]
    },
    {
      id: 'deep-dive-3',
      title: 'Deep dive 3: result delivery and the contest leaderboard',
      blocks: [
        { t: 'h', text: 'Polling or push?' },
        { t: 'compare', title: 'Getting the verdict to the browser', items: [
          { name: 'Polling GET /submissions/{id}', pros: ['Trivial, stateless, works through every proxy', 'No connection state to scale or recover'], cons: ['About five times the requests of push in our estimate (3,000 per second vs 600)', 'Latency is up to one polling interval; faster polling costs more'], useWhen: 'Fallback path and for clients that cannot hold connections. Use backoff (1 s, then 2 s, then 3 s) to cut load.' },
          { name: 'Server-sent events', pros: ['One-way, over plain HTTP, reconnects automatically (the browser reconnects when the connection closes and can resume from a last event id)', 'Fits the traffic: the server only has status changes to send'], cons: ['One open connection per waiting user; needs a connection tier that scales', 'Some proxies buffer or time out idle streams'], useWhen: 'Default for verdict delivery. The stream closes when the verdict is final.' },
          { name: 'WebSocket', pros: ['Bidirectional, shared channel for verdicts, standings updates and notifications'], cons: ['More state and more moving parts than the problem needs; load balancing and reconnect logic are your problem'], useWhen: 'You already have a socket tier for other features. See [[realtime-comms]].' }
        ] },
        { t: 'p', text: "Whichever transport, the **database is the truth**. A push message is a hint carrying the submission id and status; the client may fetch the full record. If the client misses the event, a later poll returns the same state. The result service publishes after the commit so the client never sees a verdict that is not yet stored." },
        { t: 'h', text: 'Contest standings' },
        { t: 'p', text: "The standings table is an application of [[cs-leaderboard]]: a ranking index that absorbs a stream of updates and answers top-K and my-rank queries. The differences: the key is a contest, the rank is a pair (problems solved, penalty), and the data is small enough to keep in memory." },
        { t: 'p', text: "ICPC-style scoring (a widely used convention; the penalty rule is configurable per contest): rank by number of problems solved, descending; ties are broken by total penalty, ascending, where each solved problem contributes its solve time in minutes from contest start plus a fixed penalty (for example 20 minutes) per wrong attempt before acceptance. Wrong attempts on unsolved problems cost nothing, and later submissions to an already solved problem are ignored." },
        { t: 'code', lang: 'text', caption: 'Composite score in a Redis sorted set: higher is better, so subtract penalty', code: "score = solved * 10^9 - penalty_seconds\n\nexample: 3 solved, penalty 4,200 s  ->  3,000,000,000 - 4,200 = 2,999,995,800\n         3 solved, penalty 5,100 s  ->  2,999,994,900   (ranks below the first)\n         4 solved, penalty 18,000 s ->  3,999,982,000   (ranks above both)\n\nA double holds integers exactly up to 2^53 (about 9e15), so 10^9 per solved problem is safe for dozens of problems." },
        { t: 'p', text: "A **sorted set** gives O(log N) updates and rank queries ([[cs-leaderboard]] covers why, including ties and neighbour queries). One contest has at most tens of thousands of entries, so a single in-memory sorted set per contest on one node is plenty; contests are the shard key and a hash of the contest id places them ([[sharding-partitioning]])." },
        { t: 'steps', title: 'Standings update path', items: [
          { title: 'Verdict committed', text: 'The result service writes the verdict and, in the same transaction, upserts `contest_results` for `(contest, user, problem)`. It applies the rule: ignore if already solved; else if Accepted, record `solved_at`; else increment the wrong count.' },
          { title: 'Recompute the user\'s row', text: 'From that user\'s `contest_results` rows, compute solved and penalty. Recomputation from the source rows is idempotent; incrementing is not.' },
          { title: 'Update the index', text: 'Set the user\'s score in the sorted set with `ZADD` (an overwrite, so a redelivered event is harmless) and store their per-problem detail in a hash.' },
          { title: 'Serve', text: 'The standings endpoint reads the top page from a snapshot rebuilt about once per second and shared by all viewers; "my rank" reads the sorted set directly.' }
        ] },
        { t: 'h', text: 'Consistency, freeze and rejudge' },
        { t: 'list', items: [
          "**Consistency model**: the standings may lag a verdict by a second or two, which is fine, but each user must see their own verdict immediately (it comes from the verdict record, not the standings). The index is a derived view of `contest_results`, which is the durable source, so a lost Redis node is rebuilt by recomputing every row, just as the all-time board is rebuilt from its event log in [[cs-leaderboard]].",
          "**Ordering**: two verdicts for the same user can finish out of order (the second submission might be judged first). The rule uses the **submission time** to decide what counts as the first accepted, not the order verdicts arrived, and the recompute step handles it naturally.",
          "**Freeze**: many contests freeze the standings during the last hour to keep suspense. The server keeps updating the real data but serves the snapshot taken at the freeze time, and unfreezes at the end. A flag on the contest decides which snapshot is served.",
          "**Rejudge**: if a test is found wrong, the new verdict replaces the old one under a higher `attempt` number and the recompute step corrects the standings. Because standings are always recomputed from results, a rejudge needs no special path."
        ] },
        { t: 'h', text: 'Plagiarism and abuse' },
        { t: 'p', text: "Cheating happens on two axes. **Copying** between participants is detected offline after the contest (and during it for obvious cases). **Abusing the judge** is stopped online with limits." },
        { t: 'list', items: [
          "**Similarity detection**: normalise each accepted solution by stripping comments and whitespace and renaming identifiers, then compare token sequences using fingerprinting (hash all k-token windows and keep a sample, in the style of winnowing) so that reordered or renamed code still collides. Compare within a contest and problem first; this is a batch job over thousands of solutions, run after the contest, and a human reviews flagged pairs. Similarity is evidence, not proof: short solutions to simple problems are often identical.",
          "**Rate limiting**: per-user and per-IP limits on submissions and runs, plus a cap on in-flight submissions per user so one account cannot flood the pool ([[rate-limiting-algorithms]], [[cs-rate-limiter]]). A cooldown after a compile error spam helps too.",
          "**Probe abuse**: users try to extract hidden tests by submitting programs that print a guess and reading the verdict. Reveal only the failing test index and a verdict class during a contest, never the input or expected output, and limit total attempts per problem per time window.",
          "**Account abuse**: registration limits, verified contest registration, and rules about multiple accounts."
        ] }
      ]
    },
    {
      id: 'scaling-bottlenecks',
      title: 'Scaling bottlenecks and failure handling',
      blocks: [
        { t: 'table', head: ['At 10x or 100x', 'What breaks', 'Response'], rows: [
          ['Submissions (6,000 per second)', 'Judge CPU: about 370 machines by the same math (6,000 x 3 s x 1.3 / 64). Queue depth grows during bursts.', 'Add workers; use cheaper machine types per language; add a second tier of fast checks (early reject on sample tests) so most wrong answers cost less than 3 s on average.'],
          ['Test file fetches', 'Object store reads for every run', 'Cache tests on local disk per worker keyed by `(problem, version)`; 20 GB total fits on every machine, so cold fetch happens once per worker. Pre-populate on startup for popular problems.'],
          ['Hot problem', 'A new problem in a contest means all workers fetch the same test files at once', 'Push test sets to workers before the contest opens (the contest start time is known); stagger fetches.'],
          ['Submission database', 'Write rate of tens of thousands per second at 100x', 'Shard by user ([[sharding-partitioning]]); batch verdict writes; keep the queue message small.'],
          ['Push connections', 'Hundreds of thousands of open streams', 'A dedicated connection tier that subscribes to a result channel; shard by submission id; fall back to polling with backoff on overload.'],
          ['Standings reads', 'Everyone refreshing the same page', 'One shared snapshot per second per contest at the edge and in a local cache; only own-rank queries go to the index ([[cache-pitfalls]]).'],
          ['Worker failure', 'A worker dies mid-judging', 'Visibility timeout returns the job; idempotent result write makes a double judge harmless; dead-letter after N attempts.'],
          ['Sandbox escape or poisoned worker', 'A compromise of one machine', 'Workers are disposable, hold no credentials, and sit in a segment with no route to the database; rotate them on a schedule and after any suspicious event; the judge verifies and stores only verdict data, never trusts a worker message beyond its own submission id.'],
          ['Region failure', 'Queue and workers unavailable', 'Submissions are durable in the database; a standby region can drain them. See [[multi-region-architecture]]. For contests, run a single region and pre-provision.']
        ] },
        { t: 'p', text: "Observability matters more here than in most systems: queue age by language, judge time distribution per problem, the rate of `SYSTEM_ERROR` and of redelivery, and the fraction of TLE verdicts that flip on rerun (a direct measure of noise). Alert on queue age, not queue length, because that is what users feel ([[observability]], [[slo-sla-sli]])." }
      ]
    },
    {
      id: 'tradeoffs-alternatives',
      title: 'Trade-offs and alternatives',
      blocks: [
        { t: 'list', items: [
          "**Run in the user's browser (WebAssembly)** is free for the platform and fine for the \"Run\" button, but the browser is under the user's control, so it cannot produce an authoritative verdict and cannot protect hidden tests. Use it only for samples.",
          "**One container per submission** is simpler to operate than a process sandbox and gives per-language images for free, at the cost of start-up time and weaker limits by default. A common compromise is a long-lived container per language holding a pool of process sandboxes.",
          "**MicroVM per submission** buys the strongest isolation and costs the most per run. Choose it when the platform runs code for customers who can pay for a guarantee, not for a free practice site.",
          "**Serverless functions as workers** hide the sandbox from you, but time and memory limits, startup variability and the lack of control over CPU pinning make fair timing difficult.",
          "**Push-based dispatch** (a scheduler assigns jobs to workers) can use cluster state to place jobs smartly, but needs health tracking and rebalancing; pull-based workers are simpler and self-balancing. See [[cs-job-scheduler]].",
          "**Judge all tests in one sandbox** is faster (one startup) but a crashing test can contaminate the next, and per-test timing is blurred. Fresh sandbox per test is slower and cleaner; many judges run all tests for one binary in one supervisor loop with a fresh process per test.",
          "**Strong consistency for standings** (read your write across the board, at all times) costs a lock or serialisation on the hot path for no user benefit. A one-second lag with exact convergence is the right trade."
        ] }
      ]
    },
    {
      id: 'followups',
      title: 'Follow-up questions',
      blocks: [
        { t: 'h', text: 'How do you stop a fork bomb or a memory bomb?' },
        { t: 'p', text: "Both are blunted by cgroup limits applied to a group that contains all the program's processes: `pids.max` makes `fork` fail once the cap is reached, and `memory.max` makes the kernel kill tasks in the group when memory cannot be reclaimed. The supervisor then kills the whole group and reports the verdict. Because the limit is on the group, spreading work across many processes does not escape it." },
        { t: 'h', text: 'A user submits code that reads the hidden tests from disk. What stops it?' },
        { t: 'p', text: "The tests are never inside the sandbox's filesystem. The sandbox has a private root with only the language runtime (read-only) and a scratch directory. Input arrives on stdin from a file the program cannot reopen, and the expected output stays with the supervisor. The checker, if it needs the expected output, runs as a separate sandboxed process after the program has exited." },
        { t: 'h', text: 'The same code gets AC once and TLE the next time. How do you handle it?' },
        { t: 'p', text: "First measure it: CPU time rather than wall time, one core per run, same instance type, and a judge-time metric per problem. Then set limits with slack above the reference solution. For a TLE, rerun once on a different worker and accept the better result. Record every attempt so the noise rate can be monitored. A solution that sits within a few percent of the limit will always be borderline; the problem setter should widen the limit." },
        { t: 'h', text: 'How do you ensure a verdict is not lost or applied twice?' },
        { t: 'p', text: "Submit durable first, then enqueue the id. The queue redelivers if a worker does not acknowledge within the visibility timeout, and the acknowledgement follows the verdict write. The verdict write is an upsert keyed by `(submission_id, attempt)` and standings are recomputed from stored results, so a second judging overwrites with an equal value instead of double counting ([[idempotency-exactly-once]])." },
        { t: 'h', text: 'Ten thousand people submit in the first ten seconds of a contest. What happens?' },
        { t: 'p', text: "The API accepts them (it only writes a row and a message), the queue grows, and the pre-warmed contest pool drains it. Queue age is the thing to watch. With per-user fairness no one account can occupy more than its share, and the scheduler orders by submission time. If the backlog exceeds the bound, we keep accepting, show position and estimated wait, and push practice and custom runs out of the way." },
        { t: 'h', text: 'How would you add a new language?' },
        { t: 'p', text: "Build a pinned image with the toolchain, define compile and run commands and the multipliers for time and memory limits (some runtimes need more headroom), add a pool and a queue for it, add seccomp rules for any extra syscalls it needs (reviewed, not blanket allowed), and run a conformance suite of known programs including hostile ones (fork bombs, memory growth, infinite output) before enabling it." },
        { t: 'h', text: 'How is leaderboard consistency maintained if the result service crashes between the database write and the index update?' },
        { t: 'p', text: "The database is the source of truth and the index is derived. A reconciler (or the next event for that user) recomputes the row from `contest_results`. A crash after the commit leaves the index briefly stale, never wrong in a way that persists. For extra safety, publish the index update through an outbox written in the same transaction ([[outbox-pattern]])." }
      ]
    },
    {
      id: 'sde2-bar',
      title: 'What the SDE-2 bar looks like',
      blocks: [
        { t: 'compare', title: 'Adequate vs strong', items: [
          { name: 'Adequate answer', pros: ['Web tier, database, a queue and worker machines that run the code', 'Mentions Docker and a time limit', 'Returns the verdict by polling'], cons: ['Treats sandboxing as one bullet', 'No fairness, burst or contest discussion', 'Leaderboard is "sort the table"'], useWhen: 'Fine for a first pass; not enough to hire at this level.' },
          { name: 'Strong answer', pros: ['Treats the code as hostile and names layers: namespaces, cgroups for memory, processes and CPU, seccomp with no-new-privileges, no network, disposable workers, optional microVM with a reason', 'Separate compile step with its own limits; CPU time plus wall time; memory read from the cgroup', 'Durable submit, queue per language, pull workers, visibility timeout, idempotent verdict write', 'Contest plan: pre-warm, reserved tier, per-user fairness, order by submit time', 'Determinism: pinned images and test versions, one core per run, rerun policy for TLE, honest about hardware noise', 'Standings as a derived sorted-set view of durable results, with freeze and rejudge handled by recomputation', 'Estimation that ends at core-seconds and shows CPU is the bottleneck'], cons: [], useWhen: 'This is the target.' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'Signals interviewers look for', text: 'You volunteer the threat model before being asked, you quote the limit mechanisms precisely (memory, pids, CPU time versus wall time), you separate the durable record from the queue and the index, and you tie the contest design to a number from your estimate (about 2,340 cores, not "a lot of servers").' }
      ]
    }
  ],
  takeaways: [
    'Treat every submission as hostile code: layer namespaces, cgroup limits for memory, processes and CPU, a seccomp allowlist with no-new-privileges, no network, and disposable workers. No single layer is enough.',
    'Process sandboxes are the fast default; use gVisor or a microVM when a shared-kernel escape is unacceptable, and say what it costs in start time and overhead.',
    'Judge with CPU time (and a wall-clock backstop), one core per running submission, pinned toolchain images and immutable test versions, so verdicts are stable except within noise of a limit.',
    'Persist the submission before acknowledging it, enqueue only the id, use a queue per language with pull-based workers, and make the verdict write idempotent so redelivery is safe.',
    'Contest bursts are known in advance: pre-warm and reserve capacity, separate tiers, order by submission time, and enforce per-user fairness.',
    'Push verdicts with server-sent events and keep polling as a fallback; the database is the source of truth and the push is a hint.',
    'Standings are a derived sorted-set view of durable contest results; recompute rows from the source so rejudges and redeliveries converge.',
    'Estimate in core-seconds: submissions per second times judge seconds gives concurrent cores, which is the number that sizes the fleet.'
  ],
  interviewQuestions: [
    { q: 'Design an online judge that runs untrusted code from thousands of users.', level: 'SDE-2', hint: 'Start with the threat model, then the layers, then the queue.', answer: ['Clarify scale, languages and contests; estimate in core-seconds', 'Durable submit, queue per language, pull-based worker pool', 'Sandbox: namespaces, cgroups (memory, pids, CPU), seccomp, no network, compile as its own limited step', 'Result service writes verdicts idempotently; push via SSE with polling fallback', 'Contest tier, fairness, standings via sorted set derived from durable results'] },
    { q: 'How would you sandbox the code, concretely? What limits do you set?', level: 'SDE-2', hint: 'Name the kernel features and what each one stops.', answer: ['New PID, mount, network, user namespaces; read-only root; tiny writable tmpfs', 'cgroup v2: memory.max, pids.max, cpu.max; rlimits for file size and open files', 'seccomp allowlist after no_new_privs; non-root, no capabilities', 'CPU time limit for the verdict and a larger wall-time limit as backstop; cap output size', 'Disposable workers with no credentials; microVM if kernel escape is in scope'] },
    { q: 'How do you make verdicts deterministic?', level: 'SDE-2', hint: 'Fix inputs, fix environment, make the measurement robust.', answer: ['Immutable test versions and pinned toolchain images recorded per submission', 'CPU time, one core per run, same machine class, no oversubscription', 'Limits with slack; rerun TLE once on another worker and take the better result', 'Be honest that time is only approximately deterministic; correctness can be exact'] },
    { q: 'Handle the burst at the start and end of a contest.', level: 'SDE-2', hint: 'The start time is known, so use it.', answer: ['Pre-warm and reserve a contest pool; practice traffic gets leftover capacity', 'Queue ordered by submission time with per-user fairness caps', 'Accept always, show queue position, shed custom runs first', 'Watch queue age, not length'] },
    { q: 'Polling versus push for the verdict, and how do you keep it correct?', level: 'SDE-2', hint: 'Compare request load and failure modes.', answer: ['Estimate: polling ~3,000 requests per second vs ~600 events per second at peak', 'SSE for push with automatic reconnect; polling as a fallback with backoff', 'Publish only after commit; the stored record is the truth and the push is a hint'] },
    { q: 'Design the contest standings so it is fast and correct under rejudges.', level: 'SDE-2', hint: 'Derived index over a durable source.', answer: ['contest_results rows are the source; recompute a user\'s solved and penalty from them', 'Composite score in a sorted set: solved * 10^9 - penalty, overwritten with ZADD', 'One shared snapshot per second for the top page; own rank from the index', 'Freeze serves an older snapshot; rejudge increments attempt and recomputes'] }
  ],
  quiz: [
    {
      q: 'A contestant submits a program that calls fork in a loop. The judge limits memory to 256 MB per process using an rlimit on each process. The host slows to a crawl. What was the design mistake?',
      options: ['The time limit was too long', 'The program should have been run as root so it could be killed', 'The queue should have been FIFO', 'Limits were per process rather than per group, so many processes each stay under the limit while together they exhaust the machine; use a cgroup with memory and pids limits for the whole group'],
      answer: 3,
      explain: 'Per-process limits do not bound the sum. A cgroup caps the total memory and the number of tasks for everything the program starts. Running as root is the opposite of the fix, and queue order does not affect isolation.'
    },
    {
      q: 'The same accepted solution gets TLE on one run and AC on the next. Workers are shared with other submissions at 150% CPU oversubscription. Which change most directly fixes the cause?',
      options: ['Increase the wall-clock limit tenfold', 'Switch the queue to LIFO', 'Run one submission per core, measure CPU time, and rerun a borderline TLE on another worker', 'Cache compiled binaries in Redis'],
      answer: 2,
      explain: 'Oversubscription makes timings depend on neighbours. One core per run plus CPU-time measurement removes most of that noise, and a rerun policy handles the rest. A tenfold wall limit just lets infinite loops run longer; caching binaries does not touch the timing noise.'
    },
    {
      q: 'A worker finishes judging, writes nothing yet, and crashes before sending the verdict. What should happen?',
      options: ['The submission is lost and the user must resubmit', 'The queue message becomes visible again after the visibility timeout and another worker judges it; the idempotent verdict write makes a double judge harmless', 'The API server polls every worker and finds the result', 'The standings table is updated with a provisional win'],
      answer: 1,
      explain: 'Acknowledge only after the verdict is stored, so a crash leads to redelivery. The upsert by submission and attempt means two judgements overwrite with equal values. Losing the submission would violate the durability requirement.'
    },
    {
      q: 'Standings are updated by incrementing a user\'s wrong-attempt counter on every Wrong Answer event. The event bus redelivers some events. What is the effect, and the fix?',
      options: ['Penalties are inflated by duplicates; recompute the row from the durable per-problem results, or dedupe by submission id', 'No effect; the counter is idempotent', 'The leaderboard becomes sorted in reverse', 'Only the first redelivery matters, so it is safe'],
      answer: 0,
      explain: 'Increments are not idempotent, so redelivery double counts. Overwriting a row computed from source results (or deduplicating by submission id) converges. The counter is exactly the thing that fails when events repeat.'
    },
    {
      q: 'For a free practice site where the main risk is students trying tricks, which sandbox choice is the best default?',
      options: ['A full virtual machine booted per submission', 'No sandbox, but a short time limit', 'A process sandbox with namespaces, cgroups and a custom seccomp allowlist on disposable workers, with a microVM only if the threat model grows', 'Run the code in the web server process with a try block'],
      answer: 2,
      explain: 'Process sandboxes start in milliseconds and provide the needed limits; a microVM or full VM costs much more per run for a threat that is mostly curiosity. No sandbox at all is never acceptable, and the web process would expose everything.'
    },
    {
      q: 'To reduce load, a team removes the per-user in-flight cap and orders contest jobs strictly FIFO. One user scripts 5,000 submissions in the first minute. What results?',
      options: ['Nothing; FIFO is fair by definition', 'That user fills the queue and delays everyone else; add a per-user cap on in-flight jobs and rate limits, and order by per-user backlog or round-robin', 'The database refuses the writes', 'The workers crash because FIFO is unsafe'],
      answer: 1,
      explain: 'FIFO is fair per submission, not per user, so a flood from one account starves others. Per-user caps and fair scheduling keep the pool shared.'
    }
  ],
  flashcards: [
    { front: 'Layers of a judge sandbox', back: 'Namespaces (PID, mount, network, user), cgroup limits (memory, pids, CPU), seccomp allowlist after no-new-privileges, unprivileged user, no network, disposable workers.' },
    { front: 'cgroup v2 files for limits', back: '`memory.max` for hard memory, `pids.max` for task count, `cpu.max` for CPU bandwidth; `memory.peak` reports the highest usage seen.' },
    { front: 'CPU time vs wall time', back: 'CPU time counts only time on the processor and is the fair verdict measure; wall time also counts waiting and is the backstop against sleeping or blocked programs.' },
    { front: 'Why one core per running submission?', back: 'Oversubscription makes timings depend on neighbours, so the same code can pass or fail by luck.' },
    { front: 'Why compile in its own sandbox?', back: 'Compilers can read files, expand templates endlessly or run long; the step needs its own time, memory, output and no-network limits.' },
    { front: 'Why a queue per language?', back: 'Different toolchains, memory and compile costs, so pools scale and are tuned independently and one language cannot starve another.' },
    { front: 'Safe verdict delivery', back: 'Persist submission first, enqueue the id, ack after storing the verdict, upsert by (submission, attempt), push after commit.' },
    { front: 'Polling vs push load in the estimate', back: 'About 3,000 polls per second against about 600 events per second at the same 600 submissions per second peak.' },
    { front: 'Contest composite score', back: 'solved * 10^9 - penalty_seconds in a sorted set; higher is better, doubles are exact to 2^53.' },
    { front: 'Why recompute standings rows instead of incrementing?', back: 'Recomputing from durable per-problem results is idempotent, so redelivery, out-of-order verdicts and rejudges converge.' },
    { front: 'Determinism levers', back: 'Immutable test versions, pinned toolchain images, CPU time, same machine class, slack in limits, rerun policy for borderline TLE.' },
    { front: 'When use a microVM', back: 'When a kernel escape is unacceptable (customer code at scale); costs boot or restore time and memory per run.' }
  ],
  resources: [
    { title: 'Isolate: sandbox for programming contests (manual)', url: 'https://www.ucw.cz/moe/isolate.1.html', type: 'docs', author: 'Martin Mares and Bernard Blackham', why: 'The reference for CPU time, wall time, memory, process and file-size limits in a contest sandbox.', free: true },
    { title: 'Linux cgroup v2 documentation', url: 'https://docs.kernel.org/admin-guide/cgroup-v2.html', type: 'docs', author: 'Linux kernel', why: 'Exact semantics of memory.max, pids.max, cpu.max, memory.peak and OOM events.', free: true },
    { title: 'Seccomp BPF (SECure COMPuting with filters)', url: 'https://docs.kernel.org/userspace-api/seccomp_filter.html', type: 'docs', author: 'Linux kernel', why: 'How filters are installed, why no_new_privs is required, and the available actions.', free: true },
    { title: 'gVisor documentation', url: 'https://gvisor.dev/docs/', type: 'docs', author: 'gVisor authors', why: 'A user-space application kernel as a stronger isolation layer for containers.', free: true },
    { title: 'Firecracker', url: 'https://github.com/firecracker-microvm/firecracker', type: 'repo', author: 'Firecracker authors', why: 'MicroVMs on KVM with a minimal device model; read the overview for the isolation story.', free: true },
    { title: 'Judge0', url: 'https://github.com/judge0/judge0', type: 'repo', author: 'Judge0', why: 'An open-source code execution system built on Isolate; a real design to compare with.', free: true },
    { title: 'Server-sent events (HTML Standard)', url: 'https://html.spec.whatwg.org/multipage/server-sent-events.html', type: 'docs', author: 'WHATWG', why: 'The EventSource model, automatic reconnection and Last-Event-ID resume.', free: true }
  ],
  viz: ['estimation-calculator'],
  checked: '2026-12-15',
  sources: [
    { title: 'Isolate manual', url: 'https://www.ucw.cz/moe/isolate.1.html', supports: 'Options for CPU time (--time), wall time (--wall-time), cgroup memory (--cg-mem), process count and file size; a new network namespace by default with --share-net to opt out; CPU time excludes time waiting for the processor; per-process limits do not work with multiple processes' },
    { title: 'Linux kernel: Control Group v2', url: 'https://docs.kernel.org/admin-guide/cgroup-v2.html', supports: 'memory.max is the main hard memory limit with OOM handling inside the group; pids.max limits tasks; cpu.max takes a quota and period; memory.peak; oom_kill counter in memory.events' },
    { title: 'Linux kernel: Seccomp BPF', url: 'https://docs.kernel.org/userspace-api/seccomp_filter.html', supports: 'no_new_privs or CAP_SYS_ADMIN required to install a filter; actions include killing the process and returning an errno' },
    { title: 'Docker: Seccomp security profiles', url: 'https://docs.docker.com/engine/security/seccomp/', supports: 'The default profile disables around 44 of 300+ system calls and is intended as a moderate default' },
    { title: 'Docker: Resource constraints', url: 'https://docs.docker.com/engine/containers/resource_constraints/', supports: 'Containers take --memory and --memory-swap limits' },
    { title: 'gVisor documentation', url: 'https://gvisor.dev/docs/', supports: 'Application kernel implementing a Linux-like interface, written in Go and running in user space' },
    { title: 'Firecracker README', url: 'https://github.com/firecracker-microvm/firecracker', supports: 'Uses KVM to run microVMs; minimal device model reduces attack surface and start time' },
    { title: 'Judge0 README', url: 'https://github.com/judge0/judge0', supports: 'Credits Isolate as a foundation of the system' },
    { title: 'HTML Standard: Server-sent events', url: 'https://html.spec.whatwg.org/multipage/server-sent-events.html', supports: 'Clients reconnect when the connection closes; Last-Event-ID header' },
    { title: 'Redis: ZADD', url: 'https://redis.io/docs/latest/commands/zadd/', supports: 'Sorted-set scores are doubles; exact integers up to 2^53' },
    { title: 'Stripe API: Idempotent requests', url: 'https://docs.stripe.com/api/idempotent_requests', supports: 'Idempotency keys let a client retry safely; reusing a key with different parameters is detected' }
  ]
});
