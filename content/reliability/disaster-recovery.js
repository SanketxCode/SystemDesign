SDH.addTopic({
  id: 'disaster-recovery',
  track: 'reliability',
  kind: 'concept',
  title: 'Disaster Recovery, RPO & RTO',
  subtitle: 'Decide how much data you can lose and how long you can be down, then pay exactly that much for it.',
  level: 2,
  minutes: 35,
  importance: 2,
  tags: ['disaster-recovery', 'rpo', 'rto', 'backup', 'failover', 'multi-region', 'resilience'],
  prereqs: ['availability-nines', 'replication'],
  related: ['multi-region-architecture', 'failure-modes-spof', 'chaos-engineering', 'slo-sla-sli', 'deployment-strategies', 'object-storage', 'consistency-models', 'security-fundamentals', 'failure-detection'],
  summary: 'Disaster recovery is the plan and machinery to restore service and data after a catastrophic failure such as a lost region, a corrupted database or an operator mistake. Two numbers drive every decision: RPO (how much recent data you may lose) and RTO (how long you may be down). The cheaper strategies (backup and restore) have large RPO and RTO; the expensive ones (active-active) shrink both toward zero, and an untested plan is not a plan.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the fire drill you hope never to use',
      blocks: [
        { t: 'p', text: "You keep your family photos on a laptop. The laptop will eventually die, be stolen or be dropped in a lake. How much pain is acceptable? If losing the last week of photos is fine, a weekly copy to an external drive is enough. If you cannot bear to lose a single photo you need every picture copied to a second place the moment you take it. And if you also need to be able to *show* photos at a wedding in 10 minutes, the copy must be ready to use, not sitting in a box that needs a day of reassembly. Each extra guarantee costs more money, more effort and more complexity." },
        { t: 'p', text: "**Disaster recovery (DR)** is that decision at company scale. High availability ([[availability-nines]], [[failure-modes-spof]]) handles routine failures: a server dies, a zone goes dark, and redundancy hides it. DR handles the failures that redundancy inside one place does not: a whole region is lost, a bad deploy or a malicious user corrupts or deletes data in every replica at once, ransomware encrypts everything, or someone runs `DROP TABLE` in the wrong terminal. Replication copies your mistakes faithfully and instantly, so **replication is not a backup**." },
        { t: 'callout', kind: 'note', title: 'HA vs DR', text: "High availability keeps the service running through *expected, local* failures, automatically, in seconds. Disaster recovery restores service after *large, rare, or data-destroying* failures, usually with some human decision, in minutes to hours. You need both, and they are priced very differently." },
        { t: 'h', text: 'What goes wrong without a plan' },
        { t: 'list', ordered: false, items: [
          "A region outage turns into days of downtime because nobody knows how to rebuild the stack in another region and the infrastructure is a pile of hand-made console clicks.",
          "Backups exist, but nobody has ever restored one. On the day you need it, it turns out to be empty, corrupt, encrypted by the same ransomware, or too large to restore inside your deadline. In the widely reported GitLab.com incident of January 2017 the team found that several of their backup mechanisms had not been working as believed and restored from a snapshot taken about six hours earlier.",
          "Leadership assumed 'the cloud handles it' and promised customers an hour of recovery; engineering assumed a day. Nobody wrote the number down, so nobody funded it."
        ] }
      ]
    },
    {
      id: 'how-it-works',
      title: 'RPO and RTO: the two numbers',
      blocks: [
        { t: 'p', text: "Two definitions drive everything, and interviewers expect them to be crisp." },
        { t: 'list', ordered: false, items: [
          "**RPO, Recovery Point Objective.** The maximum amount of data, measured in *time*, that you can afford to lose. If your latest recoverable copy is 15 minutes older than the disaster, you lose 15 minutes of writes. RPO = 15 minutes. It is set by how often data is copied.",
          "**RTO, Recovery Time Objective.** The maximum time the service may be down. It runs from the moment of the disaster until users are served again. RTO = 1 hour means you must be back inside an hour. It is set by how much work is needed to bring up a working copy."
        ] },
        { t: 'p', text: "RPO looks backwards from the disaster, RTO looks forwards. They are independent: a nightly backup shipped to a hot standby has a 24 hour RPO but a 5 minute RTO, while synchronous replication with no standby environment has an RPO near zero and an RTO of hours." },
        { t: 'diagram', dir: 'LR', caption: 'The timeline of a disaster. RPO is the gap between the last good copy and the failure; RTO is the gap between the failure and recovery. Both are objectives; the actual values you achieve are RPA and RTA (actual).', nodes: [
          { id: 'b', label: 'Last good backup or replica', kind: 'storage', sub: 'T minus RPO' },
          { id: 'f', label: 'Disaster strikes', kind: 'external', sub: 'T = 0' },
          { id: 'd', label: 'Detect and decide', kind: 'service', sub: 'minutes' },
          { id: 'r', label: 'Restore or fail over', kind: 'worker', sub: 'minutes to hours' },
          { id: 's', label: 'Service restored', kind: 'service', sub: 'T plus RTO' }
        ], edges: [
          { from: 'b', to: 'f', label: 'data written here is lost' },
          { from: 'f', to: 'd' },
          { from: 'd', to: 'r' },
          { from: 'r', to: 's', label: 'RTO window' }
        ] },
        { t: 'h', text: 'Worked example 1: nightly backup' },
        { t: 'p', text: "An e-commerce database is backed up every night at 02:00 to another region. The primary region fails at 15:30 on Tuesday. The newest backup is from 02:00, so **13.5 hours of orders are lost** (RPO achieved = 13.5 h; the objective, by design, is 24 h). The team then has to provision a database, restore 2 TB at roughly 200 MB per second, which is about 3 hours, replay application config, repoint DNS and test. Say **RTO achieved is 6 hours**. This is acceptable for an internal reporting tool and catastrophic for checkout." },
        { t: 'h', text: 'Worked example 2: async replica in a second region' },
        { t: 'p', text: "The database streams its log to a standby in another region, with replication lag normally 2 seconds but spiking to 30 seconds under load. Region failure at 15:30:00. The standby has data through 15:29:58 (typical). **RPO is about 2 seconds, with an upper bound of the worst-case lag**. The RTO consists of: detection 3 minutes (health checks must fail for several intervals to avoid false alarms), human decision to fail over 5 minutes, promote the replica 1 minute, point traffic with DNS or global load balancer 2 to 5 minutes (DNS caching adds delay) and application warm-up 5 minutes. Total about 15 to 20 minutes. To bring RTO down you automate detection and decision, which creates the risk of a false-positive failover (see split-brain below)." },
        { t: 'h', text: 'Worked example 3: synchronous replication' },
        { t: 'p', text: "Every write is acknowledged only after both regions have it. **RPO is zero** for acknowledged writes. The price is latency: if regions are 70 ms apart round trip, every commit pays at least that. And availability is coupled: if the link or the second region is down, writes either stall or you downgrade to async (and RPO is no longer zero). This is the same trade as [[consistency-models]] and [[replication]]; some managed databases (Spanner, with consensus across regions) pay this on purpose for global strong consistency." },
        { t: 'calc', title: 'Cost of an hour: how to set RTO and RPO from the business', lines: [
          { label: 'Revenue per hour (peak)', expr: '$1.2M per day / 24 h x 3 peak factor', result: '$150,000/h' },
          { label: 'Orders per minute at average', expr: '5,000 per hour / 60', result: '83/min' },
          { label: 'RPO 13.5 h data loss', expr: '13.5 h x 5,000 orders', result: '67,500 orders to reconstruct or refund' },
          { label: 'RTO 6 h outage', expr: '6 h x $50,000/h average', result: '$300,000 lost sales' },
          { label: 'RTO 20 min outage', expr: '0.33 h x $50,000/h', result: '$16,500' },
          { label: 'Value of improvement', expr: '$300,000 - $16,500', result: '~$283,000 per disaster' }
        ], note: 'Illustrative numbers. The method is the point: price an hour of downtime and an hour of lost data (including reputation, refunds, regulatory fines), then buy a strategy whose annual cost is a fraction of the expected loss. If a disaster costs $300k and happens once every three years, the expected loss is about $100k a year: a standby costing $2k a month ($24k a year) is easy to justify, one costing $20k a month ($240k a year) is not on these numbers alone.' }
      ]
    },
    {
      id: 'strategies',
      title: 'The four DR strategies: from cheap to instant',
      blocks: [
        { t: 'p', text: "AWS's disaster recovery whitepaper popularised a four-step ladder that is now the standard vocabulary. Each rung buys a lower RPO and RTO with more standing cost." },
        { t: 'table', head: ['Strategy', 'What runs in the DR region', 'Typical RPO', 'Typical RTO', 'Relative cost'], rows: [
          ['Backup and restore', 'Nothing. Only backups (snapshots, object copies) sit in storage.', 'Hours (backup interval)', 'Hours to a day (rebuild + restore)', '$ (storage only)'],
          ['Pilot light', 'Data stores replicated continuously and kept live; compute (app servers) defined as code but switched off or at minimum scale.', 'Seconds to minutes', 'Tens of minutes to hours (start and scale compute)', '$$'],
          ['Warm standby', 'A scaled-down but fully functional copy of the whole stack, running and taking test traffic.', 'Seconds', 'Minutes (scale up, flip traffic)', '$$$'],
          ['Multi-site active-active', 'Full stacks in 2+ regions all serving real users at once.', 'Near zero (depends on conflict handling)', 'Seconds to a minute (route around the failed region)', '$$$$ (2x or more)']
        ], caption: 'The rungs of the ladder. Numbers are typical, not guarantees: they depend on data size, automation and rehearsal.' },
        { t: 'h', text: 'Backup and restore' },
        { t: 'p', text: "Take snapshots or logical dumps on a schedule and copy them off-site (another region and ideally another account). Combine periodic **full backups** with continuous **write-ahead log (WAL) archiving**, so you can do **point-in-time recovery (PITR)**: restore last night's full backup and replay logs to 15:29:58. PITR is how you recover from a bad `DELETE` that you notice an hour later, a case where replicas are useless because they already deleted the rows. The recovery time is the sum of provisioning, copying the data back, replaying logs and validating, so it grows with database size. Rule of thumb: restoring a terabyte takes hours, not minutes, unless you use block-level snapshots that lazily load." },
        { t: 'h', text: 'Pilot light' },
        { t: 'p', text: "The name comes from a gas heater: a tiny flame that is always on so the main burner can light instantly. In DR the *data layer* is the flame: a database replica (for example an Aurora global database secondary or a cross-region read replica) and replicated object storage stay continuously up to date in the DR region. The *application tier* exists only as infrastructure as code (Terraform, CloudFormation) and prebuilt images, with zero or minimal instances running. On disaster you promote the database, run the code to start compute, and switch traffic. It is a good middle choice: you pay for storage and one small database, not a full fleet." },
        { t: 'h', text: 'Warm standby' },
        { t: 'p', text: "Same as pilot light but the application stack also runs, scaled down to perhaps 10 to 25% of production capacity. Because it is live, you can send a sliver of real traffic through it continuously, which proves it works. On failover you scale it up (autoscaling plus pre-warmed capacity or reservations, see [[auto-scaling]]) and flip traffic. The classic hidden problem is that scaling up needs capacity to exist: if the primary region's disaster sends thousands of customers' failovers to the same neighbor region at once, instance supply can run short. Reserve capacity for tier-1 services." },
        { t: 'h', text: 'Multi-site active-active' },
        { t: 'p', text: "Run in two or more regions and serve users from all of them. Losing one region is just a capacity reduction, and users are rerouted by DNS or an anycast global load balancer. This offers the best RTO and RPO, but it is the hardest to build: the data layer must accept writes in multiple regions, which means either partitioning users to a *home region* (each user's data has one writer, with the other region as follower) or conflict resolution ([[crdts]], last-writer-wins, or consensus databases). Cost is at least 2x, and you need enough capacity in each region to absorb the other's load (at 2 regions each must run at under 50% utilization, otherwise losing one overloads the other). See [[multi-region-architecture]] for the design side." },
        { t: 'viz', id: 'availability-calculator', caption: 'Model what a second region buys. Combine component availabilities in series and in parallel and see why independent regions raise the ceiling and shared dependencies (global DNS, a common control plane) lower it again.' },
        { t: 'diagram', dir: 'LR', caption: 'Warm standby across two regions. The database streams to the standby continuously; traffic management flips to region B on failure.', nodes: [
          { id: 'u', label: 'Users', kind: 'user' },
          { id: 'g', label: 'Global traffic manager', kind: 'dns', sub: 'health checks, DNS or anycast' },
          { id: 'a', label: 'Region A app (100%)', kind: 'service' },
          { id: 'adb', label: 'Primary database', kind: 'db' },
          { id: 'b', label: 'Region B app (20%)', kind: 'service' },
          { id: 'bdb', label: 'Replica database', kind: 'db' },
          { id: 'bk', label: 'Backups + logs (off-site)', kind: 'storage' }
        ], edges: [
          { from: 'u', to: 'g' },
          { from: 'g', to: 'a', label: 'normal' },
          { from: 'g', to: 'b', label: 'on failover', dashed: true },
          { from: 'a', to: 'adb' },
          { from: 'adb', to: 'bdb', label: 'async replication' },
          { from: 'b', to: 'bdb' },
          { from: 'adb', to: 'bk', label: 'PITR archive' }
        ], groups: [{ label: 'Region A (primary)', nodes: ['a', 'adb'] }, { label: 'Region B (standby)', nodes: ['b', 'bdb'] }] }
      ]
    },
    {
      id: 'failover',
      title: 'Failover in practice: the sequence, split brain, and failback',
      blocks: [
        { t: 'sequence', caption: 'A region failover, step by step. Notice how many steps are decisions, not machines.', actors: [{ id: 'h', label: 'Health checks' }, { id: 'oc', label: 'On-call + incident lead' }, { id: 'db', label: 'Region B database' }, { id: 'app', label: 'Region B app tier' }, { id: 'dns', label: 'Traffic manager' }], steps: [
          { from: 'h', to: 'oc', text: 'Region A failing: 5xx and probe timeouts for 3 minutes', note: 'T+3 min: detection needs several failed probes to avoid false alarms' },
          { from: 'oc', to: 'oc', text: 'Declare disaster, confirm A is really down, fence A', note: 'T+8 min: human decision; stop A from accepting writes' },
          { from: 'oc', to: 'db', text: 'Promote replica to primary (note replica lag at promotion)', note: 'record the last applied log position: that is the data loss' },
          { from: 'oc', to: 'app', text: 'Scale B app from 20% to 100%, run smoke tests' },
          { from: 'oc', to: 'dns', text: 'Shift traffic to B (lower TTL kept ahead of time)', note: 'T+20 min: resolvers with old TTL drain gradually' },
          { from: 'dns', to: 'oc', text: 'Error rate and latency normal on B', dashed: true },
          { from: 'oc', to: 'oc', text: 'Reconcile lost writes, communicate status, plan failback', note: 'hours to days later' }
        ] },
        { t: 'h', text: 'Split brain: the danger of automatic failover' },
        { t: 'p', text: "If region A is only *unreachable* from your monitoring rather than dead, and you promote B while A still accepts writes, you now have **two primaries** and diverging data. Merging it afterward can be impossible without losing writes. Defences: **fencing** (cut A off, revoke its credentials or storage, make its database read-only, sometimes called STONITH), require a quorum of independent observers before failing over ([[failure-detection]], [[leader-election]]), and prefer **human-approved failover** for the regional step, since a wrong automatic failover often costs more than a few extra minutes of downtime. Automate everything *after* the decision, and the detection that triggers the page." },
        { t: 'h', text: 'DNS, TTLs, and clients that cache forever' },
        { t: 'p', text: "Traffic redirection often relies on DNS ([[dns]]). Records cached by resolvers and clients keep pointing at the dead region until their TTL expires. A 300 second TTL means up to five minutes of lingering traffic, and some clients and JVMs cache longer than they should. Mitigations: keep DNS TTL for failover records low (60 seconds, in advance, because lowering it during the disaster does nothing for entries already cached), use health-checked records (Route 53 failover routing, Cloudflare load balancing) or anycast IPs and global load balancers that switch without DNS, and make sure clients retry on a different endpoint." },
        { t: 'h', text: 'Failback is another migration' },
        { t: 'p', text: "After B has been primary for hours, A has stale data. Returning means re-seeding A from B, catching up replication, and switching traffic back again, a second risky operation done at calmer pace. Many teams decide that B simply becomes the new primary and A is rebuilt as the new standby. Whichever you choose, plan it ahead; rushing failback at 3 am is a classic source of the second outage." },
        { t: 'h', text: 'The lost writes' },
        { t: 'p', text: "With asynchronous replication, the writes between the standby's last applied position and the failure moment exist only on the dead primary. If A returns, a decision is needed: discard them, or extract and replay them manually after reconciliation (which for financial data means actual reconciliation against payment providers; see [[cs-payment-system]]). Writing down how this reconciliation works, before the disaster, is part of the DR plan." }
      ]
    },
    {
      id: 'testing',
      title: 'Backups, testing and the human side',
      blocks: [
        { t: 'callout', kind: 'warn', title: 'A backup you have not restored is a hope, not a backup', text: "Schrodinger's backup: it both exists and does not until you try. Schedule regular automated restores into an isolated environment, run integrity checks (row counts, checksums, a smoke test of the application against the restored data) and record how long it took. That duration is your real RTO." },
        { t: 'h', text: 'The 3-2-1 rule, and its modern amendments' },
        { t: 'list', ordered: false, items: [
          "**3** copies of the data, on **2** different media or services, with **1** off-site. Today people add *immutable* (a write-once object lock such as S3 Object Lock, so ransomware or a compromised admin cannot delete or encrypt it) and *isolated* (a separate cloud account with separate credentials).",
          "**Encrypt backups** ([[security-fundamentals]]) and protect the keys separately; losing the key is equal to losing the backup. Test that you can get the key during a disaster when your normal secrets system is also down.",
          "**Retention** reflects how long a silent corruption might go unnoticed: 35 days of daily backups plus monthly archives, rather than 3 days.",
          "**Back up the things people forget**: infrastructure definitions, DNS zones, secrets and certificates, CI/CD configuration, message-broker offsets and schemas, and the runbooks themselves."
        ] },
        { t: 'h', text: 'Ways to test, from cheap to brave' },
        { t: 'table', head: ['Exercise', 'What it proves', 'Effort'], rows: [
          ['Automated restore verification', 'Backups are restorable and the data is sane; restore time is measured', 'Low, run weekly'],
          ['Tabletop exercise', 'People know the plan and their roles; gaps in the runbook are found by talking it through', 'Low, 2 hours'],
          ['Game day in staging', 'The runbook works when executed; automation scripts are not rotten', 'Medium ([[chaos-engineering]])'],
          ['Regional failover drill in production at a quiet hour', 'The standby really carries traffic; capacity, DNS and clients behave', 'High; the only real proof'],
          ['Unannounced failure injection', 'Detection and response under realistic stress', 'High, requires maturity']
        ] },
        { t: 'h', text: 'Human factors decide the real RTO' },
        { t: 'list', ordered: false, items: [
          "**Runbooks that are current and executable.** Step-by-step, with exact commands, tested by someone who did not write them. If the runbook lives in the wiki that is hosted in the failed region, you cannot read it.",
          "**Dependencies on the thing that failed.** Authentication, the VPN, the paging system, the status page and the chat tool can all depend on the region you just lost. During the widely discussed Facebook outage of October 2021, a configuration change withdrew the routes to its own infrastructure, and recovery was reportedly slowed because internal tools and even physical access systems relied on the same network. Have an out-of-band path.",
          "**Roles in an incident:** an incident commander who decides, an operations lead who touches the system, and a communicator who updates stakeholders. One person doing all three makes mistakes ([[observability]] provides the data they need).",
          "**Practice under fatigue.** Disasters do not happen at 10 am on a Tuesday. Rotate responsibility so more than one person can execute failover.",
          "**Blameless postmortems** after drills and real incidents feed fixes back into the plan."
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs',
      blocks: [
        { t: 'compare', title: 'Picking a rung on the ladder', items: [
          { name: 'Backup and restore', pros: ['Cheapest by far; storage costs only.', 'Protects against corruption and deletion via PITR, which replicas do not.', 'Simple to reason about.'], cons: ['RTO of hours or more, growing with data size.', 'RPO equal to the backup interval unless logs are archived.', 'Rarely rehearsed; restores fail late.'], useWhen: 'Internal tools, analytics, and anything where a day of downtime is tolerable. It is also the **baseline you want everywhere**, even under active-active.' },
          { name: 'Warm standby / pilot light', pros: ['RPO of seconds and RTO of minutes to an hour at a fraction of 2x cost.', 'Standby can be continuously exercised.', 'Good fit for most revenue-bearing systems.'], cons: ['Failover is a real event with a decision and risk of split brain.', 'Capacity must be available when needed.', 'Config drift between regions silently breaks the standby.'], useWhen: 'Core business systems with a stated RTO of minutes to an hour and RPO of seconds to minutes.' },
          { name: 'Active-active', pros: ['Seconds of RTO, regional loss is a non-event, lower user latency as a bonus.', 'The second region is continuously proven.'], cons: ['2x or more cost, plus capacity headroom.', 'Hard data problem: multi-writer conflicts, cross-region consistency ([[pacelc]]).', 'More ways to fail: a bad deploy goes global unless rollouts are staged by region ([[deployment-strategies]]).'], useWhen: 'Payments, identity, and global consumer products where minutes of downtime cost a lot and you have the engineering depth.' }
        ] },
        { t: 'p', text: "**Not everything deserves the same tier.** Classify services by business criticality: tier 0 (identity, payments) gets warm standby or active-active; tier 1 gets pilot light; tier 3 (internal dashboards) gets backups. Dependencies matter: a tier-0 service that depends on a tier-3 service is really tier 3. And most expensive of all is gold-plating everything, which eats the budget needed for testing the plan on the services that matter." },
        { t: 'callout', kind: 'tip', title: 'Backups protect against a different disaster than replicas', text: "Replication protects against **hardware and site loss** (the data is somewhere else, seconds old). Backups with PITR protect against **logical damage**: deletion, bad migrations, application bugs, ransomware. Active-active does nothing for the second class, since it replicates the damage in milliseconds. You need both families, and most outages that cost real data are the second kind." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**AWS** documents the four strategies (backup and restore, pilot light, warm standby, multi-site active-active) in its DR whitepaper and offers building blocks: cross-region S3 replication, Aurora Global Database for cross-region replication, DynamoDB global tables, Route 53 health-checked failover and AWS Elastic Disaster Recovery for server replication. Regions are designed as fault-isolated, which is why cross-region is the DR unit.",
          "**Netflix** has publicly described running active-active across AWS regions and regularly evacuating a region, shifting its traffic to the others as a drill (the Chaos Kong exercise in its resilience tooling, see [[chaos-engineering]]).",
          "**Google Spanner** and **CockroachDB** use consensus replication across zones or regions so that losing a replica does not lose acknowledged data and leadership moves automatically ([[consensus-raft-paxos]]); you pay write latency for cross-region quorums.",
          "**Relational databases** such as PostgreSQL and MySQL provide streaming replication and WAL or binlog archiving for PITR, and tools such as pgBackRest, WAL-G and Barman automate it.",
          "**Cassandra and DynamoDB** natively replicate across data centers, shifting the DR question toward consistency settings and multi-region conflict behaviour ([[quorums]])."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "DR is a standard 'what if the whole region goes down?' follow-up for any design with real money or data: [[cs-payment-system]], [[cs-ticket-booking]], [[cs-digital-wallet]], [[cs-object-store]]. Do not wait to be asked: after drawing the primary design, say the RPO and RTO you are targeting and the strategy you chose, and mention the data-loss scenarios that replication cannot cover. Always ask the interviewer for the business tolerance first; it makes you sound like you price risk." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "\"I would start from the business: say RPO of a minute and RTO of 30 minutes for checkout. That points to warm standby. The database replicates asynchronously to a second region, so we lose at most the replication lag, a few seconds typically. The app stack runs scaled down there and traffic moves through health-checked DNS with a low TTL. Failover is human-approved with fencing of the old primary to avoid split brain. Separately, we take daily snapshots plus continuous log archiving to an immutable bucket in another account for point-in-time recovery, because replicas copy deletions too. And we drill the failover quarterly, since an untested plan is a guess.\"" },
        { t: 'h', text: 'Probing follow-ups' },
        { t: 'list', ordered: false, items: [
          "**Why is replication not a backup?** It replicates `DROP TABLE` and corruption within milliseconds. You need point-in-time recovery and immutability.",
          "**How would you reach zero RPO?** Synchronous replication or consensus across failure domains, with the latency and availability costs; an acknowledged-write guarantee only.",
          "**How do you avoid split brain?** Fencing, quorum-based decisions, human approval, or a lease so the old primary self-demotes when it cannot renew.",
          "**What does active-active require of the data layer?** Home-region partitioning or conflict resolution, and capacity for N-1 regions.",
          "**How do you verify that the plan works?** Automated restore tests, game days, and a scheduled production failover; track the achieved RTO and RPO and compare them to the objectives."
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Treating replication or multi-AZ as DR.** It covers zone failures, not deletion, corruption, a bad migration or a region outage.",
          "**Never restoring a backup.** The first restore should not be during the disaster. Automate it and alert when it fails.",
          "**Backups in the same blast radius.** Same account, same credentials, same region: an attacker or an operator error with admin rights deletes primary and backups together. Use a separate account and object lock.",
          "**Config and capacity drift in the standby.** The warm region has old container versions, missing secrets or too-small quotas. Deploy to both regions through the same pipeline and test traffic through the standby regularly.",
          "**Shared global dependencies.** The two regions both depend on one control plane, one identity provider, one DNS provider, or one CI system. The failure shows up exactly when you need independence. Map hard dependencies of the recovery path itself.",
          "**Setting RPO/RTO without the business.** Engineers guess, finance disagrees afterwards. Tie numbers to revenue, regulation and contracts (and note an SLA from [[slo-sla-sli]] usually cannot be better than your DR capability).",
          "**Ignoring the data that is not in the database.** Queues, caches, object stores, search indexes and third-party state must also be recoverable or rebuildable, and the rebuild time counts toward RTO.",
          "**Auto-failover without safeguards.** Flapping failovers and split brain are worse than 10 minutes of human decision time."
        ] }
      ]
    }
  ],
  takeaways: [
    'RPO is how much data (in time) you can lose, set by copy frequency; RTO is how long you can be down, set by how much work recovery needs. They are independent and should come from business cost.',
    'The ladder is backup and restore, pilot light, warm standby, active-active: each rung cuts RPO and RTO and multiplies standing cost and complexity.',
    'Replication is not backup. It copies deletions and corruption instantly; point-in-time recovery from immutable, isolated backups covers logical damage.',
    'Failover is risky: fence the old primary to prevent split brain, require evidence before declaring disaster, and keep DNS TTLs low in advance.',
    'Active-active needs a multi-writer data design (home regions or conflict resolution) and each region sized to absorb the others.',
    'A DR plan is only real if restores and failovers are rehearsed; the measured restore time is your true RTO.',
    'Human factors dominate: current runbooks, out-of-band access, clear incident roles, and recovery paths that do not depend on the failed region.',
    'Tier your services: pay for fast recovery where an hour of downtime is expensive, and use cheap backups elsewhere.'
  ],
  interviewQuestions: [
    { q: 'Define RPO and RTO, and give an architecture for RPO of 1 minute and RTO of 15 minutes.', level: 'SDE-2', hint: 'Backwards-looking data loss vs forwards-looking downtime; warm standby.', answer: ['RPO: maximum tolerable data loss measured in time; RTO: maximum tolerable downtime.', 'Warm standby: async cross-region replica with lag well under 1 minute (monitor and alert on lag), scaled-down live app stack in region B.', 'Health-checked traffic manager with low TTL; automated runbook for promotion, scale-up and traffic shift with a human approval step to avoid split brain.', 'Rehearse quarterly to prove 15 minutes is achievable; detection time counts inside the RTO.', 'Add PITR backups separately for logical corruption.'] },
    { q: 'Your primary database is replicated across three zones. Someone deploys a migration that deletes half the rows in a table. How do you recover?', level: 'SDE-2', hint: 'Replication already propagated the damage.', answer: ['Replicas are useless here; the delete replicated instantly.', 'Use point-in-time recovery: restore the last full backup to a new instance and replay WAL up to just before the migration.', 'Extract the missing rows from the restored copy and merge them into production (or cut over if the whole database is bad).', 'Prevent recurrence: migration review, run against a copy first, delayed replica, and backups in an isolated account.', 'Note the restore duration is the effective RTO, hence the need to measure it.'] },
    { q: 'How do you prevent split brain during a regional failover?', level: 'SDE-3', hint: 'The old primary might not be dead, just unreachable.', answer: ['Fence the old primary before promoting the new one: make it read-only, revoke its storage or credentials, or shut it down through an out-of-band control path.', 'Use quorum or an external arbiter so a single observer partition cannot trigger failover.', 'Leases with timeouts: the primary demotes itself when it cannot renew its lease, so the failover waits one lease period.', 'Prefer human-approved regional failover; automate the steps after the decision.', 'Plan how to reconcile any writes accepted by both sides.'] },
    { q: 'What changes in the design if the interviewer wants active-active across two regions?', level: 'SDE-3', hint: 'Data writes and capacity.', answer: ['Choose a data strategy: partition users to a home region with the other region as follower, or a multi-writer store with conflict resolution (CRDTs, last-writer-wins) or a consensus store with cross-region latency.', 'Each region must handle the full load if the other fails, so at most about 50% utilization with two regions.', 'Global routing by latency or geography with health-based failover; ensure sessions and caches work in either region.', 'Staged, region-by-region deploys so one bad release does not take both out.', 'Cost is above 2x, so confirm the business case.'] }
  ],
  quiz: [
    { q: 'A team replicates its database synchronously to a second region 80 ms away and says "RPO is zero, so we do not need backups". What is the biggest flaw?', options: ['Synchronous replication adds no latency, so there is no flaw', 'Backups are only required for asynchronous replication', 'Zero RPO means RTO is also zero', 'Replication copies logical damage (a bad DELETE, corruption, ransomware) to the replica immediately, so backups with point-in-time recovery are still needed'], answer: 3, explain: 'RPO zero covers loss of the site, not mistakes. A destructive statement is replicated synchronously too. PITR from an isolated, immutable backup is the only way back. The 80 ms round trip also taxes every commit, but the main flaw is conflating replication with backup.' },
    { q: 'The nightly backup completes at 02:00. A region fails at 14:00. Restoring takes 5 hours including validation. What are the achieved RPO and RTO?', options: ['RPO 5 hours, RTO 12 hours', 'RPO 12 hours, RTO 5 hours plus detection and decision time', 'RPO 0, RTO 5 hours', 'RPO 24 hours, RTO 0'], answer: 1, explain: 'Data written after 02:00 is lost: 12 hours of RPO. Recovery work is about 5 hours, plus the time to detect, decide and provision, so RTO is at least that. RPO is about data loss, RTO about downtime; mixing them is the common mistake.' },
    { q: 'You choose active-active across 2 regions, each normally at 70% CPU utilization. Region A fails. What happens?', options: ['Region B absorbs the load easily because traffic is shared', 'DNS automatically adds capacity in region B', 'Region B would need to run at 140% of its capacity, so it overloads unless it can scale quickly or shed load', 'Nothing, since each region already handles all traffic'], answer: 2, explain: 'Two regions at 70% each carry 140% of one region. Active-active requires N-1 capacity: with two regions, each should sit below 50% or be able to autoscale rapidly with reserved quota. Otherwise failover turns a regional outage into a global brownout.' },
    { q: 'Which action best reduces failover time contributed by DNS caching?', options: ['Lower the TTL on the failover record well before the disaster, and use health-checked or anycast routing', 'Lower the TTL after the disaster begins', 'Increase the TTL so resolvers refresh less often', 'Ask users to restart their browsers'], answer: 0, explain: 'Resolvers cache the record for its existing TTL, so a lower value helps only if it was already in place. Health-checked routing or anycast removes the dependence on DNS expiry. Raising TTL does the opposite of what you want.' },
    { q: 'An automated monitor in region B sees region A unreachable for 2 minutes and promotes B to primary. Region A, in fact, only lost its link to B and still serves writes. What is the consequence?', options: ['None, since B has the same data', 'Split brain: both regions accept writes and the data diverges', 'A will automatically demote itself because B won the election', 'All writes are rejected because of consensus'], answer: 1, explain: 'Unreachable is not dead. Without fencing or quorum, both sides act as primary and diverge, and merging may be impossible. Use fencing, multiple independent observers and a human or lease-based decision.' },
    { q: 'Which workload is the best fit for pilot light rather than warm standby?', options: ['An internal reporting service with an RTO of a few hours where the database must be current but compute can be started on demand', 'A payments API with a 2 minute RTO', 'A static website', 'A system with no data store'], answer: 0, explain: 'Pilot light keeps data replicated and live but compute switched off, which is cheaper but needs time to start servers. That suits an RTO of hours. A 2 minute RTO needs a running scaled-down stack (warm standby or better).' }
  ],
  flashcards: [
    { front: 'RPO', back: 'Recovery Point Objective: the maximum acceptable data loss measured as time before the disaster. Determined by how often (or how continuously) data is copied.' },
    { front: 'RTO', back: 'Recovery Time Objective: the maximum acceptable time from disaster to restored service. Determined by detection, decision, provisioning, restore and traffic switch time.' },
    { front: 'Four DR strategies', back: 'Backup and restore (cheapest, hours), pilot light (data live, compute off), warm standby (scaled-down live stack), multi-site active-active (all regions serve traffic).' },
    { front: 'Why is replication not a backup?', back: 'Replicas copy deletes, corruption and ransomware within milliseconds. Backups with point-in-time recovery, kept immutable and isolated, undo logical damage.' },
    { front: 'Point-in-time recovery (PITR)', back: 'Restore a full backup, then replay archived write-ahead logs up to a chosen moment, such as just before a bad migration.' },
    { front: 'Split brain', back: 'Two nodes or regions both believe they are primary and accept writes. Prevent with fencing, quorum decisions, leases and human-approved failover.' },
    { front: '3-2-1 backup rule', back: 'Three copies, on two different media or services, one off-site. Modern additions: immutable (object lock) and isolated (separate account), plus tested restores.' },
    { front: 'Why lower DNS TTL before a disaster?', back: 'Resolvers cache records for the TTL that was in effect when they fetched them. Lowering it during the incident does not help existing cache entries.' },
    { front: 'N-1 capacity in active-active', back: 'Each region must carry the load of the lost ones. With two regions that means below 50% utilization (or reserved scale-up capacity) in each.' },
    { front: 'Failback', back: 'Returning to the original region after failover: re-seed the old primary, catch up replication, switch traffic. Plan it separately; many teams promote the new region permanently.' }
  ],
  resources: [
    { title: 'Disaster Recovery of Workloads on AWS: Recovery in the Cloud', url: 'https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-workloads-on-aws.html', type: 'docs', author: 'Amazon Web Services', why: 'The canonical definitions of RPO and RTO and the four strategies, with architectures and service mappings.', free: true },
    { title: 'Disaster recovery options in the cloud', url: 'https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html', type: 'docs', author: 'Amazon Web Services', why: 'Detailed comparison of backup/restore, pilot light, warm standby and multi-site, including what to automate.', free: true },
    { title: 'Site Reliability Engineering: Introduction', url: 'https://sre.google/sre-book/introduction/', type: 'book', author: 'Google SRE', why: 'Context for why reliability is an engineering discipline with explicit targets and practiced incident response.', free: true },
    { title: 'Site Reliability Engineering: Managing Incidents', url: 'https://sre.google/sre-book/managing-incidents/', type: 'book', author: 'Google SRE', why: 'Roles, communication and handoffs during a disaster: the human side of RTO.', free: true }
  ],
  viz: ['availability-calculator']
});
