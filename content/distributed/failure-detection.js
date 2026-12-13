SDH.addTopic({
  id: 'failure-detection',
  track: 'distributed',
  kind: 'concept',
  title: 'Failure Detection & Heartbeats',
  subtitle: 'You cannot tell a dead machine from a slow one. Every detector is a bet on how long to wait.',
  level: 2,
  minutes: 30,
  importance: 2,
  tags: ['failure-detection', 'heartbeat', 'phi-accrual', 'timeouts', 'leases', 'health-checks'],
  prereqs: ['distributed-fundamentals'],
  related: ['gossip-protocol', 'leader-election', 'distributed-locks', 'consensus-raft-paxos', 'timeouts-load-shedding', 'load-balancing', 'time-and-clocks'],
  summary: 'In an asynchronous network a crashed node and a slow node look identical: both are silent. Failure detectors turn silence into a suspicion using heartbeats and timeouts, and the central trade-off is detection speed versus false positives. Phi-accrual detectors output a graded suspicion level, and leases turn timing assumptions into safe, bounded authority.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the friend who did not text back',
      blocks: [
        { t: 'p', text: "You text a friend 'are you still coming?' and get no reply for ten minutes. Is the phone dead? Is the friend driving? Did the message get lost? Is the friend ignoring you? From where you stand, **all of these look the same: silence**. You pick a rule ('if nothing in 30 minutes, I will order without them'), and you accept that sometimes you will be wrong: the friend arrives, annoyed, to find you have already eaten." },
        { t: 'p', text: "That is the whole of distributed failure detection. Machine A sends a request to machine B. No answer arrives. The possible causes are: B crashed; B is alive but paused in a long garbage collection; B is overloaded and queueing; the request was lost; the reply was lost; a switch between them is dropping packets; B is fine, and A is the broken one. A sees only the absence of a message." },
        { t: 'callout', kind: 'note', title: 'Why this is fundamental, not a tooling gap', text: "In an **asynchronous** system, where message delay and processing time have no upper bound, it is provably impossible to distinguish a crashed process from a very slow one. This is the heart of the FLP result (Fischer, Lynch, Paterson, 1985), which shows that deterministic consensus cannot be guaranteed with even one crash failure in such a system. Practical systems escape by adding **timing assumptions**: 'if it does not answer in T seconds, treat it as failed, and make that safe even if it was not'." },
        { t: 'h', text: 'Why we must detect failures at all' },
        { t: 'list', ordered: false, items: [
          "**Routing:** a load balancer should stop sending traffic to a dead backend ([[load-balancing]]).",
          "**Replication:** a follower should be re-created, a leader replaced ([[leader-election]]).",
          "**Locks and leases:** a lock held by a crashed process must eventually be released ([[distributed-locks]]).",
          "**Work assignment:** a job leased to a worker that died must be re-queued.",
          "**Rebalancing:** a Kafka consumer group must reassign partitions of a consumer that vanished."
        ] },
        { t: 'p', text: "Every one of these is a decision made **on suspicion**. The detector is never telling the truth; it is telling you what is probable. The engineering question is therefore not 'how do I detect failure exactly' but 'how wrong can I afford to be, in which direction, and how do I make wrong decisions harmless'." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: heartbeats and timeouts',
      blocks: [
        { t: 'p', text: "The simplest detector is a **heartbeat**: a small message, sent periodically, whose arrival means 'I am alive'. The monitor keeps a timestamp of the last heartbeat and declares the sender failed if too much time passes." },
        { t: 'h', text: 'Two ways to ask' },
        { t: 'table', head: ['Style', 'Who sends', 'Strength', 'Weakness'], rows: [
          ['Push heartbeat', 'The monitored node sends "I am alive" every I seconds.', 'One-way message, cheap, monitor needs no state about reachability.', 'A node can heartbeat from a healthy background thread while its real work is stuck. Needs the heartbeat to be tied to real progress.'],
          ['Pull ping / health check', 'The monitor asks "are you alive?" and waits for a reply.', 'Tests the full round trip, can exercise real code paths (deep health check).', 'Doubles the messages. A slow monitor looks like a dead target.']
        ], caption: 'Both reduce to: if no sign of life within a timeout, suspect.' },
        { t: 'p', text: "Two numbers define a basic detector. The **heartbeat interval** I (how often) and the **timeout** T (how long silence is tolerated). A common starting point is T = 3 to 10 times I, so a few lost or delayed heartbeats do not trigger a failure. Load balancers add hysteresis: for example, mark unhealthy after 3 consecutive failed checks, healthy again after 2 consecutive successes." },
        { t: 'h', text: 'The fundamental trade-off' },
        { t: 'p', text: "Shorten T and you detect real crashes faster, but you also condemn nodes that were merely slow. Lengthen T and you rarely misjudge, but a crashed node keeps receiving traffic and holding locks for longer. Chen, Toueg and Aguilera (2002) formalised this as three quality metrics: **detection time** (how long after a crash until suspicion), **mistake recurrence time** (how often it wrongly suspects a live node) and **mistake duration** (how long a wrong suspicion lasts). You can improve one only by giving up another, unless you spend more bandwidth or use a smarter detector." },
        { t: 'table', head: ['Timeout T', 'Real crash detected after', 'A 4 s GC pause or congestion burst is...', 'Typical consequence'], rows: [
          ['2 s', '~2 s', 'declared a failure (false positive)', 'Needless failover, thrashing, rebalancing storms'],
          ['10 s', '~10 s', 'tolerated', 'Ten seconds of errors for users of the failed node'],
          ['60 s', '~60 s', 'tolerated', 'Long outage on every real crash; clients time out first']
        ], caption: 'There is no value that is right for every system; it depends on what a wrong decision costs.' },
        { t: 'h', text: 'Worked timeline: a heartbeat gap' },
        { t: 'p', text: "Node B sends a heartbeat every 1 second to monitor M. M uses a fixed timeout of 3 seconds." },
        { t: 'sequence', caption: 'A fixed-timeout detector. The GC pause at t=3 makes a healthy B look dead.', actors: [{ id: 'b', label: 'Node B' }, { id: 'm', label: 'Monitor M' }], steps: [
          { from: 'b', to: 'm', text: 't=0 heartbeat', note: 'M resets its timer' },
          { from: 'b', to: 'm', text: 't=1 heartbeat' },
          { from: 'b', to: 'm', text: 't=2 heartbeat' },
          { from: 'b', to: 'b', text: 't=2.5 stop-the-world GC begins (5 s)', dashed: true },
          { from: 'm', to: 'm', text: 't=5 no heartbeat for 3 s: B declared failed', dashed: true, note: 'M triggers failover' },
          { from: 'b', to: 'm', text: 't=7.5 heartbeat resumes', note: 'B is alive but is already replaced. Now there may be two active nodes.' }
        ] },
        { t: 'p', text: "The detector made the correct decision for its timeout and the wrong decision for the world. What follows depends on the rest of the design. If B was a stateless web server, nothing bad happens. If B was a database primary holding a lock, you now need **fencing** ([[distributed-locks]]) or a lease so that B cannot keep acting on stale authority when it wakes up." },
        { t: 'h', text: 'Who watches whom?' },
        { t: 'diagram', dir: 'LR', caption: 'Three monitoring topologies. Choose by scale and by what failure of the monitor itself would cost.', nodes: [
          { id: 'cm', label: 'Central monitor', kind: 'service', sub: 'ZooKeeper, etcd, k8s control plane' },
          { id: 'w1', label: 'Workers', kind: 'worker', sub: 'heartbeat to the center' },
          { id: 'ring', label: 'Ring or all-to-all', kind: 'service', sub: 'each node checks neighbours' },
          { id: 'g', label: 'Gossip / SWIM', kind: 'service', sub: 'random probing, shared verdicts' }
        ], edges: [
          { from: 'w1', to: 'cm', label: 'heartbeat' },
          { from: 'ring', to: 'g', label: 'scales better', dashed: true }
        ] },
        { t: 'list', ordered: false, items: [
          "**Centralised** (a coordinator or control plane tracks everyone). Easy to reason about. The monitor must itself be replicated, and an overloaded or partitioned monitor can mass-evict healthy nodes. Kubernetes node leases, HDFS NameNode and ZooKeeper sessions work this way.",
          "**All-to-all or ring.** Direct but linear or quadratic in cost, workable for small groups of a few nodes. (A Raft group needs even less: only the leader sends heartbeats, to the followers.)",
          "**Gossip or SWIM.** Constant cost per node and a shared verdict. See [[gossip-protocol]]. Cassandra adds the phi accrual detector on top."
        ] }
      ]
    },
    {
      id: 'phi-accrual',
      title: 'Adaptive detection: the phi accrual failure detector',
      blocks: [
        { t: 'p', text: "A fixed timeout is a poor fit for networks whose latency varies. On a quiet LAN a 10 s timeout is far too slow, while across a congested WAN a 1 s timeout would constantly trip. The **phi accrual failure detector** (Hayashibara, Defago, Yared and Katayama, 2004) fixes this with two ideas." },
        { t: 'list', ordered: true, items: [
          "**Output a suspicion level, not a boolean.** The detector emits a continuous value phi that rises as silence continues. The application picks its own threshold, and different consumers can pick different thresholds from the same detector (a low one for routing hints, a high one for expensive failover).",
          "**Learn the heartbeat pattern.** Keep a sliding window of recent inter-arrival times and model their distribution. Phi is based on the probability that a heartbeat would arrive later than the time already elapsed."
        ] },
        { t: 'p', text: "Formally, phi(t) = -log10( P_later(t - t_last) ), where t_last is the time of the most recent heartbeat and P_later(d) is the probability, under the learned distribution, that the next heartbeat arrives more than d after the previous one. The logarithm gives phi an intuitive scale: **phi = 1 means about a 10 percent chance the suspicion is wrong, phi = 2 means 1 percent, phi = 3 means 0.1 percent**, and so on." },
        { t: 'h', text: 'Worked example' },
        { t: 'p', text: "Suppose heartbeats arrive with mean 1.0 s and standard deviation 0.1 s (modelled as a normal distribution)." },
        { t: 'table', head: ['Silence since last heartbeat', 'Std devs above mean', 'P(still arrives later)', 'phi'], rows: [
          ['1.1 s', '1', '0.159', '0.8'],
          ['1.2 s', '2', '0.0228', '1.6'],
          ['1.3 s', '3', '0.00135', '2.9'],
          ['1.5 s', '5', '2.9e-7', '6.5'],
          ['1.6 s', '6', '9.9e-10', '9.0']
        ], caption: 'With a convict threshold of 8, this detector fires at about 1.56 s of silence. On a noisier link with standard deviation 0.5 s, the same threshold would fire at roughly 4 s, with no configuration change.' },
        { t: 'p', text: "The detector adapts: the noisier the link, the wider the learned distribution and the longer it waits before phi crosses the threshold. A stable link gets fast detection; a jittery link gets patience. **Cassandra** uses this detector, with `phi_convict_threshold` defaulting to 8, and notes that on lossy or cloud networks (EC2 is the classic example) a higher value such as 10 or 12 is advised to avoid false convictions. Cassandra approximates the inter-arrival distribution as exponential; with a mean of 1 s, phi 8 corresponds to roughly 18 s of silence, because for an exponential distribution phi = 0.434 x elapsed / mean. **Akka** cluster also ships a phi accrual detector." },
        { t: 'callout', kind: 'tip', title: 'What phi does not fix', text: "Phi adapts to jitter, but it cannot see a long pause it has never seen before, nor distinguish a dead node from a partitioned one. It only makes the bet better calibrated. Wrong decisions must still be made harmless by fencing, leases and idempotency." }
      ]
    },
    {
      id: 'leases',
      title: 'Leases: turning timing assumptions into bounded authority',
      blocks: [
        { t: 'p', text: "Heartbeats tell a monitor whether a node *seems* alive. Often what you really need is for a node to know whether *it* is still allowed to act. A **lease** is a time-limited grant of authority: the granter says 'you are the leader (or lock holder, or owner of this shard) for the next 10 seconds, renew me before then'. If the holder does not renew, the lease simply expires and the authority is gone, with no need for anyone to detect a crash." },
        { t: 'steps', title: 'How a lease-based detector works', items: [
          { title: 'Grant', text: 'The lease service (ZooKeeper session, etcd lease, Chubby, a database row with an expiry) gives the holder a lease of duration L, and starts its own countdown.' },
          { title: 'Renew', text: 'The holder renews periodically, typically every L/3 so that one lost or delayed renewal still leaves time for another attempt before expiry.' },
          { title: 'Expire', text: 'If renewals stop, the granter waits L (plus a margin for clock drift) and then treats the lease as ended, and may grant it to someone else.' },
          { title: 'Self-fence', text: 'The holder, on its own, must stop acting before its lease could have expired from the granter point of view (it considers the lease valid only until local_start + L - safety margin).' }
        ] },
        { t: 'p', text: "Leases rely on **bounded clock drift rate**, not on synchronised clocks: each side only measures *durations* with its own clock, and assumes the drift between clocks is small relative to L. That is a much weaker assumption than 'all clocks agree' (see [[time-and-clocks]]). It still fails if a process is paused (long GC, VM migration, being stopped by SIGSTOP) between 'check my lease' and 'act on it'. The classic defence is a **fencing token** that the resource verifies, covered in [[distributed-locks]]." },
        { t: 'table', head: ['System', 'Mechanism', 'Detail'], rows: [
          ['ZooKeeper', 'Client session with timeout; ephemeral znodes vanish when the session expires.', 'Client heartbeats keep the session alive. Used for leader election and locks.'],
          ['etcd', 'Lease with TTL; keys attached to a lease are deleted when it expires.', 'KeepAlive renews the lease. Kubernetes and many control planes build on this.'],
          ['Kubernetes node health', 'Each kubelet renews a Lease object in the kube-node-lease namespace; the controller marks the node NotReady after a grace period of tens of seconds.', 'Lease renewals are small so heartbeating scales to thousands of nodes.'],
          ['Raft', 'Leader sends heartbeats (empty AppendEntries) to followers; a follower that hears nothing for a randomised election timeout (for example 150 to 300 ms) starts an election.', 'Detection in Raft is just a timeout plus randomisation. See [[consensus-raft-paxos]].'],
          ['HDFS', 'DataNodes heartbeat to the NameNode every 3 s by default.', 'By default a DataNode is considered dead after roughly 10.5 minutes of silence (2 x 5 min recheck interval + 10 x 3 s heartbeat), deliberately slow because re-replicating terabytes is expensive.']
        ], caption: 'Detection speed is a deliberate decision: Raft chooses milliseconds because failover is cheap, HDFS chooses minutes because re-replication is expensive.' }
      ]
    },
    {
      id: 'variants',
      title: 'Variants and design choices',
      blocks: [
        { t: 'compare', title: 'Fixed timeout vs phi accrual vs lease', items: [
          { name: 'Fixed timeout', pros: ['Trivial to implement and explain.', 'Predictable worst-case detection time.'], cons: ['One number for every network condition.', 'Binary output cannot express confidence.'], useWhen: 'Load balancer health checks, small controlled networks, simple clients.' },
          { name: 'Phi accrual', pros: ['Adapts to latency distribution.', 'Graded output usable with multiple thresholds.', 'Fewer false positives on jittery networks.'], cons: ['More state and tuning; still a heuristic.', 'Slow to adapt if conditions change abruptly.'], useWhen: 'Peer-to-peer clusters with variable latency (Cassandra, Akka).' },
          { name: 'Lease', pros: ['Gives the holder a safe bound for acting; no explicit crash detection needed.', 'Expiry is automatic.'], cons: ['Relies on bounded clock drift; paused processes can overrun.', 'A failed holder blocks others for up to L.'], useWhen: 'Exclusive ownership: leaders, locks, shard ownership.' }
        ] },
        { t: 'h', text: 'Failure is not binary: gray failures' },
        { t: 'p', text: "Real components often fail **partially**. A disk that returns reads in 3 seconds instead of 3 milliseconds. A node whose heartbeat thread is healthy but whose request threads are deadlocked. A NIC that drops 30 percent of packets. A node that can reach the monitor but not the other replicas. Microsoft researchers (Huang et al., 2017) call these **gray failures**: components that look healthy to the detector while being broken for applications. Two observers can legitimately disagree about the same node." },
        { t: 'list', ordered: false, items: [
          "**Shallow vs deep health checks.** A shallow check ('TCP port open', 'process running') misses stuck workers. A deep check ('can run a real query, can reach its dependencies') catches more, but a deep check that calls a shared dependency can mark the whole fleet unhealthy when that dependency hiccups. Prefer deep checks of the node's own function and separate readiness from liveness, as Kubernetes does.",
          "**Heartbeat from the work path.** If the heartbeat comes from a dedicated thread, it proves only that the thread runs. Tie heartbeats to real progress where possible. Kafka consumers, for instance, use a background heartbeat for session liveness and a separate `max.poll.interval.ms` to catch a consumer that is alive but not processing.",
          "**Multiple observers.** Ask several monitors and require agreement (SWIM indirect probes, Redis Cluster's majority of masters reporting a node as failing) before acting. This separates 'B is down' from 'my link to B is down'.",
          "**Protect the heartbeat path.** Give heartbeats a priority network class or a separate channel so that a saturated data path does not starve them; otherwise overload creates false failures that create more overload."
        ] },
        { t: 'callout', kind: 'warn', title: 'Detection feedback loops', text: "A cluster at 90 percent CPU slows its heartbeats. The monitor evicts a few nodes. The remaining nodes absorb the load, slow further, and are evicted in turn. This **metastable** cascade has taken down real systems. Defences: rate-limit evictions (never evict more than a fraction of the cluster at once), use longer timeouts under load, and prefer load shedding ([[timeouts-load-shedding]]) to removal." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: speed, accuracy, cost',
      blocks: [
        { t: 'p', text: "Every failure detector sits on a triangle: **detection speed**, **accuracy** (few false positives and negatives), and **cost** (bandwidth, CPU, complexity). You cannot maximise all three." },
        { t: 'table', head: ['You want', 'Turn this knob', 'Price you pay'], rows: [
          ['Faster detection', 'Shorter timeout or lower phi threshold; more frequent heartbeats', 'More false positives; more bandwidth and CPU; more failovers'],
          ['Fewer false positives', 'Longer timeout, higher phi threshold, indirect probes, hysteresis', 'Slower detection; longer outages on real failures'],
          ['Lower bandwidth', 'Gossip or SWIM, piggyback heartbeats on data traffic, batch lease renewals', 'More complexity; slower propagation of verdicts']
        ] },
        { t: 'h', text: 'Make wrong decisions cheap' },
        { t: 'p', text: "Because detectors are wrong sometimes, mature systems design the reaction rather than the detector. The standard tools:" },
        { t: 'list', ordered: false, items: [
          "**Idempotent operations** so that a retry sent to the 'dead' node's replacement does not double-apply ([[idempotency-exactly-once]]).",
          "**Fencing tokens** so a revived node cannot corrupt shared state ([[distributed-locks]]).",
          "**Cheap, reversible reactions.** Marking a node 'suspected' and routing around it for 30 seconds is cheap. Re-replicating 4 TB of data is not; make that reaction require a much stronger (or slower) verdict, as HDFS does.",
          "**Quorum decisions.** Leader changes should be decided by a majority via [[leader-election]], not by one monitor's opinion.",
          "**Self-healing detection.** A node wrongly declared dead should be able to rejoin automatically with a higher incarnation or epoch ([[gossip-protocol]])."
        ] },
        { t: 'callout', kind: 'analogy', title: 'Smoke alarm calibration', text: "A smoke detector that is too sensitive goes off every time you toast bread, and people learn to ignore it or remove the battery. One that is too lax warns you when the room is already on fire. Failure detectors have the same dilemma, and the equivalent of removing the battery is operators setting the timeout to 10 minutes after the third false alarm." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Cassandra:** gossip carries heartbeat state; the phi accrual detector (convict threshold default 8) marks peers down locally. A down mark only affects coordinator routing; hinted handoff and repair ([[merkle-anti-entropy]]) restore consistency later.",
          "**Consul, Serf:** SWIM probing with indirect checks and suspicion; Lifeguard adjusts timeouts when the local node itself seems slow.",
          "**ZooKeeper and etcd:** sessions and leases with client heartbeats; ephemeral keys disappear at expiry. Most coordination recipes (leader election, locks) are built on that.",
          "**Kafka:** consumer-group members heartbeat to the group coordinator; missing `session.timeout.ms` triggers a rebalance. Brokers are tracked by the controller (ZooKeeper sessions in older versions, KRaft quorum in newer ones).",
          "**Kubernetes:** kubelet heartbeats via Lease objects plus node status; pod-level liveness, readiness and startup probes; the control plane evicts pods from NotReady nodes only after a delay.",
          "**Load balancers (NGINX, HAProxy, AWS ELB):** active health checks with intervals, thresholds for healthy and unhealthy, plus passive detection from live request errors (outlier ejection in Envoy)."
        ] },
        { t: 'p', text: "Envoy and service meshes add **outlier detection**: rather than only pinging, they watch real traffic and eject a backend after, for example, 5 consecutive 5xx responses, and re-admit it after an ejection time that grows each time the same host is ejected again. This is failure detection by observing the work itself, which catches gray failures that pings miss. It pairs naturally with circuit breakers; see [[circuit-breaker-bulkhead]] and [[service-mesh]]." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Failure detection comes up whenever you say 'and if the primary fails, we promote a replica'. A strong candidate immediately adds how failure is detected, what the false-positive cost is, and how split brain is prevented. It also appears in 'design a job scheduler', 'design a distributed lock service', 'design a cluster manager', and any question with leader election." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "You cannot truly distinguish a crashed node from a slow one in an asynchronous network, so a failure detector is a timeout-based suspicion with a trade-off: short timeouts detect fast but evict healthy nodes, long ones are safe but slow. I would use heartbeats with a timeout of several intervals and indirect checks, or a phi accrual detector that adapts to latency variance as Cassandra does, and I would make mistakes harmless with leases, fencing tokens and idempotent operations. For leadership, I would use a lease or a consensus quorum instead of trusting one monitor." },
        { t: 'h', text: 'Likely follow-ups' },
        { t: 'list', ordered: false, items: [
          "**'How do you pick the timeout?'** Measure the heartbeat inter-arrival distribution (p99.9, not average), set T a few multiples above it, and weigh against the cost of a wrong failover. Use hysteresis; consider adaptive phi.",
          "**'What if the monitor itself fails or is partitioned?'** Replicate it (consensus group), have it require quorum, and rate-limit how many nodes it can evict at once.",
          "**'What if the old primary is not really dead?'** It will wake up thinking it is still primary. Use epochs or fencing tokens so the storage layer rejects its writes.",
          "**'How does this scale to 10,000 nodes?'** Gossip or SWIM with indirect probes and piggybacked updates rather than central or all-to-all heartbeats.",
          "**'Heartbeat vs lease?'** Heartbeat lets others notice you are gone. A lease lets *you* know when to stop acting. For exclusive ownership you want a lease."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What distinguishes a strong answer', text: "Naming the impossibility (slow vs dead), articulating the speed versus false-positive trade-off with the cost of each side, and then immediately describing how the design stays correct when the detector is wrong. Candidates who treat detection as ground truth get probed hard." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Treating a timeout as proof of death.** The node may still be writing. Always plan for the zombie that returns.",
          "**Using average latency to choose a timeout.** Tails drive false positives. Base T on high percentiles of heartbeat inter-arrival times.",
          "**Heartbeat thread healthy, service broken.** Liveness that checks only the process misses deadlocks. Include progress or a deep check.",
          "**Deep health checks that fan out to shared dependencies.** One database blip marks every web server unhealthy, and the load balancer empties the pool, converting a degradation into an outage.",
          "**Same detector for cheap and expensive reactions.** Routing around a node and re-replicating its data deserve different thresholds.",
          "**Instant eviction storms.** Evicting many nodes at once concentrates load on survivors. Limit eviction rate.",
          "**Relying on synchronised wall clocks for leases.** Use monotonic clocks and durations with a drift margin; do not compare timestamps across machines ([[time-and-clocks]]).",
          "**Forgetting the client side.** A client that times out first and retries creates duplicate requests; pair detection with idempotency and backoff ([[retries-backoff-jitter]])."
        ] }
      ]
    }
  ],
  takeaways: [
    "In an asynchronous network a crashed node and a slow node are indistinguishable, so failure detection is always a timeout-based suspicion, never certainty.",
    "Detection speed trades against false positives: pick timeouts from high-percentile heartbeat intervals and the cost of a wrong decision.",
    "Phi accrual outputs a graded suspicion level learned from observed heartbeat timing; phi 1, 2, 3 correspond to roughly 10, 1 and 0.1 percent chance of error. Cassandra defaults to a threshold of 8.",
    "Leases give a holder a time-bounded authority that expires automatically; they need bounded clock drift and must be paired with fencing against paused processes.",
    "Gray failures (slow disk, deadlocked workers, partial network loss) pass shallow heartbeats; use deep checks, multiple observers and passive outlier detection.",
    "Match reaction cost to evidence strength: cheap reversible reactions on weak suspicion, expensive ones (re-replication, failover) only on strong or quorum-backed verdicts.",
    "Make wrong verdicts harmless with idempotency, fencing tokens, epochs and rate-limited evictions."
  ],
  interviewQuestions: [
    { q: 'Why can a failure detector never be perfectly accurate in a distributed system?', level: 'SDE-2', hint: 'What does the monitor actually observe?', answer: [
      'The monitor observes only the absence of messages, which has many causes: crash, pause, overload, message loss, partition.',
      'In an asynchronous model with unbounded delays, a slow node and a dead node are indistinguishable (the root of FLP).',
      'Practical detectors add timing assumptions and so can be wrong: false positives (alive but suspected) and false negatives (dead but unsuspected for a while).',
      'So the design goal is to make wrong verdicts harmless via leases, fencing tokens and idempotency.'
    ] },
    { q: 'How would you choose a heartbeat interval and timeout for a cluster of 500 services?', level: 'SDE-2', hint: 'Look at latency tails and the cost of wrong failover.', answer: [
      'Measure inter-arrival times of heartbeats at the tail (p99.9) under normal and peak load; set interval so overhead is negligible and timeout to several intervals above the tail.',
      'Use hysteresis (N consecutive failures) to filter blips; use indirect probes from a few observers to rule out path failures.',
      'Consider phi accrual to adapt automatically; tune threshold from the false-positive rate you can accept.',
      'Reaction cost matters: a longer timeout is fine if re-replication is expensive; short is fine if failover is cheap (Raft uses hundreds of milliseconds).'
    ] },
    { q: 'A database primary is declared dead by the monitor, a replica is promoted, and then the old primary wakes from a long GC pause. What goes wrong and how do you prevent damage?', level: 'SDE-2', hint: 'Two nodes believe they are leader.', answer: [
      'Split brain: the old primary does not know it was replaced and may accept writes, diverging data.',
      'Prevent with epochs or fencing tokens: every promotion increments a monotonic number, and storage or replicas reject writes carrying an older one.',
      'Combine with leases: the old primary must stop serving once its lease could have expired, checked immediately before each write, though a pause can still sneak between check and write, so the resource-side check is the real defence.',
      'Demote automatically on seeing a higher epoch and discard or reconcile its un-replicated writes.'
    ] },
    { q: 'Compare heartbeat-based and lease-based detection. When would you choose each?', level: 'SDE-2', hint: 'Who needs to know?', answer: [
      'Heartbeats let observers learn that a node seems gone; good for routing, membership and alerting.',
      'Leases let the holder know how long it may keep acting; good for exclusive ownership such as leader, lock or shard.',
      'A lease expiring is the failure detection for the granter: no verdict needed, just wait L.',
      'Both depend on timing assumptions; leases additionally need bounded clock drift rate and fencing against pauses.'
    ] }
  ],
  quiz: [
    { q: 'A monitor uses a fixed 3 s timeout with 1 s heartbeats. A node pauses 5 s for garbage collection, then resumes. What best describes the outcome?', options: ['The monitor was wrong to fail it; heartbeats never lie', 'The monitor made a reasonable decision on available evidence that turned out to be a false positive', 'The node must have crashed and restarted', 'The monitor has a bug in its clock'], answer: 1, explain: 'From the monitor viewpoint silence for more than T is indistinguishable from a crash. This is a false positive caused by a pause, not a bug. The system must tolerate it through fencing, idempotency or leases.' },
    { q: 'Cassandra reports phi = 3 for a peer. Roughly what does that mean?', options: ['There is about a 0.1 percent chance the peer is actually alive given the silence so far', 'The peer has missed 3 heartbeats', 'Detection will take 3 seconds', 'The peer has 3 seconds before eviction'], answer: 0, explain: 'phi = -log10(probability that a heartbeat still arrives later than now). phi 3 means roughly a 1 in 1,000 chance that the silence is just a late heartbeat. It is not a count of heartbeats or a time.' },
    { q: 'Your fleet runs on a cloud network with occasional latency spikes, and you see nodes flapping between down and up. Which change is most sensible?', options: ['Shorten the timeout so failures are caught sooner', 'Remove heartbeats and rely on user complaints', 'Raise the phi threshold or timeout and add hysteresis', 'Run heartbeats over the same congested data path to reflect real conditions'], answer: 2, explain: 'Flapping means false positives from jitter. Raising the threshold and requiring several consecutive failures trades detection speed for accuracy. A shorter timeout makes it worse; sharing the congested path starves heartbeats.' },
    { q: 'Why does HDFS consider a DataNode dead only after about ten minutes of silence by default, while a Raft follower triggers an election after a few hundred milliseconds?', options: ['HDFS engineers did not tune it', 'Raft uses a more accurate detector', 'HDFS clocks are slower', 'Re-replicating a dead DataNode data is expensive, while replacing a Raft leader is cheap'], answer: 3, explain: 'The timeout reflects the cost of a false positive. A wrong verdict in HDFS triggers terabytes of re-replication; in Raft it triggers a quick election. Neither detector is more accurate; their reactions have different costs.' },
    { q: 'A service holds a 10 s lease and checks "lease still valid?" before each write. A 12 s VM pause happens right after the check and before the write. What does this show?', options: ['Leases are useless', 'The check-then-act gap means the resource itself must validate a fencing token', 'The lease duration should be 100 s', 'Clocks must be synchronised with NTP'], answer: 1, explain: 'A pause between check and use defeats any client-side lease check. The write arrives after the lease expired and perhaps after someone else took over. Only the resource can reject it, by comparing a monotonically increasing fencing token.' },
    { q: 'A load balancer health check calls /health, which queries the shared primary database. The database has a brief 5 s hiccup. What is the likely effect?', options: ['All web servers fail their check and are removed, turning a hiccup into a full outage', 'Only the database is affected', 'Nothing, health checks are cached', 'The load balancer promotes a replica'], answer: 0, explain: 'A deep check that depends on a shared component makes all instances fail simultaneously, so the pool empties. Health endpoints should check the node own ability and treat shared dependencies carefully, using readiness and circuit breaking.' }
  ],
  flashcards: [
    { front: 'Why can slow and dead not be distinguished?', back: 'A monitor only sees missing messages. In an asynchronous network with unbounded delays, crash, pause, overload and message loss all look the same. Detectors therefore add timing assumptions.' },
    { front: 'Detector quality metrics (Chen, Toueg, Aguilera)', back: 'Detection time, mistake recurrence time, mistake duration. Improving one usually costs another.' },
    { front: 'Phi accrual failure detector', back: 'Outputs a continuous suspicion phi = -log10(P(heartbeat still arrives later)). Learns inter-arrival distribution from a sliding window. Application picks the threshold; Cassandra default is 8.' },
    { front: 'phi 1, 2, 3', back: 'Roughly 10 percent, 1 percent, 0.1 percent probability that the suspicion is mistaken.' },
    { front: 'Lease', back: 'A time-limited grant of authority that must be renewed; it expires automatically. Needs bounded clock drift and fencing tokens to be safe against paused holders.' },
    { front: 'Gray failure', back: 'Partial failure that passes shallow health checks but hurts real work: slow disk, deadlocked workers, partial packet loss, one-way connectivity.' },
    { front: 'Liveness vs readiness probe', back: 'Liveness asks "should this process be restarted?"; readiness asks "should it receive traffic right now?". Do not make readiness depend on every downstream.' },
    { front: 'Why make reactions proportional to evidence?', back: 'Cheap reversible actions (route around) can use weak suspicion. Expensive ones (failover, re-replication) need stronger or quorum-backed verdicts, as in HDFS or Raft elections.' },
    { front: 'Outlier detection (Envoy)', back: 'Passive failure detection from real traffic: eject a backend after consecutive 5xx or timeouts, then readmit with growing ejection time.' }
  ],
  resources: [
    { title: 'The phi accrual failure detector', url: 'https://oneofus.la/have-emacs-will-hack/files/HDY04.pdf', type: 'paper', author: 'Hayashibara, Defago, Yared, Katayama', why: 'The original paper: defines phi and shows why adaptive suspicion beats a fixed timeout.', free: true },
    { title: 'SWIM: Scalable Weakly-consistent Infection-style Membership', url: 'https://www.cs.cornell.edu/projects/Quicksilver/public_pdfs/SWIM.pdf', type: 'paper', author: 'Das, Gupta, Motivala', why: 'Indirect probes and suspicion: the standard way to scale failure detection.', free: true },
    { title: 'Cassandra: Dynamo architecture, gossip and failure detection', url: 'https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html', type: 'docs', author: 'Apache Cassandra', why: 'See how a production database wires gossip and a phi accrual detector together.', free: true },
    { title: 'Designing Data-Intensive Applications', url: 'https://dataintensive.net', type: 'book', author: 'Martin Kleppmann', why: 'Chapter 8, The Trouble with Distributed Systems: timeouts, unreliable clocks, process pauses.', free: false },
    { title: 'Timeouts, retries and backoff with jitter', url: 'https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/', type: 'article', author: 'Marc Brooker, AWS Builders Library', why: 'Practical guidance on choosing timeouts and making retries safe.', free: true }
  ]
});
