SDH.addTopic({
  id: "sde2-vs-sde1-vs-sde3",
  track: "toolkit",
  kind: "cheatsheet",
  title: "SDE-1 vs SDE-2 vs SDE-3: Where the Bar Moves",
  subtitle: "One prompt, answered three times, so you can hear the difference between levels and know which habits to add next",
  level: 1,
  minutes: 30,
  importance: 2,
  tags: ["interview", "leveling", "sde2", "calibration"],
  prereqs: ["sde2-expectations"],
  related: ["mock-interview-playbook", "common-mistakes", "tradeoff-thinking", "final-week-revision", "cs-url-shortener"],
  summary: "The difference between levels is rarely the list of components on the board. It is how much of the problem you define yourself, how far down you can go, what you own without being asked and how you weigh trade-offs. This page lays out that ladder across six behaviours, answers the same URL shortener prompt at SDE-1, SDE-2 and SDE-3 depth, and explains how interviewers calibrate.",
  sections: [
    {
      id: "why-levels",
      title: "Same prompt, different interview",
      blocks: [
        { t: "p", text: "A company often hands the same design prompt to candidates at different levels. 'Design a URL shortener' can be a gentle first round for a new graduate and a demanding conversation for a senior. What changes is not the question but what counts as a good answer: how much ambiguity you are expected to resolve yourself, how deep you must go, and how far beyond the happy path you are expected to look without prompting." },
        { t: "p", text: "[[sde2-expectations]] describes the eight-dimension rubric and a compact level comparison. This page does something different: it makes the levels **audible**, by writing out what a candidate at each level actually says. Read the three answers to the same prompt, then the calibration notes, and you should be able to hear which level your own mock answers sound like." },
        { t: "callout", kind: "warn", title: "Levels are not standardised", text: "Titles and level codes differ widely. Some companies use SDE I, II and III; others use numeric levels (for example, L3 to L5 or E3 to E5 are often quoted as rough counterparts), and Indian product companies and startups may use 'SDE-2' for quite different scopes. Years of experience are only loosely correlated with level. Interview loops change over time. Treat everything here as a directional model, and ask your recruiter what the design round is meant to assess." },
        { t: "diagram", dir: "LR", caption: "A directional ladder. Each step keeps the previous behaviours and adds new ones.",
          nodes: [
            { id: "s1", label: "SDE-1", kind: "user", sub: "executes a clear design" },
            { id: "s2", label: "SDE-2", kind: "service", sub: "owns a system" },
            { id: "s3", label: "SDE-3 / Senior", kind: "gateway", sub: "owns the problem" },
            { id: "a1", label: "Knows the blocks", kind: "cache" },
            { id: "a2", label: "Justifies with numbers", kind: "queue" },
            { id: "a3", label: "Shapes scope and risk", kind: "db" }
          ],
          edges: [
            { from: "s1", to: "s2", label: "+ drives, trades off" }, { from: "s2", to: "s3", label: "+ frames, mitigates" },
            { from: "s1", to: "a1" }, { from: "s2", to: "a2" }, { from: "s3", to: "a3" }
          ] }
      ]
    },
    {
      id: "ladder",
      title: "The ladder across six behaviours",
      blocks: [
        { t: "table", head: ["Behaviour", "SDE-1 signal", "SDE-2 signal", "SDE-3 / Senior signal"], rows: [
          ["**Scope**", "Takes the features as given; builds them", "Chooses a realistic subset and says what is out; handles one system end to end", "Decides which problem is worth solving first, and splits it into phases with a reason for the order"],
          ["**Ambiguity**", "Waits for the interviewer to fill gaps, or assumes silently", "Asks decision-relevant questions, states assumptions and moves on", "Surfaces ambiguity others miss (who pays for abuse, what 'available' means) and proposes a default"],
          ["**Depth**", "Names components and what they do", "Explains how the hard component works, including its failure and a concrete alternative", "Goes several levels down on demand, including operational behaviour, migration and data repair"],
          ["**Ownership**", "Designs the happy path", "Brings up failures, duplicates, hot keys and monitoring unprompted", "Designs rollout, blast radius, on-call load, cost and the evolution over years"],
          ["**Trade-off reasoning**", "'I would use X'", "'X because R; costs C; Y if Q'", "Compares options against business constraints (time, team, cost, risk) and can argue for the boring choice"],
          ["**Communication**", "Answers questions; may go silent", "Leads the structure, narrates, uses hints", "Steers a two-way discussion, checks alignment, summarises decisions and open risks"]
        ], caption: "Read the SDE-2 column as the floor you need, and the SDE-3 column as what makes an SDE-2 candidate look strong. Attempting SDE-3 breadth while missing SDE-2 basics is a poor trade." },
        { t: "p", text: "The jump from SDE-1 to SDE-2 is mostly **initiative and justification**: you stop answering and start driving. The jump from SDE-2 to SDE-3 is mostly **framing and risk**: you stop solving the stated problem and start questioning its shape and consequences. Depth matters at every step, but depth without either of these reads as trivia." },
        { t: "callout", kind: "sde2", title: "The one-sentence test", text: "Cover the interviewer's lines in your transcript. If your answer still makes sense as a coherent design with reasons, you are at least driving like an SDE-2. If it collapses into replies to questions, you are still being led." }
      ]
    },
    {
      id: "answer-sde1",
      title: "The same prompt at SDE-1 depth",
      blocks: [
        { t: "p", text: "Prompt: **'Design a URL shortener.'** The answer below is a perfectly reasonable SDE-1 performance. It is correct and clear. It is also mostly reactive: the interviewer had to supply several of the good ideas." },
        { t: "code", lang: "text", code: "Candidate: We need two APIs: one to create a short URL and one to redirect.\n           I will have a web server, and a database table with short_code and long_url.\n           To create the short code I can take an auto-increment id and encode it in base62.\nInterviewer: What if there is a lot of traffic?\nCandidate: We can add more web servers behind a load balancer, and a cache like Redis so\n           we do not hit the database every time.\nInterviewer: What if the database goes down?\nCandidate: We would have replicas." },
        { t: "diagram", dir: "LR", caption: "A typical SDE-1 board: the components are right and unexplained.",
          nodes: [
            { id: "c", label: "Client", kind: "client" }, { id: "lb", label: "Load balancer", kind: "lb" },
            { id: "s", label: "Web servers", kind: "service" }, { id: "r", label: "Redis", kind: "cache" }, { id: "db", label: "Database", kind: "db" }
          ],
          edges: [ { from: "c", to: "lb" }, { from: "lb", to: "s" }, { from: "s", to: "r" }, { from: "s", to: "db" } ] },
        { t: "p", text: "What an interviewer records: knows the basic building blocks, id encoding and caching; did not ask about scale or features; no estimate; failure and trade-offs only after prompting. For an SDE-1 round (where many companies use a lighter design round, or none at all) this can pass. For SDE-2 it usually does not." }
      ]
    },
    {
      id: "answer-sde2",
      title: "The same prompt at SDE-2 depth",
      blocks: [
        { t: "p", text: "Same prompt. Notice that the candidate scopes, computes, decides and raises problems before anyone asks. The full treatment of the design is in [[cs-url-shortener]]; here the point is the shape of the reasoning." },
        { t: "code", lang: "text", code: "Candidate: Before drawing: do links expire, do we need custom aliases, and is click analytics\n           in scope? I will assume 100 million new links a month, 100 reads per write, links\n           kept 5 years, redirect p99 under 100 ms, and analytics that may lag by minutes." },
        { t: "calc", title: "Estimates the candidate says aloud", lines: [
          { label: "Writes", expr: "100M / ~2.6M seconds per month", result: "~40 per second" },
          { label: "Reads (100:1)", expr: "40 x 100", result: "~4,000 per second average" },
          { label: "Peak", expr: "about 3x average", result: "~12,000 per second" },
          { label: "Stored links in 5 years", expr: "100M x 12 x 5", result: "6 billion" },
          { label: "Storage", expr: "6B x ~500 bytes", result: "~3 TB before replication" },
          { label: "Code length", expr: "62^7", result: "~3.5 trillion, so 7 characters is plenty" }
        ], note: "Conclusion said aloud: writes are trivial, reads are what matter; 3 TB is past a comfortable single node, so plan for sharding by short code; a cache will absorb most reads." },
        { t: "code", lang: "text", code: "Candidate: POST /links {long_url, alias?, ttl?} with an idempotency key; GET /{code} returns a\n           302 so we can count clicks and change targets later. A 301 would cut load because\n           browsers cache it, but we would lose analytics and control.\n\n           Ids: a counter in one database is a bottleneck, so each app server leases a block of\n           1,000 ids from an allocator and encodes them in base62. The cost is gaps if a\n           server crashes, which does not matter here. The alternative, hashing the long URL,\n           needs collision handling.\n\n           Reads go through cache-aside with a TTL. Storage is a key-value store sharded by\n           code, replicated across zones. Click events go to a log and are aggregated later,\n           so redirects never wait on analytics.\n\n           Failure: if the cache cluster dies, the database takes all 12,000 reads, so I\n           coalesce concurrent misses and keep a small in-process cache. If the allocator is\n           down, servers still have their leased block for a while." },
        { t: "diagram", dir: "LR", caption: "The SDE-2 board: read and write paths, asynchronous analytics, and an explicit id allocator.",
          nodes: [
            { id: "c", label: "Client", kind: "client" }, { id: "lb", label: "Load balancer", kind: "lb" },
            { id: "app", label: "App servers", kind: "service", sub: "leased id blocks" }, { id: "al", label: "ID allocator", kind: "cron" },
            { id: "cache", label: "Cache", kind: "cache", sub: "cache-aside" }, { id: "kv", label: "Sharded KV", kind: "db", sub: "replicated" },
            { id: "log", label: "Click log", kind: "queue" }, { id: "agg", label: "Aggregator", kind: "worker" }
          ],
          edges: [
            { from: "c", to: "lb" }, { from: "lb", to: "app" }, { from: "app", to: "al", label: "lease ids" },
            { from: "app", to: "cache", label: "read" }, { from: "app", to: "kv", label: "miss / write" },
            { from: "app", to: "log", label: "async", dashed: true }, { from: "log", to: "agg", dashed: true }
          ] },
        { t: "p", text: "What an interviewer records: drove from scope to failure; numbers led to decisions; compared alternatives (301 vs 302, leased ids vs hashing) with costs; raised cache failure unprompted. Gaps a follow-up might probe: hot-key handling for a viral link, abuse, and how to reshard. A solid SDE-2 handles those when asked and does not need them all volunteered." }
      ]
    },
    {
      id: "answer-sde3",
      title: "The same prompt at SDE-3 depth",
      blocks: [
        { t: "p", text: "The SDE-3 answer contains everything in the SDE-2 answer, usually faster, and then spends its extra time on what the problem really costs. The components barely change. The questions do." },
        { t: "code", lang: "text", code: "Candidate: A shortener is mostly a trust and reliability product: once a link is printed on\n           packaging it must resolve for years. So I would like to agree what we promise. Is\n           this for internal marketing links or a public service? Public means abuse\n           (phishing, malware) is a first-class requirement, not an afterthought.\n\n           Phase one: single region, multi-zone, managed key-value store, redirects and\n           creation. That ships in weeks. Phase two: analytics pipeline and abuse scanning.\n           Phase three: multi-region reads, only if latency data or a regional-outage\n           requirement justifies the cost.\n\n           For multi-region: redirects are read-only and tolerate replication lag, so I\n           serve them from the nearest region. For creation I would not run active-active\n           writes on a shared id space; each region gets a disjoint id range, which removes\n           conflicts. Custom aliases are the exception: uniqueness needs one owner, so those\n           writes go to a home region.\n\n           The riskiest operation is resharding the link table with live traffic. I would\n           start with many logical shards, so moving them is a data copy and a routing\n           change, with dual-read verification before cutover.\n\n           SLOs: redirect availability 99.95 percent, p99 100 ms. I would alert on error\n           budget burn, not CPU. Cost is dominated by read traffic, so edge caching with a\n           short TTL is the lever, traded against slower takedown of malicious links." },
        { t: "diagram", dir: "LR", caption: "The SDE-3 additions: regional read paths, id ranges per region, abuse scanning and safe takedown.",
          nodes: [
            { id: "u", label: "Users", kind: "user" }, { id: "edge", label: "Edge cache", kind: "cdn", sub: "short TTL" },
            { id: "ra", label: "Region A service", kind: "service", sub: "id range A" }, { id: "rb", label: "Region B service", kind: "service", sub: "id range B" },
            { id: "da", label: "Store A", kind: "db" }, { id: "db", label: "Store B", kind: "db" },
            { id: "scan", label: "Abuse scanner", kind: "worker" }
          ],
          edges: [
            { from: "u", to: "edge" }, { from: "edge", to: "ra" }, { from: "edge", to: "rb" },
            { from: "ra", to: "da" }, { from: "rb", to: "db" }, { from: "da", to: "db", label: "replicate", bidir: true },
            { from: "scan", to: "da", label: "flag" }, { from: "scan", to: "edge", label: "purge", dashed: true }
          ] },
        { t: "p", text: "What an interviewer records: reframed the problem around its real risk; proposed phased delivery; handled multi-region without hand-waving; identified operational hazards (resharding, takedown delay versus cache cost). Notice the candidate also argued for less: single region first. Restraint is a senior signal." }
      ]
    },
    {
      id: "follow-ups",
      title: "The same follow-up, answered three ways",
      blocks: [
        { t: "table", head: ["Follow-up", "SDE-1 answer", "SDE-2 answer", "SDE-3 answer"], rows: [
          ["One link goes viral. What happens?", "Add more servers", "One key lands on one shard and one cache node: replicate the hot key, add an in-process cache, coalesce misses ([[cache-pitfalls]])", "Also: detect hot keys automatically, push that redirect to the edge, and keep the ability to purge it quickly if it turns malicious"],
          ["The cache goes down.", "Restart it", "The database takes the full read load; size for it or shed load, warm the cache, coalesce requests", "Also: rehearse it, set capacity headroom against cost, consider a tiered cache and a staged warm-up so recovery does not cause a second outage"],
          ["Why not a relational database?", "NoSQL is faster", "Access is by key only and volume needs sharding; a relational store also works at this scale if I shard by code, at more operational effort", "Choose what the team can operate; a managed relational service is fine at this size and keeps constraints for aliases; revisit when write volume demands it"],
          ["How would you delete a user's links for privacy?", "Delete the rows", "Delete by user index, invalidate cache entries, and handle analytics events separately", "Also: state the propagation window across replicas, caches, logs and backups, and make deletion auditable"]
        ], caption: "Same questions, rising scope of consequence." },
        { t: "p", text: "A pattern worth copying: the stronger answers do not just name a mechanism, they name the **next failure** that the mechanism introduces. Replicating a hot key creates an invalidation problem; the edge cache creates a takedown problem. Saying so is what [[tradeoff-thinking]] looks like in practice." }
      ]
    },
    {
      id: "calibration",
      title: "How interviewers calibrate",
      blocks: [
        { t: "p", text: "Interviewers generally score against the level you are being considered for, not an absolute scale. Scorecards differ, but the mechanics are broadly similar in companies with structured loops: each interviewer records evidence and a rating per dimension, then the group (sometimes a committee or bar raiser) combines rounds into a hire decision and a level. Exact procedures vary by company, so ask your recruiter rather than relying on generalisations." },
        { t: "steps", title: "What tends to happen in the debrief", items: [
          { title: "Evidence first", text: "Interviewers cite behaviours: 'estimated 4k reads and used it to justify caching', 'did not mention failure until asked'. Behaviours you did not say aloud do not exist in the debrief." },
          { title: "Level check", text: "The question is 'does this look like someone at this level', not 'did they get the design right'. A clean, well-justified simple design often beats a sprawling one." },
          { title: "Borderline cases", text: "If design is weak but coding is strong, some companies offer a lower level (a down-level) instead of rejecting. A strong design round is often what supports a higher level." },
          { title: "Prompt-adjusted expectations", text: "An interviewer who gives many hints scores what you did before and after each hint. Using a hint well is positive; needing it for every step is not." }
        ] },
        { t: "table", head: ["Borderline pattern", "Likely reading", "What would tip it up"], rows: [
          ["Correct design, no trade-offs stated", "Knows patterns, cannot yet justify; leans junior", "One alternative and cost per major choice"],
          ["Great depth on one component, no end-to-end flow", "Specialist instinct; incomplete ownership", "Walk a request through the whole system first"],
          ["Broad and fluent, shallow on every follow-up", "Possibly memorised", "Go two levels down on one component with numbers"],
          ["Strong reasoning, ran out of time", "Capable but poor prioritisation", "State a time budget and cut scope explicitly"],
          ["Over-designs for a small problem", "Poor calibration; a risk in real teams", "Tie each component to a number that forces it"]
        ], caption: "Common borderline outcomes and the smallest change that moves them." },
        { t: "callout", kind: "interview", title: "You cannot be penalised for simple", text: "A candidate who says 'at 50 writes per second this is one database; here is how it would evolve at 100x' shows SDE-3 judgement. Many candidates feel they must add complexity to look senior, and it usually does the opposite." }
      ]
    },
    {
      id: "move-up",
      title: "Moving up one step",
      blocks: [
        { t: "h", text: "From SDE-1 habits to SDE-2" },
        { t: "list", items: [
          "Open every mock with three decision-relevant questions and written assumptions ([[requirements-gathering]]).",
          "Finish every estimate with a 'so' sentence ([[back-of-envelope]]).",
          "For each major component, say one alternative and its cost ([[tradeoff-cheat-sheet]]).",
          "Before the end, walk 'what if this dies, slows or duplicates' over the board ([[failure-modes-spof]], [[idempotency-exactly-once]]).",
          "Pick the hardest sub-problem yourself and say why it is the hardest ([[pattern-to-problem-map]])."
        ] },
        { t: "h", text: "From SDE-2 habits toward SDE-3" },
        { t: "list", items: [
          "State what you would ship first and what you would deliberately defer, with the trigger that would bring it in.",
          "Attach an SLO and an alert to the design ([[slo-sla-sli]]), and name what the on-call engineer would see first.",
          "Explain how you would change the system without downtime: dual writes, backfill, verification, cutover ([[deployment-strategies]], [[resharding-hotspots]]).",
          "Weigh team and cost as well as throughput: who operates this, what it costs at 10x, what is bought rather than built.",
          "Find the business consequence of each failure: lost money, lost trust, legal exposure."
        ] },
        { t: "p", text: "Practise both sets in mocks, scoring with the rubric in [[mock-interview-playbook]]. A useful exercise: answer one prompt three times, deliberately at each level, then keep the SDE-3 habits that you could produce without extra time." }
      ]
    },
    {
      id: "pitfalls",
      title: "Level-related mistakes",
      blocks: [
        { t: "list", items: [
          "**Performing seniority.** Dropping multi-region, event sourcing and service mesh into a small problem reads as poor judgement, not maturity. See [[common-mistakes]].",
          "**Waiting to be asked.** Knowing failure handling but not mentioning it earns little; say it before the prompt arrives.",
          "**Treating level as years.** Interviewers assess evidence in the room; strong reasoning from a two-year engineer is noticed, and vague answers from a ten-year engineer are too.",
          "**Faking experience.** 'In production we saw...' invites detailed follow-ups. Reason from principles and say what you have actually done.",
          "**Skipping the basics to reach for senior topics.** Phased rollout talk without a coherent data model is a red flag, not a promotion."
        ] }
      ]
    }
  ],
  takeaways: [
    "Levels differ mainly in initiative, justification, depth and how far you look beyond the happy path, not in the list of components.",
    "SDE-1 builds a clear design when guided; SDE-2 drives it, justifies with numbers and raises failures; SDE-3 shapes the problem, phases delivery and weighs operational and business risk.",
    "The same URL shortener answer changes most in the questions asked and the consequences named, not in the boxes.",
    "Strong answers name the next problem a mechanism creates, such as invalidation from replicating a hot key.",
    "Interviewers score evidence you said aloud against the level in question; a simple, justified design beats an over-built one.",
    "Company level names and expectations vary, so confirm what the round assesses with your recruiter.",
    "To move up, practise specific habits: 'so' sentences, alternatives with costs, failure walks, then phasing, SLOs and safe migrations."
  ],
  interviewQuestions: [
    { q: "Your design is complete and correct. What would you add to show more senior judgement in the remaining five minutes?", level: "SDE-2", hint: "Think about delivery order, operability and the riskiest operation, not more components.",
      answer: ["State what you would ship first and what you would defer, with the measurable trigger for adding it.", "Name the SLO, the two or three metrics and the alert that protects it.", "Identify the riskiest future change (resharding, schema migration) and how you would do it without downtime.", "Summarise the main trade-off you accepted and the condition that would reverse it."] },
    { q: "How is a strong SDE-2 answer to 'design a news feed' different from a strong SDE-3 answer?", level: "SDE-3", hint: "Same hybrid fan-out; compare what each volunteers about consequences.",
      answer: ["Both should cover requirements, estimates, hybrid fan-out, timeline cache and pagination ([[cs-news-feed]]).", "SDE-2 justifies the push or pull choice with follower distribution and handles celebrity, cache failure and duplicates when they arise.", "SDE-3 also phases the delivery, discusses cost of timeline storage, inactive-user optimisation, ranking pipeline boundaries, backfill when the threshold changes and the SLOs and on-call signals.", "SDE-3 challenges the requirement where it is costly, such as strict ordering across all sources."] },
    { q: "An interviewer says your design is over-engineered. How do you respond?", level: "SDE-2", hint: "Agree with the principle, tie components to numbers, remove what the numbers do not force.",
      answer: ["Acknowledge it: 'Let me check each component against the load I estimated.'", "Keep what a number or requirement forces, say which; remove or defer the rest.", "Show the simplified design and state the trigger that would reintroduce each removed piece.", "Do not defend complexity just because you drew it."] }
  ],
  quiz: [
    { q: "Two candidates draw the same boxes for a URL shortener. Candidate A adds the cache when asked about load. Candidate B computes read QPS first and adds the cache because a single store would struggle at peak. What is the main level signal?", options: ["B reasons proactively from numbers, which is an SDE-2 signal", "A is stronger because they waited for the requirement", "No difference, since the diagram is identical", "B is SDE-3 because they used a cache"], answer: 0, explain: "The diagram is not the evidence; the reasoning is. B derived the choice from an estimate before being prompted. A reacted. Using a cache is not itself a senior signal." },
    { q: "Which addition to a finished shortener design is most typical of SDE-3 judgement?", options: ["Adding Kafka, Cassandra and a service mesh", "Proposing a phased plan: single region first, multi-region only if latency or outage requirements justify it", "Listing five more databases that could be used", "Using a shorter code of 5 characters"], answer: 1, explain: "Phasing with explicit triggers shows judgement about cost and risk. Adding technology or listing products without a need is the opposite of seniority, and a 5-character code reduces the keyspace without a reason." },
    { q: "An SDE-2 candidate replicates a hot key across several cache nodes. What would make the answer stronger?", options: ["Saying 'it is solved' and moving on", "Adding a second load balancer", "Switching to a relational database", "Naming the consequence: updates or takedowns must now invalidate every replica, and saying how (short TTL or purge)"], answer: 3, explain: "Strong answers name the next problem created by their fix. A second load balancer and a database switch do not address invalidation, and declaring it solved invites the follow-up." },
    { q: "A candidate with solid coding rounds gives a passive design round: correct, but only in response to questions. What outcome is plausible at some companies?", options: ["Automatic strong hire at a higher level", "The design round is ignored", "A lower-level offer (down-level) rather than a clear hire at the target level", "Guaranteed rejection everywhere"], answer: 2, explain: "Down-levelling is a practice some companies use when the evidence matches a lower level. It is not universal, so outcomes such as guaranteed rejection or ignoring the round are overstated." },
    { q: "A candidate asked to design an internal tool used by 200 people proposes multi-region active-active. How is this usually read?", options: ["As poor calibration: the requirement does not justify the cost and complexity", "As senior thinking about availability", "As correct by default", "As irrelevant"], answer: 0, explain: "Seniority shows in matching the design to the need. Proposing expensive machinery without a requirement signals the opposite. Asking whether regional outage tolerance is required would be a good move." }
  ],
  flashcards: [
    { front: "Core difference SDE-1 to SDE-2", back: "Initiative and justification: you drive the interview and back choices with requirements, numbers and costs." },
    { front: "Core difference SDE-2 to SDE-3", back: "Framing and risk: you shape the problem, phase delivery and reason about operations, cost and evolution." },
    { front: "Are level names standard across companies?", back: "No. SDE I/II/III, numeric levels and startup titles map only roughly; ask the recruiter what the round assesses." },
    { front: "What do interviewers record?", back: "Evidence you said or drew. Unspoken knowledge does not count in the debrief." },
    { front: "A sign you are being led", back: "Remove the interviewer's lines from the transcript and your design no longer hangs together." },
    { front: "How to look senior without adding boxes", back: "State what ships first, what is deferred and why, plus SLOs, alerts and safe migration." },
    { front: "Why name the next failure after a fix?", back: "Every mechanism creates a new cost (invalidation, staleness, complexity); naming it shows real understanding." },
    { front: "What is a down-level?", back: "An offer at a lower level when evidence suggests the candidate is not yet at the target level; practice varies by company." }
  ],
  resources: [
    { title: "StaffEng", url: "https://staffeng.com/", type: "article", author: "Will Larson and contributors", why: "Stories and essays on scope and ownership beyond senior; read to understand what the upper end of the ladder values.", free: true },
    { title: "Engineering Ladders", url: "https://www.engineeringladders.com/", type: "article", why: "A public example of a multi-axis career framework; useful for seeing how scope and influence are described per level.", free: true },
    { title: "Google SRE Book: Table of Contents", url: "https://sre.google/sre-book/table-of-contents/", type: "book", author: "Google SRE", why: "Source material for the operational thinking (SLOs, overload, rollouts) that distinguishes more senior answers.", free: true },
    { title: "Levels.fyi", url: "https://www.levels.fyi/", type: "tool", why: "Community-reported comparison of level names across companies; use it as a rough guide only.", free: true }
  ]
});
