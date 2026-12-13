SDH.addTopic({
  id: "back-of-envelope",
  track: "start",
  kind: "concept",
  title: "Back-of-the-Envelope Estimation",
  subtitle: "Turn 'a hundred million users' into QPS, terabytes, gigabits and server counts in five minutes, and know what the numbers mean",
  level: 1,
  minutes: 35,
  importance: 3,
  tags: ["estimation", "capacity", "interview", "math"],
  prereqs: ["requirements-gathering"],
  related: ["numbers-every-engineer-knows", "interview-framework", "capacity-planning", "caching-fundamentals", "sharding-partitioning", "core-concepts"],
  summary: "Back-of-the-envelope estimation converts product-level numbers (users, actions per day, item sizes) into engineering-level numbers (requests per second, storage, bandwidth, servers, cache size) using rounded arithmetic. Done well it picks the architecture for you; done badly it is decoration. This topic gives the units, the recipes, three worked examples and the common traps.",
  sections: [
    {
      id: "intuition",
      title: "The intuition: estimates decide, they do not decorate",
      blocks: [
        { t: "p", text: "Two engineers are asked to store the chat history of a startup with 10,000 users. One immediately proposes a sharded Cassandra cluster. The other spends two minutes: 10,000 users, 50 messages a day, 200 bytes each, that is 100 MB a day, about 36 GB a year. It fits on a laptop. One Postgres instance is the right answer, and the second engineer saved the company a year of operational pain." },
        { t: "p", text: "Now flip it. A messaging product with 500 million users sends 40 billion messages a day. Two minutes of arithmetic says about 460,000 writes per second on average and roughly 8 TB of new data per day. No single machine on earth is going to be the answer; the numbers *force* partitioning, replication and a log-structured store. In both cases estimation did not decorate the design, it **selected** it." },
        { t: "p", text: "That is the point of back-of-the-envelope (BOTE) estimation. You are not trying to predict the future within 5 percent. You are trying to find the **order of magnitude** (is it 100 requests per second, 10,000 or 1,000,000?) because architectures change at those boundaries, not at 20 percent differences. In interviews the interviewer also learns whether you have a feel for scale, which separates people who have operated systems from people who have only read about them." },
        { t: "callout", kind: "analogy", title: "Like sizing a restaurant", text: "Before building, a restaurateur estimates covers per night, table turn time and kitchen throughput. Nobody needs the exact number of customers on a Tuesday; they need to know whether to build 20 seats or 200. The rough calculation fixes the shape of the building." },
        { t: "p", text: "This topic gives you the toolkit: unit conversions that you can do in your head, five recipes (QPS, storage, bandwidth, servers, cache), three complete worked examples and the traps that cost candidates marks. The companion topic [[numbers-every-engineer-knows]] provides the latency and capacity reference numbers that you plug into these recipes. Interactive practice is available in the estimation calculator below." },
        { t: "viz", id: "estimation-calculator", caption: "Change users, actions per user and payload size and watch QPS, storage and bandwidth move; note how a 10x change in one input shifts which component becomes the bottleneck." }
      ]
    },
    {
      id: "units",
      title: "Units you must be able to do in your head",
      blocks: [
        { t: "h", text: "Powers of two and ten" },
        { t: "p", text: "Computers count in powers of two, humans in powers of ten. The two differ by about 2.4 percent at the kilo level and the gap grows with each prefix (2^10 = 1,024 versus 1,000; 2^30 = 1.07 billion versus 1 billion; 2^50 is about 12.6 percent above 10^15). For estimation, **treat them as equal**. The error is smaller than your assumptions' error." },
        { t: "table", head: ["Power", "Exact value", "Rule-of-thumb", "Unit (bytes)", "Memory aid"], rows: [
          ["2^10", "1,024", "1 thousand (10^3)", "1 KB", "kilo"],
          ["2^20", "1,048,576", "1 million (10^6)", "1 MB", "mega"],
          ["2^30", "1,073,741,824", "1 billion (10^9)", "1 GB", "giga"],
          ["2^40", "1.0995 x 10^12", "1 trillion (10^12)", "1 TB", "tera"],
          ["2^50", "1.1259 x 10^15", "1 quadrillion (10^15)", "1 PB", "peta"],
          ["2^32", "4,294,967,296", "~4.3 billion", "-", "IPv4 addresses, 32-bit ids"],
          ["2^64", "1.8 x 10^19", "~18 quintillion", "-", "64-bit id space"]
        ], caption: "Use 10^3 steps for mental math: KB, MB, GB, TB, PB each 1,000x the previous." },
        { t: "h", text: "Time conversions" },
        { t: "table", head: ["Period", "Seconds", "Rounded to use", "Handy consequence"], rows: [
          ["1 minute", "60", "60", "-"],
          ["1 hour", "3,600", "3.6 x 10^3", "-"],
          ["1 day", "86,400", "~10^5 (100,000)", "1 million per day is about 12 per second"],
          ["1 month (30 d)", "2,592,000", "~2.6 x 10^6", "100 million per month is about 40 per second"],
          ["1 year", "31,536,000", "~3 x 10^7", "1 billion per year is about 32 per second"]
        ], caption: "Dividing by 86,400 is awkward; dividing by 100,000 is easy and 14 percent off. When the interview needs more precision, divide by 86,400 properly." },
        { t: "p", text: "Memorise this ladder: **1 million per day is roughly 12 per second; 100 million per day is roughly 1,200 per second; 1 billion per day is roughly 12,000 per second.** Everything else scales from it. For example, 5 billion views per day is 5 x 12,000 = 60,000 views per second (the exact value is 57,870)." },
        { t: "h", text: "Bits versus bytes" },
        { t: "p", text: "Storage is measured in bytes (B), network speed in bits per second (bit/s, Gbps). One byte is 8 bits. A 10 Gbps network link moves at most 1.25 GB/s. This one factor of 8 is the most common arithmetic slip in bandwidth estimates. Write the unit on every line and convert once, at the end." },
        { t: "h", text: "Typical object sizes (order of magnitude)" },
        { t: "table", head: ["Object", "Size", "Notes"], rows: [
          ["A user ID or timestamp", "8 bytes", "64-bit integer"],
          ["A UUID", "16 bytes binary (36 as text)", "Use binary if storage matters"],
          ["A short text row (post, message, URL record)", "100 B to 1 KB", "Including metadata and index overhead, assume 0.5 to 1 KB"],
          ["A tweet-length message", "~300 B", "280 chars plus fields"],
          ["A web page HTML", "50 to 150 KB", "Compressed is smaller"],
          ["A JPEG photo (phone)", "1 to 5 MB", "Thumbnails 10 to 50 KB"],
          ["A minute of video (1080p)", "~ 30 to 100 MB", "Depends on bitrate; 5 Mbps is about 37 MB per minute"],
          ["A song (compressed)", "3 to 5 MB", "-"]
        ], caption: "Ballpark sizes. State your own assumption aloud; interviewers care about the reasoning, not the exact byte." }
      ]
    },
    {
      id: "how-it-works",
      title: "The five recipes",
      blocks: [
        { t: "p", text: "Almost every estimate is a combination of five recipes. Learn the shape of each so that you can write it on a board without thinking." },
        { t: "diagram", dir: "LR", caption: "The estimation pipeline: product-level inputs flow through the recipes to design-level outputs. Each output should end in a decision.",
          nodes: [
            { id: "in", label: "Inputs", kind: "user", sub: "DAU, actions/day, sizes" },
            { id: "qps", label: "QPS: avg + peak", kind: "gateway", sub: "per op type" },
            { id: "sto", label: "Storage", kind: "storage", sub: "per day, per N years" },
            { id: "bw", label: "Bandwidth", kind: "cdn", sub: "in and out" },
            { id: "srv", label: "Servers", kind: "service", sub: "peak / per-server" },
            { id: "cache", label: "Cache size", kind: "cache", sub: "hot set" },
            { id: "dec", label: "Design decisions", kind: "db", sub: "shard? CDN? cache?" }
          ],
          edges: [
            { from: "in", to: "qps" }, { from: "in", to: "sto" }, { from: "qps", to: "bw" },
            { from: "qps", to: "srv" }, { from: "sto", to: "cache" }, { from: "bw", to: "dec" },
            { from: "srv", to: "dec" }, { from: "cache", to: "dec" }, { from: "sto", to: "dec" }
          ] },
        { t: "h", text: "Recipe 1: QPS (queries or requests per second)" },
        { t: "list", ordered: true, items: [
          "Daily actions = DAU x actions per user per day, **per operation type** (reads and writes separately).",
          "Average QPS = daily actions / 86,400 (or / 100,000 for speed).",
          "Peak QPS = average x peak factor. Use 2x to 3x for steady consumer apps, 5x or more for event-driven spikes (flash sales, live sports). State the factor.",
          "Check the read/write ratio. If the interviewer gave one, derive writes from reads or vice versa."
        ] },
        { t: "h", text: "Recipe 2: Storage" },
        { t: "list", ordered: true, items: [
          "New items per day = (writes per day).",
          "Bytes per item: payload plus metadata plus index overhead. Round up generously (index and metadata often add 20 to 100 percent).",
          "Per day = items x bytes. Per year = per day x 365 (use 400 for easy mental math and a small safety margin). Over N years = per year x N.",
          "Multiply by the replication factor (typically 3 for replicated databases; about 1.2 to 1.5 for erasure-coded object storage).",
          "Add headroom of about 30 to 50 percent (disks should not run full)."
        ] },
        { t: "h", text: "Recipe 3: Bandwidth" },
        { t: "list", ordered: true, items: [
          "Egress (outgoing) = read QPS x bytes per response. Ingress (incoming) = write QPS x bytes per request.",
          "Convert to bits: multiply bytes per second by 8, then express in Mbps or Gbps.",
          "Compute for peak, not just average, since links and load balancers are sized for peak.",
          "Ask what a CDN would offload: static and media bytes are served from edge caches, so origin bandwidth is much smaller ([[cdn]])."
        ] },
        { t: "h", text: "Recipe 4: Number of servers" },
        { t: "list", ordered: true, items: [
          "Capacity per server: pick a defensible requests per second per server for the workload (a stateless service doing simple work and light database calls can often handle on the order of a few thousand requests per second per modern core-rich machine, whereas a CPU-heavy or I/O-heavy service handles far fewer). Treat as ballpark, see [[numbers-every-engineer-knows]].",
          "Servers = peak QPS / per-server QPS, divided by a target utilisation of about 0.5 to 0.7 so that you have headroom for failures and spikes.",
          "Add redundancy: at least N+1, and spread across failure domains (zones)."
        ] },
        { t: "p", text: "For connection-oriented workloads (WebSockets, long polling) size by **concurrent connections** rather than QPS: connections per server is bounded by memory and file descriptors, with tens to hundreds of thousands per server feasible with tuned event-driven servers. Treat as an order of magnitude and state your assumption." },
        { t: "h", text: "Recipe 5: Cache size" },
        { t: "list", ordered: true, items: [
          "Identify the hot set: the items requested repeatedly (often the most recent day's content, or the top 20 percent of items that drive about 80 percent of reads, a rough Pareto heuristic).",
          "Cache size = number of cached items x bytes per item (metadata is much smaller than media: cache metadata in memory; serve media bytes from a CDN).",
          "Compare with the memory of one node (a typical cache node holds tens to hundreds of GB). If the size exceeds a node, shard the cache ([[distributed-cache]], [[consistent-hashing]]); the number of nodes also depends on throughput, since one node handles on the order of 10^5 simple operations per second.",
          "Estimate the hit rate you need: the DB load is (1 - hit rate) x read QPS. A 95 percent hit rate cuts DB reads by 20x."
        ] },
        { t: "callout", kind: "tip", title: "Order of operations on the board", text: "Write inputs first, label every line with units, compute QPS, then storage, then bandwidth, then one sizing line (servers or cache). Finish with the sentence 'so that means...'. A reader should be able to audit your arithmetic in ten seconds." }
      ]
    },
    {
      id: "example-1",
      title: "Worked example 1: a photo-sharing service",
      blocks: [
        { t: "p", text: "Prompt: design an Instagram-like photo service. Assumptions agreed with the interviewer (state them aloud): 100 million daily active users; each user views 50 photos a day; 10 percent of users upload one photo per day; the stored size per uploaded photo is 2 MB original plus 0.5 MB of resized variants, 2.5 MB total; a photo view delivers about 200 KB (a resized image); photo metadata is about 1 KB per photo; peak is 3x average." },
        { t: "calc", title: "Photo service: QPS, storage, bandwidth, cache", lines: [
          { label: "Daily active users", expr: "100M", result: "1e8" },
          { label: "Photo views per day", expr: "1e8 x 50", result: "5e9" },
          { label: "Average read QPS", expr: "5e9 / 86,400", result: "~57,900 /s (round: 58k)" },
          { label: "Peak read QPS (3x)", expr: "58k x 3", result: "~174,000 /s" },
          { label: "Uploads per day", expr: "1e8 x 10% x 1", result: "1e7" },
          { label: "Average write QPS", expr: "1e7 / 86,400", result: "~116 /s" },
          { label: "Peak write QPS (3x)", expr: "116 x 3", result: "~350 /s" },
          { label: "Read : write ratio", expr: "5e9 / 1e7", result: "500 : 1" },
          { label: "New storage per day", expr: "1e7 x 2.5 MB", result: "25 TB/day" },
          { label: "Storage per year", expr: "25 TB x 365", result: "9,125 TB = ~9.1 PB" },
          { label: "Five years", expr: "9.1 PB x 5", result: "~45.6 PB" },
          { label: "With 3x replication (or ~1.5x erasure coding)", expr: "45.6 PB x 3 (x 1.5)", result: "~137 PB (~68 PB)" },
          { label: "Average egress", expr: "57,900 /s x 200 KB", result: "~11.6 GB/s = ~93 Gbps" },
          { label: "Peak egress (3x)", expr: "93 Gbps x 3", result: "~278 Gbps" },
          { label: "Upload ingress (average)", expr: "116 /s x 2 MB", result: "~232 MB/s = ~1.9 Gbps" },
          { label: "Metadata cache (1 week of uploads)", expr: "7 x 1e7 x 1 KB", result: "7e7 x 1 KB = 70 GB" }
        ], note: "Interpretation: reads outnumber writes 500:1, so caching and CDN are central. Peak egress near 280 Gbps cannot come from a single origin; a CDN must serve nearly all photo bytes ([[cdn]]). Storage in petabytes means object storage ([[object-storage]]), not a database; the database holds only metadata (about 1 KB x 1e7/day = 10 GB/day, about 3.7 TB per year, shardable). A 70 GB metadata working set fits in memory on one large node, but 174,000 reads per second suggests several cache shards for throughput. Writes at 350/s peak are trivial; the hard part is bytes and fan-out ([[cs-instagram]])." },
        { t: "callout", kind: "sde2", title: "What the numbers decided", text: "(1) CDN is mandatory, not optional. (2) Photos go to object storage, metadata to a database. (3) Write path is not the bottleneck, so synchronous upload with async post-processing (thumbnailing through a queue) is sufficient. (4) Storage cost dominates: lifecycle tiers for old photos matter. Say these four sentences after the table." }
      ]
    },
    {
      id: "example-2",
      title: "Worked example 2: a chat messenger",
      blocks: [
        { t: "p", text: "Prompt: design a WhatsApp-style messenger. Assumptions: 20 million DAU; each user sends 40 messages per day; average message record is 200 bytes (about 100 bytes of text plus 100 bytes of metadata and ids); the average message is delivered to 2 recipients (mix of 1:1 and groups); a quarter of daily users are connected concurrently at the peak hour; one tuned chat server can hold about 100,000 concurrent connections (an assumption; real numbers depend on hardware and per-connection state); we run servers at about 70 percent of that limit; peak is 3x average; keep messages for five years." },
        { t: "calc", title: "Chat: message rate, storage, connections", lines: [
          { label: "Messages per day", expr: "2e7 x 40", result: "8e8" },
          { label: "Average send rate", expr: "8e8 / 86,400", result: "~9,260 /s (~9.3k)" },
          { label: "Peak send rate (3x)", expr: "9.26k x 3", result: "~27,800 /s" },
          { label: "Delivery events (2 per message), average", expr: "9.26k x 2", result: "~18,500 /s" },
          { label: "Delivery events, peak", expr: "27.8k x 2", result: "~55,600 /s" },
          { label: "Storage per day", expr: "8e8 x 200 B", result: "1.6e11 B = 160 GB/day" },
          { label: "Storage per year", expr: "160 GB x 365", result: "58,400 GB = ~58.4 TB" },
          { label: "Five years", expr: "58.4 TB x 5", result: "~292 TB" },
          { label: "With 3x replication", expr: "292 TB x 3", result: "~876 TB" },
          { label: "Peak concurrent connections", expr: "2e7 x 25%", result: "5e6" },
          { label: "Connections per server (70% of 100k)", expr: "100,000 x 0.7", result: "70,000" },
          { label: "Chat servers needed", expr: "5e6 / 70,000", result: "~71.4 -> 72 servers (+ N+1 spare, about 75)" },
          { label: "Message bandwidth at peak (egress)", expr: "55.6k /s x 200 B", result: "~11.1 MB/s = ~89 Mbps" },
          { label: "Connection memory (assume 10 KB each)", expr: "100,000 x 10 KB", result: "~1 GB per server" }
        ], note: "Interpretation: message volume (28k/s peak) is modest; one well-provisioned database cluster, sharded for capacity (876 TB), can store it. The **connection count** is what shapes the design: 5 million sockets need a fleet of dozens of stateful gateway servers and a way to route a message to whichever server holds the recipient's connection (presence and routing tables, [[realtime-comms]], [[cs-chat-system]]). Bandwidth is negligible. All connection figures are order-of-magnitude assumptions." },
        { t: "p", text: "A common follow-up: 'what if a group has 100,000 members?' The average fan-out of 2 hides a heavy tail. Say that explicitly: 'the average is 2 but the tail matters; for large groups I would fan out through a queue and treat them as a separate path.' That sentence shows you know averages can hide the design's real problem." }
      ]
    },
    {
      id: "example-3",
      title: "Worked example 3: a video streaming service",
      blocks: [
        { t: "p", text: "Prompt: design a YouTube-style on-demand video service. Assumptions: 50 million DAU; each watches 5 videos a day of 5 minutes each (300 seconds); average streaming bitrate 2.5 Mbps; 1 in 1,000 users uploads one video a day, averaging 100 MB; transcoded renditions add about 1.5x the original size; peak is 3x average; each delivery server can sustain 40 Gbps of NIC capacity and we run at 50 percent (20 Gbps effective)." },
        { t: "calc", title: "Video: egress, storage, servers", lines: [
          { label: "Views per day", expr: "5e7 x 5", result: "2.5e8" },
          { label: "Bytes per second of video", expr: "2.5 Mbps / 8", result: "0.3125 MB/s = 312,500 B/s" },
          { label: "Bytes per view", expr: "0.3125 MB/s x 300 s", result: "93.75 MB" },
          { label: "Egress per day", expr: "2.5e8 x 93.75 MB", result: "2.34e10 MB = ~23.4 PB/day" },
          { label: "Average egress rate", expr: "23.4e15 B / 86,400 s", result: "~2.71e11 B/s = ~271 GB/s" },
          { label: "Average egress in bits", expr: "271 GB/s x 8", result: "~2.17 Tbps (2,170 Gbps)" },
          { label: "Peak egress (3x)", expr: "2.17 Tbps x 3", result: "~6.5 Tbps" },
          { label: "Delivery servers at average (20 Gbps effective)", expr: "2,170 / 20", result: "~109" },
          { label: "Delivery servers at peak", expr: "6,510 / 20", result: "~326" },
          { label: "Uploads per day", expr: "5e7 / 1,000", result: "5e4" },
          { label: "Upload QPS (average)", expr: "5e4 / 86,400", result: "~0.58 /s" },
          { label: "Raw upload volume per day", expr: "5e4 x 100 MB", result: "5e6 MB = 5 TB/day" },
          { label: "Upload ingress bandwidth", expr: "5e12 B / 86,400 s", result: "~57.9 MB/s = ~463 Mbps" },
          { label: "Stored per day (original + 1.5x renditions)", expr: "5 TB x (1 + 1.5)", result: "12.5 TB/day" },
          { label: "Stored per year", expr: "12.5 TB x 365", result: "~4,560 TB = ~4.6 PB" },
          { label: "Egress to storage ratio per day", expr: "23,400 TB / 12.5 TB", result: "~1,875 : 1" }
        ], note: "Interpretation: this is the opposite shape to the chat example. Writes are negligible (0.6 uploads per second) and storage is manageable (about 4.6 PB a year before replication), but egress is enormous: around 2 Tbps average, more than 6 Tbps at peak. No origin can serve that. The CDN and edge caching are the system, and the interesting design questions are cache hit rate, placement of popular content close to users, adaptive bitrate and cost ([[cdn]], [[cs-youtube-netflix]]). The assumptions (2.5 Mbps, 5 views per day) are illustrative; the point is the ratio of egress to storage." },
        { t: "callout", kind: "tip", title: "Compare the three shapes", text: "Photo service: read-heavy, bytes dominate, CDN plus object storage. Chat: modest rates, connection count dominates, stateful gateways. Video: negligible writes, egress dominates by three orders of magnitude over storage growth, CDN is the architecture. Same recipes, three different dominant numbers. Always ask 'which of my numbers is biggest relative to what one machine can do?'" }
      ]
    },
    {
      id: "tradeoffs",
      title: "Trade-offs: precision, assumptions and where to spend effort",
      blocks: [
        { t: "compare", title: "Round aggressively vs compute precisely", items: [
          { name: "Round aggressively", pros: ["Fast; leaves time for design", "Easy to audit and to adjust", "Matches the true uncertainty in the inputs"], cons: ["Errors can compound across steps (a 20 percent error at three steps is about 70 percent)", "Looks sloppy if rounding hides an order-of-magnitude error"], useWhen: "Default. Keep one or two significant digits and always carry units." },
          { name: "Compute precisely", pros: ["Impresses when numbers happen to be exact", "Reduces compounding"], cons: ["Burns minutes on false precision, since input assumptions are already guesses", "Increases the chance of a slip with big numbers"], useWhen: "Only when a threshold matters, for example when a value lands near a hard limit such as one node's memory or a 10 Gbps link." }
        ] },
        { t: "p", text: "A useful discipline is **sensitivity thinking**: ask which assumption would change the design if it were off by 10x. If doubling DAU changes nothing, do not agonise over DAU. If 10x message size moves you from one database to a sharded cluster, state the assumption loudly and confirm it with the interviewer." },
        { t: "h", text: "Averages vs peaks vs tails" },
        { t: "p", text: "Systems fail at peak, not average. A consumer app typically has a daily cycle with the peak hour carrying a few times the mean; global apps smooth this out somewhat and regional apps do not. Event-driven systems (ticket sales, flash sales, live sports, breaking news) can see 10x to 100x spikes. Apply a stated peak factor to every QPS, and for spiky workloads propose admission control or queues rather than capacity for the spike ([[cs-flash-sale]], [[timeouts-load-shedding]])." },
        { t: "h", text: "Cost as a hidden dimension" },
        { t: "p", text: "Estimation also feeds cost reasoning. Petabytes of replicated storage and terabits of egress are expensive; an interviewer at SDE-2 level may ask 'what dominates the bill?' In the photo example it is storage and egress, not compute; in chat it is stateful servers; in video it is egress. Naming the dominant cost driver is a strong signal. Prices vary by provider and change, so speak in relative terms rather than quoting a rate card." }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview: how to estimate out loud",
      blocks: [
        { t: "callout", kind: "interview", title: "Spoken: a 30-second estimation script", text: "\"Let me size this quickly. 100 million daily users, 50 views each, that is 5 billion reads a day. Divide by 100,000 seconds, roughly 50,000 reads per second on average, and about 150,000 at peak assuming 3x. Uploads are 10 million a day, about 120 per second, so it is read-heavy at 500 to 1. Storage is 10 million times 2.5 megabytes, 25 terabytes a day, about 9 petabytes a year. That tells me images must live in object storage behind a CDN, and the database only holds metadata.\"" },
        { t: "list", ordered: false, items: [
          "**Ask before you assume.** 'Do we have a read/write ratio in mind, or shall I assume 100 to 1?'",
          "**Write units on every line.** 'req/s', 'GB/day', 'Gbps'. Most arithmetic errors are unit errors.",
          "**Sanity check each result.** Does 58,000 QPS for 100M DAU feel right? It should: 100M/day is 1,200/s, times 50 actions, 60,000/s.",
          "**Always conclude.** The estimation is only complete when you say what it means for the design.",
          "**Invite correction.** 'If you had a different scale in mind tell me and I will rescale; the structure stays the same.'"
        ] },
        { t: "p", text: "Follow-ups you should expect: 'How many servers?', 'How much cache memory?', 'What would change at 10x?', 'what is your assumed peak-to-average ratio and why?', and 'what would you do if the estimate is wrong by 5x?' For the last one the right answer is architectural: design so the first bottleneck is detectable (metrics, load tests) and the next step is known (add shards, add cache nodes, add regions), rather than pretending the estimate is exact. Connect to [[capacity-planning]]." },
        { t: "callout", kind: "sde2", title: "SDE-2 signal", text: "Beginners compute numbers. SDE-2 candidates compute the numbers that matter, flag the assumption that most affects the design, and use the result to *remove* components as often as to add them ('at 400 reads a second, no cache is needed yet')." }
      ]
    },
    {
      id: "pitfalls",
      title: "Common estimation traps",
      blocks: [
        { t: "list", ordered: false, items: [
          "**Bits vs bytes.** A 100 Mbps link moves 12.5 MB/s, not 100 MB/s. Convert once and label.",
          "**Forgetting peak.** Provisioning for average load means falling over every evening. Apply a stated peak factor.",
          "**Forgetting replication and overhead.** Raw payload times item count understates storage by 3x or more once you add replicas, indexes, metadata and headroom.",
          "**Counting only one request type.** Reads and writes have different costs; estimate each separately, and remember that one user action can trigger many internal calls (fan-out, retries).",
          "**Average fan-out hiding the tail.** An average of 200 followers hides accounts with 50 million; the tail drives the design in feeds ([[cs-twitter]]).",
          "**Cache the world.** Sizing a cache for all data rather than the hot set. 100 TB of content with 2 percent hot is a 2 TB cache problem, not 100 TB.",
          "**Unit slip across KB, MB, GB.** Write 1 GB = 1,000 MB and keep 3-digit steps. 5e9 x 200 KB is 1e15 B = 1 PB, not 1 TB.",
          "**Mixing time bases.** Per-second, per-day and per-month numbers in the same line. Convert everything to per-second early for rates, per-day for volumes.",
          "**Spurious precision.** '57,870.37 QPS' signals a candidate who is performing math, not engineering. Say 'about 58,000'.",
          "**Estimates without a decision.** If the number does not change the design, you spent two minutes for nothing; always end with 'so that means...'.",
          "**Assuming linear scaling of one machine.** A server that does 1,000 req/s on simple reads may do 50 req/s on joins. Per-server capacity depends on the workload; hedge and state it ([[numbers-every-engineer-knows]])."
        ] },
        { t: "callout", kind: "warn", title: "A real catastrophe: the 10x slip", text: "Dropping a zero is the classic failure: 5 billion divided by 100,000 is 50,000, not 500,000. After each division, do a reverse check by multiplying back. Interviewers watch for candidates who catch their own slips; it is a positive signal." }
      ]
    }
  ],
  takeaways: [
    "Estimation finds the order of magnitude, which selects the architecture; it is not about precision. End every estimate with 'so that means...'.",
    "Memorise: 86,400 seconds per day (use 100,000 for speed); 1M per day is about 12 per second, 100M per day about 1,200 per second, 1B per day about 12,000 per second.",
    "Treat 2^10 as 1,000 for mental math (KB, MB, GB, TB, PB each 1,000x the last) and remember bits versus bytes (a factor of 8).",
    "Five recipes cover nearly everything: QPS (avg and peak), storage (items x bytes x retention x replication), bandwidth (QPS x bytes x 8), servers (peak / per-server / utilisation), and cache size (hot set x item size).",
    "Estimate reads and writes separately and apply a stated peak factor (2x to 3x for steady consumer apps, more for spiky events).",
    "Different problems have different dominant numbers: photos (bytes and CDN), chat (connection count), video (egress). Find the dominant one and design around it.",
    "Sensitivity matters more than precision: find the assumption that would change the design if it were 10x off and confirm it.",
    "Guard against bits/bytes, dropped zeros, forgotten replication and peaks, cache-the-world sizing, and averages that hide heavy tails."
  ],
  interviewQuestions: [
    {
      q: "Estimate the storage needed for a Twitter-like service over five years. State your assumptions.",
      level: "SDE-2",
      hint: "Separate text from media and use a clear per-item size.",
      answer: [
        "Assumptions: 300M daily users, 10 percent post per day averaging 1 post each, so 30M posts a day; 300 bytes per post including metadata; 10 percent of posts carry a 1 MB image (ballpark).",
        "Text storage: 30M x 300 B = 9 GB/day, about 3.3 TB/year, about 16 TB over five years; times 3 replication is about 50 TB. Small; a sharded database handles it.",
        "Media storage: 3M images/day x 1 MB = 3 TB/day, about 1.1 PB per year, about 5.5 PB over five years, before replication or erasure coding. This is object storage territory.",
        "Conclusion: media dominates storage by two orders of magnitude, so media goes to object storage plus CDN and the DB handles only text and metadata. Mention [[object-storage]] and [[cs-twitter]]."
      ]
    },
    {
      q: "A service has 10 million DAU, each making 20 API calls per day. Roughly how many servers do you need if one server handles 1,000 requests per second?",
      level: "SDE-2",
      hint: "Average, peak, utilisation, redundancy.",
      answer: [
        "Calls per day: 10M x 20 = 200M. Average QPS: 200M / 86,400 is about 2,300 per second.",
        "Peak at 3x: about 7,000 per second.",
        "At 1,000 req/s per server and a 60 percent target utilisation, one server gives 600 req/s effective, so 7,000 / 600 is about 12 servers; add redundancy across zones, say 15.",
        "Caveat: the 1,000 req/s per server figure is an assumption that depends on the workload (CPU-bound, I/O-bound or cache-served); validate by load test. Also check the database and downstream dependencies, which usually become the bottleneck before the stateless tier ([[stateless-vs-stateful]], [[capacity-planning]])."
      ]
    },
    {
      q: "Your estimate says 120,000 reads per second hit a database that can serve 10,000. What are your options and how do you size them?",
      level: "SDE-2",
      hint: "Cache first, then replicas, then sharding.",
      answer: [
        "Cache: with a 90 percent hit rate, the database sees 12,000 reads/s; with 95 percent, 6,000. Cache sizing needs the hot set, for example top 20 percent of items.",
        "Read replicas: five replicas at 10,000 each can carry 50,000 reads, so replicas alone are insufficient at 120,000 and introduce replication lag ([[replication]]).",
        "Combination: cache at 95 percent plus two or three replicas gives headroom for 6,000/s and failures.",
        "Sharding is warranted if the dataset or write rate exceeds one primary, not for read volume alone ([[sharding-partitioning]]). State what you would monitor to verify (hit rate, replica lag, p99)."
      ]
    },
    {
      q: "How would you estimate the egress bandwidth for a video platform, and why does it matter more than storage?",
      level: "SDE-2",
      hint: "Views x bytes per view; compare with storage growth.",
      answer: [
        "Views per day x average bitrate x watch time gives bytes per day; divide by 86,400 for a rate, multiply by 8 for bits, apply a peak factor.",
        "Example: 250M views x 94 MB is about 23 PB per day, about 2 Tbps average, versus storage growth of tens of TB per day.",
        "The ratio (about 1,000:1 in that example) shows delivery, not storage, dominates cost and architecture, so the CDN, edge cache hit rate and peering strategy are the design.",
        "Cross-reference [[cdn]] and [[cs-youtube-netflix]]."
      ]
    }
  ],
  quiz: [
    {
      q: "A service receives 300 million requests per day. Which is the best quick estimate of average QPS, and what is a sensible peak assumption?",
      options: [
        "About 3,500 QPS average; peak around 10,000 to 17,500 depending on the traffic shape.",
        "About 35,000 QPS average; peak around 100,000.",
        "About 350 QPS average; peak around 1,000.",
        "About 3.5 million QPS average because 300 million is the daily total."
      ],
      answer: 0,
      explain: "300M / 86,400 is about 3,470, so roughly 3,500 per second; with a 3x to 5x peak factor you get about 10,000 to 17,500. The other options are off by 10x or by the unit (daily total is not a rate). A quick check is the ladder: 100M per day is about 1,200 per second, so 300M is about 3,600."
    },
    {
      q: "You estimate a service needs 800 MB/s of egress and each server has a 10 Gbps NIC that you plan to run at 50 percent utilisation. How many servers does bandwidth alone require?",
      options: [
        "About 1 server, because 800 is far smaller than 10,000.",
        "About 2 servers: 800 MB/s is 6.4 Gbps, each server gives 5 Gbps effective, so 1.28 rounds up to 2 (3 with a spare).",
        "About 11 servers: 800 MB/s is 6.4 Gbps, times 8 again gives 51 Gbps, divided by 5.",
        "About 1 server, because 10 Gbps equals 10 GB/s."
      ],
      answer: 1,
      explain: "Convert bytes to bits exactly once: 800 MB/s x 8 = 6,400 Mbps = 6.4 Gbps. At 50 percent utilisation each 10 Gbps link gives 5 Gbps, so 6.4 / 5 = 1.28, rounded up to 2 (and 3 with N+1 redundancy). Comparing 800 with 10,000 mixes bytes and bits, 10 Gbps is only 1.25 GB/s, and converting twice inflates the answer by 8x."
    },
    {
      q: "A team sizes a cache for a product catalogue with 5 TB of items, of which roughly 2 percent receive most traffic. They provision 5 TB of cache. What is the flaw?",
      options: [
        "The cache is too small; caches should be 2x the dataset.",
        "No flaw: caching the entire dataset guarantees a 100 percent hit rate.",
        "They cached the world; the hot set is about 2 percent, or roughly 100 GB, which already captures most reads and fits in one or a few nodes.",
        "They should have used a CDN instead of any cache."
      ],
      answer: 2,
      explain: "Cache sizing is about the hot set. 2 percent of 5 TB is 100 GB, which is cheap and gives a high hit rate. Caching everything wastes memory, increases cost and complicates invalidation. A CDN may complement but does not replace an application cache for dynamic data."
    },
    {
      q: "Your chat estimate shows 28,000 messages per second at peak, which one database cluster can handle, but 5 million concurrent connections. Which conclusion best reflects the numbers?",
      options: [
        "The design is driven by message throughput; shard the database first.",
        "The design is driven by connection count; you need a fleet of stateful gateway servers and a routing layer to find which server holds a user's connection.",
        "Bandwidth is the limiting factor; add more network capacity.",
        "No special design is required; a standard stateless web tier suffices."
      ],
      answer: 1,
      explain: "At 28k messages/s the data path is moderate, but 5M open sockets cannot be held by a handful of machines and are inherently stateful, forcing a gateway tier with presence and routing. Bandwidth is only about 11 MB/s here, and a stateless web tier would not hold persistent connections effectively."
    },
    {
      q: "Which is the most dangerous mistake when computing storage for a replicated database?",
      options: [
        "Rounding 86,400 to 100,000.",
        "Using 1,000 instead of 1,024 for kilobytes.",
        "Multiplying payload size by item count and ignoring replication factor, indexes, metadata and free-space headroom.",
        "Expressing the result in terabytes rather than gigabytes."
      ],
      answer: 2,
      explain: "Ignoring replication (often 3x), indexes and headroom commonly understates real storage by several times. The rounding differences are a few percent, far smaller than assumption error, and units of expression do not matter if consistent."
    },
    {
      q: "At 1 billion requests per day, which is the closest average QPS without a calculator?",
      options: [
        "About 1,200",
        "About 120,000",
        "About 1,200,000",
        "About 12,000"
      ],
      answer: 3,
      explain: "1 billion divided by 86,400 is about 11,600, so use the ladder: 1M per day is about 12 per second, so 1B per day is about 12,000. Options differ by factors of 10 and are the typical results of dropping or adding a zero."
    }
  ],
  flashcards: [
    { front: "How many seconds in a day, and what rounding do you use?", back: "86,400. Round to about 100,000 for quick math (a 14 percent error); use 86,400 when precision matters." },
    { front: "Quick ladder from daily volume to per-second rate.", back: "1M per day is about 12/s, 100M per day about 1,200/s, 1B per day about 12,000/s." },
    { front: "KB, MB, GB, TB, PB in mental math.", back: "Each is about 1,000x the previous (2^10 is about 10^3). Ignore the 2.4 percent per step difference." },
    { front: "Convert 1 Gbps to bytes per second.", back: "1 Gbps = 1 billion bits per second = 125 MB/s (divide by 8)." },
    { front: "Storage recipe.", back: "Items per day x bytes per item (with metadata and index overhead) x days retained x replication factor, plus 30 to 50 percent headroom." },
    { front: "Server count recipe.", back: "Peak QPS / per-server QPS / target utilisation (0.5 to 0.7), plus redundancy (N+1 across zones)." },
    { front: "Cache sizing recipe.", back: "Size the hot set (for example the top 20 percent of items, or the last day's content) times item size. Shard if it exceeds one node's memory or throughput." },
    { front: "Why apply a peak factor?", back: "Systems fail at peak, not average. Use 2x to 3x for steady consumer traffic, 5x to 10x or more for event-driven spikes." },
    { front: "A database hit rate of 95 percent from a cache reduces DB reads by how much?", back: "By 20x: the database sees only the 5 percent misses." },
    { front: "Three classic estimation traps.", back: "Bits versus bytes, forgetting peak and replication, and sizing a cache for all data instead of the hot set." },
    { front: "What should every estimate end with?", back: "A 'so that means...' sentence that ties the number to a design decision (CDN, sharding, cache, one database is enough)." }
  ],
  resources: [
    { title: "Latency numbers every programmer should know", url: "https://gist.github.com/jboner/2841832", type: "article", author: "Jeff Dean (compiled by Jonas Boner)", why: "The classic reference table used as input to most estimates; see the companion topic for how to use it.", free: true },
    { title: "Interactive latency numbers (by year)", url: "https://colin-scott.github.io/personal_website/research/interactive_latency.html", type: "tool", author: "Colin Scott", why: "Slide through years to see how latency numbers evolve; reminds you these are ballparks that change.", free: true },
    { title: "Hello Interview: key technologies", url: "https://www.hellointerview.com/learn/system-design/in-a-hurry/key-technologies", type: "article", author: "Hello Interview", why: "Practical guidance and reference figures on the technologies you size in an interview.", free: true },
    { title: "System Design Primer: back-of-the-envelope", url: "https://github.com/donnemartin/system-design-primer", type: "repo", author: "Donne Martin", why: "Includes a powers-of-two table, latency numbers and worked estimation for a few systems.", free: true },
    { title: "ByteByteGo", url: "https://bytebytego.com/", type: "course", author: "Alex Xu", why: "Worked estimation sections at the start of most case studies; useful for seeing varied assumptions.", free: false }
  ]
});
