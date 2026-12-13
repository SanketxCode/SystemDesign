SDH.addTopic({
  id: "requirements-gathering",
  track: "start",
  kind: "concept",
  title: "Functional vs Non-Functional Requirements",
  subtitle: "How to turn a one-line prompt into a bounded, testable problem before drawing a single box",
  level: 1,
  minutes: 30,
  importance: 3,
  tags: ["requirements", "interview", "nfr", "scoping"],
  prereqs: ["sde2-expectations"],
  related: ["interview-framework", "back-of-envelope", "core-concepts", "tradeoff-thinking", "cap-theorem", "slo-sla-sli"],
  summary: "Requirements are the inputs of design: change them and the right architecture changes. This topic separates functional from non-functional requirements, gives a clarifying-question checklist by domain, shows how to pin down scale, read/write ratio and consistency expectations, and walks through three worked examples.",
  sections: [
    {
      id: "intuition",
      title: "Why requirements decide the architecture",
      blocks: [
        { t: "p", text: "A builder who is told 'build me a bridge' does not start pouring concrete. They ask: over what? A stream, a motorway? How many vehicles a day? Pedestrians? What budget? A footbridge over a creek and a suspension bridge over an estuary share a word and almost nothing else. Software is the same. 'Design a chat app' could mean a team chat tool for 5,000 employees (one database, WebSocket servers, done in a week) or a WhatsApp-scale messenger with end-to-end encryption and a billion users (sharded storage, multi-region, push notification fan-out)." },
        { t: "p", text: "Requirements gathering is therefore not bureaucracy before the real work. It **is** the first design decision, because it picks which of the many valid architectures you are building. Skipping it is the single most common cause of designs that are technically fine but answer the wrong question, and it is a major rubric dimension at SDE-2 ([[sde2-expectations]])." },
        { t: "p", text: "Without this step you also lose the ability to *justify* anything. 'I chose a NoSQL database' is arbitrary; 'I chose a wide-column store because the main access pattern is time-ordered writes at 200,000 per second and we can tolerate eventual consistency' is a design, because every clause traces to a requirement you stated earlier." },
        { t: "callout", kind: "analogy", title: "Requirements are the test suite for your design", text: "A functional requirement is a feature test ('a user can post a photo'). A non-functional requirement is a performance, reliability or cost test ('p99 feed load under 300 ms, 99.95% available'). If you cannot state the tests, you cannot tell whether your design passes." }
      ]
    },
    {
      id: "how-it-works",
      title: "Functional vs non-functional requirements",
      blocks: [
        { t: "p", text: "**Functional requirements (FRs)** describe *what the system does*: the features and behaviours visible to users or other systems. **Non-functional requirements (NFRs)**, also called quality attributes or constraints, describe *how well* it does them: speed, scale, availability, consistency, durability, security, cost and operability. A common interview mistake is listing only FRs. At SDE-2 the NFRs are where the design lives, because functional features are mostly CRUD and the interesting choices come from the qualities you must hit." },
        { t: "table", head: ["", "Functional", "Non-functional"], rows: [
          ["Question answered", "What can users do?", "How fast, how reliable, how big, how safe?"],
          ["Example (URL shortener)", "Create short link; redirect to the original", "Redirect p99 < 100 ms; 99.95% available; 100M new links per month; link never maps to two URLs"],
          ["Example (chat)", "Send 1:1 and group messages; see delivery status; message history", "Delivery latency < 500 ms when online; no message lost; ordered within a conversation; 50M concurrent connections"],
          ["Typical form", "Verb phrases, user stories", "Measurable targets with numbers and percentiles"],
          ["Effect on design", "Determines components and APIs", "Determines the technology choices, replication, caching, partitioning"],
          ["Failure of the design looks like", "Missing capability", "Slow, down, wrong or too expensive"]
        ] },
        { t: "p", text: "Always make NFRs **measurable**. 'Fast' and 'highly available' do not drive decisions. 'p99 under 200 ms' and '99.95 percent monthly availability' do. If the interviewer does not give numbers, propose them and ask for agreement. The vocabulary for the main NFRs is in [[core-concepts]] and the availability maths in [[availability-nines]]." },
        { t: "h", text: "The NFR menu" },
        { t: "list", ordered: false, items: [
          "**Scale:** users, daily actives, requests per second, data volume, growth rate.",
          "**Latency:** per operation, at a percentile (p50, p99), end to end or server side.",
          "**Throughput:** sustained and peak requests or events per second.",
          "**Availability:** target uptime, tolerance to regional failure, acceptable degraded modes.",
          "**Consistency:** must reads see the latest write? Which operations need strong guarantees (balances, inventory) and which tolerate staleness (like counts)?",
          "**Durability:** can any acknowledged write be lost? For how long must data be kept?",
          "**Security and privacy:** authentication, authorisation, encryption, data residency, retention.",
          "**Cost and operability:** budget limits, team size, on-call burden, observability needs."
        ] },
        { t: "diagram", dir: "LR", caption: "From a one-line prompt to a bounded problem. The output of this stage is a short written contract: FR list, NFR list, out-of-scope list and assumptions.",
          nodes: [
            { id: "p", label: "Vague prompt", kind: "user", sub: "design a chat app" },
            { id: "q", label: "Clarifying questions", kind: "gateway", sub: "users, features, scale" },
            { id: "fr", label: "Functional reqs", kind: "service", sub: "3-5 core features" },
            { id: "nfr", label: "Non-functional reqs", kind: "cache", sub: "numbers, percentiles" },
            { id: "oos", label: "Out of scope", kind: "queue", sub: "explicit, agreed" },
            { id: "as", label: "Assumptions", kind: "cron", sub: "stated aloud" },
            { id: "d", label: "Design drivers", kind: "db", sub: "what decides the architecture" }
          ],
          edges: [
            { from: "p", to: "q" }, { from: "q", to: "fr" }, { from: "q", to: "nfr" }, { from: "q", to: "oos" },
            { from: "q", to: "as" }, { from: "fr", to: "d" }, { from: "nfr", to: "d" }, { from: "as", to: "d" }
          ] }
      ]
    },
    {
      id: "checklist",
      title: "The clarifying-question checklist",
      blocks: [
        { t: "p", text: "You cannot ask everything in five minutes. The skill is asking the **few questions whose answers change the design**. Use the universal checklist first, then the domain-specific set. For each question, notice what design decision depends on the answer; if none does, skip it." },
        { t: "h", text: "Universal checklist" },
        { t: "table", head: ["Area", "Question to ask", "Design decision it drives"], rows: [
          ["Users", "Who uses it, and how many? Consumers, businesses, internal?", "Scale of everything; security model"],
          ["Core features", "What are the three to five must-have capabilities?", "Component list and API surface"],
          ["Platforms", "Web, mobile, public API?", "Protocol, payload size, push vs pull"],
          ["Scale", "Daily active users? Requests per user per day? Data size per item?", "Estimation, storage and compute"],
          ["Read/write ratio", "Is it read-heavy, write-heavy or balanced?", "Caching, replication, storage engine"],
          ["Latency", "What response time do users expect, and at which percentile?", "Caching, locality, sync vs async"],
          ["Availability", "What happens if it is down for 10 minutes? For regions?", "Redundancy, multi-region, graceful degradation"],
          ["Consistency", "Is stale data acceptable anywhere? For how long?", "Replication mode, DB choice, caching rules"],
          ["Durability", "Can we ever lose acknowledged data?", "Replication, backups, write path (sync vs async)"],
          ["Geography", "Users in one region or global? Data residency rules?", "CDN, multi-region, data placement"],
          ["Growth", "How fast will it grow in a year?", "How much headroom and how soon to shard"],
          ["Out of scope", "Anything we can explicitly leave out (auth, billing, admin, analytics)?", "Keeps the design bounded"]
        ], caption: "Ask the ones relevant to the prompt; skip the rest." },
        { t: "h", text: "Domain-specific question sets" },
        { t: "table", head: ["Domain", "Questions that matter most"], rows: [
          ["Social / feed (Twitter, Instagram)", "Follower distribution (are there celebrities)? Chronological or ranked feed? Media included? Real-time or near-real-time freshness? Edit and delete semantics?"],
          ["Messaging / chat", "1:1 only or groups (max size)? Online presence? Delivery receipts? History retention? End-to-end encryption? Offline delivery? Ordering guarantees?"],
          ["Storage / file sync (Dropbox, Drive)", "Maximum file size? Versioning? Sharing and permissions? Conflict resolution on concurrent edits? Deduplication?"],
          ["Search / typeahead", "Index size and freshness? Ranking or only matching? Typo tolerance? Languages? Personalised results?"],
          ["Commerce / booking / payments", "Inventory limits? Concurrent purchase of the last item? Idempotent payments? Refunds? Auditing? Strong consistency needs?"],
          ["Geo / ride-hailing / delivery", "Location update frequency? Matching radius? Surge pricing? ETA accuracy? Cities or global?"],
          ["Streaming / video", "Live or on-demand? Resolution ladders? DRM? Global audience? Upload volume?"],
          ["Infrastructure (rate limiter, KV store, queue)", "Who are the clients (internal services)? Per-user or per-IP? Latency budget? Fail-open or fail-closed? Ordering and delivery guarantees?"],
          ["Notifications", "Channels (push, SMS, email)? Transactional vs marketing? Delivery guarantees? User preferences and quiet hours? Template system?"],
          ["Analytics / metrics", "Ingest rate? Query latency? Retention and rollups? Accuracy needs (approximate OK)?"]
        ] },
        { t: "callout", kind: "tip", title: "Questions as proposals", text: "Instead of open questions that make the interviewer do work ('how many users?'), offer a proposal they can accept or correct ('I will assume 100 million daily users with a read-heavy 100:1 ratio; shout if that is off'). It is faster, shows judgment, and still invites correction." }
      ]
    },
    {
      id: "scale-and-guarantees",
      title: "Pinning down scale, ratios and guarantees",
      blocks: [
        { t: "h", text: "Scale questions that actually matter" },
        { t: "p", text: "The goal is not precision; it is the **order of magnitude**. Asking 'how many users' is only useful if you convert it to rates. Use three conversions: daily active users (DAU) times actions per user per day gives total requests per day; divide by roughly 100,000 (86,400 rounded) for average per second; multiply by 2 to 5 for peak. Details are in [[back-of-envelope]]. What you want from the interviewer is DAU or total requests, actions per user, payload sizes, and retention period." },
        { t: "h", text: "Read/write ratio" },
        { t: "p", text: "This ratio is the most design-shaping single number. A read-heavy system (URL redirects, product pages, feeds read 100x more than posted) invests in caching, read replicas and precomputation. A write-heavy system (metrics ingestion, logging, location updates) invests in partitioning, batching, log-structured storage ([[b-tree-vs-lsm]]) and queues. A balanced system with conflicting writes (collaborative editing) invests in concurrency control. Ask for the ratio, or propose one and say why." },
        { t: "h", text: "Consistency and availability expectations" },
        { t: "p", text: "Convert vague wishes into concrete scenarios. Instead of 'should it be consistent?', ask: 'If I post and immediately refresh, must I see my own post?' (read-your-writes, cheap to satisfy), 'must every other user see it immediately?' (usually not), 'can two users ever buy the last ticket?' (no, so strong consistency or conditional writes on that path). Likewise for availability: 'if the system must choose between rejecting writes and accepting possibly stale or conflicting data during a network partition, which is acceptable?' That is the CAP question in plain words ([[cap-theorem]], [[consistency-models]])." },
        { t: "table", head: ["Statement", "What to ask", "Typical engineering consequence"], rows: [
          ["'It must be always available'", "What target? 99.9% (about 8.8 hours of downtime a year) or 99.99% (about 53 minutes)? Which operations may degrade?", "Redundancy cost grows steeply per extra nine; define degraded modes ([[availability-nines]])"],
          ["'Data must never be lost'", "Ever, or only after acknowledgement? Is a minute of loss on region failure acceptable (RPO)?", "Synchronous replication or quorum writes; backups; cost and latency rise"],
          ["'Real-time'", "Sub-100 ms, sub-second or within a minute?", "Push vs poll, streaming vs batch ([[realtime-comms]])"],
          ["'Consistent'", "Linearizable for what exactly? Which users must see what, when?", "Single leader, quorum or conditional write for that path; eventual elsewhere"],
          ["'Scalable'", "To what size, in how long?", "Whether to shard now, later or never"]
        ], caption: "Translate adjectives into scenarios and numbers." },
        { t: "h", text: "Out of scope: a feature, not a gap" },
        { t: "p", text: "Declaring what you will *not* design is as important as listing what you will. Say it explicitly and get agreement: 'I will not cover authentication, billing or the admin dashboard.' This protects your time budget and shows you can prioritise. It also gives the interviewer an opening to say 'actually, billing matters here', which is better to learn at minute 3 than at minute 30." },
        { t: "callout", kind: "sde2", title: "Assumptions are part of the answer", text: "When an interviewer says 'you decide', pick numbers and state them: 'I will assume 10 percent of users post daily and 90 percent only read.' A sensible stated assumption is graded positively; an unstated one that turns out wrong silently invalidates the design." }
      ]
    },
    {
      id: "examples",
      title: "Three worked examples",
      blocks: [
        { t: "p", text: "Each example shows the prompt, the questions, plausible answers, and the written requirement set you would leave on the board. The point is the *translation* from answer to design consequence." },
        { t: "h", text: "Example 1: 'Design a notification system'" },
        { t: "sequence", caption: "A requirements conversation for a notification system. Note how each answer is turned into a design consequence.",
          actors: [{ id: "c", label: "Candidate" }, { id: "i", label: "Interviewer" }],
          steps: [
            { from: "c", to: "i", text: "Which channels: push, SMS, email, in-app?" },
            { from: "i", to: "c", text: "Push, SMS and email.", note: "Consequence: pluggable channel providers; per-channel retry and cost" },
            { from: "c", to: "i", text: "Transactional (OTP, order updates), marketing, or both?" },
            { from: "i", to: "c", text: "Both.", note: "Consequence: priority lanes so a marketing blast cannot delay an OTP" },
            { from: "c", to: "i", text: "Scale and delivery guarantee?" },
            { from: "i", to: "c", text: "About 10M users, 100M notifications a day; no loss for transactional.", note: "Consequence: ~1,200/s average, durable queue, at-least-once with dedupe" },
            { from: "c", to: "i", text: "Do users have preferences and quiet hours? Is exact timing needed?" },
            { from: "i", to: "c", text: "Preferences yes; timing within a minute.", note: "Consequence: preference service in the path; scheduler, no real-time guarantee" }
          ] },
        { t: "p", text: "**Written result.** FR: send notification via push, SMS or email; templates; user preferences and opt-out; scheduled sends. NFR: transactional notifications delivered within seconds and never lost (at-least-once with idempotent delivery); marketing within a minute and best effort; 100M per day, about 1,200 per second average and perhaps 5,000 at peak; high availability for the send API. Out of scope: building the push or SMS carriers themselves, analytics dashboards. Assumption: providers are third parties that can fail or throttle. Design drivers: priority queues, retries with backoff ([[retries-backoff-jitter]]), deduplication, provider fallback. See [[cs-notification-system]]." },
        { t: "h", text: "Example 2: 'Design a ticket-booking system'" },
        { t: "p", text: "Key questions: Are seats numbered or general admission? What happens when two users select the same seat at the same moment? How long can a user hold a seat during payment? Is the payment gateway in scope? Expected load: normal days versus a hot on-sale? Suppose the interviewer answers: numbered seats; no double booking, ever; a 10-minute hold; payment through a third party; typical load is light but a popular event sees 500,000 users in the first minute." },
        { t: "p", text: "**Written result.** FR: browse events, view seat map, hold a seat, pay, receive ticket, cancel and release. NFR: **strong consistency on seat state** (a seat has at most one owner); holds expire automatically; the browsing path is read-heavy and can be stale by seconds; the hot on-sale needs queueing or admission control to survive a 500,000-user burst; payment must be idempotent. Out of scope: refunds policy, pricing engine, seat-map editor. Design drivers: a transactional store or conditional updates for seat state, TTL for holds, a waiting room for spikes, idempotency keys for payments ([[idempotency-exactly-once]], [[cs-ticket-booking]]). Notice the contrast with example 1: the same interview, a completely different set of dominant NFRs." },
        { t: "h", text: "Example 3: 'Design a metrics and monitoring system'" },
        { t: "p", text: "Key questions: What produces metrics (servers, apps, containers) and how many sources? Metric types and cardinality? How often does each source report? Query patterns: dashboards, alerting, ad hoc? Retention, and is downsampling acceptable for old data? Is it OK to lose a few data points? Suppose the answers are: 500,000 hosts, each reporting 100 series every 10 seconds; dashboards over the last day need to load in under 2 seconds; alerts must fire within a minute; keep raw data 15 days and rollups for 2 years; losing a tiny fraction of points is acceptable." },
        { t: "calc", title: "Turning the answers into numbers", lines: [
          { label: "Sources", expr: "500,000 hosts", result: "5e5" },
          { label: "Series per host", expr: "100", result: "100" },
          { label: "Total active series", expr: "500,000 x 100", result: "5e7" },
          { label: "Reporting interval", expr: "every 10 s", result: "0.1 per s per series" },
          { label: "Ingest rate (data points per second)", expr: "5e7 x 0.1", result: "5e6" },
          { label: "Bytes per point (assume ~16 B, uncompressed timestamp+value)", expr: "assumption", result: "16" },
          { label: "Raw ingest bandwidth", expr: "5e6 x 16 B", result: "8e7 B/s = 80 MB/s" },
          { label: "Raw data per day", expr: "5e6 x 86,400 x 16 B", result: "6.9e12 B ~ 6.9 TB/day" }
        ], note: "Roughly 5 million points per second is write-heavy at a scale where a single relational database is out of the question. Raw data for 15 days at about 6.9 TB/day is on the order of 100 TB before compression, which time-series compression reduces substantially. Requirements imply a partitioned, append-optimised store and an ingestion buffer ([[time-series-dbs]], [[cs-metrics-monitoring]]). All numbers here are assumptions from the example answers, not facts about any specific product." },
        { t: "p", text: "**Written result.** FR: ingest metrics; query time ranges with aggregation; dashboards; threshold alerts. NFR: 5M points per second sustained ingest; dashboard queries under 2 seconds for the last day; alert evaluation within a minute; 15 days raw retention and 2 years of rollups; tolerate minor data loss but never silently drop whole sources; high availability of ingestion (monitoring must not go down when everything else does). Out of scope: log search, tracing, anomaly detection. This set tells you the design is a write-optimised ingestion pipeline with a time-partitioned store, quite unlike the first two examples." }
      ]
    },
    {
      id: "tradeoffs",
      title: "Trade-offs in the requirements stage",
      blocks: [
        { t: "compare", title: "How many questions to ask", items: [
          { name: "Few, sharp questions (4 to 6)", pros: ["Leaves time for design and deep dive", "Shows prioritisation", "Assumptions can fill the rest"], cons: ["May miss a hidden requirement that reshapes the design", "Relies on you knowing which questions matter"], useWhen: "Almost always at SDE-2. Ask the questions whose answers change the architecture; state assumptions for the rest." },
          { name: "Exhaustive questioning (10+)", pros: ["Very low risk of misunderstanding", "Appropriate for a real kickoff meeting"], cons: ["Eats the interview budget", "Feels like stalling or fear of committing"], useWhen: "Rarely in interviews; fine in real projects where discovery is the job." }
        ] },
        { t: "compare", title: "Precise numbers vs rounded ranges", items: [
          { name: "Ask for exact figures", pros: ["Estimates match the interviewer's reference", "Less room for dispute"], cons: ["Interviewers often have none and will say 'you decide'", "False precision wastes time"], useWhen: "When the interviewer volunteers exact figures; use them." },
          { name: "Propose order-of-magnitude assumptions", pros: ["Fast", "Shows ability to reason under uncertainty", "Easy to adjust"], cons: ["Interviewer may have a different scale in mind"], useWhen: "Default. Say 'about 100M DAU, tell me if it is closer to 1M or 1B', because a 10x difference changes the design." }
        ] },
        { t: "p", text: "A deeper trade-off is **scoping aggressively versus covering the product**. The more you leave out, the deeper you can go on what remains. The risk is cutting something the interviewer considers essential. The practical resolution: list out-of-scope items out loud and check once. If they do not object, you have a mandate." },
        { t: "callout", kind: "warn", title: "Requirements drift", text: "Scale numbers you state at minute 3 must stay consistent through minute 40. If your estimate used 100M DAU and your later cache sizing quietly assumes 10M, a careful interviewer will catch it. Write the final requirement set in one corner of the board and refer back to it." }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview: scripts and follow-ups",
      blocks: [
        { t: "callout", kind: "interview", title: "Spoken: a 30-second requirements opening", text: "\"Before designing I want to scope this. Core features I will cover are A, B and C; I will leave out D and E. On scale, I will assume 50 million daily users, mostly reads, around 100 to 1. For quality attributes: redirects or reads should be under 200 milliseconds at the 99th percentile, the service should be highly available, around 99.95 percent, and a short period of stale data is acceptable except for the payment path, where I need strong consistency. Does that match what you had in mind?\"" },
        { t: "p", text: "What interviewers probe next: 'what if it must be strongly consistent?' (they are testing whether you know the cost: latency, availability under partition), 'what if the scale is 100x?' (they want you to name the first bottleneck), and 'what if you have to launch in two weeks with two engineers?' (they want a pragmatic MVP and a growth path)." },
        { t: "list", ordered: false, items: [
          "**Opening move:** announce the structure, ask 4 to 6 targeted questions, then recap them in writing.",
          "**Recap format:** FR (3 to 5 bullets), NFR (numbers), out of scope (2 to 3 bullets), assumptions (2 to 3 bullets).",
          "**Revisit:** when a later design choice hinges on a requirement, name it: 'because we said reads can be stale for a few seconds, a cache with a 30-second TTL is fine.'",
          "**Handle vagueness:** if the interviewer says 'whatever you think', propose and move on; they are testing whether you can make reasonable decisions under ambiguity."
        ] },
        { t: "p", text: "Avoid these question styles: yes/no questions with no consequence ('should it have authentication?' when it obviously should), multiple questions bundled into one rambling sentence, and anything you could assume safely. Also avoid requirements the interviewer clearly did not intend, such as demanding exactly-once everything; sometimes the strongest requirement-setting move is to negotiate it down ('exactly-once is very expensive; at-least-once with idempotent consumers gives the same visible behaviour; is that acceptable?', [[delivery-semantics]])." }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls and misconceptions",
      blocks: [
        { t: "list", ordered: false, items: [
          "**Only listing features.** A bullet list of FRs with no NFRs gives you nothing to justify technology choices. Always add numbers for scale, latency, availability and consistency.",
          "**Vague adjectives.** 'Low latency', 'highly available', 'scalable' are placeholders, not requirements. Replace each with a number or a scenario.",
          "**Gold-plating the requirement set.** Asking for strong consistency, five-nines availability, global low latency and exactly-once delivery all at once describes a system that is either impossibly expensive or physically constrained ([[cap-theorem]]). Real requirements involve choosing which to prioritise.",
          "**One global consistency choice.** Different operations in the same product deserve different guarantees: a bank balance and a 'likes' counter need different treatment. State the requirement per operation.",
          "**Forgetting the non-user actors.** Operators, other services, data analysts and compliance auditors have requirements too (observability, backfills, audit logs).",
          "**Asking questions you will not use.** Each question should map to a design decision. If you cannot name the decision, drop the question.",
          "**Not writing it down.** Spoken requirements evaporate. Put the list on the board; you will refer to it in estimation, the deep dive and wrap-up.",
          "**Treating the answer as final.** Requirements can be revisited. If a deep dive shows that an NFR is extremely costly, say so and propose relaxing it, which is exactly what real engineers do."
        ] },
        { t: "callout", kind: "warn", title: "Never confuse NFRs with implementation", text: "'Use Redis for caching' is an implementation choice, not a requirement. The requirement is 'p99 read latency under 50 ms for hot items'. Keep the layers separate so you can justify the implementation by the requirement." }
      ]
    }
  ],
  takeaways: [
    "Requirements are the first design decision: the same prompt can imply wildly different architectures depending on the answers.",
    "Functional requirements say what the system does; non-functional requirements say how well. The NFRs (scale, latency, availability, consistency, durability) drive the interesting technical choices.",
    "Make NFRs measurable: percentiles and numbers, not adjectives. If the interviewer will not give figures, propose them and ask for agreement.",
    "Ask only questions whose answers change the design; propose assumptions in the form 'I will assume X, tell me if wrong'.",
    "The read/write ratio is the single most design-shaping number: read-heavy implies caching and replicas; write-heavy implies partitioning, batching and append-optimised storage.",
    "Translate consistency and availability wishes into scenarios ('can two users buy the last seat?') and apply different guarantees to different operations.",
    "State out-of-scope items explicitly and get agreement; it protects your time and shows prioritisation.",
    "Write the final requirement set on the board and keep your later numbers consistent with it."
  ],
  interviewQuestions: [
    {
      q: "You are asked to design a 'file sharing service'. What are the first five questions you ask and why?",
      level: "SDE-2",
      hint: "Each question should map to a design decision.",
      answer: [
        "Scale and users: how many users, how many files and what typical and maximum size? This decides storage, chunking and whether object storage is mandatory ([[object-storage]]).",
        "Features: upload, download, sharing links and permissions, versioning, folders, sync across devices? This determines the metadata model and whether sync and conflict resolution are in scope.",
        "Consistency and conflicts: can two devices edit the same file concurrently, and what must users see after upload?",
        "Durability and retention: can a file ever be lost, and how long are deleted files kept? This drives replication and backups.",
        "Access patterns: read-heavy or write-heavy, global users, large downloads? This drives CDN use and regional placement. State assumptions for anything unanswered."
      ]
    },
    {
      q: "The interviewer says 'it must be strongly consistent and always available.' How do you respond?",
      level: "SDE-2",
      hint: "Do not simply accept. Clarify per operation and name the trade-off.",
      answer: [
        "Acknowledge the goal and point out that under a network partition a system cannot offer both linearizable consistency and full availability ([[cap-theorem]]); outside partitions, strong consistency still costs latency ([[pacelc]]).",
        "Ask which operations truly need strong consistency (money, inventory, unique constraints) and which can be eventually consistent (feeds, counters, search).",
        "Propose a split: strong consistency on the critical path using a single leader or consensus-backed store, eventual consistency elsewhere with caching and async replication.",
        "Quantify availability instead of 'always': for instance 99.95 percent, with defined degraded modes, such as read-only mode during a partition.",
        "Record the agreed per-operation requirements on the board."
      ]
    },
    {
      q: "How do you get scale numbers when the interviewer refuses to give any?",
      level: "SDE-2",
      hint: "Propose, justify, and show the sensitivity.",
      answer: [
        "Anchor on a comparable known system or a plausible product tier: 'assume 100 million DAU like a mid-size consumer app'.",
        "Derive the rest from user behaviour: actions per user per day, item sizes, retention, and state the read/write ratio.",
        "Ask for a sanity check on the order of magnitude only (1M, 100M or 1B), because 10x changes the design.",
        "Show sensitivity: 'if it is 10x bigger, the first thing that breaks is X and I would then do Y.' That demonstrates you know what the number controls."
      ]
    },
    {
      q: "Give an example where two requirements conflict and how you would resolve it in a design discussion.",
      level: "SDE-2",
      hint: "Pick a classic: low latency vs strong consistency, or durability vs write speed.",
      answer: [
        "Example: global users expect sub-100 ms writes (latency), but the business also wants a single consistent view of inventory (consistency). Synchronous cross-region replication would cost 100 ms or more per write in round-trip time.",
        "Resolve by partitioning ownership: each item's inventory has a home region that accepts writes, with other regions serving cached reads that may be briefly stale. Strong consistency applies to the write path, low latency to reads.",
        "State the cost: writes from distant regions are slower, and the home region is a failover concern ([[multi-region-architecture]]).",
        "Ask the stakeholder which requirement ranks higher if the choice becomes forced; document that priority."
      ]
    }
  ],
  quiz: [
    {
      q: "Which of these is a well-formed non-functional requirement for a payments API?",
      options: [
        "Payment confirmation must be returned within 800 ms at the 99th percentile, and no acknowledged payment may be lost or applied twice.",
        "The API should be fast and reliable.",
        "The API should use PostgreSQL with synchronous replication.",
        "Users can pay by card and wallet."
      ],
      answer: 0,
      explain: "A good NFR is measurable and states a guarantee (latency percentile, durability, idempotency). 'Fast and reliable' uses unmeasurable adjectives, the PostgreSQL option is an implementation choice rather than a requirement, and paying by card and wallet is a functional requirement."
    },
    {
      q: "The prompt is 'design a product catalogue page for an e-commerce site'. The interviewer says the catalogue is read 500 times for every update. Which design consequence is most directly implied?",
      options: [
        "Prioritise a write-optimised log-structured store and heavy batching.",
        "Use strong consistency with synchronous replication for every read.",
        "Invest in caching and read replicas, and accept a short staleness window for catalogue data.",
        "Avoid caching because it complicates invalidation."
      ],
      answer: 2,
      explain: "A 500:1 read-to-write ratio is the classic case for caching and replicas because most requests can be served from memory or a replica with brief staleness. A write-optimised design (option 0) suits write-heavy ingestion; synchronous replication on every read is unnecessary cost; avoiding caching ignores the dominant traffic."
    },
    {
      q: "In a ticket-booking design, a candidate states 'the whole system should be eventually consistent for scalability'. What is the problem?",
      options: [
        "Eventual consistency cannot be used with databases.",
        "It is fine, since users do not notice double bookings.",
        "The seat-allocation path needs strong guarantees (a seat must not be sold twice); consistency requirements should be set per operation, with eventual consistency only for browsing and similar paths.",
        "It is wrong because ticketing systems should never use caches."
      ],
      answer: 2,
      explain: "Consistency is not one global choice. Inventory and payment paths need strong guarantees such as conditional writes or transactions, while catalogue browsing can be stale. Double bookings are highly visible and costly, and caches are fine for the read-only browsing path."
    },
    {
      q: "You have spent 12 minutes of a 45-minute round asking 20 clarifying questions. What is the likely assessment?",
      options: [
        "Strong: thoroughness is the main virtue of requirements gathering.",
        "Strong, because it eliminates all risk of misunderstanding.",
        "Neutral: the interviewer will extend the time.",
        "Weak prioritisation: the questions should be limited to those that change the design, with assumptions stated for the rest, so time remains for design and the deep dive."
      ],
      answer: 3,
      explain: "Requirements gathering has a budget (about 5 minutes). Over-asking costs the design and deep-dive time where most evaluation signal lives, and interviewers read it as inability to prioritise or to commit. Propose assumptions instead and let the interviewer correct them."
    },
    {
      q: "A metrics system ingests 2 million data points per second at roughly 16 bytes each. Which is the correct raw ingest bandwidth and its implication?",
      options: [
        "About 32 KB/s, trivial for any database.",
        "About 3.2 GB/s, requiring a dedicated network.",
        "About 32 MB/s, which needs a partitioned, append-optimised ingestion pipeline rather than a single relational database.",
        "About 320 MB/s, impossible to ingest in a data centre."
      ],
      answer: 2,
      explain: "2,000,000 points/s times 16 B is 32,000,000 B/s, about 32 MB/s of raw payload, which is manageable bandwidth but 2 million writes per second is far beyond one relational database. The conclusion comes from the write rate and daily volume (about 2.8 TB/day), not from bandwidth alone. The other options are off by orders of magnitude."
    },
    {
      q: "Which question is the LEAST useful in the first five minutes for 'design a URL shortener'?",
      options: [
        "How many new URLs are created per day and what is the read-to-write ratio?",
        "Should short links ever expire, and may two different long URLs share a short code?",
        "Which programming language will the backend be written in?",
        "What redirect latency and availability are expected?"
      ],
      answer: 2,
      explain: "A question is useful only if the answer changes the design. The implementation language does not alter the architecture, whereas scale, expiry and uniqueness semantics, latency and availability all do. Interviewers read irrelevant questions as poor prioritisation."
    }
  ],
  flashcards: [
    { front: "Functional vs non-functional requirements.", back: "Functional: what the system does (features). Non-functional: how well it does it (scale, latency, availability, consistency, durability, security, cost). NFRs drive the architecture." },
    { front: "How should an NFR be phrased?", back: "Measurably: a number, a percentile and a scope, for example 'p99 read latency under 200 ms' or '99.95% monthly availability'." },
    { front: "Which single ratio shapes the design most?", back: "Read/write ratio. Read-heavy: caching, replicas, precomputation. Write-heavy: partitioning, batching, append-optimised storage." },
    { front: "How do you ask a consistency question in plain language?", back: "Use scenarios: 'must I see my own post immediately?', 'can two users buy the last seat?' Then apply strong guarantees only to the operations that need them." },
    { front: "What does 'out of scope' accomplish?", back: "It bounds the problem, protects time, shows prioritisation, and gives the interviewer a chance to correct you early." },
    { front: "What is the right number of clarifying questions in an interview?", back: "About 4 to 6 targeted ones in roughly 5 minutes, those whose answers change the design; state assumptions for the rest." },
    { front: "How do you phrase a question as a proposal?", back: "'I will assume 100M daily users with a 100:1 read ratio; tell me if that is off.' It saves time and shows judgment." },
    { front: "Name five core NFR categories.", back: "Scale, latency/throughput, availability, consistency, durability (plus security and cost)." },
    { front: "What is wrong with 'the system must be consistent and always available'?", back: "It ignores the CAP trade-off under partition and the latency cost of strong consistency. Clarify per operation and quantify availability." },
    { front: "Why write requirements on the board?", back: "So later estimates, cache sizing and trade-offs refer back to the same numbers, avoiding drift and giving the interviewer a stable reference." }
  ],
  resources: [
    { title: "Hello Interview: system design in a hurry (introduction)", url: "https://www.hellointerview.com/learn/system-design/in-a-hurry/introduction", type: "article", author: "Hello Interview", why: "Shows how requirements are split into functional and non-functional and written down at the start of a round.", free: true },
    { title: "Google SRE book: Service Level Objectives", url: "https://sre.google/sre-book/service-level-objectives/", type: "book", author: "Google SRE team", why: "How to express reliability and latency requirements as measurable indicators and objectives rather than adjectives.", free: true },
    { title: "Designing Data-Intensive Applications, chapter 1", url: "https://dataintensive.net/", type: "book", author: "Martin Kleppmann", why: "Chapter 1 defines reliability, scalability and maintainability, the vocabulary behind most non-functional requirements.", free: false },
    { title: "System Design Primer", url: "https://github.com/donnemartin/system-design-primer", type: "repo", author: "Donne Martin", why: "Its interview approach starts by outlining use cases, constraints and assumptions; use it for worked examples.", free: true }
  ]
});
