SDH.addTopic({
  id: "mock-interview-playbook",
  track: "toolkit",
  kind: "cheatsheet",
  title: "Mock Interview Playbook & Self-Review Rubric",
  subtitle: "How to run solo and peer mocks, twelve graded practice prompts, a 1-to-4 scoring rubric, a recording-review method and a weekly schedule",
  level: 1,
  minutes: 35,
  importance: 3,
  tags: ["mock-interview", "practice", "rubric", "preparation"],
  prereqs: ["interview-framework"],
  related: ["common-mistakes", "sde2-expectations", "final-week-revision", "pattern-to-problem-map", "sde2-vs-sde1-vs-sde3", "tradeoff-cheat-sheet"],
  summary: "Reading designs is not the same as producing them under time pressure. This playbook shows how to practise: a solo protocol, a peer protocol with an interviewer script, twelve prompts graded by difficulty and what each should expose, a rubric to score yourself on eight dimensions, a method to review recordings, whiteboard tool tips, a weekly schedule and ways to handle nerves.",
  sections: [
    {
      id: "why-mocks",
      title: "Why mocks, and what a mock is for",
      blocks: [
        { t: "p", text: "Reading a case study teaches you a design. A mock interview trains a different skill: producing a design, out loud, against a clock, while someone interrupts you. These are separable abilities. Many candidates can follow a good explanation of a news feed and still freeze when asked to construct one, because retrieval and speech under pressure are practised skills, not by-products of understanding." },
        { t: "p", text: "The research on deliberate practice, in the loose sense used by coaches, comes down to three ingredients: a specific skill to improve, immediate feedback, and repetition at the edge of your ability. A mock supplies the task; the rubric in this page supplies the feedback; the schedule supplies the repetition. If you only do one thing from this page, do **one timed mock every two or three days, and score it against the rubric**." },
        { t: "diagram", dir: "LR", caption: "The practice loop. The review step is where the learning happens; skipping it turns a mock into a rehearsal of your existing habits.",
          nodes: [
            { id: "p", label: "Pick prompt", kind: "user", sub: "from the bank" },
            { id: "m", label: "Timed mock", kind: "client", sub: "45 min, aloud" },
            { id: "r", label: "Record", kind: "storage", sub: "audio + board" },
            { id: "s", label: "Score", kind: "service", sub: "8-dimension rubric" },
            { id: "f", label: "Fix top 2", kind: "cache", sub: "drill + reread" },
            { id: "n", label: "Repeat later", kind: "cron", sub: "new prompt, same weak spot" }
          ],
          edges: [
            { from: "p", to: "m" }, { from: "m", to: "r" }, { from: "r", to: "s" }, { from: "s", to: "f" }, { from: "f", to: "n" }, { from: "n", to: "p" }
          ] },
        { t: "callout", kind: "note", title: "A mock is not a lecture", text: "Do not use a mock to show everything you know. Use it to expose where you stall: the stage where you go quiet, the concept you cannot take one level down, the estimate you get wrong. A mock that goes smoothly taught you less than one where you got stuck and recovered." }
      ]
    },
    {
      id: "solo-and-peer",
      title: "Running solo and peer mocks",
      blocks: [
        { t: "h", text: "The solo mock" },
        { t: "p", text: "You will not always find a partner. A solo mock works if you remove the temptation to pause and think silently. The rule: **speak the whole time, as if someone were listening, and record it.** Talking forces the same retrieval and structuring you need in the room; silence lets you cheat." },
        { t: "steps", title: "Solo mock protocol (60 minutes total)", items: [
          { title: "Prepare (3 min)", text: "Pick a prompt from the bank below without looking at its case study. Open a blank canvas ([[interview-framework]] suggests the board layout), start the screen and audio recording, and set a visible countdown for 45 minutes." },
          { title: "Run the 45 minutes", text: "Read the prompt aloud once. Then follow the stage budget from [[interview-framework]] (minutes): requirements (5), estimation (4), API and data model (5), high-level design (10), deep dive (12), failures and scale (5), wrap-up and trade-offs (4). Answer your own clarifying questions with plausible assumptions and say them out loud." },
          { title: "Stop hard at 45", text: "When the timer ends, stop even in the middle of a sentence. The discipline of what you did not finish is a data point." },
          { title: "Score immediately (8 min)", text: "Before looking at any reference solution, score each rubric dimension below from memory of how it felt, then write one sentence of evidence for each score." },
          { title: "Compare with the case study (4 min)", text: "Now open the matching case study and list three things it did that you did not, and one thing you did better. Add them to a running 'gaps' list." }
        ] },
        { t: "h", text: "The peer mock" },
        { t: "p", text: "A peer mock adds interruption and genuine ambiguity, which a solo mock cannot. Both people benefit: the interviewer learns how a strong answer is built by watching a weaker one fail. Use a fixed script so the interviewer's role does not turn into a lecture." },
        { t: "table", head: ["Interviewer move", "When", "Example line"], rows: [
          ["Give the prompt in one line only", "Start", "'Design a notification system.' Nothing more. Answer clarifying questions with plausible figures, and say 'you decide' for the unimportant ones."],
          ["Stay quiet for the first requirements pass", "Minutes 0-5", "Let the candidate drive; take notes on what was and was not asked."],
          ["Probe a number", "Estimation", "'How did you get from daily users to peak QPS?'"],
          ["Introduce a hot key", "Deep dive", "'One of your keys now takes 30 percent of all traffic. What happens?'"],
          ["Kill a component", "Failures", "'The cache cluster just went down. Walk me through the next minute.'"],
          ["Change a requirement", "Minute 30+", "'We now need this to work across three regions.'"],
          ["Drop a hint", "If stuck for over 90 seconds", "'What would you do if two writers update the same row at once?'"],
          ["Stop at 45", "End", "Then 10 minutes of structured feedback using the rubric."]
        ], caption: "The interviewer script. Keep it fixed so the candidate can compare mocks across weeks." },
        { t: "p", text: "Where to find peers: colleagues preparing for the same loop, a study group (two to four people is ideal), or a paid mock marketplace if you want an outside view from someone who has interviewed at your target level. A paid mock from someone who has actually run loops at your target level is most useful in the last two weeks; before that, free peer mocks are enough." },
        { t: "callout", kind: "tip", title: "Swap roles every time", text: "Being the interviewer is the fastest way to internalise the rubric. When you have to decide whether a peer's answer is a 2 or a 3 on trade-offs, you learn what separates them, and you stop making the same gap yourself." }
      ]
    },
    {
      id: "practice-bank",
      title: "The practice bank: twelve prompts graded by difficulty",
      blocks: [
        { t: "p", text: "The prompts below are ordered so that each one adds a new skill. The 'what it should expose' column tells you what to look for in your own answer. If a mock does not touch the listed concept, you probably skipped the interesting part. Do them in order the first time through, then in random order." },
        { t: "table", head: ["#", "Prompt", "Level", "What it should expose", "Case study to compare against"], rows: [
          ["1", "Design a URL shortener", "Warm-up", "Read-heavy estimation, id generation, cache-aside, expiry, analytics as an async side path", "[[cs-url-shortener]]"],
          ["2", "Design Pastebin", "Warm-up", "Blob versus metadata split, object storage, TTL cleanup, abuse limits", "[[cs-pastebin]]"],
          ["3", "Design a distributed rate limiter", "Easy to medium", "Token bucket versus windows, atomic Redis operations, fail-open or closed, race conditions across nodes", "[[cs-rate-limiter]]"],
          ["4", "Design a news feed", "Medium", "Fan-out on write versus read, celebrity problem, timeline cache, pagination", "[[cs-news-feed]]"],
          ["5", "Design a chat system", "Medium", "WebSocket gateways, ordering, delivery acks, offline users, group fan-out", "[[cs-chat-system]]"],
          ["6", "Design a notification system", "Medium", "Queues per channel, retries, dedupe, provider limits, user preferences, priority", "[[cs-notification-system]]"],
          ["7", "Design typeahead / autocomplete", "Medium", "Trie or prefix index, precomputed suggestions, offline aggregation, latency budget", "[[cs-typeahead]]"],
          ["8", "Design a ticket booking system", "Medium to hard", "Seat holds, concurrency, overselling, spikes, idempotent confirmation", "[[cs-ticket-booking]]"],
          ["9", "Design Uber", "Hard", "Geo index, location ingestion rate, matching under concurrency, ETA, multi-region", "[[cs-uber]]"],
          ["10", "Design a payment system", "Hard", "Idempotency keys, ledger, state machine, reconciliation, saga and outbox", "[[cs-payment-system]]"],
          ["11", "Design an ad click aggregator", "Hard", "Stream windows, late events, dedupe, hot campaign keys, batch correction", "[[cs-ad-click-aggregator]]"],
          ["12", "Design a distributed key-value store", "Hard", "Partitioning, replication, quorums, failure detection, repair, storage engine", "[[cs-key-value-store]]"]
        ], caption: "Twelve prompts. After the twelfth, choose from the rest of the case-study track, using [[pattern-to-problem-map]] to cover each archetype at least once." },
        { t: "h", text: "How to vary the bank" },
        { t: "list", items: [
          "**Change a requirement mid-mock.** Run prompt 4 as a feed for a company where users average 50 followers, then re-run it for 5,000. Notice which parts of your design survive.",
          "**Restrict a resource.** 'You have only one engineer and two weeks.' This trains the over-engineering counter-habit from [[common-mistakes]].",
          "**Timebox a single stage.** Run only the deep dive, 15 minutes, on a prompt. Efficient for fixing one weakness.",
          "**LLD rounds.** For object-oriented design problems use the separate framework in [[lld-interview-framework]] and the LLD track; the rubric below still applies with the API and data model replaced by classes and interfaces.",
          "**Mix archetypes.** After the first six, pick the next prompt from an archetype you have not practised in the last week."
        ] },
        { t: "callout", kind: "interview", title: "Do not memorise the case studies", text: "The goal is to practise deriving a design under a clock. If you find that you are reproducing the case study from memory, change a requirement (new scale, new constraint, new region) so you must think." }
      ]
    },
    {
      id: "rubric",
      title: "The scoring rubric",
      blocks: [
        { t: "p", text: "Score each dimension from 1 to 4 immediately after the mock. The dimensions follow the usual structure of interviewer scorecards described in [[sde2-expectations]]. The anchors are written so that a 3 is the target for a pass at SDE-2 level and a 4 is a strong hire signal. Companies score differently, so treat the numbers as your own consistent yardstick rather than a prediction." },
        { t: "table", head: ["Dimension", "1: weak", "2: adequate with gaps", "3: solid (target)", "4: strong"], rows: [
          ["Requirements and scope", "Starts drawing; no questions", "Asks generic questions, ignores answers", "Asks decision-relevant questions, writes functional and non-functional requirements and non-goals", "Also surfaces hidden requirements (consistency, abuse, compliance) and sets a priority order"],
          ["Estimation", "None, or numbers without units", "Numbers produced but design unchanged", "Correct orders of magnitude for QPS, storage and bandwidth; at least two design consequences", "Includes peaks and skew, sanity-checks results and uses them to decide what to shard, cache or queue"],
          ["API and data model", "Unclear entities; no keys", "Entities listed; keys or access patterns missing", "Key endpoints with pagination or idempotency; tables with keys and indexes; store choice justified", "Partition key, hot-key risk, schema evolution and consistency per operation stated"],
          ["High-level design", "Boxes with no flow; single points of failure", "Reasonable boxes; flow partly explained", "Complete end-to-end walkthrough; no obvious single point of failure; components justified", "Clean separation of read and write paths; async paths identified; archetype skeleton adapted to the prompt"],
          ["Deep dive", "Stays at the surface", "One component, mechanism partially explained", "Picks the hardest part, explains the mechanism with alternatives and numbers", "Handles follow-ups two levels down; discusses failure of the mechanism itself"],
          ["Trade-offs", "States choices only", "Mentions one alternative occasionally", "Alternative and cost for each major choice", "Quantifies the costs, names the flip condition and what it would take to change"],
          ["Failure handling and operations", "Not discussed", "Mentions replication and retries generally", "Walks failures of dependency, node and overload; mentions retries with backoff and idempotency; names metrics", "Covers zone and region loss, bad deploys, data repair, graceful degradation, SLOs and alert design"],
          ["Communication and time", "Long silences; disorganised; runs out of time", "Understandable but meandering; some time slips", "Narrates, uses the board, handles hints, finishes on time", "Leads the discussion, checks in with the interviewer, adapts instantly to hints and changes"]
        ], caption: "Eight dimensions, four anchors each. Write one sentence of evidence for each score." },
        { t: "p", text: "Add up the eight scores. A rough reading: below 16 means structural gaps (revisit [[interview-framework]]); 16 to 21 means the content is there but the reasoning is not visible; 22 to 26 is in the range of a passing SDE-2 answer; above 26 means practise at the next level up using [[sde2-vs-sde1-vs-sde3]]. These bands are a personal heuristic, not an official cut-off. Track scores in a table: the trend and the lowest dimension matter more than the total." },
        { t: "table", head: ["Mock", "Prompt", "Req", "Est", "API/DM", "HLD", "Deep", "Trade", "Fail", "Comm", "Total", "Top fix"], rows: [
          ["Example 1", "URL shortener", "2", "2", "2", "3", "2", "2", "1", "2", "16", "Failure walkthrough"],
          ["Example 5", "Chat system", "3", "3", "3", "3", "2", "3", "3", "3", "23", "Go deeper on ordering"]
        ], caption: "A sample score log. The fix column is the single most useful column: it becomes your next drill." }
      ]
    },
    {
      id: "self-review",
      title: "Self-review checklist and recording method",
      blocks: [
        { t: "p", text: "Review within 24 hours, while you remember what you intended. The rubric gives you scores; this section gives you the evidence behind them." },
        { t: "h", text: "The 12-point checklist" },
        { t: "list", ordered: true, items: [
          "Did I ask at least three questions whose answers changed the design, and write requirements and non-goals?",
          "Did I state assumptions out loud when the interviewer was not available to answer?",
          "Did every estimate end in a design decision?",
          "Did I say the partition key and main query for each store?",
          "Did I walk one write and one read through the diagram, arrow by arrow?",
          "Is there any single point of failure I left on the board?",
          "Did I pick the hardest part of the problem for the deep dive and explain its mechanism?",
          "Did I mention hot keys, idempotency and consistency where they apply?",
          "Did I give an alternative and a cost for each of my top three choices?",
          "Did I talk about failures, monitoring and abuse unprompted?",
          "Did I finish with a summary and at least three minutes to spare?",
          "Did I go silent for longer than 20 seconds anywhere?"
        ] },
        { t: "h", text: "Recording and transcript review" },
        { t: "p", text: "A recording is the most honest feedback you can get, and the most uncomfortable. Record both the audio and the screen (any built-in screen recorder will do), and keep it local if privacy matters to you. Then review it in three passes." },
        { t: "steps", items: [
          { title: "Pass 1: the timeline", text: "Watch at 1.5x speed with a stopwatch. Mark the minute at which each stage began (requirements, estimation, API, design, deep dive, failure). Compare against the budget in [[interview-framework]]. Most people discover they spent twice as long on one stage as they believed." },
          { title: "Pass 2: the transcript", text: "Generate a transcript with any speech-to-text tool you trust, or type the opening five minutes by hand. Then count: number of questions you asked, number of 'so' conclusions after numbers, number of times you named an alternative, and number of silences over 20 seconds. These four counts are quick, concrete proxies for the rubric scores." },
          { title: "Pass 3: the sentences", text: "Pick the three weakest moments and rewrite what you said. 'We use Redis' becomes 'Redis for sub-millisecond reads; the cost is memory; the alternative is an in-process cache'. Read the better version aloud twice. You are building phrasing reflexes, see [[tradeoff-cheat-sheet]] for frames." }
        ] },
        { t: "callout", kind: "tip", title: "Count filler, but do not obsess", text: "Some 'um's are fine. The things worth counting are silences, hedges that replace a decision ('maybe we could possibly') and statements with no reason attached. Reduce those, and fluency follows." }
      ]
    },
    {
      id: "whiteboard-tools",
      title: "Whiteboard tools: Excalidraw, draw.io and the physical board",
      blocks: [
        { t: "p", text: "Many remote interviews use a shared canvas such as Excalidraw, a drawing tool built into a coding-interview platform, or a document. Practise on the tool you are most likely to meet, and have a plan that works in all of them. [Excalidraw](https://excalidraw.com/) is free, needs no account and is the closest to a whiteboard; [draw.io](https://www.drawio.com/) (diagrams.net) gives tidier diagrams with connectors that follow shapes when you move them." },
        { t: "table", head: ["Habit", "Why", "How"], rows: [
          ["Pre-plan the layout", "Redrawing wastes minutes and looks messy", "Left to right for request flow; clients at left, data stores at right; leave the bottom third for notes and numbers"],
          ["Use only four shapes", "Speed", "Rectangle for services, cylinder or rounded box for stores, a cloud or plain box for external systems, arrows for flow. Label every arrow with the verb or protocol"],
          ["Learn the tool shortcuts", "Mouse hunting costs focus", "Excalidraw has single-key tool shortcuts (for example R for rectangle, A for arrow, T for text; its help panel lists them all). Duplicating a shape by dragging with Alt or Option held is faster than drawing it again"],
          ["Group with frames or colours sparingly", "Clarity", "One colour for new components added in the deep dive; do not recolour everything"],
          ["Keep a notes corner", "Requirements and numbers must stay visible", "A fixed region for functional requirements, non-functional requirements and the five key numbers"],
          ["Draw the read path and the write path separately", "Most designs have two paths with different bottlenecks", "Use two colours of arrows, or number the steps 1-2-3 for the write and a-b-c for the read"],
          ["Save templates", "Time", "Keep a library of your standard icons (client, LB, cache, queue, DB) and paste them in; Excalidraw supports libraries and draw.io supports shape libraries"],
          ["Practise on a physical board too", "Some onsites use one", "Print the notes template; write larger than you think; write the numbers you will need again in a corner"]
        ], caption: "Whiteboard hygiene. None of this affects the content score directly, and all of it affects how clear your reasoning looks." },
        { t: "callout", kind: "warn", title: "Do not spend the interview polishing", text: "Aligned boxes are not rewarded. If you catch yourself resizing, stop. Legibility is the goal; the interviewer cares about the content of the arrows. A good test: could a colleague reconstruct your design from a photo of the board?" }
      ]
    },
    {
      id: "schedule-and-nerves",
      title: "A weekly mock schedule, and handling nerves",
      blocks: [
        { t: "p", text: "Frequency matters more than duration. Three mocks per week for four weeks is better than eight on a single weekend, because review and spaced repetition need days to take effect. Adapt the table to your available time; the pattern to keep is mock, review, targeted drill, repeat." },
        { t: "table", head: ["Week", "Mocks", "Focus", "Review habit"], rows: [
          ["1: Foundations", "2 solo mocks (prompts 1-3), 1 peer", "Structure: all seven stages in 45 minutes; do not worry about depth", "Timeline pass on every recording; fix time allocation"],
          ["2: Depth", "2 solo (prompts 4-6), 1 peer", "Deep dives: pick the hardest component, explain the mechanism with an alternative", "Transcript pass; count trade-off statements"],
          ["3: Hard prompts", "2 solo and 2 peer (prompts 7-12)", "Failure handling, consistency, idempotency; interviewer changes a requirement", "Full rubric; track the lowest dimension"],
          ["4: Simulation", "3 to 4 full peer mocks, ideally with an experienced interviewer", "Realistic conditions, unseen prompts, cold start, feedback from someone else", "Rubric from the interviewer; compare with your own"],
          ["Final week", "See [[final-week-revision]]", "Light practice; do not start new topics", "Fix only the top two weaknesses"]
        ], caption: "A four-week mock schedule. If you have less time, compress by doing weeks 1 and 2 together, and keep two peer mocks at the end." },
        { t: "h", text: "Handling nerves" },
        { t: "p", text: "Nerves are not a character flaw; they are physiology, and they interact with a skill (thinking aloud while drawing) that you can train. The best countermeasures are practical rather than psychological." },
        { t: "list", items: [
          "**Rehearse the first two minutes verbatim.** The opening ('Let me restate the problem and ask a few questions') is where nerves bite. A memorised opening gets you moving, and momentum carries the rest.",
          "**Use the framework as a handrail.** When you freeze, ask yourself 'which stage am I in?' and say it aloud: 'I will move to estimation now.' The stages in [[interview-framework]] exist precisely so that you never face an empty page.",
          "**Slow the speech, not the thinking.** Speak at about two-thirds of your natural pace; it gives your brain time and sounds confident.",
          "**Use a pause sentence.** 'Let me think about that for a moment.' is acceptable and honest. Ten seconds of visible thought is better than rushing a bad answer.",
          "**Recover from a mistake in one sentence.** 'I made an error in that calculation, let me redo it.' Then fix it and continue; corrections show maturity.",
          "**Practise under mild stress.** Mock in front of a peer, with a timer, at an unfamiliar time of day. The room will feel easier.",
          "**Look after the basics.** Sleep, food and a short walk before the interview have a larger effect on performance than one more hour of studying.",
          "**Reframe the interviewer.** They want you to succeed because it is cheaper to hire than to keep searching. Their hints are help, not traps."
        ] },
        { t: "callout", kind: "sde2", title: "Calm is a signal", text: "At SDE-2 level, composure while handling ambiguity and pushback is part of what is being evaluated, as discussed in [[sde2-expectations]]. You are rehearsing that composure every time you run a mock, which is another reason frequency matters." }
      ]
    }
  ],
  takeaways: [
    "Understanding a design and producing one under time pressure are different skills; only timed, spoken mocks train the second.",
    "Run a solo mock by speaking the whole time and recording it, and stop hard at 45 minutes.",
    "In peer mocks, use a fixed interviewer script (probe a number, add a hot key, kill a component, change a requirement) and swap roles; interviewing others internalises the rubric.",
    "Score every mock on eight dimensions from 1 to 4, write one sentence of evidence per score, and carry the single top fix into your next drill.",
    "Review recordings in three passes: stage timeline, counts (questions, 'so' conclusions, alternatives, silences), and rewriting your weakest sentences.",
    "Practise on the whiteboard tool you will use; keep the layout simple, label arrows and keep numbers visible.",
    "Frequency beats duration: about three mocks a week for four weeks, with review between them.",
    "Manage nerves with a memorised opening, the framework as a handrail, slower speech and one-sentence recoveries."
  ],
  interviewQuestions: [
    { q: "How do you know your mock interview practice is improving your performance?", level: "SDE-2", hint: "Think of measurable signals rather than a feeling of fluency.",
      answer: ["Keep a score log across the eight rubric dimensions and watch the lowest dimension rise, not only the total.", "Track countable behaviours from transcripts: clarifying questions that changed the design, 'so' conclusions after numbers, alternatives named, long silences.", "Check that stage timings converge to the budget and that you finish with spare time.", "Test transfer: score on unseen prompts and with an unfamiliar peer, not only on prompts you have already practised."] },
    { q: "Pick a prompt from the practice bank and describe how you would run a 45-minute solo mock on it.", level: "SDE-2", hint: "Mention timer, speaking aloud, recording and the stage budget.",
      answer: ["Choose the prompt, start the timer and recording, and speak throughout, answering your own clarifying questions with stated assumptions.", "Follow the stage budget: requirements, estimation, API and data model, high-level design, deep dive on the hardest part, failures and trade-offs.", "Stop at 45 minutes; score the rubric from memory; then compare with the case study and list gaps.", "Choose a next drill from the lowest score."] },
    { q: "What do you do when you completely freeze in the middle of an interview?", level: "SDE-2", hint: "Have a procedure; it is more reliable than willpower.",
      answer: ["Say what you are doing: 'Let me take a moment to organise my thoughts.' Silence of a few seconds is acceptable.", "Name the stage you are in and restate the requirement that drives the current decision.", "Go to a simpler version of the problem, enumerate two or three options and eliminate with the numbers you have.", "If still stuck, ask the interviewer a precise question or describe the boundary of your knowledge honestly and move on to what you can reason about."] }
  ],
  quiz: [
    { q: "You score 3s on most rubric dimensions but a 1 on failure handling in each of your last four mocks. What is the best next step?", options: ["Take more mocks on new prompts; the issue will correct itself", "Reread all of your strongest topics for confidence", "Add a failure walkthrough checklist to the last six minutes of each mock, drill it separately on two earlier designs, and re-score", "Skip failure handling since it is rarely scored"], answer: 2, explain: "A repeated low score on one dimension is a specific weakness that needs a targeted drill and a checklist, not more of the same practice. Rereading strengths does not address it, and failure handling is a standard scorecard dimension." },
    { q: "In a solo mock you pause for two minutes of silent thought to plan the deep dive. Why is that a problem for practice?", options: ["Silence hides the reasoning you would need to expose to an interviewer, so it trains a habit that will cost points in the room", "It makes the recording longer", "Thinking silently is always a mistake", "It breaks the timer"], answer: 0, explain: "The room scores visible reasoning. Practising silent thought builds the wrong habit. The fix is to narrate even half-formed thoughts. Brief pauses are fine; long silences are what to remove." },
    { q: "Which peer-mock interviewer behaviour best trains the 'handles a changed requirement' skill?", options: ["Reading the case study aloud while the candidate designs", "Waiting until the candidate has finished, then giving feedback only on drawing quality", "At about minute 30, introducing a new constraint such as multi-region and watching how the candidate adapts", "Stopping the candidate every two minutes to correct them"], answer: 2, explain: "Real interviewers inject changes to test reasoning rather than recall. Reading the answer aloud or correcting constantly prevents the candidate from deriving anything, and drawing quality is not the target." },
    { q: "A candidate memorises the Twitter case study and reproduces it in each mock, scoring well. What is the risk?", options: ["None; reproduction is the goal", "The case study is probably wrong", "Mock scores do not matter", "They may be unable to adapt when the interviewer changes a requirement, because they trained recall rather than derivation"], answer: 3, explain: "Reciting a design scores well on familiar prompts and fails when a requirement changes. Varying scale, constraints and prompts trains the reasoning that transfers. The case studies are references, not scripts." },
    { q: "Which review step yields the most concrete evidence for the 'trade-offs' rubric dimension?", options: ["Listening for how fluent the speech sounded", "Counting in the transcript how many major choices were followed by a named alternative and a cost", "Checking that the diagram looked neat", "Measuring the total length of the recording"], answer: 1, explain: "A trade-off score is evidenced by alternative-plus-cost statements next to choices, which can be counted. Fluency, neatness and length are weakly related to the dimension." }
  ],
  flashcards: [
    { front: "Core rule of a solo mock", back: "Speak the whole time, record it, stop hard at 45 minutes, and score from memory before looking at any reference solution." },
    { front: "The eight rubric dimensions", back: "Requirements, estimation, API and data model, high-level design, deep dive, trade-offs, failure handling and operations, communication and time." },
    { front: "What does a 3 mean on the rubric?", back: "Solid: the target for an SDE-2 pass. Decision-relevant questions, numbers with consequences, justified choices with alternatives, failure walkthrough, finished on time." },
    { front: "Interviewer script moves for a peer mock", back: "One-line prompt, probe a number, introduce a hot key, kill a component, change a requirement at minute 30, hint if stuck for 90 seconds, stop at 45." },
    { front: "Three passes of recording review", back: "Timeline of stages, transcript counts (questions, 'so' conclusions, alternatives, silences), and rewriting the three weakest sentences." },
    { front: "Four counts that track rubric scores", back: "Clarifying questions that changed the design, estimates ending in a consequence, alternatives named, silences over 20 seconds." },
    { front: "Whiteboard layout rule", back: "Left to right request flow, clients left and stores right, notes and numbers in a fixed corner, label every arrow." },
    { front: "How often to mock", back: "Around three per week for four weeks, with a review after each; frequency beats duration." },
    { front: "A one-sentence recovery from a mistake", back: "'I made an error in that calculation; let me redo it.' Then fix and continue." },
    { front: "Why swap interviewer and candidate roles?", back: "Judging someone else's answer against the rubric internalises what separates a 2 from a 3 and stops you repeating the gap." }
  ],
  resources: [
    { title: "Excalidraw", url: "https://excalidraw.com/", type: "tool", author: "Excalidraw", why: "Free, no-signup whiteboard for solo mocks; practise here because many remote interviews use it or something similar.", free: true },
    { title: "draw.io (diagrams.net)", url: "https://www.drawio.com/", type: "tool", author: "JGraph", why: "Neat diagrams with connectors that follow shapes; good for review diagrams and shape libraries.", free: true },
    { title: "Hello Interview: system design in a hurry", url: "https://www.hellointerview.com/learn/system-design/in-a-hurry/introduction", type: "article", author: "Hello Interview", why: "A delivery framework and per-stage advice that pairs with the rubric here.", free: true },
    { title: "System Design Primer", url: "https://github.com/donnemartin/system-design-primer", type: "repo", author: "Donne Martin", why: "Practice questions with sample solutions to use for the compare-with-reference step.", free: true }
  ]
});
