SDH.addTopic({
  id: "interview-framework",
  track: "start",
  kind: "concept",
  title: "The 45-Minute Interview Framework",
  subtitle: "A repeatable minute-by-minute structure that keeps you calm, on time and visibly in control",
  level: 1,
  minutes: 30,
  importance: 3,
  tags: ["interview", "framework", "time-management", "communication"],
  prereqs: ["sde2-expectations"],
  related: ["requirements-gathering", "back-of-envelope", "tradeoff-thinking", "mock-interview-playbook", "common-mistakes"],
  summary: "Under interview stress, improvisation fails and rehearsed structure wins. This topic gives a seven-stage, minute-budgeted framework, the exact things to say at each stage, a fully scripted miniature example, and playbooks for interruptions, hints and the moment you get stuck.",
  sections: [
    {
      id: "intuition",
      title: "Why a framework: nerves eat improvisation",
      blocks: [
        { t: "p", text: "A pilot does not rely on memory and inspiration during take-off. They run a checklist, because under pressure the brain narrows, forgets and skips steps. A system design interview creates the same pressure: a stranger, a whiteboard, a clock and an open-ended problem. Candidates who improvise typically do one of three things. They sprint into drawing, they stall on a blank board, or they fall in love with one component and spend 30 minutes on it." },
        { t: "p", text: "A framework is a checklist for your own behaviour. It answers 'what do I do next?' so your working memory is free for the interesting question, 'what is the right design?'. It also makes you *predictable* in a good way. The interviewer can follow your plan, see you executing it and relax, which gives you more latitude when you go deep." },
        { t: "p", text: "There is no official framework, and none of the popular ones are magic. What matters is that yours is **explicit, time-boxed and rehearsed until boring**. The version below is deliberately generic so it works for any of the HLD problems in the case-studies track, from [[cs-url-shortener]] to [[cs-payment-system]]." },
        { t: "callout", kind: "analogy", title: "A recipe, not a script", text: "A recipe tells you the order (sear, then deglaze, then reduce) and the timings, but you still taste and adjust. The framework fixes order and time budget; the content of each step is yours, and you adapt when the interviewer redirects." }
      ]
    },
    {
      id: "how-it-works",
      title: "The framework: seven stages with a minute budget",
      blocks: [
        { t: "p", text: "The budget below assumes a 45-minute slot with about 40 minutes of real design time after introductions. If your round is 60 minutes, scale each stage by roughly 1.3 and give the extra time to the deep dive. The percentages matter more than the minutes: **over-investing early is the most common way to run out of time**." },
        { t: "table", head: ["#", "Stage", "Minutes", "Cumulative", "Output on the board"], rows: [
          ["1", "Clarify requirements and scope", "5", "0-5", "FR list, NFR list, out-of-scope list, assumptions"],
          ["2", "Estimate scale", "4", "5-9", "QPS, peak, storage, bandwidth, and what they imply"],
          ["3", "API and core data model", "5", "9-14", "3-6 endpoints, 2-4 entities/tables with keys"],
          ["4", "High-level design", "10", "14-24", "Component diagram, one write path, one read path"],
          ["5", "Deep dive(s)", "12", "24-36", "One or two hard sub-problems with options and a choice"],
          ["6", "Failures, scale, bottlenecks", "5", "36-41", "Single points of failure, 10x scale, mitigations"],
          ["7", "Wrap-up and trade-offs", "3-4", "41-45", "Summary, what you would improve, open questions"]
        ], caption: "Minute budget for a 45-minute round. Commit it to the corner of the board in the first minute so both of you can see it." },
        { t: "diagram", dir: "LR", caption: "The seven stages and the checkpoint after each: a short 'does this match what you had in mind?' keeps the interviewer aligned.",
          nodes: [
            { id: "s1", label: "1. Clarify", kind: "user", sub: "5 min" },
            { id: "s2", label: "2. Estimate", kind: "cron", sub: "4 min" },
            { id: "s3", label: "3. API + data", kind: "gateway", sub: "5 min" },
            { id: "s4", label: "4. High-level", kind: "service", sub: "10 min" },
            { id: "s5", label: "5. Deep dive", kind: "db", sub: "12 min" },
            { id: "s6", label: "6. Failures", kind: "queue", sub: "5 min" },
            { id: "s7", label: "7. Wrap-up", kind: "client", sub: "3-4 min" }
          ],
          edges: [
            { from: "s1", to: "s2" }, { from: "s2", to: "s3" }, { from: "s3", to: "s4" },
            { from: "s4", to: "s5" }, { from: "s5", to: "s6" }, { from: "s6", to: "s7" },
            { from: "s5", to: "s4", label: "interviewer redirect", dashed: true }
          ] },
        { t: "h", text: "Stage 1: Clarify requirements (5 min)" },
        { t: "p", text: "Goal: turn a one-line prompt into a bounded problem. Ask about users and use cases (who, doing what), the **core features** (limit to three to five), scale (users, requests, data), and non-functional needs (latency, availability, consistency, durability). Then write the lists down and state your assumptions aloud. [[requirements-gathering]] has the full checklist." },
        { t: "callout", kind: "interview", title: "What to say", text: "\"I will start by clarifying scope. Core features I think we need are A, B and C; I will treat D and E as out of scope unless you want them. For scale I will assume 50 million daily users and about a 100:1 read-to-write ratio. For non-functional needs I care most about low read latency and availability; short staleness is acceptable. Does that sound right?\"" },
        { t: "h", text: "Stage 2: Estimate scale (4 min)" },
        { t: "p", text: "Goal: produce three or four numbers and say what they imply. Typically average QPS, peak QPS, storage over five years and bandwidth. Round aggressively (86,400 seconds is about 100,000). End with a statement of consequence: 'about 12 thousand reads per second at peak means a cache is worthwhile, but one database replica set can handle writes, so I will start unsharded and keep sharding as the growth path.' The method is in [[back-of-envelope]] and the reference numbers in [[numbers-every-engineer-knows]]." },
        { t: "callout", kind: "interview", title: "What to say", text: "\"Let me do a quick estimate. 50 million DAU at 10 reads a day each is 500 million reads a day, roughly 6,000 per second on average, and about 3x that at peak, so around 18,000. Writes are 1 percent of that, so about 60 a second. Storage is small. The takeaway is that reads dominate, so a cache and read replicas matter more than sharding right now.\"" },
        { t: "h", text: "Stage 3: API and data model (5 min)" },
        { t: "p", text: "Goal: define the contract so that later design has something concrete to serve. List endpoints with method, path, key parameters and the response shape; mention authentication, pagination and idempotency where relevant. Then sketch two to four entities with primary keys and the main access pattern. If the interviewer is mainly interested in architecture, keep this tight. See [[rest-api-design]] and [[api-design-best-practices]]." },
        { t: "h", text: "Stage 4: High-level design (10 min)" },
        { t: "p", text: "Goal: a diagram that serves the requirements, and a demonstration that it works. Start with the simplest design that meets the functional requirements, then walk one write request and one read request through it, naming each hop. Introduce components only when a requirement or number demands them: a load balancer ([[load-balancing]]) because there are many servers; a cache ([[caching-fundamentals]]) because reads dominate; a queue ([[message-queues]]) because a slow dependency must not block the user." },
        { t: "diagram", dir: "LR", caption: "A typical skeleton you grow from: draw this first, then add only what the numbers justify.",
          nodes: [
            { id: "c", label: "Client", kind: "client" },
            { id: "lb", label: "Load balancer", kind: "lb" },
            { id: "app", label: "App servers", kind: "service", sub: "stateless" },
            { id: "cache", label: "Cache", kind: "cache" },
            { id: "db", label: "Primary DB", kind: "db" },
            { id: "rep", label: "Read replicas", kind: "db" },
            { id: "q", label: "Queue", kind: "queue" },
            { id: "w", label: "Workers", kind: "worker" }
          ],
          edges: [
            { from: "c", to: "lb" }, { from: "lb", to: "app" }, { from: "app", to: "cache", label: "read" },
            { from: "app", to: "db", label: "write" }, { from: "db", to: "rep", label: "replicate", dashed: true },
            { from: "app", to: "rep", label: "cache miss" }, { from: "app", to: "q", label: "async work" }, { from: "q", to: "w" }
          ] },
        { t: "h", text: "Stage 5: Deep dive (12 min)" },
        { t: "p", text: "Goal: demonstrate depth where it counts. Either the interviewer will pick an area, or you propose: 'The hardest part here is X. Can I go deep on it?' Compare two or three options, give each a cost, and choose. This is the stage where most of the 'hire' or 'no hire' evidence is collected, so protect the time. See [[tradeoff-thinking]] for how to compare out loud." },
        { t: "h", text: "Stage 6: Failures, scale and bottlenecks (5 min)" },
        { t: "p", text: "Goal: show that you think about the world where things break. Walk the diagram asking, for each box, 'what if this dies, is slow, or sends me garbage?' Cover single points of failure, retries and duplicates, overload, and what changes at 10x. Many candidates sprinkle this through the earlier stages and then recap here in a minute; that is fine and often better." },
        { t: "h", text: "Stage 7: Wrap-up (3-4 min)" },
        { t: "p", text: "Goal: close cleanly. Summarise the design in three sentences, name two or three trade-offs you made and one thing you would do with more time (monitoring, a migration plan, cost review). Ask if the interviewer wants anything revisited. A crisp ending is remembered." },
        { t: "callout", kind: "tip", title: "Write the plan on the board", text: "In the first minute, put a compact outline in a corner: Req, Est, API, HLD, Deep, Fail. Cross items off as you go. It keeps you honest about time, and it shows the interviewer the map." }
      ]
    },
    {
      id: "example",
      title: "A fully scripted miniature example",
      blocks: [
        { t: "p", text: "Here is a compressed run of the framework on a deliberately small prompt: **'Design a service that gives each user a unique short link for a URL.'** Real interviews are longer; this transcript shows the *rhythm* and wording of each stage. Candidate lines are quoted as they would be spoken." },
        { t: "sequence", caption: "Condensed run-through. Each arrow is a speaking turn; notes show the stage and the signal being sent.",
          actors: [{ id: "c", label: "Candidate" }, { id: "i", label: "Interviewer" }],
          steps: [
            { from: "c", to: "i", text: "Plan: requirements, estimate, API, design, deep dive, failures. OK?", note: "Stage 0: announce the map" },
            { from: "c", to: "i", text: "Features: create short link, redirect. Custom alias and analytics out of scope?", note: "Stage 1: scope" },
            { from: "i", to: "c", text: "Yes, ignore analytics. Assume 100M new links a month, 10:1 reads." },
            { from: "c", to: "i", text: "Latency under 100 ms on redirect; high availability; links never reused, links may be stale for seconds.", note: "Stage 1: NFRs and assumptions" },
            { from: "c", to: "i", text: "100M per month is about 40 writes/s, 400 reads/s, peak ~1,200. Tiny. 5 years of links is about 6B rows at ~500 B = ~3 TB.", note: "Stage 2: estimate with consequence" },
            { from: "c", to: "i", text: "POST /links {url} returns {code}; GET /{code} returns 301/302.", note: "Stage 3: API" },
            { from: "c", to: "i", text: "One table: code (PK), url, created_at. Key-value access pattern.", note: "Stage 3: data model" },
            { from: "c", to: "i", text: "LB, stateless app servers, cache for hot codes, DB with replicas. Walking the write then the read.", note: "Stage 4: HLD" },
            { from: "i", to: "c", text: "How do you generate the code without collisions?", note: "Interviewer picks the deep dive" },
            { from: "c", to: "i", text: "Options: hash and truncate, random with retry, counter encoded in base62. Compare, choose counter ranges.", note: "Stage 5: options, cost, decision" },
            { from: "c", to: "i", text: "Failures: counter service dies, cache cold start, DB failover. Mitigations for each.", note: "Stage 6" }
          ] },
        { t: "h", text: "The same run, as the actual words" },
        { t: "p", text: "**Opening (30 seconds).** \"Thanks. I will clarify scope, do a quick estimate, define the API and data model, sketch the architecture, then go deep on the hardest part, and finish with failures and trade-offs. Does that work?\"" },
        { t: "p", text: "**Requirements (about 3 minutes).** \"Core features: create a short link from a long URL, and redirect from short to long. I will treat custom aliases, expiry and analytics as out of scope; tell me if you want any. Scale: you said 100 million new links a month with a 10-to-1 read ratio. Non-functional: redirects must be fast, under about 100 milliseconds, and highly available because a broken link is a visible failure. A few seconds of staleness is fine, but a code must never point to two different URLs.\"" },
        { t: "p", text: "**Estimate (about 3 minutes).** \"100 million per month is about 3.3 million per day, which divided by 86,400 seconds is roughly 40 writes a second. Reads are 10x, so 400 a second, and peak at 3x gives about 1,200. That is tiny: one database handles that. Storage: 100 million a month for five years is 6 billion links, and at roughly 500 bytes per row that is about 3 terabytes. So my design is not scale-driven; it is driven by availability and by how we generate unique codes.\" The last sentence is the important one: it shows the numbers shaped the plan." },
        { t: "p", text: "**API and data (about 4 minutes).** \"POST /v1/links with a body containing the long URL returns a short code; GET /{code} returns a redirect, 301 if permanent or 302 if we want to keep counting hits, which I will pick later. The one table is code as primary key, long URL, creation time. The access pattern is pure key lookup, so almost any store works; I would start with a relational database for simplicity.\"" },
        { t: "p", text: "**High-level design (about 6 minutes).** \"A load balancer in front of stateless app servers; a cache keyed by code because a few links get most of the traffic; the database with a replica for failover. Write path: the client posts, the app asks the ID generator for a code, stores the row, returns it. Read path: the app checks the cache, on a miss reads the replica, fills the cache, returns the redirect.\"" },
        { t: "p", text: "**Deep dive (about 8 minutes).** \"Code generation is the interesting part. Option one: hash the URL and keep seven characters. Easy and deterministic, but collisions need a retry loop and the same URL always maps to the same code, which may or may not be desired. Option two: a random seven-character base62 string with a unique-constraint retry; simple, and with 62 to the 7th, about 3.5 trillion codes, collisions are rare until the table is very full. Option three: a monotonically increasing counter encoded in base62; no collisions at all but codes are guessable and the counter is a coordination point. I would choose counter ranges: each app server leases a block of, say, a million IDs from a small coordinator, so no per-request coordination and no collisions, and I can add a small random permutation if guessability matters. The cost is a coordinator that must be durable and a few lost IDs when a server dies, which is acceptable because we have trillions.\" See [[cs-url-shortener]] and [[id-generation]]." },
        { t: "p", text: "**Failures (about 3 minutes).** \"If the coordinator is down, servers keep issuing from their leased blocks for a while, and I would run it replicated. If the cache dies, the database absorbs about 400 reads a second, which it can; I would warm the cache gradually. If the primary fails, we promote a replica; some writes in flight may be lost with asynchronous replication, and I would flag that as a trade-off for latency. Retried POSTs could create two codes for one URL, which is harmless here but I would accept an idempotency key if the product needs it.\"" },
        { t: "p", text: "**Wrap-up (1 minute).** \"To summarise: a simple read-heavy, key-value design, with caching for hot links, counter-range IDs to avoid collisions, and replication for availability. Main trade-offs: asynchronous replication against write latency, and guessable IDs against simplicity. With more time I would add rate limiting for abuse, and analytics through a stream.\"" },
        { t: "callout", kind: "sde2", title: "What this transcript did right", text: "It stated a plan, scoped before designing, computed numbers and *drew a conclusion from them*, compared three options with costs, chose one, and spoke about failures without being asked. Nothing in it is advanced; it is simply complete and ordered." }
      ]
    },
    {
      id: "handling",
      title: "Interruptions, hints and redirects",
      blocks: [
        { t: "p", text: "In a real interview you will almost never run the framework undisturbed. The interviewer will interrupt, redirect, add constraints and offer hints. These moments are where the framework pays off, because it gives you a place to return to." },
        { t: "table", head: ["Situation", "What it usually means", "What to do"], rows: [
          ["Interviewer asks a question mid-stage", "They are curious, testing depth, or steering", "Answer concisely, then say 'I will come back to the diagram' and return to your stage; do not abandon your plan unless they redirect explicitly."],
          ["'Let us skip estimation'", "They want to save time for depth, or they trust you", "Agree immediately. State one quick assumption ('I will assume it is read-heavy and large enough to need sharding eventually') and move on."],
          ["'Can you go deeper on X?'", "X is where they want evidence", "Treat as the deep dive now, even if you are in stage 4. Say so: 'Sure, let me go deep on X.' Reallocate time from later stages."],
          ["A leading question: 'What if that database fails?'", "A hint that your design has a gap, or a test of failure thinking", "Do not defend; engage. Name the failure, the impact and a mitigation, and update the diagram."],
          ["'Why not Y?'", "Tests trade-off understanding", "Compare Y with your choice on the criterion that matters, and say when you would pick Y. Do not simply switch to Y."],
          ["New requirement mid-way", "Tests adaptability", "Restate it, say what changes, make the minimum change, state the cost. See [[sde2-expectations]]."],
          ["Long silence from the interviewer", "They are thinking or writing notes", "Keep narrating, or use a checkpoint: 'Shall I go deeper here or move on?'"]
        ], caption: "Interruption playbook. In every case the goal is: stay calm, answer the actual question, and keep the macro-structure alive." },
        { t: "h", text: "How to take a hint gracefully" },
        { t: "p", text: "Hints are gifts. When an interviewer says 'have you thought about what happens when two users book the last seat?', they are pointing at a concurrency issue they expect you to address. Say 'good point, that is a race condition', then solve it. Do not respond with 'I was about to get to that' unless it is true; if you say that, you need to be able to continue immediately with a correct answer." },
        { t: "callout", kind: "warn", title: "Do not interpret a hint as failure", text: "Needing a hint at SDE-2 is not a veto. Needing a hint on every stage is a concern. Accept the first nudge, fix it quickly and reach for the next hard problem yourself; the interviewer will notice." },
        { t: "sequence", caption: "Handling a leading question without losing your place.",
          actors: [{ id: "c", label: "Candidate" }, { id: "i", label: "Interviewer" }],
          steps: [
            { from: "i", to: "c", text: "What if the cache goes down during a flash sale?" },
            { from: "c", to: "i", text: "Good question. The database would take the full read load, about 20x its normal share.", note: "Name the impact with a number" },
            { from: "c", to: "i", text: "Mitigations: run the cache as a replicated cluster, add request coalescing, and shed load with rate limits.", note: "Propose options" },
            { from: "c", to: "i", text: "Cost: more infrastructure and a thundering-herd risk on restart. Let me note it on the board and continue with the API.", note: "State cost, record it, return to the plan" }
          ] }
      ]
    },
    {
      id: "stuck",
      title: "What to do when you are stuck",
      blocks: [
        { t: "p", text: "Everyone gets stuck: a blank mind on how to partition, an unfamiliar domain, a follow-up you do not know. How you get unstuck is itself evaluated. The worst responses are going silent and bluffing. The best are small, explicit moves that restart your reasoning." },
        { t: "steps", title: "A five-move unsticking routine", items: [
          { title: "1. Say what you are doing", text: "'Let me think about this for a moment' is fine for 10 to 20 seconds. Longer silences should be narrated: 'I am weighing sharding by user versus by time.'" },
          { title: "2. Restate the requirement that drives the choice", text: "Most stuck moments dissolve when you reread the constraints. 'The key requirement is low read latency with some staleness allowed, so which options favour that?'" },
          { title: "3. Go to first principles with a simpler version", text: "Solve the one-machine version, then ask what breaks when it is ten machines or ten times the data. That is how most distributed designs are derived." },
          { title: "4. Enumerate options and eliminate", text: "Write three candidate approaches, even weak ones, and cross out what violates a requirement. Elimination is real engineering." },
          { title: "5. Ask, or admit the boundary", text: "'I have not used that technology in production; I believe it works like X, and I would verify. Can we continue with this assumption?' Honest assumptions beat confident errors." }
        ] },
        { t: "callout", kind: "interview", title: "A useful sentence for any gap", text: "\"I do not remember the exact mechanism, so let me reason about what it must do. We need property P under condition C, so a natural approach is Q, and the cost I would expect is R. Does that match how you would think about it?\"" },
        { t: "p", text: "If you have genuinely no idea about a requested component, move sideways to a related one you know and bridge. Asked about a geospatial index you have not used, you might say: 'I know a grid-based approach: split the map into cells, map a location to a cell id, and query neighbouring cells. I believe geohash or quadtrees are refinements of that idea.' Then continue ([[geospatial-indexing]])." }
      ]
    },
    {
      id: "tradeoffs",
      title: "Trade-offs of the framework itself",
      blocks: [
        { t: "p", text: "A framework is a tool, and like any tool it has costs. Knowing when to bend it is part of the SDE-2 signal." },
        { t: "compare", title: "Strict framework vs flexible conversation", items: [
          { name: "Follow it strictly", pros: ["Never forget a stage", "Predictable pacing", "Gives you a recovery path when nervous"], cons: ["Can sound robotic or checklist-driven", "Risks spending time on stages the interviewer does not value"], useWhen: "You are nervous, the prompt is unfamiliar, or the interviewer gives little guidance." },
          { name: "Flex around the interviewer", pros: ["Spends time where signal is being collected", "Feels like a collaboration", "Handles unusual prompts (migration, debugging, scale-up)"], cons: ["Easy to skip estimation or failure handling by accident", "Requires practice to avoid losing structure"], useWhen: "The interviewer clearly redirects, or the problem is not a green-field design." }
        ] },
        { t: "p", text: "A pragmatic rule: **keep the order, flex the duration**. If the interviewer wants to talk about storage for 20 minutes, move your deep dive forward and shorten the later stages, but still touch estimation and failures briefly, even if in one sentence each." },
        { t: "h", text: "Variations by problem type" },
        { t: "list", ordered: false, items: [
          "**Read-heavy consumer products** (feed, URL shortener, video): spend extra time on caching and read scaling ([[cache-strategies]], [[cdn]]).",
          "**Write-heavy or ingestion systems** (metrics, logging, ad clicks): spend extra time on partitioning, queues and storage engines ([[kafka-deep-dive]], [[b-tree-vs-lsm]]).",
          "**Money or inventory systems** (payments, tickets, flash sale): spend extra time on consistency, idempotency and transactions ([[idempotency-exactly-once]], [[distributed-transactions]]).",
          "**Real-time systems** (chat, collaboration, presence): spend extra time on connection management and ordering ([[realtime-comms]]).",
          "**Infrastructure components** (rate limiter, key-value store, scheduler): the whole design is the deep dive, so compress stages 1-3 to under 8 minutes."
        ] }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview: the 30-second framework pitch and final checks",
      blocks: [
        { t: "p", text: "Rehearse the opening until it is automatic. It buys composure and shows structure." },
        { t: "callout", kind: "interview", title: "Spoken: the 30-second framework pitch", text: "\"I will work in stages. First I will clarify requirements and scale, then estimate load so the numbers drive the design. Next the API and data model, then a high-level architecture where I walk a read and a write end to end. Then I would like to dive deep on the hardest part, and finish with failure modes, bottlenecks and trade-offs. I will check in at each stage so tell me if you want me to spend time somewhere else.\"" },
        { t: "p", text: "Before the interview ends, run a silent checklist:" },
        { t: "list", ordered: false, items: [
          "Did I state assumptions and non-goals explicitly?",
          "Did a number I computed change a decision on the board?",
          "Can I trace one write and one read through the diagram?",
          "Did I compare at least two options in one deep dive, with a cost for each?",
          "Did I name at least three failure modes and their mitigations?",
          "Did I state one thing I would revisit with more time?"
        ] },
        { t: "p", text: "Common SDE-2 follow-ups at the end are 'how would you monitor this?' and 'how would you roll this out?'. Have a one-line answer ready for each: key metrics are request rate, error rate, latency percentiles and saturation of each store; rollout is a staged canary with feature flags and the ability to roll back ([[observability]], [[deployment-strategies]])." }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls and misconceptions",
      blocks: [
        { t: "list", ordered: false, items: [
          "**Over-investing in requirements.** Ten minutes of questions is a smell. Ask the five questions that change the design, state assumptions for the rest, and move on.",
          "**Estimating without concluding.** Numbers on the board with no sentence beginning 'so that means...' earn no credit.",
          "**Drawing the final architecture first.** Start with the simple version and evolve. A diagram with 15 boxes at minute 14 means you skipped the reasoning for every box.",
          "**Skipping the walk-through.** A diagram you have not traced end to end is a claim, not a design. Always trace one write and one read.",
          "**Letting the deep dive be shallow.** Naming 'Redis' is not depth. Depth is the data structure, the key design, the eviction, the failure behaviour and the cost.",
          "**Treating the framework as a monologue.** Check in at stage boundaries. A two-second 'does that match your expectation?' prevents long detours.",
          "**Forgetting to manage the clock.** Glance at the budget at the end of every stage. If you are two minutes behind, shorten the next stage rather than cutting the deep dive.",
          "**Not practising with the board.** Candidates who only type notes in a document run slower and draw less legibly on a real or virtual whiteboard. Practise on whichever tool the interview will use."
        ] }
      ]
    }
  ],
  takeaways: [
    "Use a rehearsed seven-stage structure: clarify, estimate, API and data, high-level design, deep dive, failures and scale, wrap-up. Structure frees your mind for design.",
    "A 45-minute budget: roughly 5, 4, 5, 10, 12, 5 and 3 to 4 minutes. The deep dive is where most signal is collected, so protect its time.",
    "Every number you compute must end in a sentence beginning 'so that means', changing a design decision.",
    "Start with the simplest design that meets requirements, trace one write and one read, and add components only when requirements or numbers force them.",
    "Treat interruptions and hints as information: answer the question, update the diagram, return to your stage.",
    "When stuck, narrate, restate the governing requirement, solve the single-machine version, enumerate and eliminate options, and admit boundaries honestly.",
    "Keep the order but flex the duration: if the interviewer cares about one stage, spend time there but still touch every stage briefly.",
    "Open with a 30-second plan and close with a three-sentence summary naming trade-offs and what you would do next."
  ],
  interviewQuestions: [
    {
      q: "You have 45 minutes to design a food-delivery backend. Walk me through how you would allocate your time.",
      level: "SDE-2",
      hint: "Give a minute budget, and say where you would flex it.",
      answer: [
        "About 5 minutes clarifying scope (customer, restaurant and courier flows, order tracking, payments in or out of scope) and NFRs (latency, availability, consistency for orders).",
        "About 4 minutes estimating orders per day, peak per second, location updates from couriers, storage; stating the consequence (location updates dominate write load).",
        "About 5 minutes on APIs and the order data model (order state machine).",
        "About 10 minutes on the high-level design: order service, restaurant catalogue with caching, dispatch/matching, notifications through a queue; trace placing an order.",
        "About 12 minutes deep-diving on the hardest piece, for example courier location ingestion and matching with a geospatial index, or order consistency with payments.",
        "5 minutes for failures (courier app offline, payment timeout, duplicate orders) and scale, then a short wrap-up. Flex time to the interviewer's interest."
      ]
    },
    {
      q: "Midway through your high-level design the interviewer says 'let us go straight to how you would handle hot keys'. What do you do?",
      level: "SDE-2",
      hint: "A redirect is a gift; the framework gives you a place to return.",
      answer: [
        "Agree immediately and treat it as the deep dive: 'Sure, let me go deep on hot keys now and I will come back to the remaining diagram.'",
        "Restate the problem concretely: a small number of keys receive a disproportionate share of traffic and overload one shard or cache node.",
        "Offer options with costs: local in-process caching of hot items, replicating hot keys across several nodes, key suffix splitting (scatter and gather), request coalescing, rate limiting. Point to [[resharding-hotspots]] and [[cache-pitfalls]].",
        "Choose based on read versus write skew, and say how you would detect hot keys (sampling counters, per-key metrics).",
        "Return explicitly to unfinished stages with a sentence, shortening them to fit the remaining time."
      ]
    },
    {
      q: "You are 25 minutes in and realise your estimated storage number was off by 10x. How do you handle it?",
      level: "SDE-2",
      hint: "Correct openly and tie to decisions.",
      answer: [
        "Say so directly: 'I think I made an error in the storage estimate; let me recompute.' Do it on the board in two lines.",
        "Check whether the correction changes any decision: sharding, tiered storage, cache sizing or cost. A 10x increase from 3 TB to 30 TB, for example, may still fit on a handful of nodes but pushes you toward partitioning sooner.",
        "If it does, update the diagram and note the new trade-off; if it does not, say that and move on.",
        "Treat this as a positive demonstration of self-checking; do not apologise at length or restart the whole design."
      ]
    },
    {
      q: "What makes a good deep-dive topic choice, and who should choose it?",
      level: "SDE-2",
      hint: "Hardest, riskiest or most distinctive part of the problem.",
      answer: [
        "Offer a recommendation but let the interviewer redirect: 'I think the hardest part is X; shall I dive there or would you prefer Y?'",
        "Good choices are the parts where the design can fail: ordering and fan-out in feeds, consistency in payments or inventory, hot partitions in counters, matching in geospatial problems.",
        "Avoid deep-diving on commodity parts (a load balancer, an API gateway) unless asked.",
        "In the deep dive, compare two or three options, give a cost for each, choose with a reason, and say what would make you change your mind."
      ]
    }
  ],
  quiz: [
    {
      q: "You finish your estimate: 400 reads per second and 40 writes per second, 3 TB over five years. What is the best next sentence?",
      options: [
        "'So I will shard the database across 20 nodes from day one to be safe.'",
        "'So that means a single database with a replica comfortably handles this load, and my design effort should go to availability and to how we generate unique IDs, not to heavy scaling machinery.'",
        "'Those numbers look good. Moving on to the API.'",
        "'We need Kafka to handle that throughput.'"
      ],
      answer: 1,
      explain: "Numbers must end in a decision. At this scale one replicated database is adequate; sharding on day one is over-engineering, and Kafka is not needed for 40 writes a second. Option 2 computes but draws no conclusion, which earns little credit."
    },
    {
      q: "You are at minute 22 of a 45-minute round and have only just started the high-level design. You are behind by about 8 minutes. What is the best recovery?",
      options: [
        "Tell the interviewer you are behind, compress the high-level design to the essentials (one write and one read path), and protect the deep dive by shortening the remaining stages.",
        "Say nothing and speed up your speech.",
        "Cut the deep dive and failure handling entirely to catch up.",
        "Restart with a simpler design to save time."
      ],
      answer: 0,
      explain: "The deep dive is where much of the evidence is collected, so protect it. Being explicit about time shows self-management. Cutting the deep dive loses signal, speeding up your speech just lowers clarity, and restarting wastes the progress."
    },
    {
      q: "Midway through your design the interviewer asks 'what if this queue backs up?'. Which response follows the framework's guidance on hints?",
      options: [
        "'That will not happen because the workers scale automatically.'",
        "'I was just about to cover that' followed by a vague mention of monitoring.",
        "Name the failure and its impact (growing latency, memory or disk pressure), propose mitigations such as autoscaling workers, backpressure, dead-letter queues and load shedding, state the cost, and update the diagram.",
        "Remove the queue from the design to avoid the problem."
      ],
      answer: 2,
      explain: "A leading question flags a failure scenario. The best response engages concretely, offers mitigations with costs and updates the board. Dismissing it, claiming prior intent without substance, or deleting the component all lose credit."
    },
    {
      q: "The interviewer asks about a technology you have never used, a geospatial index, and you are blank. What is the most effective move?",
      options: [
        "Confidently describe it from vague memory so you do not look uninformed.",
        "Say you do not know and ask to move on.",
        "Change the subject to something you know better.",
        "State your boundary honestly, then reason from first principles: divide the map into cells, map coordinates to cell ids, query the cell and its neighbours; note that you believe geohash and quadtrees refine this idea."
      ],
      answer: 3,
      explain: "Interviewers probe exactly where bluffs live, so honest boundaries plus first-principles reasoning is the strongest response. Bluffing is penalised heavily; giving up or deflecting forfeits the chance to show reasoning ability."
    },
    {
      q: "You are designing a payment system and the interviewer clearly wants to talk about consistency for 25 minutes. Your framework budget says 12 minutes for the deep dive. What do you do?",
      options: [
        "Insist on your budget so the later stages are covered.",
        "Follow the interviewer: go deep on consistency, and give each skipped stage one brief sentence so the order is intact and nothing is missing entirely.",
        "Drop estimation and failures completely since the interviewer does not care.",
        "End the interview early because the framework is violated."
      ],
      answer: 1,
      explain: "Keep the order, flex the duration. The interviewer's interest tells you where evidence is being collected, so spending time there is right. A one-sentence touch on each omitted stage prevents glaring gaps. Rigidly enforcing the budget wastes the interviewer's attention; dropping stages entirely leaves holes."
    },
    {
      q: "A candidate draws a 14-component architecture with queues, caches, a search cluster and a service mesh in the first 10 minutes, before any estimation. What is the main flaw?",
      options: [
        "The diagram is too detailed to read.",
        "Architecture before requirements and numbers: no component has a justification, and the design cannot be tuned to a scale nobody has established.",
        "Service meshes are never appropriate in interviews.",
        "There were too few components for a modern system."
      ],
      answer: 1,
      explain: "The framework's whole point is that requirements and numbers drive components. A complex diagram before estimation signals pattern-matching. The correct approach is the simplest design first, evolving as numbers demand. Service meshes can be appropriate in context; the issue is the missing justification."
    }
  ],
  flashcards: [
    { front: "The seven stages of the 45-minute framework.", back: "Clarify requirements, estimate scale, API and data model, high-level design, deep dive, failures and scale, wrap-up with trade-offs." },
    { front: "Approximate minute budget for the seven stages (45-minute round).", back: "5 requirements, 4 estimation, 5 API and data, 10 high-level design, 12 deep dive, 5 failures and scale, 3 to 4 wrap-up." },
    { front: "Which stage collects the most hire/no-hire evidence, and what follows from that?", back: "The deep dive. Protect its time, compare two or three options with costs, and choose one with a reason." },
    { front: "What must follow every estimate you compute?", back: "A 'so that means' sentence tying it to a design decision (for example, one database is enough, or a cache is mandatory)." },
    { front: "Rule for when the interviewer redirects you.", back: "Keep the order, flex the duration: go where they point, then touch the skipped stages briefly so nothing is missing." },
    { front: "Five-move routine when stuck.", back: "Narrate, restate the governing requirement, solve the one-machine version, enumerate and eliminate options, then admit boundaries or ask." },
    { front: "How do you respond to a leading question like 'what if X fails?'", back: "Name the failure and its impact, propose mitigations, state their cost, and update the diagram. Never dismiss it." },
    { front: "What should you trace before calling a high-level design done?", back: "One write path and one read path through every component, naming each hop and data store." },
    { front: "What belongs in a good wrap-up?", back: "A three-sentence summary, two or three trade-offs you accepted, and one thing you would improve with more time." },
    { front: "Where should you write the plan during the interview?", back: "In a corner of the board in the first minute: an outline of stages with timings, crossed off as you progress." }
  ],
  resources: [
    { title: 'takeUforward: HLD vs LLD and the system design workflow', url: 'https://takeuforward.org/blogs/system-design/high-level-vs-low-level-design-and-the-system-design-workflow', type: 'article', author: 'takeUforward', why: 'Explains how HLD and LLD work together and lists typical HLD decisions and deliverables.', free: true },
    { title: 'takeUforward: Top-down vs bottom-up software design', url: 'https://takeuforward.org/blogs/system-design/top-down-vs-bottom-up-software-design', type: 'article', author: 'takeUforward', why: 'Compares the two design directions with a shopping cart, order and inventory example.', free: true },
    { title: "Hello Interview: delivery framework", url: "https://www.hellointerview.com/learn/system-design/in-a-hurry/delivery", type: "article", author: "Hello Interview", why: "A practitioner's stage-by-stage delivery framework; compare its stages with the one here and keep what fits your style.", free: true },
    { title: "System Design Primer: how to approach a system design interview", url: "https://github.com/donnemartin/system-design-primer", type: "repo", author: "Donne Martin", why: "The widely cited four-step approach (scope, high-level design, core components, scale) is a good minimal skeleton.", free: true },
    { title: "ByteByteGo", url: "https://bytebytego.com/", type: "course", author: "Alex Xu", why: "Worked designs that follow a similar scope-estimate-design-deep-dive rhythm; useful to see the framework applied to many problems.", free: false },
    { title: "Gaurav Sen (YouTube)", url: "https://www.youtube.com/@gkcs", type: "video", author: "Gaurav Sen", why: "Watch how an experienced engineer narrates trade-offs while designing; imitate the narration style, not the specific designs.", free: true }
  ]
});
