SDH.addTopic({
  id: "final-week-revision",
  track: "toolkit",
  kind: "cheatsheet",
  title: "Final-Week Revision Plan",
  subtitle: "A seven-day plan, a one-day emergency plan, the 25 topics to reread, the numbers to memorise and the checklist for the day itself",
  level: 1,
  minutes: 30,
  importance: 3,
  tags: ["revision", "planning", "interview", "checklist"],
  prereqs: ["interview-framework"],
  related: ["tradeoff-cheat-sheet", "pattern-to-problem-map", "common-mistakes", "mock-interview-playbook", "numbers-every-engineer-knows"],
  summary: "The last week is for consolidating and rehearsing, not for learning new territory. This page gives a day-by-day seven-day plan, a compressed one-day version, the 25 topics worth rereading, a flashcard strategy, ten numbers to memorise, a one-page framework you can reconstruct from memory, five case studies to rehearse aloud, and day-before and day-of checklists.",
  sections: [
    {
      id: "principles",
      title: "What the last week is for",
      blocks: [
        { t: "p", text: "In the final week you are unlikely to learn a new area well enough to defend it under follow-up questions. What you can do is make the things you already know **fast**: quicker to recall, quicker to explain, less likely to fall apart when interrupted. So the plan has three ingredients each day: reread a small set of topics, rehearse something out loud, and review flashcards. Reading without speaking is the easiest way to feel prepared without being prepared." },
        { t: "p", text: "A second principle: **protect sleep and confidence.** Cramming on the last night trades a small amount of information for a large amount of recall ability. The plan below tapers deliberately, with the hardest work early and a light final day." },
        { t: "diagram", dir: "LR", caption: "The shape of the week: build breadth early, rehearse in the middle, taper at the end.",
          nodes: [
            { id: "d1", label: "Days 1-2", kind: "service", sub: "framework, traffic, caching" },
            { id: "d3", label: "Days 3-4", kind: "db", sub: "data, consistency" },
            { id: "d5", label: "Days 5-6", kind: "queue", sub: "messaging, full mocks" },
            { id: "d7", label: "Day 7", kind: "cache", sub: "light review, rest" },
            { id: "go", label: "Interview", kind: "user" }
          ],
          edges: [ { from: "d1", to: "d3" }, { from: "d3", to: "d5" }, { from: "d5", to: "d7" }, { from: "d7", to: "go" } ] },
        { t: "callout", kind: "note", title: "Adjust the dose", text: "The plan assumes about 2 to 3 focused hours on weekdays. With less time, keep the daily rehearsal and cut rereading. With more, add a second mock, not more reading. If your interview is closer than seven days, use the one-day plan below as the last day and compress the earlier days in order." }
      ]
    },
    {
      id: "seven-day",
      title: "The seven-day plan",
      blocks: [
        { t: "p", text: "Day 7 is the day before the interview. Each day lists topics to reread (skim the summary and takeaways first, then reread only the parts that do not come back to you), a rehearsal and a short drill." },
        { t: "table", head: ["Day", "Reread", "Rehearse aloud", "Drill"], rows: [
          ["1: The frame", "[[interview-framework]], [[requirements-gathering]], [[back-of-envelope]], [[numbers-every-engineer-knows]], [[tradeoff-thinking]]", "[[cs-url-shortener]] in 45 minutes", "Five estimates, each ending in a design consequence"],
          ["2: Traffic and caching", "[[load-balancing]], [[caching-fundamentals]], [[cache-strategies]], [[cache-pitfalls]], [[cdn]], [[rate-limiting-algorithms]]", "[[cs-rate-limiter]] in 45 minutes", "Explain token bucket and cache stampede in 90 seconds each"],
          ["3: Data", "[[sql-vs-nosql]], [[indexing]], [[transactions-acid]], [[replication]], [[sharding-partitioning]], [[consistent-hashing]], [[id-generation]]", "[[cs-ticket-booking]] in 45 minutes", "Name partition key, main query and index for five tables"],
          ["4: Distributed ideas", "[[cap-theorem]], [[consistency-models]], [[idempotency-exactly-once]], [[failure-modes-spof]], [[retries-backoff-jitter]]", "Failure walkthrough of your day 1 to 3 designs", "For each of three designs, what happens if each box dies"],
          ["5: Messaging and feeds", "[[message-queues]], [[kafka-deep-dive]]", "[[cs-news-feed]] in 45 minutes, preferably as a peer mock", "Push vs pull and queue vs log from memory"],
          ["6: Simulation", "[[tradeoff-cheat-sheet]], [[pattern-to-problem-map]], your mistake list from [[common-mistakes]]", "[[cs-chat-system]] as a full peer mock with interruptions", "Score with the [[mock-interview-playbook]] rubric; fix only the top two weaknesses"],
          ["7: Day before", "Your one-pager below, flashcards that are due, takeaways only", "Say your opening two minutes and the framework once", "Set up equipment, stop by early evening"]
        ], caption: "Seven days, five rehearsed case studies, one framework." },
        { t: "h", text: "A daily routine that fits about two and a half hours" },
        { t: "steps", items: [
          { title: "Flashcards (15 min)", text: "Review everything due before starting anything else, while you are fresh. Cards you miss go back into the queue." },
          { title: "Targeted reread (45 min)", text: "For each topic, first try to explain it from memory in a minute. Then read only what you could not recall. This retrieval-first order is more effective than rereading passively." },
          { title: "Rehearsal (60 min)", text: "A timed design, spoken and recorded, followed by 10 minutes of scoring. Stop at 45 minutes even if unfinished." },
          { title: "Repair (20 min)", text: "Write down the two biggest gaps and fix them the same day: reread the concept, then explain it aloud once more." },
          { title: "Close (5 min)", text: "Add one line to a running 'things I now know cold' list. It is a record of progress for the morning of the interview." }
        ] }
      ]
    },
    {
      id: "panic",
      title: "The one-day panic plan",
      blocks: [
        { t: "p", text: "If you have only today, do not try to cover everything. Cover the structure, the handful of concepts that appear in almost every problem, and one or two full rehearsals. A candidate with a solid framework and six concepts they can explain beats one with twenty half-remembered ones." },
        { t: "table", head: ["Block", "Time", "What to do"], rows: [
          ["1. Frame", "60 min", "Read [[interview-framework]] and the takeaways of [[requirements-gathering]] and [[tradeoff-thinking]]. Write the one-pager from memory."],
          ["2. Numbers", "30 min", "Memorise the ten numbers below; do three estimates from [[back-of-envelope]] style prompts."],
          ["3. Core concepts", "2 hours", "Takeaways plus weak spots of [[caching-fundamentals]], [[sharding-partitioning]], [[replication]], [[message-queues]], [[idempotency-exactly-once]], [[failure-modes-spof]]."],
          ["4. Defaults", "45 min", "Skim [[tradeoff-cheat-sheet]] and [[pattern-to-problem-map]] archetypes."],
          ["5. Rehearsal A", "60 min", "[[cs-url-shortener]] aloud, timed, then compare."],
          ["6. Rehearsal B", "60 min", "[[cs-news-feed]] or [[cs-chat-system]] aloud, timed, then compare. Pick whichever is closer to the company's product."],
          ["7. Mistakes", "20 min", "Read the headings of [[common-mistakes]]; choose two to watch for."],
          ["8. Stop", "-", "Eat, walk, prepare equipment, sleep. No new material after dinner."]
        ], caption: "About six and a half hours of focused work. Skip blocks from the bottom up except sleep." },
        { t: "callout", kind: "warn", title: "Panic-day traps", text: "Do not open a new topic such as consensus internals or CRDTs, do not watch hours of video, and do not rewrite notes. None of those improve what you can say out loud tomorrow." }
      ]
    },
    {
      id: "topics",
      title: "The 25 topics to reread",
      blocks: [
        { t: "p", text: "These 25 are the ones that pay off across the most problems. If a company emphasises a domain (payments, maps, video), add the two or three matching topics from [[pattern-to-problem-map]] and drop something from the bottom of this list." },
        { t: "table", head: ["#", "Topic", "The one question to be able to answer"], rows: [
          ["1", "[[interview-framework]]", "What are the stages and how long is each?"],
          ["2", "[[requirements-gathering]]", "Which questions change the design?"],
          ["3", "[[back-of-envelope]]", "How do I turn users into QPS, storage and bandwidth?"],
          ["4", "[[numbers-every-engineer-knows]]", "Which operations are cheap and which are expensive?"],
          ["5", "[[tradeoff-thinking]]", "How do I justify and flip a choice?"],
          ["6", "[[load-balancing]]", "L4 or L7, which algorithm, what happens to a dead node?"],
          ["7", "[[caching-fundamentals]]", "What do I cache, where, and what is the hit rate?"],
          ["8", "[[cache-strategies]]", "Cache-aside versus write-through versus write-back?"],
          ["9", "[[cache-pitfalls]]", "What are stampede, penetration, avalanche and hot keys, and their fixes?"],
          ["10", "[[cdn]]", "What goes to the edge and how is it invalidated?"],
          ["11", "[[rate-limiting-algorithms]]", "Token bucket versus windows, and where is the counter?"],
          ["12", "[[sql-vs-nosql]]", "Why this store for this access pattern?"],
          ["13", "[[indexing]]", "Which index serves this query, and what does it cost?"],
          ["14", "[[transactions-acid]]", "What must be atomic, and what isolation do I need?"],
          ["15", "[[replication]]", "Sync or async, and what is lost on failover?"],
          ["16", "[[sharding-partitioning]]", "What is the shard key and what hurts if it is wrong?"],
          ["17", "[[consistent-hashing]]", "How many keys move when a node joins?"],
          ["18", "[[id-generation]]", "How do many servers make unique ids?"],
          ["19", "[[cap-theorem]]", "What does a partition force me to choose?"],
          ["20", "[[consistency-models]]", "What can a user see, and is that acceptable?"],
          ["21", "[[message-queues]]", "Why async, and what happens on failure?"],
          ["22", "[[kafka-deep-dive]]", "How do partitions, consumer groups and offsets give ordering and scale?"],
          ["23", "[[idempotency-exactly-once]]", "How is a duplicate request made harmless?"],
          ["24", "[[failure-modes-spof]]", "What dies, and what happens next?"],
          ["25", "[[retries-backoff-jitter]]", "When do retries make things worse?"]
        ], caption: "Twenty-five topics with a single retrieval question each. If you can answer the question aloud in a minute, skip the reread." }
      ]
    },
    {
      id: "flashcards",
      title: "Flashcard strategy",
      blocks: [
        { t: "p", text: "Flashcards are the cheapest tool for the last week because spaced retrieval is effective and fits into gaps (a commute, a queue). Use this site's flashcards, or any spaced repetition app such as [Anki](https://apps.ankiweb.net/)." },
        { t: "list", items: [
          "**Add decks early.** Add the cards for the 25 topics in days 1 to 3 so that each card is seen several times. Do not add new decks in the last two days; new cards at the end add anxiety and little recall.",
          "**Answer before flipping.** Say the answer aloud, then flip. Recognising an answer is not the same as producing it.",
          "**Fail honestly.** If you only half knew it, count it as a miss so that it comes back.",
          "**Turn misses into sentences.** For a card you miss twice, write one sentence of your own that uses the idea in a design ('I would delete the cache entry on write because...').",
          "**Add your own cards** from mocks: the number you got wrong, the trade-off you could not explain. These are worth more than any generic card.",
          "**Cap the session.** Fifteen to twenty minutes per session. Longer sessions turn into mechanical flipping."
        ] },
        { t: "callout", kind: "tip", title: "A trick for numbers", text: "Cards with a number on the back work best when the front asks for a use, not a recall: 'A page makes 10 sequential cache calls; how much latency does that add?' rather than 'What is the round trip in a data centre?' You practise the reasoning at the same time." }
      ]
    },
    {
      id: "numbers",
      title: "The ten numbers to memorise",
      blocks: [
        { t: "p", text: "These are rounded anchors for reasoning, not specifications. Real values vary by hardware, payload and configuration, so say 'roughly' and offer to verify. The full table, with sources of variation, is in [[numbers-every-engineer-knows]]." },
        { t: "table", head: ["#", "Number", "Use it to decide"], rows: [
          ["1", "Main memory access ~100 ns", "Anything in RAM is effectively free compared with the network"],
          ["2", "SSD random read ~100 microseconds", "Index lookups are cheap; thousands of them per request are not"],
          ["3", "Round trip inside a data centre ~0.5 ms", "Sequential service hops add up; batch or parallelise them"],
          ["4", "Round trip across continents ~100 to 150 ms", "Do not put a cross-ocean call on a synchronous path; use CDNs and regions"],
          ["5", "One day is about 100,000 seconds (86,400); 1 million requests a day is about 12 per second", "Turn daily volumes into QPS, then multiply by 2 to 10 for peak"],
          ["6", "A single cache node serves about 100,000 simple operations per second", "Whether the cache tier needs one node, a cluster or hot-key care"],
          ["7", "A single relational node: roughly thousands to 10,000 simple indexed reads per second, about 1,000 to a few thousand durable writes per second", "When a single primary is enough, when to add replicas or shard"],
          ["8", "A stateless app server handles roughly 1,000 to 10,000 requests per second for light work", "How many instances sit behind the load balancer"],
          ["9", "99.9 percent is about 8.8 hours of downtime a year; 99.99 percent is about 53 minutes", "What redundancy and process the target implies"],
          ["10", "1 million rows of 1 KB is 1 GB; 1 billion such rows is 1 TB", "Whether data fits in memory or on one node"]
        ], caption: "Ten anchors. Round freely and always attach the decision they drive." },
        { t: "calc", title: "Practice: from daily volume to a decision", lines: [
          { label: "Daily active users", expr: "10M", result: "1e7" },
          { label: "Reads per user per day", expr: "20", result: "2e8 reads/day" },
          { label: "Average read QPS", expr: "2e8 / 1e5", result: "~2,000" },
          { label: "Peak (5x)", expr: "2,000 x 5", result: "~10,000" },
          { label: "Read path verdict", expr: "compare with numbers 6 and 7", result: "cache plus replicas; one database alone is at its limit" }
        ], note: "Rehearse this shape until you can do it in under two minutes without notes." }
      ]
    },
    {
      id: "one-pager",
      title: "The minimum viable framework: one page",
      blocks: [
        { t: "p", text: "Write this from memory on a blank page every morning of the week. If you can reproduce it, you cannot be left with nothing to say. The timings match [[interview-framework]] for a 45-minute round." },
        { t: "code", lang: "text", code: "0-5    CLARIFY     Who uses it? Core 2-3 features. Out of scope. Scale, read/write ratio,\n                   latency, consistency, availability. State assumptions.\n5-9    ESTIMATE    QPS avg and peak, storage, bandwidth, cache size. End each with 'so ...'.\n9-14   API + DATA  3-6 endpoints (pagination, idempotency, auth). Entities, keys, indexes,\n                   shard key. Why this store.\n14-24  HIGH LEVEL  Client -> LB -> services -> cache -> DB -> queue/workers. Walk ONE write\n                   and ONE read aloud. Remove single points of failure.\n24-36  DEEP DIVE   Pick the hardest part, say why. Options, choice, cost, flip condition.\n36-41  FAILURE     Box dies / slow / duplicates / overload / 10x / hot key. Monitoring, SLO.\n41-45  WRAP UP     Summary, main trade-off, what you would do next.\n\nSTUCK?  Say the stage you are in. Restate the requirement. Try the simple version first.\nHINT?   Treat it as information: acknowledge, adjust, confirm." },
        { t: "h", text: "Five case studies to rehearse aloud" },
        { t: "p", text: "These five cover the archetypes most likely to appear, and their parts recur in many others. Rehearse each until you can produce the outline and deep-dive choice without looking." },
        { t: "table", head: ["Case study", "Why this one", "Be ready for"], rows: [
          ["[[cs-url-shortener]]", "The standard read-heavy lookup; a clean place to show estimation", "Viral link, custom aliases, analytics, expiry"],
          ["[[cs-news-feed]]", "Fan-out and caching, asked in many forms", "Celebrity accounts, ranking, pagination, inactive users"],
          ["[[cs-chat-system]]", "Stateful connections and delivery guarantees", "Ordering, offline users, group size, multiple devices"],
          ["[[cs-ticket-booking]]", "Contention and strong consistency", "Double booking, payment failure, traffic spikes"],
          ["[[cs-rate-limiter]]", "A small, deep infrastructure problem with real concurrency", "Distributed counters, fail open or closed, multi-region"]
        ], caption: "Five rehearsals that cover lookup, feed, messaging, consistency and infrastructure." },
        { t: "callout", kind: "interview", title: "Rehearse the pivot, not only the answer", text: "After each rehearsal, change one requirement and re-answer for five minutes: 100x writes, three regions, or strict ordering. Interviewers test adaptability more than recall." }
      ]
    },
    {
      id: "checklists",
      title: "Day-before and day-of checklists",
      blocks: [
        { t: "h", text: "Day before" },
        { t: "list", items: [
          "Confirm the time, time zone, meeting link, interviewer name if given, and the round format (HLD or LLD, duration, tool).",
          "Test camera, microphone, internet and the whiteboard tool; open [Excalidraw](https://excalidraw.com/) or whatever you were told to use. Have a fallback network and a charger.",
          "Prepare paper, pen and water. Close notifications and unneeded applications; test screen sharing.",
          "Skim the one-pager and due flashcards only. Look up the company's main product and think about what scale and failure would matter to it.",
          "Prepare two or three genuine questions for the end.",
          "Stop studying by early evening. Sleep."
        ] },
        { t: "h", text: "Day of" },
        { t: "list", items: [
          "Eat something, arrive or join a few minutes early.",
          "Re-write the one-pager once from memory, then put it away.",
          "Say your opening sentences aloud once: restate the problem and ask your first questions.",
          "In the room, write the stage outline in a corner of the board in the first minute.",
          "Ask before you assume; end each number with its consequence; say alternatives and costs.",
          "When stuck or surprised, say so briefly and use the routine from the framework.",
          "Keep an eye on the time at each stage boundary and leave five minutes for failures and wrap-up.",
          "Afterwards, write down the question and your answer while it is fresh, for the next round."
        ] },
        { t: "h", text: "What not to do" },
        { t: "table", head: ["Do not", "Because", "Instead"], rows: [
          ["Start a new advanced topic in the last two days", "Shallow recall invites follow-ups you cannot answer", "Consolidate what you know"],
          ["Memorise whole designs word for word", "One changed requirement breaks the recitation", "Memorise the framework and the decisions"],
          ["Watch hours of video as your only preparation", "Recognition is not production", "Speak a design aloud daily"],
          ["Take a full mock the night before", "A bad one damages confidence with no time to fix", "Do a light warm-up only"],
          ["Cram late into the night", "Fatigue costs more recall than cramming adds", "Sleep"],
          ["Compare yourself with others' preparation", "Adds stress and nothing else", "Compare with your own score log"],
          ["Bluff about systems you have not used", "A follow-up exposes it", "Reason from principles and say what you have done"],
          ["Over-design to look impressive", "Reads as poor calibration", "Let the numbers force every component"]
        ], caption: "The list of things that feel productive and are not." },
        { t: "callout", kind: "sde2", title: "The mindset for the room", text: "The interviewer is asking whether they would want to design something with you. Curiosity, clear reasoning and honest uncertainty answer that better than a perfect diagram. See [[sde2-expectations]] and [[sde2-vs-sde1-vs-sde3]]." }
      ]
    }
  ],
  takeaways: [
    "Use the last week to make existing knowledge fast and speakable, not to add new territory.",
    "Every day: flashcards first, a retrieval-first reread, one spoken timed design, and a same-day repair of two gaps.",
    "With only one day, cover the framework, ten numbers, six core concepts and two rehearsals, then sleep.",
    "Memorise ten anchor numbers as decisions they drive, not as trivia.",
    "Be able to rewrite the one-page framework from memory; it is your fallback when nerves hit.",
    "Rehearse five case studies aloud, then change a requirement and adapt.",
    "Taper: no new topics, no heavy mock the night before, and protect sleep."
  ],
  interviewQuestions: [
    { q: "You have 45 minutes and a prompt you have never seen. What do you do in the first five?", level: "SDE-2", hint: "The framework's first stage is designed for unfamiliar prompts.",
      answer: ["Restate the problem in your own words and ask who uses it and for what.", "Agree two or three core features and explicit non-goals; ask about scale, read/write ratio, latency and consistency.", "State assumptions where the interviewer defers to you, write them on the board and check alignment.", "Name the archetype it resembles and the part that looks hardest ([[pattern-to-problem-map]])."] },
    { q: "Which parts of a design would you rehearse first if you had only one evening?", level: "SDE-2", hint: "Prioritise what transfers across problems.",
      answer: ["The stage framework and the opening questions.", "Estimation shape: daily volume to QPS, storage and cache size with a consequence each time.", "Caching, sharding, replication, queues, idempotency and failure walkthroughs, since they recur.", "One read-heavy and one fan-out rehearsal aloud; then rest."] },
    { q: "How do you handle a topic you have not studied that comes up in the interview?", level: "SDE-2", hint: "Reason from principles and state the boundary.",
      answer: ["Say honestly that you have not worked with it in depth.", "Reason from what you know: what problem it solves, what guarantees it would need, what could fail.", "Offer a simpler mechanism you do understand, with its limits.", "Ask a focused question and incorporate the answer."] }
  ],
  quiz: [
    { q: "Three days before the interview you realise you do not know consensus internals. Your mocks show weak failure handling. Where should the time go?", options: ["Drill the failure walkthrough on your rehearsed designs and keep consensus at the 'what it is for' level", "Study consensus algorithms in depth", "Stop mocking and read the whole distributed systems track", "Memorise a full Raft explanation word for word"], answer: 0, explain: "Failure handling is assessed in nearly every design round and improves quickly with drills. Deep consensus internals are rarely required at SDE-2; knowing what problem consensus solves is usually enough." },
    { q: "The night before, which activity is the best use of an hour?", options: ["A brand new hard case study with a peer mock", "Reading a long book chapter on stream processing", "Writing the one-page framework from memory, reviewing due cards and checking your equipment", "Re-watching several videos at double speed"], answer: 2, explain: "Light retrieval plus logistics keeps you fresh and confident. A new hard mock or new material adds anxiety with no time to consolidate, and watching videos trains recognition, not production." },
    { q: "Which way of rereading a topic is most effective in the last week?", options: ["Read it from the top, highlighting everything", "Read only the title", "Copy the whole topic into notes", "Try to explain it from memory first, then read only what you could not recall"], answer: 3, explain: "Retrieval first exposes what is missing and strengthens recall. Highlighting and copying feel productive but test nothing." },
    { q: "A design has 10M daily users doing 20 reads each. Using the anchor that a day is about 100,000 seconds, what average read rate and first implication is right?", options: ["About 200 per second; one database is fine", "About 2,000 per second; consider cache and replicas because peaks can reach several times that", "About 20,000 per second; you must shard at once", "About 200,000 per second; you need multiple regions"], answer: 1, explain: "200 million reads over about 100,000 seconds is about 2,000 per second. At a few times peak this approaches a single node's comfortable limit, so a cache and replicas are reasonable. The other figures are off by factors of 10." },
    { q: "You run out of time to rehearse all five case studies. Which approach preserves the most value?", options: ["Skim all five without speaking", "Rehearse two that cover different archetypes aloud (for example a lookup and a fan-out) and skim the rest's skeletons", "Skip all rehearsals and read more topics", "Rehearse the same case five times"], answer: 1, explain: "Spoken rehearsal across different archetypes trains the transferable skill. Silent skimming and more reading do not train production, and repeating one case teaches a single script." }
  ],
  flashcards: [
    { front: "What is the last week for?", back: "Consolidating and rehearsing what you know so it is fast and speakable; not learning large new areas." },
    { front: "Daily order in the final week", back: "Due flashcards, retrieval-first rereading, one spoken timed design, same-day repair of two gaps." },
    { front: "Seconds in a day, rounded", back: "About 100,000 (86,400). 1 million requests per day is about 12 per second." },
    { front: "Availability 99.9 and 99.99 percent in downtime per year", back: "About 8.8 hours and about 53 minutes." },
    { front: "Round trip in a data centre versus across continents", back: "Roughly 0.5 ms versus roughly 100 to 150 ms." },
    { front: "The 45-minute stage budget", back: "Clarify 5, estimate 4, API and data 5, high level 10, deep dive 12, failures 5, wrap-up 4." },
    { front: "Five rehearsal case studies", back: "URL shortener, news feed, chat system, ticket booking, rate limiter." },
    { front: "What to do when stuck", back: "Name the stage, restate the driving requirement, try the simplest version, list options and eliminate, or ask a focused question." },
    { front: "What not to do the night before", back: "No new topics, no hard mock, no late cramming; do logistics, a light review and sleep." }
  ],
  resources: [
    { title: "System Design Primer", url: "https://github.com/donnemartin/system-design-primer", type: "repo", author: "Donne Martin", why: "A single page to skim for gaps; use it to check coverage, not to start new topics.", free: true },
    { title: "Anki", url: "https://apps.ankiweb.net/", type: "tool", author: "Ankitects", why: "Free desktop spaced-repetition app if you want your own cards alongside this site's.", free: true },
    { title: "Google SRE Book: Availability Table", url: "https://sre.google/sre-book/availability-table/", type: "book", author: "Google SRE", why: "The downtime-per-nines figures behind number 9, in one place.", free: true },
    { title: "Excalidraw", url: "https://excalidraw.com/", type: "tool", author: "Excalidraw", why: "Warm up on the whiteboard and test screen sharing the day before.", free: true }
  ]
});
