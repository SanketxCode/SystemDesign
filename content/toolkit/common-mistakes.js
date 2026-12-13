SDH.addTopic({
  id: "common-mistakes",
  track: "toolkit",
  kind: "cheatsheet",
  title: "Common SDE-2 Mistakes (and Fixes)",
  subtitle: "Twenty-six concrete ways candidates lose points, grouped by interview phase, each with what it sounds like, what to say instead and why it costs",
  level: 1,
  minutes: 35,
  importance: 3,
  tags: ["interview", "mistakes", "communication", "cheat-sheet"],
  prereqs: ["interview-framework"],
  related: ["mock-interview-playbook", "sde2-expectations", "tradeoff-cheat-sheet", "pattern-to-problem-map", "final-week-revision", "requirements-gathering"],
  summary: "Most failed system design interviews are not failed on knowledge. They fail on repeatable behaviours: starting to draw before asking, estimating without drawing a conclusion, leaving single points of failure, hand-waving consistency, naming technology without trade-offs, and running out of time. This page lists twenty-six such mistakes by phase, with bad and good phrasing and the reason each one costs points.",
  sections: [
    {
      id: "how-points-are-lost",
      title: "How points are actually lost",
      blocks: [
        { t: "p", text: "Interviewers do not usually write 'candidate did not know consistent hashing'. They write 'jumped into the design without clarifying scope', 'did not discuss failure', 'could not justify the choice of database', 'ran out of time before the deep dive'. Feedback like this is mostly about process and reasoning, not missing facts. That is good news: process failures are fixable with practice in a few weeks, which is what [[mock-interview-playbook]] is for." },
        { t: "p", text: "The mistakes below are grouped by the phase of the 45-minute interview in which they occur (the stages are described in [[interview-framework]]). For each, the sample lines are deliberately realistic and a little blunt. The 'bad' line is not a straw man; it is what nervous, well-prepared candidates really say. The 'better' line is short enough to say aloud without slowing down." },
        { t: "diagram", dir: "LR", caption: "Where each group of mistakes lives in the interview.",
          nodes: [
            { id: "r", label: "Requirements", kind: "user", sub: "mistakes 1-3" },
            { id: "e", label: "Estimation", kind: "cron", sub: "mistakes 4-6" },
            { id: "a", label: "API + data model", kind: "gateway", sub: "mistakes 7-9" },
            { id: "h", label: "High-level design", kind: "service", sub: "mistakes 10-13" },
            { id: "d", label: "Deep dive", kind: "db", sub: "mistakes 14-17" },
            { id: "t", label: "Trade-offs + failure", kind: "cache", sub: "mistakes 18-21" },
            { id: "c", label: "Communication + time", kind: "client", sub: "mistakes 22-26" }
          ],
          edges: [
            { from: "r", to: "e" }, { from: "e", to: "a" }, { from: "a", to: "h" }, { from: "h", to: "d" }, { from: "d", to: "t" }, { from: "t", to: "c" }
          ] },
        { t: "callout", kind: "tip", title: "How to use this page", text: "Do not memorise it. Read it once, then after each mock interview scan the headings and mark which mistakes you made. After five mocks you will see two or three that repeat. Fix those first; they are your personal top-three." }
      ]
    },
    {
      id: "requirements-mistakes",
      title: "Phase 1: requirements and scope",
      blocks: [
        { t: "h", text: "1. Jumping to boxes without requirements" },
        { t: "p", text: "The prompt is deliberately ambiguous. If you start drawing a load balancer in the first minute, you have chosen an architecture for an unknown problem and signalled that you solve before you understand. The cost is concrete: every later decision lacks a stated reason, so the interviewer cannot tell whether your choices are good." },
        { t: "code", lang: "text", code: "BAD:    'Okay, URL shortener. So we have a client, a load balancer, a few app servers,\n         and a database...'\nBETTER: 'Before I draw anything: is this a public service or internal? Do links expire?\n         Do we need custom aliases and click analytics? And roughly how many new links\n         per day and redirects per day should I plan for?'" },
        { t: "h", text: "2. Asking a generic checklist instead of decision-relevant questions" },
        { t: "p", text: "Some candidates recite 'functional, non-functional, scale, users' as ritual and then ignore the answers. A question earns credit only if its answer would change the design. 'How many users?' is weaker than 'what is the read-to-write ratio, since that decides whether I optimise the read path with caching or the write path with batching?'" },
        { t: "code", lang: "text", code: "BAD:    'What are the functional requirements? What are the non-functional requirements?'\nBETTER: 'Do messages need to be delivered in order within a conversation, even if that\n         costs latency? I will assume yes and revisit if you want eventual ordering.'" },
        { t: "h", text: "3. Not stating scope or what is out of scope" },
        { t: "p", text: "A 45-minute interview cannot cover a whole product. If you do not choose the scope, either you try to cover everything shallowly, or the interviewer picks a path you did not prepare for. Saying what you will not do is a senior behaviour, because it shows you can prioritise." },
        { t: "code", lang: "text", code: "BAD:    (silently designs auth, billing, search, recommendations and admin tools)\nBETTER: 'I will focus on posting and the home timeline. Search, ads and moderation are out\n         of scope unless you want one of them as a deep dive.'" },
        { t: "p", text: "Fix: use the steps in [[requirements-gathering]]; finish the phase by writing five or six bullet requirements and two or three explicit non-goals on the board." }
      ]
    },
    {
      id: "estimation-mistakes",
      title: "Phase 2: estimation",
      blocks: [
        { t: "h", text: "4. Estimation with no consequence" },
        { t: "p", text: "A very common estimation error is producing numbers and then not using them. 'That is about 40,000 requests per second' followed by an unchanged design tells the interviewer the math was theatre. Each number should end in a sentence beginning 'so'." },
        { t: "code", lang: "text", code: "BAD:    '100M daily users, 10 reads each... about 12,000 reads per second. Okay.\n         Now the database...'\nBETTER: '12,000 average, maybe 40,000 at peak. One Postgres primary will not serve\n         40,000 reads per second of this shape, so reads go through a cache with a high\n         hit rate, and the database sees under 10 percent of that.'" },
        { t: "h", text: "5. False precision and arithmetic slips" },
        { t: "p", text: "Writing '11,574.07 QPS' signals that you do not understand estimation. Order of magnitude is the goal. Equally costly: unit errors (confusing bits and bytes, million and billion) that go uncaught and then lead to a design for a load off by 1000x. Round aggressively (86,400 seconds in a day is about 100,000), and say that you are rounding." },
        { t: "code", lang: "text", code: "BAD:    '1 billion * 500 bytes = 5 TB' (it is 500 GB)\nBETTER: '1 billion rows at 500 bytes is 5 x 10^11 bytes, 500 GB. Let me sanity check:\n         1 million rows is 500 MB, a thousand of those is 500 GB. Yes.'" },
        { t: "h", text: "6. Averages without peaks, and ignoring read/write ratio" },
        { t: "p", text: "Capacity is dictated by peak, not average. Traffic is bursty, usually 2x to 10x the daily average at peak, and much more for event-driven systems (ticket sales, flash sales). Also, a system that is 100:1 reads to writes and one that is 1:1 need different designs even at the same total QPS." },
        { t: "code", lang: "text", code: "BAD:    'We have 5,000 writes per second on average.'\nBETTER: '5,000 average writes, but sales events spike to roughly 20x, so I size the\n         queue and the write path for 100,000 per second and let the workers drain it.'" },
        { t: "p", text: "Fix: drill [[back-of-envelope]] and [[numbers-every-engineer-knows]]; always finish a calculation with a design consequence." }
      ]
    },
    {
      id: "model-mistakes",
      title: "Phase 3: API and data model",
      blocks: [
        { t: "h", text: "7. An unclear data model" },
        { t: "p", text: "Candidates often name a database and never say what is in it. Interviewers want entities, primary keys, the main queries, and the partition key. Without them, statements such as 'we shard the table' are unfalsifiable." },
        { t: "code", lang: "text", code: "BAD:    'We store messages in Cassandra.'\nBETTER: 'Messages table: partition key conversation_id, clustering key message_id (time-ordered),\n         columns sender, body, created_at. The main query is the latest 50 messages for a\n         conversation, which is a single-partition range scan.'" },
        { t: "h", text: "8. Choosing the database by buzzword, or one database for everything" },
        { t: "p", text: "Saying 'NoSQL because it scales' is the classic answer that loses the point. The opposite error is putting every kind of data in one Postgres without noting its limits. Choose from the access pattern and consistency need, per data type." },
        { t: "code", lang: "text", code: "BAD:    'We will use MongoDB because it is scalable and flexible.'\nBETTER: 'Orders need transactions across order and payment rows, so Postgres. Sessions are\n         pure key lookups with a TTL, so Redis. Product images go to object storage with\n         the URL in the product row.'" },
        { t: "h", text: "9. An API that ignores pagination, idempotency, auth and errors" },
        { t: "p", text: "A list endpoint without pagination, or a POST that creates a payment with no idempotency key, reads as junior design. You do not need to specify every field, but you should mention these properties for the one or two endpoints that matter." },
        { t: "code", lang: "text", code: "BAD:    'POST /payments { amount, card }  returns 200'\nBETTER: 'POST /payments with an Idempotency-Key header; the server stores the key with the\n         result so a retried request returns the original response. GET /payments uses\n         cursor pagination, not offsets, because offsets drift under inserts.'" },
        { t: "p", text: "Fix: see [[api-design-best-practices]], [[rest-api-design]], [[db-selection-guide]] and [[nosql-types]]." }
      ]
    },
    {
      id: "hld-mistakes",
      title: "Phase 4: high-level design",
      blocks: [
        { t: "h", text: "10. Single points of failure" },
        { t: "p", text: "A diagram with exactly one of everything (one load balancer, one database, one queue) is an immediate flag. Even if you plan to add replicas later, say so while drawing; the interviewer will otherwise ask and mark the delay." },
        { t: "code", lang: "text", code: "BAD:    (draws one DB, one cache, one queue; interviewer asks 'what if the DB dies?'\n         and the candidate says 'we would restore a backup')\nBETTER: 'The primary has a synchronous replica in another zone with automatic failover.\n         The cache is a cluster; if one node dies we lose a slice of keys and the database\n         absorbs the misses. The load balancer pair uses a virtual IP.'" },
        { t: "h", text: "11. Over-engineering with Kafka, microservices and Kubernetes" },
        { t: "p", text: "A design with eight microservices, a Kafka cluster and a service mesh for a feature handling 50 requests per second shows that you reach for technology rather than needs. The cost is double: you spend minutes on parts that do not matter, and you invite questions about operating them. Start with the smallest design that meets the numbers and extend it where the numbers force you." },
        { t: "code", lang: "text", code: "BAD:    'The poll service publishes to Kafka, which the vote-aggregation microservice consumes,\n         writing to Cassandra and a Redis cache...' (at 200 votes per minute)\nBETTER: 'At 200 votes per minute this is one service and one Postgres table with a unique\n         constraint on (poll_id, user_id). I would add a queue only if vote volume grew\n         by three orders of magnitude.'" },
        { t: "h", text: "12. Drawing without narrating" },
        { t: "p", text: "Silence while you draw leaves the interviewer to guess your intent and wastes their ability to steer you. Walk one request through the diagram aloud, arrow by arrow: it also catches your own mistakes." },
        { t: "code", lang: "text", code: "BAD:    (draws for four minutes without speaking)\nBETTER: 'A write comes in at the API gateway, which authenticates and rate limits, then the\n         post service writes to the posts table and publishes a post_created event. The\n         fan-out workers read that event and update follower timelines in Redis.'" },
        { t: "h", text: "13. Magic boxes" },
        { t: "p", text: "Boxes labelled 'recommendation service', 'matching engine' or 'AI' that do everything, with no description of what goes in or out or how, are magic boxes. If a component is out of scope, say so explicitly; if it is in scope, specify its input, output and one mechanism." },
        { t: "code", lang: "text", code: "BAD:    'The matching service finds the best driver.'\nBETTER: 'The matching service takes a rider location, queries the geo index for drivers within\n         a few kilometres, ranks them by ETA from the routing service, offers to the best, and\n         records the assignment with a conditional write so one driver cannot get two trips.'" },
        { t: "p", text: "Fix: practise the one-request walkthrough from [[interview-framework]]; check each box against [[failure-modes-spof]]." }
      ]
    },
    {
      id: "deep-dive-mistakes",
      title: "Phase 5: deep dive",
      blocks: [
        { t: "h", text: "14. Hand-waving consistency" },
        { t: "p", text: "Saying 'we will use eventual consistency' or 'it is consistent' without explaining what users see is a red flag. State per operation what happens during replication lag, and what you do about it." },
        { t: "code", lang: "text", code: "BAD:    'It is eventually consistent, so it is fine.'\nBETTER: 'Likes are eventually consistent: the count can lag by a few seconds and that is fine.\n         Account balances use the leader and a transaction. After a user edits their profile\n         I read from the leader for 10 seconds so they see their own change.'" },
        { t: "h", text: "15. Ignoring hot keys and skew" },
        { t: "p", text: "Uniform load is a beginner's assumption. Real traffic has celebrities, viral links and flash sales; hashing does not fix a single hot key. Raise it before the interviewer does." },
        { t: "code", lang: "text", code: "BAD:    'We hash the user id across 100 shards so load is evenly distributed.'\nBETTER: 'Hashing spreads keys evenly, not requests. A viral link is still one key on one shard.\n         For the head of the distribution I would add an in-process cache and replicate\n         that key across a few cache nodes, and coalesce concurrent misses.'" },
        { t: "h", text: "16. Forgetting idempotency and retries" },
        { t: "p", text: "Every network call can be retried and every message can be delivered twice. Designs that charge, send or count without addressing duplicates are incorrect rather than incomplete." },
        { t: "code", lang: "text", code: "BAD:    'The worker takes the message, charges the card, then acks the message.'\nBETTER: 'The worker may crash between charge and ack, so the message is redelivered. The\n         charge carries an idempotency key derived from the order id; the processor returns\n         the original result on a repeat, so a duplicate is harmless.'" },
        { t: "h", text: "17. Shallow everywhere, or deep in the wrong place" },
        { t: "p", text: "Spending twenty minutes on a perfect database schema while the problem's hard part (fan-out, assignment, ordering) goes untouched is a classic miss. The opposite, saying 'I would use X' for every component without depth in any, is also a failure. Choose the one or two components that are hardest for this problem, announce the choice, and go three levels deep." },
        { t: "code", lang: "text", code: "BAD:    (spends 15 minutes on the user table, 3 minutes on the whole of matching)\nBETTER: 'The hard part here is assigning one driver to one rider under concurrency and location\n         churn, so I will go deep there. Is that where you want me to focus?'" },
        { t: "p", text: "Fix: use [[pattern-to-problem-map]] to recognise the hard part, and [[consistency-models]], [[cache-pitfalls]], [[idempotency-exactly-once]] to prepare the mechanisms." }
      ]
    },
    {
      id: "tradeoff-failure-mistakes",
      title: "Phase 6: trade-offs, failure and operations",
      blocks: [
        { t: "h", text: "18. Not stating trade-offs" },
        { t: "p", text: "An answer composed of 'we use X' statements gives the interviewer nothing to score for reasoning. Every non-trivial decision needs an alternative and a cost. It is a common reason a technically correct design is rated 'adequate' rather than 'strong'." },
        { t: "code", lang: "text", code: "BAD:    'We use Redis for the cache.'\nBETTER: 'Redis for the cache: it gives sub-millisecond reads and rich structures. The cost is\n         memory, which is expensive, and eviction means some reads fall through to the\n         database. A local in-process cache would be faster still but cannot be invalidated\n         across nodes, so I use it only for static configuration.'" },
        { t: "h", text: "19. Ignoring failure modes" },
        { t: "p", text: "A design is a happy path until someone asks 'what if'. Proactively walk failures: a dependency times out, a node dies, a region is lost, the queue backs up, a deploy goes wrong. You do not need an answer to everything, but you need a method." },
        { t: "code", lang: "text", code: "BAD:    'And that is the design.'\nBETTER: 'Failures: if the payment provider times out we retry with backoff and jitter behind a\n         circuit breaker, and the order stays in PENDING. If the queue backs up we shed\n         non-critical work first. If a cache node dies the database sees a spike, so\n         requests for the same key are coalesced.'" },
        { t: "h", text: "20. No monitoring or operability" },
        { t: "p", text: "Skipping observability implies the system is built and forgotten. Two sentences suffice: what you would measure to know it works, and what would page someone." },
        { t: "code", lang: "text", code: "BAD:    (no mention of monitoring at all)\nBETTER: 'I would track p99 redirect latency, cache hit rate, replication lag and error rate per\n         endpoint. The alert is on p99 above 200 ms for five minutes, or hit rate below 90\n         percent, which would mean the database is about to take the load.'" },
        { t: "h", text: "21. Forgetting security and abuse" },
        { t: "p", text: "Public APIs get abused. A shortener is used for phishing, a feed is spammed, a login endpoint is brute-forced. You need not design the whole security layer; mention authentication, rate limiting and one abuse vector relevant to the product." },
        { t: "code", lang: "text", code: "BAD:    (no mention of auth, limits or abuse)\nBETTER: 'Anonymous creation is rate limited per IP with a token bucket, and URLs are checked\n         against a malicious-domain list asynchronously; flagged links are disabled.'" },
        { t: "p", text: "Fix: keep a failure checklist (dependency, node, zone, overload, bad deploy, data corruption) and see [[failure-modes-spof]], [[retries-backoff-jitter]], [[circuit-breaker-bulkhead]], [[observability]], [[slo-sla-sli]]." }
      ]
    },
    {
      id: "communication-mistakes",
      title: "Phase 7: communication, hints and time",
      blocks: [
        { t: "h", text: "22. Not handling hints" },
        { t: "p", text: "When an interviewer says 'what about hot keys?' or 'have you considered a queue?', they are usually pointing at a gap. Ignoring the hint or defending the existing design without examining it is read as an inability to collaborate. Treat hints as free information." },
        { t: "code", lang: "text", code: "BAD:    'No, I think this is fine.' (without examining the concern)\nBETTER: 'Good point. With one shard per celebrity the hot key would saturate it. I will add a\n         replicated cache in front and split the counter into 16 sub-counters summed at read.\n         Does that address the concern you had in mind?'" },
        { t: "h", text: "23. Time mismanagement" },
        { t: "p", text: "Common patterns: twenty minutes on requirements and estimation, leaving five for design; or finishing the design in fifteen minutes and then sitting idle. Put a rough minute budget on the board and glance at the clock at each stage boundary." },
        { t: "code", lang: "text", code: "BAD:    (at minute 30) 'Let me go back and refine the requirements.'\nBETTER: (at minute 19) 'I will spend about five more minutes on the high-level design and keep\n         the last twenty for the deep dive, failures and wrap-up.'" },
        { t: "h", text: "24. Defensiveness, or silent thinking" },
        { t: "p", text: "Two opposite behaviours. Defensiveness: arguing for a design after the interviewer has demonstrated a flaw. Silence: thinking for two minutes without speaking. Both hide your reasoning. Narrate your thinking in short phrases and treat flaws as things to fix together." },
        { t: "code", lang: "text", code: "BAD:    (two minutes of silence while reading the board)\nBETTER: 'Let me think out loud: if the queue is partitioned by user id, ordering per user is\n         preserved, but a single hot user could make one partition slow. Let me look at that.'" },
        { t: "h", text: "25. Name-dropping technology you cannot explain" },
        { t: "p", text: "Saying 'we use Flink for windowing' invites 'how does it handle late data?'. If you cannot go one level down, describe the property instead and say 'for example, Flink'. An honest boundary is respected; a bluff discovered is costly." },
        { t: "code", lang: "text", code: "BAD:    'We use Cassandra, it is AP and has tunable consistency.' (cannot explain quorums)\nBETTER: 'I want a leaderless store with tunable consistency, for example Cassandra. With three\n         replicas, writing and reading at quorum overlaps by at least one node. I know the\n         concept better than the operational detail of any single product.'" },
        { t: "h", text: "26. Reciting a memorised design" },
        { t: "p", text: "If the prompt is the famous one and you recite the famous answer, the interviewer will change a requirement to see whether you can reason. A recited design collapses at the first change; a derived design bends. Show derivation: requirement, numbers, choice, alternative." },
        { t: "code", lang: "text", code: "BAD:    'Twitter uses fan-out on write with Redis, so we will do that.' (without checking scale)\nBETTER: 'With 300 million users and an average of 200 followers, push is affordable for most\n         accounts. The exception is accounts with millions of followers, so I will treat them\n         differently. If the follower counts were much smaller, I would skip the cache of timelines entirely.'" },
        { t: "p", text: "Fix: rehearse with a partner who interrupts and changes requirements; see [[mock-interview-playbook]] and [[sde2-expectations]]." }
      ]
    },
    {
      id: "fix-map",
      title: "A fix map and a two-minute self-audit",
      blocks: [
        { t: "table", head: ["Mistake cluster", "Symptom in a mock", "Drill", "Reread"], rows: [
          ["Requirements (1-3)", "You are drawing before minute three", "Write 6 requirements and 3 non-goals before any box; time it", "[[requirements-gathering]]"],
          ["Estimation (4-6)", "Numbers appear, design does not change", "End each estimate with 'so ...'; practise 10 estimates", "[[back-of-envelope]], [[numbers-every-engineer-knows]]"],
          ["Model and API (7-9)", "You cannot name the partition key", "For every store, say key, query, index", "[[db-selection-guide]], [[api-design-best-practices]]"],
          ["High-level (10-13)", "Interviewer asks 'what if X dies?'", "Circle every box and answer: what if it dies, what if it is slow", "[[failure-modes-spof]], [[monolith-vs-microservices]]"],
          ["Deep dive (14-17)", "Interviewer asks 'how does that actually work?'", "For three concepts, explain the mechanism in 90 seconds", "[[consistency-models]], [[cache-pitfalls]], [[idempotency-exactly-once]]"],
          ["Trade-offs and failure (18-21)", "'Why not X?' catches you", "Say alternative and cost for each choice", "[[tradeoff-cheat-sheet]], [[tradeoff-thinking]]"],
          ["Communication (22-26)", "Long silences, arguments, over-correction", "Record a mock and count silences over 20 seconds", "[[mock-interview-playbook]]"]
        ], caption: "Map each recurring mistake to a drill and a topic." },
        { t: "steps", title: "Two-minute self-audit after every mock", items: [
          { title: "Check the opening", text: "Did I ask questions whose answers changed the design? Did I write requirements and out-of-scope items?" },
          { title: "Check the numbers", text: "Did every estimate lead to a design decision? Were units right?" },
          { title: "Check each box", text: "Is there any single point of failure left? Did I say what happens on failure of each?" },
          { title: "Check each choice", text: "Did I state an alternative and a cost for every major decision?" },
          { title: "Check the deep dive", text: "Did I pick the hardest part, go to mechanism level, and mention hot keys, idempotency and consistency?" },
          { title: "Check the room", text: "Did I use hints, speak continuously, and finish with time to spare?" }
        ] },
        { t: "callout", kind: "sde2", title: "The pattern behind all 26", text: "Each mistake is a case of either **not using information you already have** (the requirements, the numbers, the hint, the failure case) or **not showing reasoning you already did** (the trade-off, the alternative, the mechanism). SDE-2 interviews reward making your reasoning visible. See [[sde2-vs-sde1-vs-sde3]] for how the expected visibility rises with level." }
      ]
    }
  ],
  takeaways: [
    "Many failures in system design interviews are about process and visible reasoning, not missing facts, and they are fixable with deliberate mock practice.",
    "Never draw before you have asked decision-relevant questions and written down requirements and non-goals.",
    "Each estimate must end in a design consequence; round aggressively, think in peaks, and check units.",
    "For every store, state the key, the main query and the partition key; choose databases from access patterns, not brand names.",
    "Remove single points of failure while drawing, and walk failure cases yourself before being asked: dependency, node, zone, overload, bad deploy.",
    "State an alternative and a cost for every important choice, and a flip condition; this is the biggest quality signal.",
    "Treat hints as information, narrate your thinking, watch the clock, and derive the design instead of reciting one.",
    "After every mock, run the two-minute self-audit and keep a running list of your own top-three mistakes."
  ],
  interviewQuestions: [
    { q: "You realise at minute 30 that your design has a single point of failure you did not mention. What do you do?", level: "SDE-2", hint: "Own it quickly, fix it, and show you know the systematic way to find these.",
      answer: ["Say so plainly: 'I see the queue is a single point of failure; let me fix that.' Do not hide it or wait to be asked.", "Propose a concrete fix with its cost: replicated brokers across zones, with acknowledgement from a quorum, trading some write latency.", "Show method: 'I will scan every box and ask what happens if it dies or slows down', and do that for the remaining boxes quickly.", "Check whether the fix creates a new problem such as a coordinator or a data-consistency issue."] },
    { q: "The interviewer asks 'why not use Kafka here?' for a design you proposed with a simple queue. How do you respond?", level: "SDE-2", hint: "State the requirement that would justify a log, and whether it applies.",
      answer: ["Describe what Kafka-style logs add: replay, multiple independent consumers, high throughput with per-partition ordering.", "Say whether those requirements exist: 'only one consumer group processes these tasks and no replay is needed, so a managed queue is simpler to operate'.", "Name the flip condition: 'if analytics or a second team needs the same event stream, I would switch to a log'.", "Avoid defensiveness; show you chose deliberately, not out of ignorance."] },
    { q: "Describe the three mistakes you most often make in mock interviews and how you counter them.", level: "SDE-2", hint: "A good answer is specific and shows a feedback loop, not generic modesty.",
      answer: ["Name specific recurring mistakes, such as estimating without conclusions, or forgetting idempotency, with evidence from recorded mocks.", "Describe the drill that counters each (for example, ending every estimate with a 'so' sentence, or a checklist at the end of the deep dive).", "Describe how you measure improvement: re-recording, a rubric score, a peer review.", "Show you treat feedback as data."] }
  ],
  quiz: [
    { q: "At minute 2 of 'design a chat app' the candidate begins drawing a load balancer and WebSocket servers. What is the main issue?", options: ["WebSockets are never the right choice for chat", "The load balancer should come last", "The candidate should have started with the database schema", "No requirements or scale were established, so the architecture has no stated justification and may be wrong for the actual need"], answer: 3, explain: "The problem is not the specific component; it is that choices are being made before the problem is understood. WebSockets may be right, but the interviewer cannot tell whether the candidate knows why. Starting with the schema would be the same mistake in a different order." },
    { q: "A candidate calculates 40,000 peak reads per second, then proposes a single Postgres instance with no cache or replicas. Which mistake is this?", options: ["Estimating without carrying the consequence into the design", "False precision", "Forgetting security", "Over-engineering"], answer: 0, explain: "The number should have driven the design: 40,000 reads per second needs a cache and replicas. Estimation that does not change the design is theatre. It is not over-engineering (the design is too small, not too large) nor false precision." },
    { q: "Asked about a viral link, a candidate says 'we hash across 100 shards so load is evenly distributed.' What is wrong?", options: ["Hashing is not used for sharding", "A single hot key still lands on a single shard; hashing evens out keys, not request volume per key", "100 shards is too many", "The candidate should have used range partitioning"], answer: 1, explain: "Hashing spreads distinct keys evenly but cannot split one key's traffic. Mitigations are replicated caches, local caches, request coalescing, or splitting the key. Range partitioning would make skew worse, and the shard count is not the issue." },
    { q: "Which statement about the same decision shows the strongest trade-off reasoning?", options: ["'I will use Cassandra, it scales well.'", "'I will use Cassandra because it is what Facebook used.'", "'Writes are 20,000 per second and queries are by conversation id, so a wide-column store fits; the cost is no joins and weaker transactions, which we do not need here.'", "'A SQL database or a NoSQL database could both work.'"], answer: 2, explain: "The third states the requirement and numbers, the fit, and the cost, and shows why the cost is acceptable. The others are appeals to scale or authority, or a refusal to decide, which interviewers read as missing reasoning." },
    { q: "An interviewer asks 'what about duplicate messages?' and the candidate replies 'the queue guarantees exactly-once so it cannot happen.' What is the best critique?", options: ["It is correct; managed queues guarantee exactly-once", "The candidate should have used a database instead", "Exactly-once end to end is not something a queue alone can guarantee; consumers need idempotency, since crashes between processing and ack cause redelivery", "Duplicates only matter for payments"], answer: 2, explain: "A consumer can process a message and crash before acknowledging, causing redelivery. Systems offer at-least-once plus idempotent processing, or exactly-once within a bounded system, not as a global guarantee. Duplicates matter in any non-idempotent side effect, not only payments." },
    { q: "At minute 25 of 45 the candidate is still refining the user table schema. The hard part of the problem has not been touched. What is the best recovery?", options: ["Continue; the schema is the foundation", "Say aloud that you will stop here, name the hard part, and ask whether the interviewer wants to go deep there now", "Skip the remaining parts and wrap up", "Restart the design with a different architecture"], answer: 1, explain: "Naming the time problem and redirecting shows self-awareness and recovers the interview. Continuing wastes the remaining time, skipping the hard part forfeits the deep-dive score, and restarting burns more minutes." }
  ],
  flashcards: [
    { front: "What should every estimate end with?", back: "A design consequence: 'so we need a cache', 'so one node is enough', 'so we must shard'. Numbers without a consequence are wasted time." },
    { front: "What does hashing a key across N shards not fix?", back: "A hot key. Hashing spreads distinct keys, not the request volume to a single key; use replicated or local caches, coalescing or key splitting." },
    { front: "The three-part trade-off sentence", back: "I choose X because requirement R; the cost is C; I would switch to Y if the requirement changed to Q." },
    { front: "Why is 'exactly-once' a risky claim?", back: "Crashes between processing and acknowledgement cause redelivery. Build at-least-once with idempotent handlers; exactly-once holds only inside bounded systems." },
    { front: "What makes a clarifying question good?", back: "Its answer would change the design, e.g. read/write ratio, ordering needs, consistency tolerance, expiry, scale." },
    { front: "Two ways to waste the deep dive", back: "Going deep on a component that is not the hard part, or staying shallow on everything and never getting to mechanism level." },
    { front: "How to treat an interviewer's hint", back: "As free information about a gap: acknowledge it, examine it, fix the design, and check the fix with the interviewer." },
    { front: "The one-line failure checklist", back: "Dependency slow or down, node dies, zone or region dies, overload, bad deploy, data corruption, duplicate delivery." },
    { front: "Minimum monitoring sentence", back: "Name two or three metrics (latency percentile, error rate, hit rate or lag) and the alert threshold that would page someone." },
    { front: "Why not recite a famous design?", back: "Interviewers change a requirement; a recited design breaks, a derived one adapts. Show requirement, numbers, choice and alternative." }
  ],
  resources: [
    { title: "Google SRE Book: Table of Contents", url: "https://sre.google/sre-book/table-of-contents/", type: "book", author: "Google SRE", why: "Chapters on monitoring, handling overload and cascading failures give the vocabulary for the failure and operations mistakes.", free: true },
    { title: "System Design Primer", url: "https://github.com/donnemartin/system-design-primer", type: "repo", author: "Donne Martin", why: "A broad checklist of topics; use it to see which mechanism a mistake is missing.", free: true },
    { title: "Hello Interview: system design in a hurry", url: "https://www.hellointerview.com/learn/system-design/in-a-hurry/introduction", type: "article", author: "Hello Interview", why: "A practitioner-written delivery framework and common-pitfall notes that complement the phase-by-phase list here.", free: true },
    { title: "AWS Builders' Library", url: "https://aws.amazon.com/builders-library/", type: "article", author: "Amazon", why: "Deep, honest articles on timeouts, retries, backoff, load shedding and avoiding fallback, the failure-handling mistakes in this page.", free: true }
  ]
});
