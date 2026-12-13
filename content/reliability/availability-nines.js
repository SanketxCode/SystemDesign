SDH.addTopic({
  id: 'availability-nines',
  track: 'reliability',
  kind: 'concept',
  title: 'Availability, Nines & Redundancy Math',
  subtitle: 'Turn "highly available" into a number, then learn why chains of dependencies and shared failures make that number hard to reach.',
  level: 1,
  minutes: 30,
  importance: 3,
  tags: ['availability', 'nines', 'redundancy', 'mtbf', 'mttr', 'sla', 'reliability'],
  prereqs: ['core-concepts'],
  related: ['slo-sla-sli', 'failure-modes-spof', 'replication', 'load-balancing', 'multi-region-architecture', 'disaster-recovery', 'cap-theorem'],
  summary: "Availability is the fraction of time (or requests) a system does its job, usually quoted in nines: 99.9 percent allows about 43 minutes of downtime a month. Components in series multiply their availabilities, so every hard dependency lowers your ceiling, while independent replicas in parallel multiply their failure probabilities. Real systems fall short of the textbook math because failures are correlated, so redundancy must be spread across failure domains.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: why "always up" is not a requirement',
      blocks: [
        { t: 'p', text: "Every interviewer will say \"the system should be highly available.\" That phrase is empty until it has a number attached. A food-delivery app that is down for one hour at 3 a.m. on a Tuesday and one that is down for one hour at 8 p.m. on New Year's Eve are very different businesses. And a system that is up 100 percent of the time is not a real requirement: it would need infinite money, because every layer, from power supply to the cloud region to your own deploy process, eventually fails." },
        { t: 'p', text: "**Availability** is the fraction of time that a system is able to serve correct responses. Engineers express it as a percentage and talk about it in **nines**: 99 percent is \"two nines\", 99.9 percent is \"three nines\", 99.99 percent is \"four nines\". Each extra nine cuts permitted downtime by a factor of ten and usually multiplies the cost and complexity of the system by more than that." },
        { t: 'callout', kind: 'analogy', title: 'A chain of bridges', text: "Imagine your commute crosses five bridges in a row. Each bridge is closed for maintenance on 1 day in 1000. That sounds reliable, yet you cannot get to work on about 5 days in 1000, because any closed bridge stops the journey. Now add a second, independent route over a parallel set of bridges. Now you are stuck only when both routes are blocked at once, which is far rarer. Series chains make you worse; parallel alternatives make you better. All of reliability engineering is a choice of where to put the chains and where to put the alternatives." },
        { t: 'h', text: 'What breaks without this vocabulary' },
        { t: 'p', text: "Without numbers, teams argue by adjectives. Product asks for \"five nines\" because it sounds professional, engineering quietly builds three nines, and nobody notices until a four-hour outage. Or the team over-builds multi-region active-active for an internal admin tool that nobody uses on weekends. Numbers let you answer: how much downtime can the business tolerate, what does each additional nine cost, and is the architecture capable of delivering it at all? The rest of this track builds on that: [[slo-sla-sli]] turns the number into a managed target, [[failure-modes-spof]] finds what stops you reaching it, and [[disaster-recovery]] covers what happens when a whole site is lost." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: the arithmetic of nines',
      blocks: [
        { t: 'p', text: "The basic definition is simple. If a system should serve requests for a period T and was unable to for a total of D, then availability = (T - D) / T. The only hard part is agreeing what counts as D, which we return to in the pitfalls." },
        { t: 'h', text: 'The table you should know by heart' },
        { t: 'p', text: "A year has 365 x 24 x 60 = 525,600 minutes. A 30-day month has 43,200 minutes. A week has 10,080. Multiply by the allowed unavailability (1 minus the availability) and you get the downtime budget." },
        { t: 'table', head: ['Availability', 'Nines', 'Downtime per year', 'Per 30-day month', 'Per week', 'Per day'], rows: [
          ['90%', 'one', '36.5 days', '72 hours', '16.8 hours', '2.4 hours'],
          ['99%', 'two', '3.65 days (87.6 h)', '7.2 hours', '1.68 hours', '14.4 minutes'],
          ['99.9%', 'three', '8.76 hours', '43.2 minutes', '10.1 minutes', '86.4 seconds'],
          ['99.95%', 'three and a half', '4.38 hours', '21.6 minutes', '5.04 minutes', '43.2 seconds'],
          ['99.99%', 'four', '52.6 minutes', '4.32 minutes', '1.01 minutes', '8.64 seconds'],
          ['99.999%', 'five', '5.26 minutes', '25.9 seconds', '6.05 seconds', '0.86 seconds'],
          ['99.9999%', 'six', '31.5 seconds', '2.6 seconds', '0.6 seconds', '0.09 seconds']
        ], caption: 'Memorise three anchors: 99.9% is about 43 minutes a month, 99.99% is about 4.3 minutes a month (52 minutes a year), 99.999% is about 5 minutes a year.' },
        { t: 'p', text: "Read the table as a budget for humans. At four nines you get 4.3 minutes per month. A single on-call engineer who needs 2 minutes to be paged, 5 minutes to look at a dashboard and 5 minutes to roll back has already blown the monthly budget **before fixing anything**. That is why four nines and above cannot depend on a human noticing and reacting: it requires automated failover, health-checked load balancing and safe deploys ([[deployment-strategies]]). Three nines is the highest level a well-run team can hit with fast manual response." },
        { t: 'viz', id: 'availability-calculator', caption: 'Set a target, add components in series and in parallel, and watch how the composed availability and the yearly downtime budget change.' },
        { t: 'h', text: 'Availability from MTBF and MTTR' },
        { t: 'p', text: "A second formula explains where the number comes from. Let **MTBF** be the mean time between failures (how long it runs before breaking) and **MTTR** the mean time to repair (how long it stays broken). Then availability = MTBF / (MTBF + MTTR)." },
        { t: 'calc', title: 'MTBF vs MTTR: which lever is cheaper?', lines: [
          { label: 'Service breaks once every 30 days', expr: 'MTBF = 30 x 24 h', result: '720 h' },
          { label: 'Each failure takes 1 hour to detect and fix', expr: 'MTTR = 1 h', result: '1 h' },
          { label: 'Availability today', expr: '720 / (720 + 1)', result: '99.861%' },
          { label: 'Option A: double MTBF to 60 days (a huge engineering effort)', expr: '1440 / 1441', result: '99.931%' },
          { label: 'Option B: cut MTTR to 6 minutes with auto-rollback and failover', expr: '720 / (720 + 0.1)', result: '99.986%' },
          { label: 'Downtime per year in option B', expr: '(1 - 0.99986) x 525,600', result: '~73 min' }
        ], note: "Making failures ten times shorter beats making them twice as rare. Failures are inevitable in large systems, so mature teams invest in detection, automated recovery and fast rollback (MTTR) at least as much as in preventing bugs (MTBF). The same arithmetic is why Google's SRE book emphasises quick, automated response over heroic prevention." },
        { t: 'h', text: 'Series composition: dependencies multiply' },
        { t: 'p', text: "When a request must pass through components A and B, **both** must be working, so the availability of the path is the product: A x B (assuming independent failures). Every **hard dependency** (one without which the request fails) is a link in the chain." },
        { t: 'calc', title: 'Series: a request that touches five services', lines: [
          { label: 'Each of 5 services has availability 99.9%', expr: '0.999', result: '0.999' },
          { label: 'All five must work', expr: '0.999 ^ 5', result: '0.99501' },
          { label: 'Composite availability', expr: 'about 99.5%', result: '99.50%' },
          { label: 'Downtime per year', expr: '(1 - 0.99501) x 525,600', result: '~2,620 min = 43.7 h' },
          { label: 'With 10 such dependencies', expr: '0.999 ^ 10', result: '99.0% (3.6 days/yr)' }
        ], note: "Five services that are each \"three nines\" give you roughly two and a half nines. This is why a service cannot promise a higher availability than the product of its hard dependencies, and why microservice call graphs that fan out to a dozen hard dependencies are an availability risk ([[monolith-vs-microservices]])." },
        { t: 'h', text: 'Parallel composition: redundancy multiplies the failure probabilities' },
        { t: 'p', text: "When a request can be served by **any one of** N redundant copies, the system fails only if **all** copies fail at once. If each copy is unavailable with probability u = 1 - A, the group is unavailable with probability u^N, so availability = 1 - (1 - A)^N." },
        { t: 'calc', title: 'Parallel: redundant replicas', lines: [
          { label: 'One server, availability 99% (u = 0.01)', expr: '1 - 0.01', result: '99%  (3.65 days/yr)' },
          { label: 'Two independent servers', expr: '1 - 0.01^2', result: '99.99%  (52.6 min/yr)' },
          { label: 'Three independent servers', expr: '1 - 0.01^3', result: '99.9999%  (31.5 s/yr)' },
          { label: 'Two servers of 99.9%', expr: '1 - 0.001^2', result: '99.9999%' }
        ], note: "Each added replica multiplies the downtime by u, so returns are huge at first, then irrelevant. Beyond two or three replicas, something else in the chain (the load balancer, the shared database, the deployment tool) becomes the limit. Remember also that capacity matters: if 2 servers must carry the load and one fails, the survivor must handle double traffic, otherwise the failover just moves the outage. See [[auto-scaling]] and [[capacity-planning]]." },
        { t: 'h', text: 'Putting it together: a realistic request path' },
        { t: 'diagram', dir: 'LR', caption: 'A typical web request path. Series links multiply; the app tier is a parallel group whose availability is much higher than a single instance.', nodes: [
          { id: 'u', label: 'Users', kind: 'user' },
          { id: 'lb', label: 'Load balancer', kind: 'lb', sub: '99.99%' },
          { id: 'a1', label: 'App instance 1', kind: 'service', sub: '99.9%' },
          { id: 'a2', label: 'App instance 2', kind: 'service', sub: '99.9%' },
          { id: 'db', label: 'Primary DB + failover', kind: 'db', sub: '99.95%' }
        ], edges: [
          { from: 'u', to: 'lb' },
          { from: 'lb', to: 'a1' },
          { from: 'lb', to: 'a2' },
          { from: 'a1', to: 'db' },
          { from: 'a2', to: 'db' }
        ] },
        { t: 'calc', title: 'Worked composition for the diagram', lines: [
          { label: 'App tier: two parallel 99.9% instances', expr: '1 - 0.001^2', result: '99.9999%' },
          { label: 'LB x app tier x DB in series', expr: '0.9999 x 0.999999 x 0.9995', result: '0.99940' },
          { label: 'End-to-end availability', expr: 'rounded', result: '~99.94%' },
          { label: 'Downtime per year', expr: '0.0006 x 525,600', result: '~5.3 hours' }
        ], note: "Doubling the app tier made it almost perfect, yet the whole path is capped near 99.94 percent because the database, a single logical component, dominates. Improve the weakest series link first. The standard interview move is to say: the stateless tier is easy to make redundant ([[stateless-vs-stateful]]), the stateful tier is where the real work is ([[replication]])." }
      ]
    },
    {
      id: 'correlated',
      title: 'Why the math lies: correlated failures and failure domains',
      blocks: [
        { t: 'p', text: "The parallel formula assumes the copies fail **independently**. Real replicas share fate: the same power feed, the same rack switch, the same availability zone, the same software version, the same configuration push, the same expired certificate, the same autoscaler, the same upstream dependency. When the shared thing fails, all the copies fail together and the multiplication of small probabilities never happens." },
        { t: 'calc', title: 'How shared causes cap redundancy', lines: [
          { label: 'Each of two replicas is down 1% of the time', expr: 'u = 0.01', result: '99%' },
          { label: 'Suppose 10% of those outages (0.1% of time) hit both replicas together (shared cause)', expr: 'common = 0.001', result: '0.1% of time' },
          { label: 'Independent part per replica', expr: '0.01 - 0.001', result: '0.9%' },
          { label: 'Both down independently', expr: '0.009 x 0.009', result: '0.0081%' },
          { label: 'Total unavailability (approx.)', expr: '0.001 + 0.000081', result: '0.1081%' },
          { label: 'Availability', expr: '1 - 0.001081', result: '~99.89%, not 99.99%' }
        ], note: "A mere 10 percent of failures being common-cause moves the pair from the naive four nines to under three and a half. The naive formula overstated the benefit by a factor of ten. Whatever you cannot make independent sets your ceiling, so the design task is to shrink the shared part." },
        { t: 'h', text: 'Failure domains' },
        { t: 'p', text: "A **failure domain** is a set of components that can fail together because of a shared cause. They nest: a process, a host, a rack, an availability zone (a separate data-centre building or group with independent power and networking inside a region), a region, a cloud provider, and also non-physical domains such as a software version, a configuration, a deploy pipeline, a DNS provider or a team's credentials. Redundancy only counts across a boundary of the domain you want to survive." },
        { t: 'table', head: ['Redundancy placed across...', 'Survives', 'Does not survive'], rows: [
          ['Processes on one host', 'A crashed process, a memory leak', 'Host failure, kernel panic, power loss'],
          ['Hosts in one rack', 'A dead server', 'Top-of-rack switch or rack power failure'],
          ['Availability zones in one region', 'A data-centre fire, power or network failure in one zone', 'A regional control-plane outage, a bad global config push, a software bug in all copies'],
          ['Regions', 'A whole-region outage, a regional disaster', 'A bug deployed to every region, a global dependency (DNS, identity), cross-region data-consistency complexity'],
          ['Cloud providers', 'A single-provider outage', 'Your own bugs, and a very high cost in complexity and lowest-common-denominator features']
        ], caption: 'Decide which domain you must survive, then place replicas across it. Each step outward costs more and brings consistency problems ([[multi-region-architecture]]).' },
        { t: 'callout', kind: 'warn', title: 'Software is a failure domain too', text: "Ten identical servers across three zones all run the same binary. A bug triggered by a particular request shape, a memory leak that appears after 9 days of uptime, or a bad config rolled out everywhere takes all of them down together, and hardware redundancy does nothing. This is why staged rollouts, canaries and fast rollback ([[deployment-strategies]]) are availability features, and why large outages so often trace back to a change, not a hardware fault." },
        { t: 'h', text: 'Active-passive vs active-active' },
        { t: 'p', text: "In **active-passive** (hot or warm standby) one copy serves traffic while a standby waits. Failover requires detecting the failure, deciding, promoting the standby and redirecting traffic, which takes seconds to minutes and may lose the last few writes if replication was asynchronous ([[replication]]). The standby is also untested capacity: it may not actually work on the day you need it. In **active-active** all copies serve traffic at once, so failover is just the load balancer dropping a node. It tests the redundancy every day, but needs a design that tolerates concurrent writers: stateless tiers do this trivially, stateful ones need [[quorums]] or conflict resolution." },
        { t: 'h', text: 'Availability of data systems: the CAP tension' },
        { t: 'p', text: "For stateful systems, availability trades against consistency during network partitions. A CP system refuses some requests rather than return stale or conflicting data; an AP system answers but may diverge. That choice is a deliberate, per-feature availability decision, not an accident. See [[cap-theorem]] and [[pacelc]]." }
      ]
    },
    {
      id: 'variants',
      title: 'Variants: what exactly are we measuring?',
      blocks: [
        { t: 'p', text: "\"99.9 percent available\" can mean several different things. Pin the definition down before you promise it." },
        { t: 'compare', title: 'Time-based vs request-based availability', items: [
          { name: 'Time-based', pros: ['Easy to explain: minutes of downtime per month.', 'Matches how many cloud SLAs are written (a minute counts as down if error rate exceeds some threshold).'], cons: ['A 1-minute outage at peak hurts far more than 1 minute at 4 a.m., but counts the same.', 'Partial failures (10 percent of users) are awkward to count.', 'Needs a rule for when a minute is "down".'], useWhen: 'Contractual SLAs and simple status pages.' },
          { name: 'Request-based (success ratio)', pros: ['Weights by actual traffic: busy minutes count more.', 'Handles partial outages naturally: 5 percent errors for an hour is 5 percent of that hour\'s requests.', 'Directly usable as an SLI and for error budgets ([[slo-sla-sli]]).'], cons: ['Needs good request accounting and a definition of success (HTTP 5xx only, or also slow responses?).', 'A hard-to-reach client that never even connects produces no failed request in server logs.'], useWhen: 'Internal SLOs and anything you alert on. Google-style SLOs are typically request-based.' }
        ] },
        { t: 'h', text: 'Availability vs related terms' },
        { t: 'table', head: ['Term', 'Question it answers', 'Example'], rows: [
          ['Availability', 'Can I use it right now?', '99.95% of requests succeed within 500 ms'],
          ['Reliability', 'Does it keep working correctly over time?', 'Probability of failure-free operation for a period (MTBF)'],
          ['Durability', 'Will my data still exist later?', 'Object storage quoted at eleven nines of annual object durability ([[object-storage]])'],
          ['Fault tolerance', 'Does it continue despite a fault?', 'A RAID array continuing after a disk failure'],
          ['Resilience', 'Does it recover, and degrade gracefully?', 'Serving cached data while the database is down']
        ], caption: 'A system can be highly durable but unavailable (data safe, service down for an hour). The numbers are independent; do not conflate them in an interview.' },
        { t: 'h', text: 'Planned vs unplanned downtime' },
        { t: 'p', text: "Some SLAs exclude scheduled maintenance windows; modern internal SLOs usually do not, because users do not care why they cannot check out. The better engineering answer is to make maintenance non-disruptive: rolling restarts, online schema changes, blue-green releases. If a team cannot deploy without downtime, its deploy frequency, and therefore its ability to fix bugs, is capped by its availability budget." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: what each nine costs',
      blocks: [
        { t: 'p', text: "Every additional nine removes 90 percent of the remaining downtime. The cost rarely grows linearly, because the strategies change at each level." },
        { t: 'table', head: ['Target', 'Typical architecture', 'Main cost'], rows: [
          ['99% (two nines)', 'Single instance with backups and a restart script', 'Cheap. About 7 hours of downtime a month is acceptable for internal tools and batch jobs.'],
          ['99.9% (three nines)', 'Redundant stateless instances behind a load balancer, managed DB with a standby in another zone, health checks, alerting, on-call', 'Roughly 2x infrastructure; needs monitoring and a disciplined deploy process.'],
          ['99.99% (four nines)', 'Multi-AZ everywhere, automated failover, canary deploys with auto-rollback, graceful degradation, no human in the recovery path', 'Significantly more engineering: capacity headroom, game days ([[chaos-engineering]]), dependency isolation ([[circuit-breaker-bulkhead]]).'],
          ['99.999% (five nines)', 'Multi-region active-active, cell-based architecture, independent control and data planes, extensive testing in production-like conditions', 'Very high: data consistency across regions, operational maturity, often a dedicated platform team. Reserved for things like telephony, payments switching and core cloud primitives.']
        ], caption: 'Do not pick a target by prestige. Pick it from the cost of downtime to the business and what users would tolerate.' },
        { t: 'h', text: 'The cost-of-downtime check' },
        { t: 'p', text: "A business that earns 100,000 dollars an hour loses about 100,000 x 8.76 = 876,000 dollars a year at three nines and 87,600 at four, if outages hit at average revenue times. Moving from three to four nines is worth up to about 790,000 dollars a year: if the extra engineering and infrastructure cost more than that, stay at three. This crude calculation, plus the reputation and contractual penalties, is how you justify an availability target to a product manager." },
        { t: 'h', text: 'Graceful degradation raises effective availability for free' },
        { t: 'p', text: "Availability is not binary. If the recommendations service is down, the product page can still render without recommendations. If search is down, browse still works. Marking a dependency **soft** (optional) removes it from the series chain, which is worth more than any amount of redundancy on that dependency. This is how a service can promise 99.99 percent while depending on components that individually deliver 99.9. Techniques: cache fallbacks, default values, static content, queue-and-retry for non-urgent writes ([[message-queues]]), and circuit breakers that fail fast ([[circuit-breaker-bulkhead]])." },
        { t: 'callout', kind: 'tip', title: 'The dependency rule of thumb', text: "Your availability target must be higher than the product of your hard dependencies' availabilities **only if** you cannot degrade. Otherwise you must (a) turn hard dependencies into soft ones, (b) add redundancy or caching in front of them, or (c) lower your promise. Write down your dependency list with its availability; surprises usually live there." }
      ]
    },
    {
      id: 'real-world',
      title: 'In real systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Cloud provider SLAs.** Major providers publish SLAs per service, commonly in the three-to-four nine range for a single-region deployment spread across zones, with service credits (partial refunds) as the remedy rather than a guarantee of uptime. Read the fine print: the SLA usually applies only if you deploy across multiple zones, and the definition of downtime is specific. Check each provider's current published terms rather than relying on remembered figures.",
          "**Zones and regions.** The standard cloud advice is to spread stateless fleets and replicated databases across at least three availability zones so that losing one still leaves a quorum and capacity ([[quorums]]). Multi-region adds protection against regional events at the price of cross-region latency and consistency problems ([[multi-region-architecture]]).",
          "**Managed databases.** Services such as Amazon RDS Multi-AZ, Aurora or Google Cloud SQL high-availability mode maintain a synchronous or near-synchronous standby in another zone and automate failover, typically within tens of seconds to a couple of minutes. That failover time is the MTTR term in your availability math.",
          "**Cells.** Large providers partition their systems into independent **cells** (also called shards or pods), each a complete copy of the stack serving a subset of customers. A failure or bad deploy in one cell hits only a small fraction of users, which shrinks the blast radius and keeps the overall availability high ([[failure-modes-spof]]).",
          "**Google's perspective.** The SRE book argues that 100 percent is the wrong target for almost everything: users cannot tell a very high target from 100 percent when the devices and networks between them and the service are far less reliable, and chasing the extra nines slows feature development and costs more. It frames the gap between the target and 100 percent as an **error budget** to spend ([[slo-sla-sli]])."
        ] },
        { t: 'callout', kind: 'note', title: 'A famous lesson', text: "Many publicly documented large outages by cloud and internet companies were started by an internal change (a configuration push, a capacity operation, a deploy) interacting with a shared dependency, not by random hardware failure. Treat change management, and the independence of your redundant copies from each other and from the control plane that manages them, as first-class availability work." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Availability appears in nearly every design as a non-functional requirement ([[requirements-gathering]]). The strong move is to state a target, derive what it implies for the architecture, and be explicit about which dependencies cap it." },
        { t: 'callout', kind: 'interview', title: 'The 30-second spoken answer', text: "\"I will target three nines for the read path, about 43 minutes of downtime a month, and a bit less for writes. Availability of components in series multiplies, so I keep the hard dependency chain short and make non-critical ones soft with fallbacks. For the stateless tier I run at least three instances across three zones behind a health-checked load balancer; for the database I use a synchronous standby in another zone with automated failover. I know the naive 1 minus u squared math assumes independence, so I spread replicas across failure domains and use canary deploys, because software and config changes are the largest correlated risk.\"" },
        { t: 'h', text: 'What interviewers probe next' },
        { t: 'list', ordered: false, items: [
          "**\"What is the availability of this design?\"** Walk the request path, assign a number to each hop, multiply series links, apply 1-(1-A)^N to redundant groups, and name the weakest link. Even rough numbers show you can reason.",
          "**\"What if the whole region goes down?\"** Distinguish what you promised. If the SLO tolerates it, a cross-region backup and a documented recovery (see [[disaster-recovery]], RPO and RTO) is enough. If not, you need active-active with all its consistency costs.",
          "**\"You added a second database replica. Is availability now doubled?\"** No. It improves the database link, but correlated failures, failover time, replication lag and the shared load balancer limit the gain.",
          "**\"How would you get from 99.9 to 99.99?\"** Cut MTTR with automation (auto-failover, auto-rollback), remove human steps, add capacity headroom for N+1, isolate dependencies, and test failure paths regularly ([[chaos-engineering]]).",
          "**\"Which failures do you design for?\"** Single node, single zone, a bad deploy, a slow dependency. Name them; this leads naturally to [[failure-modes-spof]]."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What SDE-2 answers add', text: "A junior says \"we add replicas\". An SDE-2 says what the replicas buy (the product of unavailabilities), what they cost (consistency, capacity for failover), and what they do not fix (shared deploys, shared dependencies). They also tie the target to a business reason and an error budget." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Multiplying when you should not, or the reverse.** Series needs a product, parallel needs 1-(1-A)^N. Mixing them up is the most common arithmetic mistake. Draw the request path first.",
          "**Assuming independence.** Two replicas in the same zone, same version, same config are one failure domain wearing two hats. Always ask what they share.",
          "**Counting a dependency as optional when it is not.** If the page renders only after the auth service answers, auth is a hard dependency no matter how the org chart labels it.",
          "**Quoting nines without a window or definition.** 99.9 percent per month and per year permit different amounts of continuous outage (43 minutes versus 8.8 hours in one go). Specify the window, what counts as a failure (5xx? slow? wrong data?), and where it is measured.",
          "**Measuring from the inside.** A health check on the server says \"fine\" while DNS, the CDN or the certificate is broken and users see errors. Measure at the edge or from the client's point of view (see [[observability]]).",
          "**Ignoring failover capacity.** If 2 instances each run at 70 percent load and one dies, the survivor needs 140 percent and falls over. Provision N+1 so the survivors can absorb the failed share ([[capacity-planning]]).",
          "**Confusing availability with durability.** Replication in the same region protects data from disk failures, not from a regional outage or a bad delete. Backups and [[disaster-recovery]] cover what redundancy does not.",
          "**Chasing nines that users cannot perceive.** Spending quarters on the fifth nine while deploys are risky and slow is a poor trade. Match the target to user need ([[slo-sla-sli]])."
        ] }
      ]
    }
  ],
  takeaways: [
    "Availability = (time up) / (total time), quoted in nines: 99.9% is about 43 minutes a month (8.76 hours a year), 99.99% about 4.3 minutes a month (52.6 minutes a year), 99.999% about 5.3 minutes a year.",
    "Series (all must work) multiplies availabilities: five 99.9% hard dependencies give about 99.5%. Parallel (any one will do) multiplies unavailabilities: two independent 99% replicas give 99.99%.",
    "Availability = MTBF / (MTBF + MTTR). Cutting repair time with automated failover and rollback is usually cheaper than preventing failures.",
    "The parallel formula assumes independence. Shared failure domains (rack, zone, version, config, dependency) turn a naive four nines into three and a half or worse, so spread replicas across the domains you want to survive.",
    "Turning a hard dependency into a soft one (cache, default, degrade) removes it from the chain and is worth more than redundancy on it.",
    "Each additional nine costs disproportionately more; pick the target from the cost of downtime and user tolerance, and measure it from the user's side with a defined window."
  ],
  interviewQuestions: [
    { q: 'Your checkout request calls four services, each with 99.9% availability, and the database at 99.95%. What availability can you promise, and how would you raise it?', level: 'SDE-2', hint: 'Multiply the series, then attack the weakest links.', answer: [
      'Series: 0.999^4 x 0.9995 = about 0.9955, so roughly 99.55%, or about 39 hours of downtime a year. Do not promise more than this unless dependencies can degrade.',
      'Raise it by converting hard dependencies to soft ones (cache pricing data, queue the confirmation email, skip recommendations), which removes them from the product.',
      'Add redundancy and timeouts/breakers on the rest ([[circuit-breaker-bulkhead]]) and cut MTTR with auto-rollback.',
      'Caveat: the product assumes independent failures; shared deploys or a shared platform dependency mean the real number is lower.'
    ] },
    { q: 'You run two replicas of a service across two availability zones, each 99.9% available. A teammate says that makes it 99.9999%. Is that right?', level: 'SDE-2', hint: 'Independence assumption and failover capacity.', answer: [
      'The formula 1-(0.001)^2 = 99.9999% holds only if failures are independent and one replica can carry the full load.',
      'Common causes (same release, same config push, shared database or dependency, regional control plane) correlate the failures, so the practical figure is much lower and set by the shared part.',
      'Each replica must be able to absorb 100% of traffic (N+1 capacity), else a single failure overloads the survivor.',
      'Also count detection and failover time as downtime for the failed share of requests.'
    ] },
    { q: 'How would you design for 99.99% availability for a stateless API with a relational database?', level: 'SDE-2', hint: 'Budget is 4.3 min a month, so no human in the loop.', answer: [
      'Budget 4.3 minutes a month means automated recovery. Stateless tier across at least three zones behind a health-checked load balancer, sized so losing a zone still leaves capacity.',
      'Database with synchronous replication to a standby in another zone and automated failover under a minute, or a managed multi-AZ service; read replicas for read scaling, not availability.',
      'Safe deploys: canary, automatic rollback on SLO burn, feature flags; config changes treated like code.',
      'Graceful degradation for non-critical dependencies, timeouts and breakers, and regular failure drills.',
      'State what you would still not survive (region loss) and the RPO/RTO plan for it ([[disaster-recovery]]).'
    ] },
    { q: 'Why is reducing MTTR often a better investment than increasing MTBF?', level: 'SDE-2', hint: 'Use the formula with numbers.', answer: [
      'Availability = MTBF/(MTBF+MTTR). With MTBF 720 h and MTTR 1 h it is 99.86%. Doubling MTBF gives 99.93%; cutting MTTR to 6 minutes gives 99.986%.',
      'In large systems failure is inevitable and bug-free is unattainable, but detection, automated rollback and failover are tractable engineering.',
      'It also shrinks the blast radius of unknown failures, which MTBF work cannot address.'
    ] }
  ],
  quiz: [
    { q: 'A request passes through an API gateway (99.95%), an auth service (99.9%) and an orders service (99.9%), all hard dependencies and independent. Roughly what is the best availability you can promise?', options: ['99.95%, the best component', '99.9%, the typical component', '99.75%, the product of the three', '99.99%, because three layers add redundancy'], answer: 2, explain: 'Hard dependencies in series multiply: 0.9995 x 0.999 x 0.999 is about 0.9975. Picking the best or typical component ignores that every link must work. Layers are not redundancy; redundancy means alternative paths, not more steps.' },
    { q: 'Two identical stateless servers, each 99% available, sit behind a load balancer that is itself perfect. They run in the same rack on the same release. Which statement is most accurate?', options: ['Availability is 99.99%, since 1 - 0.01^2', 'Availability is somewhere between 99% and 99.99%, closer to the lower end if a rack or release fault is a common cause', 'Availability is 99.5%, the average of the two', 'Availability is unchanged at exactly 99%, redundancy never helps'], answer: 1, explain: 'The 99.99% figure needs independent failures. Same rack and same release means big shared causes, so a good portion of outages hit both. You still gain on independent faults such as one host crashing, so redundancy helps, but less than the naive math says. Averaging and "no help" are both wrong.' },
    { q: 'Your service has MTBF of 500 hours and MTTR of 2 hours. Which single change gives the larger availability improvement?', options: ['Doubling MTBF to 1000 hours', 'They give identical improvement', 'Neither, availability depends only on redundancy', 'Cutting MTTR from 2 hours to 30 minutes'], answer: 3, explain: 'Baseline 500/502 = 99.60%. Doubling MTBF gives 1000/1002 = 99.80%. Cutting MTTR to 0.5 h gives 500/500.5 = 99.90%. Making repairs four times faster beats making failures twice as rare here, and it is usually cheaper through automation.' },
    { q: 'An SLA promises 99.99% monthly availability. The on-call engineer needs 3 minutes to get paged, 6 minutes to diagnose and 4 minutes to roll back a bad deploy. What follows?', options: ['The SLA is met, a single 13-minute incident is normal at four nines', 'One such incident uses about three months of the budget; recovery has to be automated or avoided', 'The SLA is met if the outage is outside business hours', 'It is met because rollbacks do not count as downtime'], answer: 1, explain: 'Four nines gives 4.32 minutes per 30-day month. A 13-minute outage is three times the monthly budget. Four nines is therefore not achievable with manual recovery; automatic failover, rollback on SLO burn and canaries are needed. Time of day and the nature of the fix do not change the accounting unless the SLA explicitly excludes them.' },
    { q: 'You have a payments service with a 99.99% target that calls a fraud-scoring service with 99.9% availability. Which approach best protects the target?', options: ['Run three copies of the payments service', 'Increase the payments service timeout to 30 seconds', 'Ask the fraud team to promise 99.99% as well', 'Make the fraud call soft: on timeout or breaker-open, apply a conservative default rule and queue the transaction for review'], answer: 3, explain: 'A hard 99.9% dependency caps the caller below 99.99%, and extra copies of the caller do nothing for it. Degrading gracefully removes the dependency from the series chain. A long timeout hurts latency and resources without raising availability, and a verbal promise does not change the physics, though improving the dependency also helps.' },
    { q: 'For one of two identical replicas to fail over safely, each must run at no more than 50% of its capacity. Currently each runs at 70% at peak. What happens if one fails at peak?', options: ['Nothing, the survivor absorbs it', 'The survivor sees 140% of its capacity, degrades or fails, and the outage extends to everyone', 'The load balancer sheds the surplus, so users do not notice', 'Availability improves because there is less contention'], answer: 1, explain: 'The failed node\'s 70% moves to the survivor: 70 + 70 = 140% of one node. It overloads, latency spikes, requests time out and it may crash, turning a partial failure into a total one. Redundancy only counts if the remaining capacity can carry the whole load (N+1 with headroom).' }
  ],
  flashcards: [
    { front: 'Downtime per year at 99.9% / 99.99% / 99.999%', back: '8.76 hours / 52.6 minutes / 5.26 minutes. Per 30-day month: 43.2 minutes / 4.32 minutes / 26 seconds.' },
    { front: 'Availability of components in series', back: 'The product of their availabilities (assuming independence). Five 99.9% hard dependencies give about 99.5%.' },
    { front: 'Availability of N parallel redundant components', back: '1 - (1 - A)^N: the system fails only if all copies fail. Two independent 99% replicas give 99.99%. Needs independence and capacity to carry the full load.' },
    { front: 'MTBF, MTTR and the availability formula', back: 'Availability = MTBF / (MTBF + MTTR). Cutting repair time via automated failover and rollback is usually cheaper than preventing failures.' },
    { front: 'Failure domain', back: 'A set of components that fail together due to a shared cause: process, host, rack, zone, region, software version, config, shared dependency. Redundancy only helps across the boundary of the domain.' },
    { front: 'Hard vs soft dependency', back: 'Hard: the request fails without it, so it sits in the series chain. Soft: the request still succeeds in degraded form (cache, default, skip), so it does not lower availability.' },
    { front: 'Time-based vs request-based availability', back: 'Time-based counts minutes of downtime; request-based is successful requests divided by total requests, weights busy periods and partial outages, and is the usual basis for SLIs and error budgets.' },
    { front: 'Active-passive vs active-active', back: 'Active-passive: standby takes over after detection and promotion (seconds to minutes, untested capacity). Active-active: all copies serve traffic, failover is routing, but writers must tolerate concurrency.' },
    { front: 'Availability vs durability', back: 'Availability: can I use it now. Durability: will my data survive. Independent: data can be safe while the service is down.' },
    { front: 'Why N+1 capacity?', back: 'When one replica fails the others take its load. If they have no headroom the failover overloads them and the outage spreads.' }
  ],
  resources: [
    { title: 'Site Reliability Engineering, chapter 3: Embracing Risk', url: 'https://sre.google/sre-book/embracing-risk/', type: 'book', author: 'Google SRE team', why: 'Why 100 percent is the wrong target and how to choose an availability level from user need and cost.', free: true },
    { title: 'Site Reliability Engineering: table of contents', url: 'https://sre.google/sre-book/table-of-contents/', type: 'book', author: 'Google SRE team', why: 'Full free book; read the chapters on cascading failures and SLOs next.', free: true },
    { title: 'Workload isolation using shuffle-sharding', url: 'https://aws.amazon.com/builders-library/workload-isolation-using-shuffle-sharding/', type: 'article', author: 'Colm MacCarthaigh, AWS Builders Library', why: 'A concrete technique for shrinking blast radius so redundancy is not defeated by shared fate.', free: true },
    { title: 'The Amazon Builders Library', url: 'https://aws.amazon.com/builders-library/', type: 'article', author: 'Amazon', why: 'Practitioner articles on availability, static stability and avoiding correlated failures.', free: true },
    { title: 'Azure Architecture Center: Bulkhead pattern', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/bulkhead', type: 'docs', author: 'Microsoft', why: 'Vendor-neutral patterns for isolating failures, a good bridge from the maths to the design.', free: true }
  ],
  viz: ['availability-calculator']
});
