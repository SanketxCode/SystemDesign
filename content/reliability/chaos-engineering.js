SDH.addTopic({
  id: 'chaos-engineering',
  track: 'reliability',
  kind: 'concept',
  title: 'Chaos Engineering & Game Days',
  subtitle: 'Break your system on purpose, in a controlled way, so the surprises happen on your schedule and not at 3 a.m.',
  level: 3,
  minutes: 30,
  importance: 1,
  tags: ['chaos-engineering', 'game-days', 'fault-injection', 'resilience', 'blast-radius', 'steady-state', 'testing'],
  prereqs: ['observability', 'circuit-breaker-bulkhead', 'failure-modes-spof'],
  related: ['retries-backoff-jitter', 'timeouts-load-shedding', 'slo-sla-sli', 'disaster-recovery', 'capacity-planning', 'deployment-strategies', 'failure-detection', 'multi-region-architecture', 'service-mesh'],
  summary: 'Chaos engineering is the discipline of running controlled experiments that inject real failures (killed instances, slow networks, dead dependencies) into a system to verify it still behaves acceptably. You define steady state in measurable terms, form a hypothesis, limit the blast radius, inject the fault, and compare. Game days practise the human response. It only works on top of good observability and basic resilience.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the fire drill and the vaccine',
      blocks: [
        { t: 'p', text: "A building has sprinklers, fire doors, an alarm and an evacuation plan. Do they work? You could wait for a fire to find out, or you can run a fire drill on a Tuesday morning with everyone briefed, a floor warden counting heads and the fire brigade on standby. A drill sometimes reveals that a door is locked or the assembly point is too small. That discovery costs ten minutes, not a life. A vaccine follows the same logic: a small, controlled dose of the threat teaches the system to cope with the real one." },
        { t: 'p', text: "Distributed systems are full of recovery mechanisms nobody has seen work: retries, circuit breakers, failover, autoscaling, replicas, runbooks ([[retries-backoff-jitter]], [[circuit-breaker-bulkhead]], [[disaster-recovery]]). Each is code or configuration written for a situation that, by definition, rarely happens. Untested failure handling is the likeliest code in your system to be broken: the timeout is set to 30 seconds instead of 300 ms, the fallback throws a null pointer, the failover script refers to a host that was decommissioned, the on-call engineer has never seen the dashboard that matters." },
        { t: 'p', text: "**Chaos engineering** is the practice of experimenting on a system in order to build confidence in its ability to withstand turbulent conditions in production. The origin story: Netflix moved from its own data centers to AWS around 2008 to 2011, after a major database corruption outage, and committed to the premise that instances will disappear. In 2011 it built **Chaos Monkey**, a tool that randomly terminates production instances during business hours, so that engineers were forced to build services that survive instance loss as a normal event rather than an emergency." },
        { t: 'callout', kind: 'note', title: 'Chaos is not randomness', text: "Despite the name, the practice is disciplined science, not vandalism. Each experiment has a hypothesis, a limited scope, a measurable outcome, an abort condition and a clear owner. If nobody can say what should happen, or how you will notice, you are not doing chaos engineering; you are causing an outage." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How an experiment works',
      blocks: [
        { t: 'p', text: "The widely used formulation is the Principles of Chaos Engineering manifesto. Its core loop is the scientific method applied to production:" },
        { t: 'steps', title: 'The experiment loop', items: [
          { title: '1. Define steady state', text: 'Pick a few **business-level, measurable outputs** that show the system is healthy, such as orders per minute, successful playbacks per second, p99 checkout latency, error ratio. Prefer customer-facing metrics over CPU. These come from your SLIs ([[slo-sla-sli]], [[observability]]). If you cannot measure steady state, stop: you cannot tell whether the experiment hurt.' },
          { title: '2. Form a hypothesis', text: 'State what you expect to remain true: "If one of the three recommendation-service instances is killed, checkout success rate stays above 99.9% and p99 stays under 400 ms." A hypothesis can be wrong; that is the point.' },
          { title: '3. Choose a real-world fault and limit the blast radius', text: 'Inject something that really happens (instance death, latency, dependency failure, zone loss). Start with the smallest scope: one instance, 1% of traffic, one test tenant, one non-peak hour. Define the **abort condition** in advance.' },
          { title: '4. Run, observe and compare', text: 'Inject the fault while watching the steady-state metrics of an experiment group against a control group (the same traffic without the fault). Be ready to stop.' },
          { title: '5. Learn, fix, widen, automate', text: 'If the hypothesis held, gain confidence and enlarge the scope next time. If not, you found a weakness cheaply: fix it, rerun, and add the experiment to continuous verification so the weakness cannot return unnoticed.' }
        ] },
        { t: 'h', text: 'Worked example: a dependency becomes slow' },
        { t: 'p', text: "System: product page calls **catalog** (essential) and **recommendations** (nice to have), both over HTTP. Steady state: 1,200 page views per second, 99.95% success, p99 250 ms. **Hypothesis:** if recommendations become slow (+2 seconds latency), the page still loads with p99 under 400 ms and 99.9% success, because the client has a 200 ms timeout and a circuit breaker returns an empty carousel. **Blast radius:** 5% of traffic through a canary route, for 10 minutes, off-peak. **Abort:** success below 99.5% or p99 above 800 ms for 60 seconds." },
        { t: 'sequence', caption: 'A chaos experiment with an abort. The control group proves that a metric change is caused by the fault and not by background noise.', actors: [{ id: 'e', label: 'Experiment runner' }, { id: 't', label: 'Traffic: 5% experiment' }, { id: 'r', label: 'Recommendations svc' }, { id: 'm', label: 'Metrics / dashboards' }], steps: [
          { from: 'e', to: 'm', text: 'Record baseline: experiment vs control group', note: 'success 99.95%, p99 250 ms' },
          { from: 'e', to: 'r', text: 'Inject +2000 ms latency for the experiment group' },
          { from: 't', to: 'r', text: 'Page requests call recommendations' },
          { from: 'r', to: 't', text: 'Responses delayed (timeout at 200 ms)', dashed: true },
          { from: 'm', to: 'e', text: 'Experiment p99 rises to 1,900 ms; control unchanged', dashed: true, note: 'hypothesis violated: retries without a deadline' },
          { from: 'e', to: 'r', text: 'ABORT: remove fault (abort rule: p99 above 800 ms for 60 s)' },
          { from: 'e', to: 'm', text: 'Verify recovery to baseline; record the finding', dashed: true }
        ] },
        { t: 'p', text: "What the experiment found: the client had a timeout, but the HTTP library retried twice on timeout, and a missing per-request deadline let three slow attempts add up to 600 ms plus queued threads. The fix: a single attempt with a 150 ms budget for this optional dependency, a circuit breaker that opens after 50% failures in 10 seconds, and a cached default carousel. The rerun passes. That result, a concrete bug found with 5% of traffic for 10 minutes, is the entire value proposition." },
        { t: 'diagram', dir: 'LR', caption: 'A typical chaos platform: experiments are declared, scoped by target selectors, observed against steady-state metrics, and guarded by an automatic abort.', nodes: [
          { id: 'def', label: 'Experiment definition', kind: 'service', sub: 'hypothesis, scope, duration' },
          { id: 'orch', label: 'Chaos orchestrator', kind: 'worker', sub: 'schedules, guards, aborts' },
          { id: 'agent', label: 'Fault injectors', kind: 'worker', sub: 'agents, sidecars, cloud APIs' },
          { id: 'sys', label: 'System under test', kind: 'service', sub: 'subset of production' },
          { id: 'mon', label: 'Monitoring', kind: 'service', sub: 'steady-state metrics, alerts' },
          { id: 'rep', label: 'Findings and tickets', kind: 'storage' }
        ], edges: [
          { from: 'def', to: 'orch' }, { from: 'orch', to: 'agent', label: 'inject' }, { from: 'agent', to: 'sys', label: 'kill, delay, drop' }, { from: 'sys', to: 'mon', label: 'metrics, traces' }, { from: 'mon', to: 'orch', label: 'abort signal', dashed: true }, { from: 'orch', to: 'rep' }
        ] }
      ]
    },
    {
      id: 'injection-types',
      title: 'What failures to inject',
      blocks: [
        { t: 'p', text: "Inject faults that **actually happen**. Peter Deutsch's famous fallacies of distributed computing (the network is reliable, latency is zero...) are a good source of experiments: each is an assumption somebody's code makes. Group the faults by layer:" },
        { t: 'table', head: ['Category', 'Faults', 'What it validates'], rows: [
          ['Compute', 'Terminate an instance or pod; kill a process; node drain; CPU or memory pressure; disk full; clock skew', 'Redundancy, restart and rescheduling, autoscaling, graceful shutdown, behaviour when resources run out'],
          ['Network', 'Added latency or jitter, packet loss, bandwidth limit, DNS failure, blackhole one dependency, partition between zones', 'Timeouts, retries, circuit breakers, failure detection ([[failure-detection]]), behaviour under partitions ([[cap-theorem]])'],
          ['Dependency', 'Return errors or slow responses from a downstream service, database failover, cache flush, queue broker loss, third-party API outage', 'Fallbacks, graceful degradation, bulkheads, cold-cache stampede ([[cache-pitfalls]])'],
          ['State and data', 'Fail over the primary database, add replication lag, corrupt or delay messages, lose a shard', 'Consistency under failure ([[replication-lag-patterns]]), idempotency, recovery procedures'],
          ['Infrastructure and region', 'Kill a whole availability zone or region (traffic evacuation), expire a certificate, revoke a credential', 'Capacity in surviving zones, DNS and routing failover ([[multi-region-architecture]], [[disaster-recovery]])'],
          ['Load', 'Traffic spike, retry storm, slow clients', 'Load shedding and backpressure ([[timeouts-load-shedding]], [[capacity-planning]])'],
          ['People and process', 'Fail the primary on-call, remove access to the usual dashboard, practice restoring from backup', 'Runbooks, escalation, communication (game days)']
        ] },
        { t: 'h', text: 'Techniques and tools' },
        { t: 'list', ordered: false, items: [
          "**Netflix Simian Army and successors.** Chaos Monkey (random instance termination), Latency Monkey (inject delays), Chaos Gorilla (an availability zone), **Chaos Kong** (an entire AWS region evacuation). Netflix later built **ChAP**, the Chaos Automation Platform, which runs experiments on a small slice of real traffic with a control group, and has described a failure-injection testing approach that tags requests to fail a specific dependency.",
          "**Gremlin** is a commercial platform with fault attacks (CPU, network, shutdown, blackhole) and safety controls such as halting an attack on alert. **AWS Fault Injection Service (FIS)** runs managed experiments against AWS resources (stop EC2 instances, throttle API calls, disrupt network connectivity, fail over RDS) with stop conditions tied to CloudWatch alarms and IAM-scoped permissions. Azure has Chaos Studio.",
          "**Kubernetes-native open source:** Chaos Mesh and LitmusChaos (both CNCF projects) inject pod kills, network faults, I/O faults and stress as declarative resources; **chaoskube** kills random pods.",
          "**Network-level proxies:** **Toxiproxy** (from Shopify) sits between a service and a dependency and adds latency, bandwidth limits and connection resets, well suited to integration tests in CI. Service meshes ([[service-mesh]]) such as Istio can inject delays and HTTP aborts for a percentage of requests.",
          "**Jepsen** (Kyle Kingsbury) is a testing approach and framework that injects network partitions and clock faults into distributed databases and checks the recorded history against consistency models ([[consistency-models]]); its published analyses have found real bugs in well-known databases. It is the model for chaos applied to data correctness, not just availability.",
          "**Linux tools** for DIY experiments: `tc netem` for delay and loss, `iptables` rules for partitions, `stress-ng` for load, `kill -STOP` to simulate a hung process (more revealing than a clean kill)."
        ] },
        { t: 'callout', kind: 'tip', title: 'Hung is worse than dead', text: "A crashed process fails fast and gets detected. A process that accepts connections but never answers, or a network that drops 20% of packets, ties up threads and exhausts pools, and exposes missing timeouts. Slowness is the failure mode that most often takes down production, so inject latency before you inject death." }
      ]
    },
    {
      id: 'game-days',
      title: 'Game days: rehearsing the humans',
      blocks: [
        { t: 'p', text: "Automated experiments test software. A **game day** is a scheduled exercise that tests the *whole socio-technical system*: the architecture, the monitoring, the runbooks, the communication and the people. It is a fire drill for an incident. Amazon, Google (DiRT, Disaster Recovery Testing), Netflix and many others have described running such exercises." },
        { t: 'steps', title: 'Running a game day', items: [
          { title: 'Plan', text: 'Pick a scenario that matters ("the primary database in us-east loses its primary", "the payment provider returns 500s for 20 minutes", "the zone hosting our queue is gone"). Write the hypothesis, scope, roles, abort criteria and success criteria. Announce it to affected teams, support and leadership; schedule it in business hours with the right people present.' },
          { title: 'Prepare', text: 'Verify dashboards and alerts exist, runbooks are current, a rollback path is ready and there is a safety officer with the authority to stop the exercise. Decide whether responders know the scenario (announced drill) or not (unannounced, which tests detection too, and is for mature teams).' },
          { title: 'Execute', text: 'Inject the failure. Responders work as in a real incident using the usual tools and channels, with an incident commander, a scribe recording timestamps (detected at T+4 min, mitigated at T+17), and observers noting confusion and missing information. Resist coaching.' },
          { title: 'Stop and restore', text: 'End on success, on the time box, or on an abort condition. Verify full recovery and clean up the injected faults.' },
          { title: 'Review', text: 'Blameless debrief within a day or two: what did we expect, what happened, how long to detect and mitigate, what surprised us. Output is a ranked list of action items with owners and dates: alerts to add, runbook steps to correct, timeouts to tune, access to fix. Track them to completion; a game day that produces a document nobody reads wastes everyone\'s day.' }
        ] },
        { t: 'table', head: ['Metric from a game day', 'Why it matters'], rows: [
          ['Time to detect (alert fired vs fault injected)', 'Shows whether monitoring actually catches the failure, or customers tell you first'],
          ['Time to mitigate / recover', 'Compare with your RTO and error budget ([[disaster-recovery]], [[slo-sla-sli]])'],
          ['Customer impact observed', 'Compare with the hypothesis: was degradation graceful?'],
          ['Number of runbook steps wrong or missing', 'Documentation rots; this is the cheapest place to find it'],
          ['Who knew what to do', 'Bus factor: could someone other than the usual expert fix it?']
        ] }
      ]
    },
    {
      id: 'readiness',
      title: 'When is a team ready? Safety and maturity',
      blocks: [
        { t: 'p', text: "Chaos engineering is not step one of reliability; it is a later step that **verifies** the earlier ones. Injecting faults into a system with no monitoring, no redundancy and no rollback just produces outages. A reasonable readiness checklist:" },
        { t: 'list', ordered: false, items: [
          "**You can see.** Dashboards for the steady-state metrics, alerts that work, traces to follow a request across services ([[observability]]). If you would not know within a minute that something broke, do not inject.",
          "**You have redundancy to test.** At least two of everything on the critical path; no obvious single point of failure ([[failure-modes-spof]]). Otherwise the result is predictable: it breaks.",
          "**You have the basic defenses.** Timeouts on every remote call, bounded retries with backoff and jitter, circuit breakers and bulkheads, health checks and graceful shutdown. Experiments should find the *second-order* problems, not the missing basics.",
          "**You can stop quickly.** A one-click abort, an on-call engineer present, a rollback path, and clear stop conditions that trigger automatically.",
          "**You have an agreed process.** A service owner who consented, communication to stakeholders, and an incident policy that treats experiment-induced failures blamelessly.",
          "**You have an error budget to spend** ([[slo-sla-sli]]): experiments consume some of it, so a team already out of budget should fix reliability first."
        ] },
        { t: 'h', text: 'A maturity ladder' },
        { t: 'table', head: ['Stage', 'Where', 'What you do'], rows: [
          ['1. Tabletop', 'A meeting room', 'Walk through "what if X fails" scenarios on the architecture diagram; find unanswered questions for free.'],
          ['2. Local and CI', 'Developer machines, test environments', 'Fault injection in integration tests (Toxiproxy), unit tests of fallbacks, kill containers in docker-compose.'],
          ['3. Staging experiments', 'A production-like environment', 'Manual game days, Chaos Mesh or Litmus, test failover scripts. Beware: staging often differs (load, data, config) so passing here proves little.'],
          ['4. Production, small blast radius', 'Real traffic, tiny slice', 'Kill one instance in business hours, delay one dependency for 1% of requests, with auto-abort.'],
          ['5. Continuous and broad', 'Automated, scheduled', 'Chaos Monkey-style random failures all the time, zone and region evacuation drills, experiments in the deployment pipeline, regular unannounced drills.']
        ] },
        { t: 'callout', kind: 'warn', title: 'Safety rules that never bend', text: "Never run an experiment when you cannot observe it, when an incident is already in progress, during a freeze or peak event, or without an abort. Keep experiments out of anything where a mistake is irreversible (data deletion, money movement, safety-critical actions) unless the fault is simulated in a way that cannot cause real harm. Always know exactly which resources the tool can touch: scope with tags or namespaces and restrictive IAM." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and criticism',
      blocks: [
        { t: 'compare', title: 'Chaos in production vs only in staging', items: [
          { name: 'Production experiments', pros: ['Only place with real traffic, real data volume, real configuration and real dependencies.', 'Finds issues staging never will (config drift, cache sizes, capacity limits).', 'Builds an organisation that treats failure as routine.'], cons: ['Real customers can be hurt; needs strong guardrails and a small blast radius.', 'Needs cultural and leadership support.', 'Not suitable for every kind of system or fault.'], useWhen: 'Mature teams with observability, redundancy and abort controls, starting from the smallest slice.' },
          { name: 'Staging, CI and tabletop only', pros: ['No customer risk; easy to start and automate.', 'Good for validating fallbacks and recovery scripts.', 'Reveals simple design flaws cheaply.'], cons: ['Environment differences reduce fidelity: load, data, topology.', 'Creates false confidence that production will behave the same.', 'Never tests the real human response under pressure.'], useWhen: 'Early maturity, regulated environments, and as a gate before production experiments.' }
        ] },
        { t: 'list', ordered: false, items: [
          "**Cost.** Engineering time to build experiments, tooling and the monitoring they depend on; some customer risk; opportunity cost against feature work. Justify it by the cost of one major outage and by the regularity of incidents that the findings would have prevented.",
          "**Finding vs fixing.** Chaos engineering finds weaknesses; it does not repair them. Without prioritised follow-up it becomes theatre.",
          "**False confidence.** Passing an experiment proves resilience to *that* fault, at *that* scale, in *that* configuration. Unknown unknowns remain; keep varying experiments and combine with load tests ([[capacity-planning]]) and good design.",
          "**Not a substitute for design.** Chaos tells you the system broke; redundancy, timeouts, idempotency and graceful degradation make it not break.",
          "**Organisational effects.** Randomly killing instances changes behaviour for the better: services become stateless, restartable and well-instrumented because engineers know it will happen. That cultural effect is as valuable as any bug found."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world practice',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Netflix** created Chaos Monkey (2011), open-sourced it in 2012, grew it into the Simian Army, then ChAP for traffic-sliced experiments with control groups, and regularly drills region evacuations. Its engineers helped write the Principles of Chaos Engineering and the O'Reilly book *Chaos Engineering*.",
          "**Amazon** is known for GameDay exercises led by Jesse Robbins, who earlier trained as a firefighter and brought the drill mindset to infrastructure, and AWS now offers Fault Injection Service so customers can run similar experiments.",
          "**Google** runs DiRT (Disaster Recovery Testing) exercises across the company, simulating loss of data centers and key dependencies, and SRE teams run controlled 'Wheel of Misfortune' role-play incident rehearsals.",
          "**Many other organisations** (for example LinkedIn, Slack, Uber and Shopify through tools like Toxiproxy) have described fault-injection practices. Commercial platforms (Gremlin, Steadybit, Harness Chaos Engineering) and CNCF projects (Chaos Mesh, LitmusChaos) lower the barrier.",
          "**Databases and infrastructure vendors** use Jepsen-style testing and internal fault injection to validate replication and consensus code ([[consensus-raft-paxos]]); randomized and simulation testing of distributed systems is a related, deterministic cousin."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Chaos engineering is a low-frequency but high-signal topic: it shows you think about *verifying* reliability, not just designing for it. It fits at the end of a design discussion ('how would you know this survives a zone failure?') or in a reliability-focused round. Pair it with [[observability]], [[slo-sla-sli]], [[circuit-breaker-bulkhead]] and [[multi-region-architecture]]." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "\"Chaos engineering is running controlled experiments in production to prove the system survives real failures. You define steady state with a business metric, say successful checkouts per minute, hypothesise that it holds when a fault is injected, such as killing an instance, adding latency to a dependency or losing a zone, and run it on a small slice of traffic with a control group and an automatic abort. If the hypothesis fails you have found a weakness cheaply; you fix it and automate the experiment. Game days do the same for people and runbooks. It requires good observability and redundancy first, so I would start with tabletop and staging experiments and work toward production.\"" },
        { t: 'h', text: 'Follow-ups to be ready for' },
        { t: 'list', ordered: false, items: [
          "**Is it safe to run in production?** With small blast radius, steady-state monitoring, automatic abort, business-hours scheduling and owner consent; start in staging.",
          "**What would you test first?** Latency on a non-critical dependency and single-instance loss; they expose missing timeouts and fallbacks and are low risk.",
          "**How is this different from testing?** Tests check known behaviour in controlled conditions; chaos experiments explore emergent behaviour of the real system under real conditions.",
          "**How do you choose the blast radius?** Smallest slice that yields a measurable signal: one pod, 1% of requests, one test tenant; expand as confidence grows.",
          "**What would you measure?** Customer-facing SLIs, plus time to detect and time to recover; compare experiment and control groups."
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**No hypothesis, no abort.** Randomly breaking things to see what happens is an outage with extra steps. Write the expected outcome and the stop condition first.",
          "**Starting in production with no observability.** If you cannot measure steady state you cannot tell whether the experiment worked, hurt customers, or recovered.",
          "**Too big, too early.** Region evacuation as the first experiment. Climb from a single instance in staging.",
          "**Testing only clean crashes.** Real failures are partial: slow, flaky, half-open connections, partial packet loss, replication lag. Inject degradation, not just death.",
          "**Surprising other teams.** An unannounced experiment that pages an unrelated on-call, or hits a shared dependency, destroys trust. Communicate, and scope to what you own.",
          "**Running experiments during incidents, freezes or peak events,** or when the system is already out of error budget.",
          "**Ignoring the findings.** No owners, no deadlines, no re-test. The same experiment must pass after the fix and then run continuously.",
          "**Staging-only confidence.** Staging rarely has production's load, data and configuration, so a pass there is a weak signal.",
          "**Excessive tool permissions.** A chaos tool with admin rights is itself a hazard. Scope its IAM, require approvals, audit its use ([[security-fundamentals]])."
        ] }
      ]
    }
  ],
  takeaways: [
    'Chaos engineering is the scientific method for resilience: define measurable steady state, hypothesise it holds under a real fault, inject with a small blast radius, compare against a control, learn and fix.',
    'It verifies recovery mechanisms (retries, failover, breakers, runbooks) that are otherwise untested and therefore likely broken.',
    'Always define abort conditions in advance, start with the smallest scope (one instance, 1% of traffic) and widen only as confidence grows.',
    'Inject realistic failures, especially slowness, partial failure and dependency errors; hung and slow is usually worse than dead.',
    'Game days rehearse people and process: detection time, recovery time, runbook accuracy and communication, followed by a blameless review with tracked actions.',
    'Prerequisites: observability, redundancy, basic resilience patterns and a fast way to stop. Chaos finds second-order problems; it is not a substitute for design.',
    'Tools include Chaos Monkey and ChAP (Netflix), Gremlin, AWS FIS, Chaos Mesh, LitmusChaos, Toxiproxy and Jepsen for data systems.',
    'The value is also cultural: services built knowing instances will vanish become stateless, restartable and observable.'
  ],
  interviewQuestions: [
    { q: 'Design a chaos experiment to verify that your checkout service survives the loss of an availability zone.', level: 'SDE-3', hint: 'Hypothesis, steady state, blast radius, abort.', answer: ['Steady state: checkout success rate, p99 latency and orders per minute from SLIs; baseline established.', 'Hypothesis: with a zone down, success stays above 99.9% and p99 below 500 ms after at most 2 minutes, because the other two zones hold 100% of peak (N+1 by zone) and the database fails over.', 'Method: first in staging, then in production off-peak: use AWS FIS or traffic shifting to remove the zone from load balancing, then block its network; scope and stop conditions tied to alarms.', 'Observe: capacity and autoscaling in the surviving zones, connection pool behaviour, database failover time, client retries, replication state.', 'Follow-up: fix gaps (e.g. insufficient capacity or slow DNS), rerun, add to a recurring schedule and a runbook.'] },
    { q: 'Your team wants to start chaos engineering. How do you decide where to begin and what is the first experiment?', level: 'SDE-3', hint: 'Readiness and low-risk, high-learning experiments.', answer: ['Check prerequisites: observability of SLIs, redundancy, timeouts/retries/breakers, abort ability, on-call presence.', 'Run a tabletop on the critical user journey and list assumptions.', 'First experiments: kill one instance of a stateless service, then inject latency into a non-critical dependency in staging, then production with 1% traffic.', 'Define success and abort criteria with the service owner; communicate widely.', 'Track findings to closure and automate repeated experiments.'] },
    { q: 'An experiment injecting 2 seconds of latency into a downstream service causes the upstream service to run out of threads. What does that tell you and how do you fix it?', level: 'SDE-2', hint: 'Little\'s law and bulkheads.', answer: ['Missing or too-long timeouts: in-flight requests grow as latency grows (Little\'s law), exhausting the thread pool.', 'Fix: set a deadline per call that fits the latency budget, bounded retries with backoff and jitter, circuit breaker, and a bulkhead (separate pool) per dependency.', 'Add a fallback for optional dependencies (cached or default value) and load shedding on the upstream.', 'Rerun the experiment to prove the fix and keep it as a regression check.'] },
    { q: 'What is a game day and what makes a good one?', level: 'SDE-2', hint: 'People and process, not only software.', answer: ['A scheduled, scoped failure exercise that tests detection, response, runbooks and communication, with defined roles.', 'Good ones have a clear scenario and hypothesis, safety officer and abort criteria, scribe capturing timestamps, and notice to stakeholders.', 'Measure time to detect and recover, customer impact, and runbook gaps.', 'Blameless debrief with owned, dated action items, and a rerun after fixes.'] }
  ],
  quiz: [
    { q: 'A team injects a fault into production to "see what happens" with no defined metrics and no abort plan. Customers see errors for 25 minutes. Which principle did they violate most directly?', options: ['They injected a realistic failure', 'They ran the experiment in business hours', 'They informed the on-call engineer', 'They did not define a measurable steady state, hypothesis, blast radius or abort condition'], answer: 3, explain: 'An experiment needs a hypothesis about a measurable steady state, a limited blast radius and a stop condition. Without them it is just an outage. Injecting realistic faults and having on-call present are good practices, not violations.' },
    { q: 'You want to test how checkout behaves if the recommendations service degrades. Which injection teaches the most?', options: ['Terminate all recommendation instances instantly', 'Add 2 seconds of latency to a slice of recommendation calls', 'Delete the recommendation database', 'Reboot the load balancer'], answer: 1, explain: 'Slow dependencies are more dangerous than dead ones: a dead service fails fast, whereas latency ties up threads and connections and exposes missing timeouts and bulkheads. Latency injection on a small slice is realistic and bounded. Deleting data is irreversible and not a controlled experiment.' },
    { q: 'Why does a chaos experiment compare an experiment group against a control group?', options: ['To show that observed metric changes are caused by the fault, not by background variation such as traffic shifts or a concurrent deploy', 'It doubles the sample size', 'Control groups make the injection safer', 'It is required by AWS FIS'], answer: 0, explain: 'Production metrics move for many reasons. A control group exposed to the same conditions but without the fault isolates the effect of the injected failure, which is the basis of a valid conclusion.' },
    { q: 'A service has no health checks, one instance, and no dashboards. A manager suggests starting with Chaos Monkey in production. What is the best response?', options: ['Agree, since chaos will force them to improve', 'Build the prerequisites first (observability, redundancy, timeouts, abort capability) and begin with tabletop and staging experiments', 'Use a bigger chaos tool', 'Run it only at night so nobody notices'], answer: 1, explain: 'Chaos engineering verifies resilience that exists. With a single instance the result is certain (an outage) and without dashboards nobody can interpret it. Run it only when you can observe, and stop quickly. Hiding experiments from people is the opposite of good practice.' },
    { q: 'During a game day, the on-call engineer cannot find the runbook because the wiki is hosted in the region that was failed. What is the most useful outcome?', options: ['Cancel future game days', 'Blame the engineer', 'Record it as a finding: keep runbooks and tools reachable out of band, and add a check to the plan', 'Move all documentation into chat'], answer: 2, explain: 'This is precisely what game days are for: finding dependencies of the recovery process on the failed component. The fix is an out-of-band copy of runbooks and access paths, tracked as an action item. Blame discourages honest reporting.' },
    { q: 'Which statement best describes what passing a chaos experiment proves?', options: ['The system is resilient to all failures', 'The system tolerated that specific fault under those specific conditions, increasing but not guaranteeing confidence', 'The system needs no more redundancy', 'The experiment tooling is correct'], answer: 1, explain: 'Experiments are scoped. A pass raises confidence for that fault, scale and configuration. Unknown unknowns remain, which is why teams vary and repeat experiments and combine them with load testing and sound design.' }
  ],
  flashcards: [
    { front: 'Chaos engineering definition', back: 'Experimenting on a system, ideally in production, to build confidence it can withstand turbulent real-world conditions, by injecting controlled failures and testing a steady-state hypothesis.' },
    { front: 'Steady-state hypothesis', back: 'A measurable statement of healthy behaviour (such as success rate and p99) that you expect to hold during a fault. The experiment tries to disprove it.' },
    { front: 'Blast radius', back: 'The scope of impact an experiment may have: one instance, 1% of traffic, one tenant. Start tiny and expand with confidence; define an abort condition.' },
    { front: 'Game day', back: 'A scheduled failure exercise testing detection, response, runbooks and communication of the whole team, followed by a blameless review with action items.' },
    { front: 'Chaos Monkey', back: 'Netflix tool (2011) that randomly terminates production instances during business hours to force services to tolerate instance loss. Part of the Simian Army.' },
    { front: 'Why inject latency, not only crashes?', back: 'Slow dependencies exhaust threads and pools and expose missing timeouts; crashes fail fast. Slow or hung is usually worse than dead.' },
    { front: 'Prerequisites for chaos engineering', back: 'Observability of customer-facing metrics, redundancy, basic resilience (timeouts, retries, breakers), a quick abort, and stakeholder agreement.' },
    { front: 'Tools: AWS FIS, Gremlin, Chaos Mesh, Toxiproxy', back: 'FIS: managed AWS experiments with stop conditions. Gremlin: commercial attacks. Chaos Mesh/Litmus: Kubernetes-native. Toxiproxy: network fault proxy for tests.' },
    { front: 'Jepsen', back: 'A framework and analyses that inject partitions and clock faults into distributed databases and verify the history against consistency models, finding real correctness bugs.' },
    { front: 'Why a control group?', back: 'It separates the effect of the injected fault from background variation like traffic changes or deployments, enabling valid conclusions.' }
  ],
  resources: [
    { title: 'Principles of Chaos Engineering', url: 'https://principlesofchaos.org/', type: 'article', author: 'Netflix and community', why: 'The short, canonical statement of steady state, hypothesis, real-world events, production and minimal blast radius.', free: true },
    { title: 'Netflix Chaos Monkey (repository)', url: 'https://github.com/Netflix/chaosmonkey', type: 'repo', author: 'Netflix', why: 'The original instance-termination tool; the README explains the philosophy and scheduling guardrails.', free: true },
    { title: 'AWS Fault Injection Service: What is AWS FIS?', url: 'https://docs.aws.amazon.com/fis/latest/userguide/what-is.html', type: 'docs', author: 'Amazon Web Services', why: 'Experiment templates, actions, targets and stop conditions as a concrete model of a safe experiment.', free: true },
    { title: 'Chaos Mesh', url: 'https://chaos-mesh.org/', type: 'tool', author: 'CNCF', why: 'Kubernetes-native fault injection (pod, network, I/O, stress) as declarative resources you can try on a local cluster.', free: true },
    { title: 'Gremlin: Chaos Engineering', url: 'https://www.gremlin.com/chaos-engineering/', type: 'article', author: 'Gremlin', why: 'Beginner-friendly overview of experiments, blast radius and game days.', free: true },
    { title: 'Site Reliability Engineering: Addressing Cascading Failures', url: 'https://sre.google/sre-book/addressing-cascading-failures/', type: 'book', author: 'Google SRE', why: 'The failure patterns (overload, retry storms, resource exhaustion) that chaos experiments commonly uncover.', free: true }
  ]
});
