SDH.addTopic({
  id: "sde2-expectations",
  track: "start",
  kind: "concept",
  title: "What SDE-2 System Design Interviews Expect",
  subtitle: "The rubric behind the 45 minutes: what is scored, how SDE-1, SDE-2 and SDE-3 differ, and how to practise for it",
  level: 1,
  minutes: 30,
  importance: 3,
  tags: ["interview", "rubric", "sde2", "preparation"],
  prereqs: [],
  related: ["interview-framework", "requirements-gathering", "tradeoff-thinking", "sde2-vs-sde1-vs-sde3", "common-mistakes", "mock-interview-playbook"],
  summary: "A system design interview is not a quiz on famous architectures. It is a structured sample of how you work: how you scope an ambiguous problem, size it, choose components, defend trade-offs and handle failure. This topic lays out the rubric interviewers score against and what changes between SDE-1, SDE-2 and SDE-3.",
  sections: [
    {
      id: "intuition",
      title: "The intuition: you are being sampled, not quizzed",
      blocks: [
        { t: "p", text: "Imagine you are a hiring manager who needs to know whether a candidate can be trusted to own a service for the next two years. You cannot watch them work for two years. You get 45 minutes. The sensible move is to hand them a vague, realistic problem (\"design a notification system\") and watch how they behave. Do they ask what the system is for, or do they start drawing boxes? Do they notice that a million notifications per hour is a very different problem from a billion? When you push on a decision, do they defend it with reasons or fold, or dig in without reasons?" },
        { t: "p", text: "That is what a system design interview is. It is a work sample of ambiguous, collaborative engineering. The problem itself (a URL shortener, a chat app, a ride-hailing backend) is only the stage. The interviewer is scoring **behaviours**, and those behaviours are written down in a rubric that most companies share in spirit even when the wording differs." },
        { t: "p", text: "Beginners usually get this wrong in one of two ways. The first is treating the interview like an exam: memorise how Twitter works, recite it, hope the question matches. The second is treating it like a drawing contest: fill the whiteboard with Kafka, Redis, Cassandra and Kubernetes because more boxes look more senior. Both fail for the same reason. Neither shows the interviewer how you *think*, and thinking is the only thing being measured." },
        { t: "callout", kind: "analogy", title: "Think of it as a code review in reverse", text: "In a code review you critique someone else's decisions. In a design interview the interviewer critiques yours, live. A good candidate behaves like a good author in review: states the intent, lays out alternatives, explains why this one, and responds to objections without ego." },
        { t: "p", text: "The rest of this topic is the decoder ring. First the rubric dimensions and what a strong performance looks like in each. Then how the bar moves between levels, how companies differ, how this round differs from low-level design (LLD), the red flags that sink otherwise good candidates, and a practice plan. The later topics in this track ([[interview-framework]], [[requirements-gathering]], [[back-of-envelope]], [[numbers-every-engineer-knows]], [[tradeoff-thinking]]) each train one slice of the rubric." }
      ]
    },
    {
      id: "how-it-works",
      title: "The rubric: eight dimensions you are scored on",
      blocks: [
        { t: "p", text: "Companies word it differently (\"problem exploration\", \"technical depth\", \"communication\"), but nearly every system design scorecard decomposes into the eight dimensions below. Read them as a checklist of things the interviewer is *listening for*. You do not get a separate grade for each in a rigid way; a strong candidate simply produces evidence for all of them without being asked." },
        { t: "diagram", dir: "LR", caption: "The eight rubric dimensions, roughly in the order they appear in a good interview. Communication is not a stage: it is scored throughout.",
          nodes: [
            { id: "req", label: "1. Requirements", kind: "user", sub: "scope, FR, NFR" },
            { id: "est", label: "2. Estimation", kind: "cron", sub: "QPS, storage, size" },
            { id: "api", label: "3. API + data model", kind: "gateway", sub: "contracts, keys" },
            { id: "hld", label: "4. High-level design", kind: "service", sub: "components, flows" },
            { id: "deep", label: "5. Deep dive", kind: "db", sub: "the hard part" },
            { id: "trade", label: "6. Trade-offs", kind: "cache", sub: "alternatives, why" },
            { id: "fail", label: "7. Failure handling", kind: "queue", sub: "what breaks" },
            { id: "comm", label: "8. Communication", kind: "client", sub: "throughout" }
          ],
          edges: [
            { from: "req", to: "est" }, { from: "est", to: "api" }, { from: "api", to: "hld" },
            { from: "hld", to: "deep" }, { from: "deep", to: "trade" }, { from: "trade", to: "fail" },
            { from: "comm", to: "req", dashed: true }, { from: "comm", to: "fail", dashed: true }
          ] },
        { t: "table", head: ["Dimension", "What the interviewer listens for", "Strong signal", "Weak signal"], rows: [
          ["1. Requirements", "Do you turn a vague prompt into a bounded problem?", "Asks 4-6 sharp questions, separates must-have from out-of-scope, states assumptions aloud", "Starts drawing in minute one; or asks 20 questions with no goal"],
          ["2. Estimation", "Do you know the problem's order of magnitude and use it?", "Derives QPS and storage, then says what the number implies (one DB is fine, or it is not)", "Numbers computed and then ignored; wildly wrong arithmetic; refuses to estimate"],
          ["3. API and data model", "Can you define the contract and the shape of the data?", "Concrete endpoints, idempotency, pagination, a table or key design with the access pattern justifying it", "Hand-waves \"we store it in a database\"; schema that cannot serve the main query"],
          ["4. High-level design", "Is the architecture coherent and traceable end to end?", "Walks one write and one read through every box; every box has a reason", "Box soup with no flow; components added by buzzword"],
          ["5. Deep dive", "Can you go deep where it matters?", "Picks the hardest sub-problem (hot keys, fan-out, ordering), compares two or three options, chooses one", "Stays at the whiteboard-surface forever, or dives into an irrelevant corner"],
          ["6. Trade-offs", "Do you know what each choice costs?", "Names the alternative, the price of your choice and the condition under which you would switch", "\"X is better\" with no context; one-sided pros lists"],
          ["7. Failure handling", "Do you design for the world where things break?", "Asks 'what if this node dies / this queue backs up / this region goes away' unprompted", "Happy-path only; no mention of retries, duplicates, timeouts, overload"],
          ["8. Communication", "Could I work with you every day?", "Narrates reasoning, checks in, adapts to hints, manages time, writes legibly", "Silent thinking, monologues, defensiveness, losing the thread"]
        ], caption: "A generic system design scorecard. Individual companies merge or rename rows, but the evidence they collect is the same." },
        { t: "h", text: "What a 'strong' answer sounds like in dimension 1" },
        { t: "p", text: "Prompt: \"Design a notification system.\" A weak opening is \"OK, so we will have a Kafka queue and workers.\" A strong opening is: \"Before I design anything I want to pin down scope. Which channels: push, SMS, email, in-app? Is this transactional (OTP, order updates) or marketing blasts, or both? Roughly how many notifications per day? Do we need delivery guarantees, such as no duplicates and no loss, or is best effort fine for marketing? I will assume all three channels, both traffic types, 100 million notifications a day, and at-least-once delivery with deduplication on the client side. Tell me if any of that is off.\" That takes 40 seconds and has already produced four rubric signals: scope, a scale number, a consistency stance and a collaborative check-in." },
        { t: "h", text: "What a 'strong' answer sounds like in dimension 6" },
        { t: "p", text: "Prompt: the interviewer asks why you used a queue between the API and the workers. Weak: \"Queues are scalable.\" Strong: \"The API has to answer in milliseconds, but sending an SMS through a vendor takes hundreds of milliseconds and can fail. A queue decouples those two timescales and absorbs bursts. The cost is that delivery is now asynchronous, so the client cannot know instantly whether it was sent, and we need idempotent workers because a queue gives at-least-once delivery. If the product required synchronous confirmation, I would drop the queue for that path.\" Notice the structure: reason, cost, switching condition. [[tradeoff-thinking]] drills exactly this shape." },
        { t: "callout", kind: "interview", title: "The two multipliers", text: "Two behaviours inflate or deflate every other dimension. **Driving**: you lead the conversation and keep it moving instead of waiting for the interviewer to prompt each step. **Calibration**: your depth matches the problem (no cluster-management detail for a design that needs one Postgres). Strong candidates drive and calibrate; weak ones get dragged." }
      ]
    },
    {
      id: "levels",
      title: "SDE-1 vs SDE-2 vs SDE-3: what changes",
      blocks: [
        { t: "p", text: "Titles vary by company (SDE-1/2/3 at Amazon and many Indian companies; L3/L4/L5 at Google-style ladders; Software Engineer I/II/Senior elsewhere), and years of experience are only a rough proxy. Treat the ranges here as typical, not as rules. What changes between levels is not the topics but **scope of ownership and independence**." },
        { t: "table", head: ["", "SDE-1 (~0-3 yrs)", "SDE-2 (~3-6 yrs)", "SDE-3 / Senior+ (~6+ yrs)"], rows: [
          ["Typical expectation", "Often a system design round is light or replaced by LLD and coding", "Design a mid-size system end to end with limited guidance", "Design ambiguous, large systems and shape the problem itself"],
          ["Who drives", "Interviewer guides with prompts", "Candidate drives; interviewer probes", "Candidate drives and challenges the interviewer's assumptions"],
          ["Requirements", "Handles a clear list given to them", "Elicits the list, names NFRs and out-of-scope", "Questions whether the requirement is right; ties to business cost"],
          ["Estimation", "May be skipped or guided", "Derives QPS/storage and uses them to size components", "Uses numbers to decide build vs buy, regions, cost and team shape"],
          ["Depth", "Knows the building blocks (cache, queue, DB)", "Knows why and when; compares 2-3 options with costs", "Knows failure modes in production, migration paths, operability"],
          ["Failure thinking", "Mentions replication or backups if asked", "Raises failures unprompted: retries, duplicates, hot keys, overload", "Designs for partial failure, blast radius, rollout and recovery"],
          ["Trade-offs", "States a preference", "States preference, cost and switching condition", "Frames options in organisational terms: team load, time-to-market, risk"],
          ["Time horizon", "The feature", "The system at 10x scale", "The system over several years, including how it will be evolved and retired"]
        ], caption: "Directional differences between levels. The line you most need to cross to pass SDE-2 is 'candidate drives and justifies' instead of 'interviewer guides'." },
        { t: "p", text: "The practical reading for an SDE-2 candidate: **you are expected to produce a sound, complete design for a mid-size system without being led, defend it against reasonable pushback, and show awareness of what breaks at scale.** You are *not* expected to have operated a global system, to know every internal of Cassandra, or to design a novel consensus protocol. If the interviewer pushes into territory beyond that, a good response is to reason from first principles out loud and say where your experience ends. That honesty is a positive signal at SDE-2, and bluffing is a strong negative one." },
        { t: "callout", kind: "sde2", title: "The SDE-2 bar in one sentence", text: "Can this person take a vague product request, produce a design that would survive code review by senior engineers, say what it costs and where it breaks, and do it without being led by the nose? If yes, that is a hire at SDE-2, even if the design is not how the interviewer would have built it." },
        { t: "p", text: "Down-levelling is the common failure mode. A candidate interviewing for SDE-2 who answers like an SDE-1 (correct components, no scoping, no trade-offs, no failures) is often offered the lower level or rejected. A candidate who answers at SDE-3 depth in one area but cannot size the system or define the API is also inconsistent. Consistency across the eight dimensions beats brilliance in one. See [[sde2-vs-sde1-vs-sde3]] in the toolkit track for a deeper side-by-side." }
      ]
    },
    {
      id: "variants",
      title: "Company styles: FAANG, Indian product companies, startups",
      blocks: [
        { t: "p", text: "The rubric is stable, but the *shape* of the interview varies. These are patterns reported widely by candidates and interviewers, not guarantees; always ask the recruiter what the round covers." },
        { t: "compare", title: "Three common styles", items: [
          { name: "Large global tech (FAANG-style)", pros: ["Well-defined rubric and trained interviewers", "Open-ended prompt, 45-60 minutes, one design round per loop at SDE-2 (sometimes two)", "Values structure, estimation, trade-offs and deep dives"], cons: ["Interviewers may push hard on a single deep-dive area until you run out of depth", "Prompts are famous, so memorised answers are easy to spot and punished"], useWhen: "You will see classics: news feed, chat, URL shortener, rate limiter, video streaming. Show the framework in [[interview-framework]] and expect two or three 'what if' pushes on scale and failure." },
          { name: "Indian product companies (e-commerce, fintech, ride-hailing, SaaS)", pros: ["Problems are often domain-flavoured: flash sale, wallet, food delivery, ticket booking, notifications", "SDE-2 loops commonly pair an HLD round with an LLD round, plus a machine-coding round", "Interviewers often care about correctness under concurrency and money-related consistency"], cons: ["Format varies a lot between companies and even between interviewers", "Some rounds are more conversational and less structured, so you must impose structure yourself"], useWhen: "Practise both HLD and LLD, and be ready for transactions, idempotency and inventory-style race conditions: [[idempotency-exactly-once]], [[distributed-transactions]]." },
          { name: "Startups and scale-ups", pros: ["Questions are often grounded in their real product and stack", "They value pragmatism: the simplest thing that works and a path to evolve", "Less ceremony, more discussion"], cons: ["Interviewer may care about cost, speed of delivery and operational simplicity over theoretical scale", "Over-engineering reads as poor judgment"], useWhen: "Lead with the simple design (one database, one cache, a queue) and say clearly what would trigger each step of added complexity." }
        ] },
        { t: "p", text: "Across all three, two things are universal. First, the interviewer almost always has a *reference design* in mind and a list of areas to probe, but they are scoring your reasoning, not whether your boxes match theirs. Second, the single best predictor of a good outcome is whether your process is **repeatable under stress**. That is why [[interview-framework]] exists: when nerves hit, a rehearsed sequence carries you." }
      ]
    },
    {
      id: "hld-vs-lld",
      title: "HLD vs LLD rounds: do not mix up the game",
      blocks: [
        { t: "p", text: "**High-level design (HLD)**, which this hub also calls system design, answers: what services and data stores exist, how do they communicate, how does the system scale and survive failures. The unit is a service or component. **Low-level design (LLD)**, sometimes called object-oriented design or machine coding, answers: what classes, interfaces and methods implement one component, and how do they stay extensible and thread-safe. The unit is a class." },
        { t: "table", head: ["", "HLD (system design)", "LLD (object-oriented design / machine coding)"], rows: [
          ["Typical prompts", "URL shortener, chat, news feed, ride hailing", "Parking lot, elevator, BookMyShow, Splitwise, LRU cache"],
          ["Output", "Boxes and arrows, API, schema, capacity numbers", "Class diagram, interfaces, working code in an OO language"],
          ["Core skills", "Scaling, storage choice, caching, queues, consistency", "OOP, SOLID, design patterns, concurrency in-process"],
          ["Key vocabulary", "QPS, sharding, replication, CAP, idempotency", "Entities, strategy, factory, state machine, thread safety"],
          ["Failure mode", "Buzzword architecture with no numbers", "God class, no extensibility, no concurrency handling"],
          ["Where to study", "This track, then networking, scaling, storage, distributed, messaging, case studies", "The `lld` track: [[oop-principles]], [[solid]], [[lld-interview-framework]]"]
        ] },
        { t: "p", text: "They are tested in different rounds with different evaluators, and mixing them up is a classic mistake. Do not describe Kafka partitions in an LLD parking-lot round. Do not write class hierarchies in a URL-shortener HLD round. When you are unsure which round it is, ask: \"Should I focus on the architecture across services, or the class design of one component?\" Interviewers appreciate the question." },
        { t: "callout", kind: "tip", title: "A bridge between the two", text: "Strong HLD candidates are sometimes asked to zoom into one component and sketch its interfaces (for example the rate limiter's `allowRequest(key)` contract). A short, clean interface at that point shows LLD hygiene without leaving the HLD conversation." }
      ]
    },
    {
      id: "self-assessment",
      title: "Self-assessment: where do you stand today?",
      blocks: [
        { t: "p", text: "Be honest and score each row from 1 (cannot do) to 4 (can do while talking, under time pressure). A good way to score is to do a mock design alone, out loud, with a timer and a recording, then replay it. Most beginners discover they are strong in 'components' and weak in 'estimation' and 'failure handling'." },
        { t: "table", head: ["Skill", "1: not yet", "2: with notes", "3: reliably", "4: fluent under pressure"], rows: [
          ["Ask scoping questions", "I start designing immediately", "I ask 1-2 questions", "I ask 4-6 and state assumptions", "I prioritise questions that change the design"],
          ["Estimate scale", "I skip it", "I compute but slowly or inexactly", "QPS, storage, bandwidth in ~5 min", "I tie each number to a design decision"],
          ["Define APIs", "Not covered", "Names of endpoints only", "Requests, responses, auth, pagination", "Plus idempotency and error semantics"],
          ["Choose data stores", "Default to one database", "Know SQL vs NoSQL labels", "Justify by access pattern", "Know index, partition and replication consequences"],
          ["Scale and cache", "Say 'add more servers'", "Know LB and cache exist", "Cache placement, invalidation, sharding", "Hot keys, stampede, rebalancing handled"],
          ["Reason about failure", "Happy path only", "Mention replication", "Retries, timeouts, duplicates unprompted", "Blast radius, degradation, recovery plan"],
          ["Trade-offs", "Pros only", "Compare two options", "Cost plus switching condition", "Quantified, tied to requirements"],
          ["Communication and time", "Silent or rambling", "Clear but unbalanced", "Follows a framework, on time", "Reads the interviewer and adapts"]
        ], caption: "Aim for at least 3 in every row before real interviews. A single 1 is usually where a loop is lost." },
        { t: "p", text: "Interpreting the result: if most of your 1s are in the left half of the table (scoping, estimation, API), you need process, which [[interview-framework]] and [[back-of-envelope]] fix quickly. If they are in the right half (storage choice, scaling, failure), you need knowledge, so work through the Databases, Scalability and Reliability tracks and the case studies. Trade-offs and communication are fixed by deliberate practice, not reading." }
      ]
    },
    {
      id: "tradeoffs",
      title: "Trade-offs in how you prepare and present",
      blocks: [
        { t: "p", text: "Interview preparation itself is a set of trade-offs, and candidates who ignore them waste weeks." },
        { t: "compare", title: "Breadth-first vs depth-first preparation", items: [
          { name: "Breadth first", pros: ["You can say something sensible about any prompt", "Builds the vocabulary of components quickly", "Reveals which topics are your weak spots"], cons: ["Shallow answers collapse under follow-up questions", "Risk of memorised, buzzword-driven answers"], useWhen: "The first 2-3 weeks, or when the interview is within a week and you need coverage." },
          { name: "Depth first", pros: ["You can survive a pushing deep dive on caching, sharding or consistency", "Understanding transfers to unseen problems"], cons: ["Gaps in coverage; a prompt that hits your blind spot is painful", "Slow, and easy to over-invest in one favourite topic"], useWhen: "After breadth is in place. Go deep on the building blocks that appear in many problems: [[caching-fundamentals]], [[sharding-partitioning]], [[replication]], [[message-queues]], [[cap-theorem]]." }
        ] },
        { t: "compare", title: "Reading vs designing out loud", items: [
          { name: "Reading and watching", pros: ["Efficient way to learn facts and see worked designs", "Low stress"], cons: ["Creates an illusion of competence: you recognise the answer but cannot produce it", "Does not train speaking, timing or handling pushback"], useWhen: "To learn a new concept or study a reference solution." },
          { name: "Designing out loud with a timer", pros: ["Trains exactly the skill being tested", "Exposes gaps instantly (you will stall where you do not understand)", "Builds the speaking rhythm and time management"], cons: ["Uncomfortable and slower per topic", "Needs a partner or a recording to be most useful"], useWhen: "At least half of your total prep time. Use mock interviews, a rubber duck or a recorded solo session." }
        ] },
        { t: "p", text: "A reasonable ratio for most candidates is roughly one hour of reading for every hour of speaking practice. If your calendar only allows 30 minutes a day, spend 15 reading one concept and 15 designing a small problem aloud using the previous day's concept." }
      ]
    },
    {
      id: "red-flags",
      title: "Red flags that sink good candidates",
      blocks: [
        { t: "p", text: "These are the behaviours interviewers write down in the feedback form as reasons for 'no hire'. Most are fixable with awareness." },
        { t: "list", ordered: false, items: [
          "**Jumping to the solution.** Drawing the architecture before asking a single question. It signals that you pattern-match instead of think, and it often means you design the wrong system.",
          "**Buzzword stacking.** Kafka, Redis, Cassandra, Kubernetes and a service mesh for a system that does 50 requests per second. The interviewer's follow-up, 'why Cassandra here?', ends the show.",
          "**No numbers, or numbers with no consequence.** Computing 10,000 QPS and then proposing a design that would equally serve 10 QPS or 10 million QPS. Estimation must change a decision.",
          "**Happy-path-only design.** No mention of what happens when a node dies, a message is delivered twice or a dependency is slow. At SDE-2 this is the most common single gap.",
          "**Defensiveness or capitulation.** When challenged, either arguing without reasons or abandoning a sound choice at the first push. The correct response is to restate the trade-off, concede real weaknesses and adjust if the new constraint warrants.",
          "**Monologuing.** Talking for ten uninterrupted minutes without checking whether the interviewer agrees. Pause at stage boundaries: 'Does this scope sound right before I continue?'",
          "**Bluffing.** Claiming to know how a system works when you do not. Interviewers probe exactly where bluffs live. 'I have not used that in production; here is how I would reason about it' is stronger.",
          "**Poor time management.** Spending 25 minutes on requirements and estimation and leaving 5 for the actual design, or never reaching a deep dive. See the minute budget in [[interview-framework]].",
          "**Ignoring hints.** Interviewers nudge with questions like 'what happens if this table gets very large?' Treat those as a signal to go there, not as a threat."
        ] },
        { t: "callout", kind: "warn", title: "Memorised architectures", text: "If you recite a design you memorised, the interviewer changes one requirement (make it multi-region, make messages exactly-once, support 100x writes) and the answer falls apart. Learn *why* each component exists so you can rebuild the design under changed constraints." }
      ]
    },
    {
      id: "practice",
      title: "How to practise: a plan that matches the rubric",
      blocks: [
        { t: "p", text: "Practice should mirror the test. The test is: unfamiliar problem, 45 minutes, talking out loud, an interviewer who pushes. A plan that produces that condition looks like the following." },
        { t: "steps", title: "A four-phase practice loop", items: [
          { title: "Phase 1: foundations (weeks 1-2)", text: "Read this Start Here track fully, then the core building blocks: [[load-balancing]], [[caching-fundamentals]], [[sql-vs-nosql]], [[message-queues]], [[replication]], [[sharding-partitioning]]. After each, close the page and explain it aloud in two minutes. Anything you cannot explain, reread." },
          { title: "Phase 2: guided case studies (weeks 2-4)", text: "Pick a case study such as [[cs-url-shortener]] or [[cs-news-feed]]. Before reading the solution, spend 20 minutes designing it yourself on paper. Then read the solution and write down the three biggest gaps between yours and the reference. Those gaps are your study list." },
          { title: "Phase 3: timed solo mocks (weeks 4-6)", text: "Set a 45-minute timer, record screen and audio, and follow the framework strictly. Replay the recording and score yourself with the self-assessment table above. Watch for filler words, silence and unprompted failure discussion." },
          { title: "Phase 4: live mocks with a human (final 2 weeks)", text: "Do at least five mocks with a peer or mentor who is allowed to interrupt, push on a deep dive and change a requirement mid-way. Ask for scores per rubric dimension, not just a verdict. Use [[mock-interview-playbook]] to run these." }
        ] },
        { t: "p", text: "Track progress by dimension rather than by number of problems solved. Solving 30 problems at a level-1 skill in estimation is worth less than 8 problems after which your estimation drills reach a level 3. Keep a one-page log: problem, date, the two things you did best, the two things you most want to fix. Review the log before each mock." },
        { t: "callout", kind: "tip", title: "Hours, realistically", text: "Many candidates with a full-time job prepare for an SDE-2 loop over 6 to 10 weeks at 8 to 10 hours per week. Fewer weeks are possible if you already have production experience with caching, queues and databases; more are sensible if the building blocks are new to you. Treat these as planning ballparks rather than guarantees." }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview: opening and the 30-second pitch",
      blocks: [
        { t: "p", text: "You never explain the rubric to the interviewer, but you can *signal* it in your opening. The first 90 seconds set the tone. A confident opening names the plan, which shows you are in control and gives the interviewer a map to follow." },
        { t: "callout", kind: "interview", title: "Spoken: how to open any HLD round (about 30 seconds)", text: "\"Thanks. Let me make sure I understand the problem first, so I will spend a few minutes on requirements and scale, then sketch the API and data model, then a high-level design, and finally we can pick the hardest part to go deep on. I will also call out trade-offs and failure cases as I go. If you would rather I spend time somewhere specific, tell me and I will adjust.\"" },
        { t: "p", text: "This does three things. It shows you have a process. It invites the interviewer to redirect early, which prevents you from burning 15 minutes on something they do not care about. And it positions trade-offs and failures as things you will volunteer, which is the SDE-2 signal." },
        { t: "h", text: "How interviewers probe SDE-2 candidates" },
        { t: "list", ordered: false, items: [
          "**Scale pushes:** 'What if traffic grows 100x?' Expect to name the first bottleneck and the next component you would add.",
          "**Failure pushes:** 'What if this database goes down?' or 'what if a message is processed twice?'",
          "**Requirement mutations:** 'Now users are global' or 'now we need strong consistency for balances.'",
          "**Why-not questions:** 'Why not use a relational database here?' This tests whether you understood the trade-off or merely picked a name.",
          "**Depth probes on your own words:** If you say 'consistent hashing', expect 'what happens when a node is added?' See [[consistent-hashing]]."
        ] },
        { t: "p", text: "Handle each with the same micro-structure: restate the new constraint in your own words, say what it breaks, propose a change, state its cost. For example, 'global users' breaks single-region latency, so you add a CDN for static content and read replicas or a multi-region setup for data, at the cost of replication lag and conflict handling ([[multi-region-architecture]])." },
        { t: "sequence", caption: "A healthy interviewer-candidate rhythm: you lead, they probe, you adapt. The probes are information, not attacks.",
          actors: [{ id: "c", label: "Candidate" }, { id: "i", label: "Interviewer" }],
          steps: [
            { from: "c", to: "i", text: "Outline plan, ask scoping questions" },
            { from: "i", to: "c", text: "Answers, adds a constraint (e.g. 100M DAU)" },
            { from: "c", to: "i", text: "States assumptions, estimates, proposes HLD", note: "Check in at each stage boundary" },
            { from: "i", to: "c", text: "Probe: what if the DB fails?" },
            { from: "c", to: "i", text: "Restate, name failure mode, propose replica + failover, state cost" },
            { from: "i", to: "c", text: "Nudge: how would you shard this?" },
            { from: "c", to: "i", text: "Treat as a deep-dive request: compare shard keys, choose, justify" }
          ] }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls and misconceptions",
      blocks: [
        { t: "list", ordered: false, items: [
          "**Misconception: there is one correct design.** There are defensible designs and indefensible ones. Two strong candidates routinely produce different architectures for the same prompt and both pass.",
          "**Misconception: more components means more senior.** Seniority shows as restraint with justification. The best answer to 'design a small internal tool' may be one database and a cron job.",
          "**Misconception: you must finish the whole design.** Interviewers prefer a thorough, well-reasoned design of the core plus one real deep dive over a rushed sweep of every feature.",
          "**Pitfall: confusing the famous solution with the requirements.** The 'Twitter fan-out' answer is for a particular follower distribution. If the interviewer's system has no celebrity users, the simpler design is correct.",
          "**Pitfall: treating NFRs as decoration.** Saying 'highly available and scalable' without defining the target (for example 99.9% vs 99.99%) is empty. See [[core-concepts]] and [[availability-nines]].",
          "**Pitfall: not using the whiteboard.** A diagram that persists on the board saves the interviewer from holding your design in their head. Diagram early, label flows, and reference it.",
          "**Pitfall: practising only your favourite problems.** Rotate across domains (storage, real-time, search, payments, geospatial) so unfamiliar prompts do not freeze you."
        ] }
      ]
    }
  ],
  takeaways: [
    "A system design interview is a work sample of how you handle ambiguity; it scores behaviours (scoping, sizing, deciding, justifying, handling failure), not recall of famous architectures.",
    "The rubric has eight dimensions: requirements, estimation, API and data model, high-level design, deep dive, trade-offs, failure handling and communication. A single weak dimension (usually estimation or failure handling) often decides the outcome.",
    "The SDE-2 line is 'candidate drives and justifies': you produce a complete design without being led, defend it with reasons and costs, and raise scale and failure issues before being asked.",
    "SDE-1 answers list components; SDE-2 answers explain why and what it costs; SDE-3 answers also question the requirement and weigh organisational and multi-year concerns.",
    "HLD scores architecture across services; LLD scores class design and code for one component. Ask which one you are in and do not blend them.",
    "Match depth to the problem: simple designs for small scale are a strength, and buzzword stacking is a red flag.",
    "Practise by designing out loud under a timer and being pushed by a human; reading alone builds recognition, not performance.",
    "Open with a 30-second plan and invite redirection; handle every interviewer probe by restating, naming what breaks, proposing a change and stating its cost."
  ],
  interviewQuestions: [
    {
      q: "You are in an SDE-2 system design round and you notice the interviewer is silent and just nodding. How do you keep the interview on track?",
      level: "SDE-2",
      hint: "Silence is not approval. Create checkpoints.",
      answer: [
        "Do not interpret silence as agreement or disapproval; treat it as the interviewer giving you the floor to drive.",
        "Insert explicit check-ins at stage boundaries: 'I have assumed 100M users and read-heavy traffic; does that match what you had in mind before I move to the API?'",
        "Narrate reasoning so there is something to react to, and offer choices: 'I can go deeper on storage or on the fan-out path; which is more useful?'",
        "Watch the clock yourself using a budget (requirements, estimation, API, HLD, deep dive, wrap-up) rather than waiting for a nudge.",
        "If they stay silent, pick the riskiest part of your own design and volunteer a deep dive and its trade-offs."
      ]
    },
    {
      q: "What is the difference between how you would answer 'design a rate limiter' as an SDE-1 versus an SDE-2?",
      level: "SDE-2",
      hint: "Same components, different amount of judgement.",
      answer: [
        "SDE-1 answer: name the token bucket algorithm, store counters in Redis, return HTTP 429. Correct but guided and surface-level.",
        "SDE-2 answer starts with requirements: per user or per IP or per API key, limits and burst, fail-open or fail-closed, distributed or per-node, latency budget for the check.",
        "Then compares algorithms (fixed window, sliding window log or counter, token bucket) with their trade-offs: boundary bursts, memory, accuracy.",
        "Addresses distributed concerns: atomic increments (Lua script or atomic ops), clock and race issues, Redis failure, hot keys, and where the limiter sits (gateway vs sidecar vs in-service).",
        "Closes with operability: configuration changes without redeploy, metrics on rejected traffic, and headers that tell clients when to retry. See [[rate-limiting-algorithms]] and [[cs-rate-limiter]]."
      ]
    },
    {
      q: "The interviewer says 'let us make this globally available' halfway through your design. What do you do?",
      level: "SDE-2",
      hint: "A requirement mutation tests structured adaptation, not a redesign from scratch.",
      answer: [
        "Restate the new requirement and clarify what 'global' means: users everywhere with low latency, data residency rules, active-active writes or just reads?",
        "Identify what breaks in the current design: single-region latency, single point of failure at the region level, replication of the data tier.",
        "Propose changes layer by layer: DNS or anycast routing, CDN for static and cacheable content, regional stateless services, and a data strategy (read replicas in each region, or multi-leader or partitioned-by-region ownership).",
        "State costs: replication lag and stale reads, conflict resolution for multi-writer, higher infrastructure and operational cost. Point to [[multi-region-architecture]] and [[replication-lag-patterns]].",
        "Ask which trade-off the business cares about most (latency, consistency, cost) and tune the recommendation to it."
      ]
    },
    {
      q: "How would you decide how deep to go on each part of a design in 45 minutes?",
      level: "SDE-2",
      hint: "Depth should follow risk and the interviewer's interest.",
      answer: [
        "Keep a rough budget for a 45-minute round: about 5 minutes on requirements, 4 on estimation, 5 on API and data model, 10 on high-level design, 12 on one or two deep dives, 5 on failures and scale, and 3 to 4 on wrap-up.",
        "Choose deep-dive topics by where the design is most likely to fail or where the problem is unusual: hot partitions, fan-out, ordering, consistency or cost.",
        "Ask the interviewer which area they want to see, but be ready with your own recommendation so you are not passive.",
        "Skip depth on standard parts (a load balancer in front of stateless services) with a sentence, and spend the saved time on the hard part."
      ]
    }
  ],
  quiz: [
    {
      q: "You are interviewing for SDE-2. The prompt is 'design a ride-sharing backend'. Which opening best matches the expected behaviour?",
      options: [
        "Ask about scope (rider and driver flows, pricing, payments), clarify scale (cities, rides per day), state assumptions, then outline how you will proceed.",
        "Draw riders, drivers, a map service and a database, then ask the interviewer whether the design looks right.",
        "Immediately list technologies: Kafka for location updates, Cassandra for storage, Redis for matching.",
        "Ask the interviewer to describe their reference architecture so you can improve it."
      ],
      answer: 0,
      explain: "SDE-2 candidates are expected to drive: scope the problem, establish scale and state assumptions before designing. Option 1 starts designing with no scope, option 2 is buzzword-first and commits to technologies before requirements, and option 3 hands the thinking back to the interviewer, which defeats the purpose of the exercise."
    },
    {
      q: "A candidate designs a clean architecture for a chat app and performs well on components, but never mentions what happens when a server dies or a message is delivered twice. How is this likely scored?",
      options: [
        "Fine for SDE-2 because failure handling is only required at SDE-3.",
        "Fine as long as the diagram contains replicas.",
        "A notable gap: SDE-2 candidates are expected to raise failure scenarios unprompted, so this weakens the evaluation despite strong components.",
        "Irrelevant, since interviewers only grade the happy-path design."
      ],
      answer: 2,
      explain: "Failure handling is a rubric dimension at SDE-2, and raising duplicates, retries and node loss unprompted is a typical separator between SDE-1 and SDE-2 answers. Replicas in a diagram (option 1) are not the same as explaining behaviour under failure. SDE-3 expects deeper recovery and blast-radius thinking, but SDE-2 still needs the basics."
    },
    {
      q: "Mid-interview you realise you made an arithmetic slip: you estimated 1 million QPS when it should be 100,000. The design already includes a sharded cache cluster sized for 1 million. What is the best move?",
      options: [
        "Say nothing and hope the interviewer misses it, since the design is still valid.",
        "Correct it openly, recompute, and revisit which components the smaller number simplifies, such as fewer cache shards.",
        "Restart the design from scratch to be safe.",
        "Blame the assumptions and insist the original number could still happen."
      ],
      answer: 1,
      explain: "Interviewers value self-correction and the habit of tying numbers to decisions. Hiding an error is risky because estimates are visible on the board; restarting everything wastes time; defending a wrong number looks defensive. Correcting calmly and showing that the smaller number lets you simplify is a positive signal."
    },
    {
      q: "You are asked to design a URL shortener and the interviewer says 'assume a few thousand URLs created per day'. A candidate proposes Kafka, a Cassandra cluster and a service mesh. How would an interviewer most likely judge this?",
      options: [
        "Impressive: it shows breadth of technology knowledge.",
        "Neutral: any architecture that works is acceptable.",
        "Positive, because it will handle future growth.",
        "Negative: the design is badly mismatched to the scale, which signals poor judgment and buzzword stacking."
      ],
      answer: 3,
      explain: "A few thousand writes per day is trivially handled by a single relational database and a small cache. Over-engineering is a red flag because it shows the candidate did not use the numbers. A strong candidate would start simple and describe the conditions that would justify each added component."
    },
    {
      q: "In an Indian product-company loop you are given a 60-minute round titled 'LLD' with the prompt 'design a parking lot'. What should your answer focus on?",
      options: [
        "Sharding strategy for parking records across regions and a CDN for map tiles.",
        "Entities, class relationships, interfaces, design patterns (for example strategy for pricing), and thread safety for concurrent entry and exit, ideally with working code.",
        "Back-of-envelope estimation of cars per second across the country.",
        "Kafka event streams for sensor data."
      ],
      answer: 1,
      explain: "LLD rounds evaluate object-oriented modelling, extensibility and in-process concurrency. The architecture-level answers in other options belong in an HLD round. If unsure which round it is, ask the interviewer to confirm."
    },
    {
      q: "The interviewer challenges your choice of a message queue: 'Why not just call the downstream service directly?' Which response best shows SDE-2 trade-off reasoning?",
      options: [
        "'Queues are a best practice for scalable systems.'",
        "'You are right, I will call the service directly.'",
        "'Direct calls couple the request latency to a slow, failure-prone dependency. A queue decouples timing and absorbs bursts at the cost of asynchrony and needing idempotent consumers. If the caller needs a synchronous result, I would call directly.'",
        "'Because Netflix does it that way.'"
      ],
      answer: 2,
      explain: "A strong answer names the reason, the cost and the switching condition. Option 0 is an unreasoned appeal to best practice, option 1 capitulates without analysis, and option 3 is an appeal to authority. The skill is defending with context while staying open to the constraint that would change the answer."
    }
  ],
  flashcards: [
    { front: "What is a system design interview really measuring?", back: "A work sample of how you handle ambiguity: scoping, sizing, designing, justifying trade-offs and handling failure, communicated clearly. It is not a test of memorised architectures." },
    { front: "Name the eight common rubric dimensions.", back: "Requirements, estimation, API and data model, high-level design, deep dive, trade-offs, failure handling, communication." },
    { front: "What is the single biggest difference between SDE-1 and SDE-2 expectations?", back: "Independence: an SDE-2 drives the conversation and produces a justified design without being led, and raises scale and failure concerns unprompted." },
    { front: "HLD vs LLD in one line each.", back: "HLD: services, data stores, scaling and failure across a system. LLD: classes, interfaces, patterns and thread safety for one component." },
    { front: "Three SDE-2 red flags.", back: "Jumping to the solution without scoping, buzzword stacking unrelated to the scale, and happy-path-only designs with no failure handling." },
    { front: "Structure of a strong trade-off statement.", back: "Reason for the choice, the cost you accept, and the condition under which you would switch to the alternative." },
    { front: "How should you respond when an interviewer changes a requirement mid-design?", back: "Restate it, clarify ambiguity, identify what breaks in the current design, propose a layered change, and state its cost." },
    { front: "Why is memorising famous architectures risky?", back: "Interviewers mutate a constraint (multi-region, exactly-once, 100x writes) and a memorised design collapses; understanding why each component exists lets you rebuild." },
    { front: "What should the first 30 seconds of an HLD round contain?", back: "A stated plan (requirements, estimation, API and data, HLD, deep dive, trade-offs and failures) and an invitation for the interviewer to redirect." },
    { front: "How do you spend prep time between reading and practising?", back: "Roughly equal. Reading builds recognition; designing out loud under a timer with a pushing partner builds the actual skill being tested." }
  ],
  resources: [
    { title: "System Design Primer", url: "https://github.com/donnemartin/system-design-primer", type: "repo", author: "Donne Martin", why: "A free, broad index of building blocks and example designs; a good breadth-first map once you know the interview format.", free: true },
    { title: "Hello Interview: system design in a hurry", url: "https://www.hellointerview.com/learn/system-design/in-a-hurry/introduction", type: "article", author: "Hello Interview", why: "Concise description of the interview format and a delivery framework from ex-interviewers; useful for calibrating what a round looks like.", free: true },
    { title: "Designing Data-Intensive Applications", url: "https://dataintensive.net/", type: "book", author: "Martin Kleppmann", why: "The deep reference behind most of the concepts you will be probed on; read selectively for storage, replication and consistency.", free: false },
    { title: "ByteByteGo", url: "https://bytebytego.com/", type: "course", author: "Alex Xu", why: "Visual walk-throughs of common interview problems; useful for seeing many reference designs quickly.", free: false },
    { title: "Gaurav Sen (YouTube)", url: "https://www.youtube.com/@gkcs", type: "video", author: "Gaurav Sen", why: "Intuition-first video explanations of core system design concepts and interview problems.", free: true }
  ]
});
