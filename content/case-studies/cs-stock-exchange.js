SDH.addTopic({
  id: "cs-stock-exchange",
  track: "case-studies",
  kind: "case-study",
  title: "Design a Stock Exchange / Order Book",
  subtitle: "Match buy and sell orders in strict price-time priority, in microseconds, deterministically, so that a crashed engine can be rebuilt to the exact same state by replaying its input.",
  level: 3,
  minutes: 55,
  importance: 1,
  tags: ["order-book", "matching-engine", "low-latency", "event-sourcing", "sequencer", "determinism", "market-data", "sharding"],
  prereqs: ["event-sourcing", "replication", "message-queues", "concurrency-basics"],
  related: ["cs-payment-system", "cs-digital-wallet", "cs-message-queue", "time-and-clocks", "consensus-raft-paxos", "idempotency-exactly-once", "sharding-partitioning", "tcp-udp", "failure-detection", "leader-election", "disaster-recovery", "cs-ticket-booking", "security-fundamentals"],
  summary: "A stock exchange accepts orders, checks risk, orders them into one sequence per shard, matches them against an in-memory order book by price then arrival time, and publishes trades and market data. The design is defined by determinism and latency: a single-threaded matching engine per symbol, a sequencer and append-only journal that make the engine a replayable state machine, hot standbys, and sharding by symbol.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "Traders want to buy and sell shares. One says 'buy 100 ACME at up to 50.10', another says 'sell 100 ACME at 50.05 or better'. The exchange must decide, fairly and instantly, who trades with whom and at what price, tell both sides, tell the whole market that the price moved, and never, ever disagree with itself about what happened. We are designing the core of an equities exchange: order entry, the **order book**, the **matching engine**, market data and the recovery story around them." },
        { t: "p", text: "This problem inverts the usual web-scale instincts. Throughput per symbol is modest by internet standards, but **latency must be microseconds, ordering must be total and deterministic, and state cannot be eventually consistent**. There is no 'just add a cache' or 'spread it over many replicas'. The winning design is a single-threaded state machine fed by an ordered log, which is [[event-sourcing]] in its purest form." },
        { t: "callout", kind: "analogy", title: "The auctioneer with a notebook", text: "Picture one auctioneer who processes bids one at a time, writes each into a numbered notebook before acting on it, and keeps two sorted lists on the wall. If the auctioneer faints, a second one reads the notebook from page one and arrives at exactly the same lists. One person, one order of events, a written log. That is the whole architecture." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Why it matters"], rows: [
          ["Functional", "Accept **limit** orders (price and quantity), **market** orders (quantity only) and **cancel** requests; replace/modify as cancel plus new", "The core vocabulary"],
          ["Functional", "Match by **price-time priority**: best price first, then earliest arrival", "The fairness rule of most lit equity markets"],
          ["Functional", "Partial fills, and execution reports to both sides for every state change", "A 1,000-share order may fill in ten pieces"],
          ["Functional", "Pre-trade risk checks: sufficient funds or holdings, position and order size limits, price collars", "A single bad order can move the market"],
          ["Functional", "Publish market data: trades, top of book and depth, with sequence numbers", "Every participant needs the same view"],
          ["Functional", "Recover without losing or altering any acknowledged order or trade (after any single machine failure in the primary site)", "Regulatory and financial integrity"],
          ["Non-functional", "Median order-to-ack latency in the tens of microseconds inside the exchange, p99 under 1 ms", "The product competes on latency"],
          ["Non-functional", "Throughput: 500k inbound messages/s at peak across all symbols", "Sizing"],
          ["Non-functional", "Determinism: same input sequence produces identical output", "Replay, audit, hot standby"],
          ["Non-functional", "High availability during trading hours, failover in under a second or a few seconds, strict consistency (no split brain)", "An exchange halt is headline news"],
          ["Non-functional", "Fairness: equal treatment of participants, first come first served at the sequencer", "Trust and regulation"]
        ], caption: "Requirements for a single-venue matching platform." },
        { t: "h", text: "Out of scope" },
        { t: "list", ordered: false, items: [
          "Stop, iceberg, pegged and other exotic order types (mention IOC and FOK as easy variants).",
          "Opening and closing auctions (mentioned in follow-ups).",
          "Clearing and settlement mechanics beyond handing trades to a clearing house.",
          "Broker-side portfolio, margin lending and the consumer trading app.",
          "Multi-venue smart order routing and regulation-specific reporting."
        ] },
        { t: "h", text: "Clarifying questions to ask" },
        { t: "list", ordered: false, items: [
          "Is this a lit exchange with a central limit order book, or a broker app that forwards orders to one? (Very different system.)",
          "How many symbols, and is traffic skewed toward a few? (Shards and hot symbols.)",
          "What latency class: consumer brokerage (milliseconds) or institutional HFT (microseconds)? (Decides hardware effort.)",
          "Do we do pre-trade risk in the exchange, or trust brokers? (Where the balance state lives.)",
          "What happens on a market-wide or symbol halt?"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **5,000 symbols**; **1 billion inbound order messages per day** (new, cancel, modify), in a **6.5 hour** session; peak is **10x average**; the busiest symbol takes **10%** of peak; an inbound message is about **100 bytes**; each inbound message produces about **3 output events** (ack, fills, book updates) of similar size; **10 million** resting orders at peak; each resting order costs about **150 bytes** in memory; a market data update is about **50 bytes**." },
        { t: "calc", title: "Exchange: rates, journal, memory, latency budget", lines: [
          { label: "Session length", expr: "6.5 h x 3,600 s", result: "23,400 s" },
          { label: "Average inbound rate", expr: "1e9 / 23,400", result: "~42,700 msg/s" },
          { label: "Peak inbound rate (10x)", expr: "42.7k x 10", result: "~427,000 msg/s (design for 500k)" },
          { label: "Time budget per message if one thread did everything", expr: "1 s / 500,000", result: "2 microseconds" },
          { label: "Hottest symbol at peak (10%)", expr: "500k x 10%", result: "50,000 msg/s on one book" },
          { label: "Utilisation of a single-threaded engine on that symbol", expr: "50,000 msg/s x 2 us", result: "0.1 = 10% of one core" },
          { label: "Matching shards (symbols grouped)", expr: "500k / ~50k msg/s target per shard", result: "~10 shards" },
          { label: "Inbound journal per day", expr: "1e9 x 100 B", result: "100 GB/day" },
          { label: "Inbound plus outputs per day", expr: "1e9 x 4 x 100 B", result: "400 GB/day" },
          { label: "Journal per year (252 trading days)", expr: "400 GB x 252", result: "~100 TB/year (before compression)" },
          { label: "Resting orders in memory", expr: "1e7 x 150 B", result: "1.5 GB total across shards" },
          { label: "Market data at peak (one update per inbound)", expr: "500k x 50 B", result: "25 MB/s = 200 Mbps per multicast stream" },
          { label: "Internal latency budget (median)", expr: "gateway 5 + risk 3 + sequence+replicate 15 + match 2 + report 5", result: "~30 us inside the exchange" }
        ], note: "Throughput is small compared with a web service: even the hottest symbol needs about 10% of one core. The problem is latency and determinism, not horizontal scale. All state for a shard (about 150 MB of resting orders) fits comfortably in RAM, so no database sits on the trading path." },
        { t: "viz", id: "estimation-calculator", caption: "Play with peak factor and hot-symbol share to see how much headroom a single thread has." },
        { t: "h", text: "Design consequences" },
        { t: "list", ordered: false, items: [
          "**Do not parallelise within a symbol.** A single thread handles a symbol with room to spare, and serial processing is what makes price-time priority and determinism trivial. Scale by partitioning symbols across shards.",
          "**Keep the book in memory.** 1.5 GB of state is tiny; disk writes on the critical path would dwarf the 30 microsecond budget.",
          "**Durability comes from replication, not from a database.** The sequencer must get each message into a journal that survives a machine loss, without a disk fsync round trip per message.",
          "**The network is the latency budget.** Kernel bypass, short cable runs, binary protocols and no garbage-collection pauses matter more than clever algorithms.",
          "**The journal is the audit trail**: about 100 TB a year, cheap, and kept for years for regulators."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "Institutional clients connect with persistent sessions and binary or FIX protocols; retail apps talk to their broker, which talks to us. HTTP/JSON would be too slow and too chatty for order entry, so treat the JSON below as a logical description, not the wire format." },
        { t: "h", text: "Order entry (session-based, sequenced)" },
        { t: "code", lang: "json", code: `// New order
{ "msg": "NewOrder", "session_seq": 40122, "client_order_id": "BRK7-000391",
  "account": "A19", "symbol": "ACME", "side": "BUY", "type": "LIMIT",
  "qty": 1000, "price": 50.10, "tif": "DAY" }          // tif: DAY | IOC | FOK

// Cancel
{ "msg": "Cancel", "session_seq": 40123, "client_order_id": "BRK7-000392",
  "orig_client_order_id": "BRK7-000391", "symbol": "ACME" }

// Execution reports (server to client, sent for every state change)
{ "msg": "ExecReport", "order_id": 8812231, "client_order_id": "BRK7-000391",
  "exec_type": "NEW", "leaves_qty": 1000, "cum_qty": 0, "exch_seq": 991100231 }
{ "msg": "ExecReport", "exec_type": "FILL", "last_qty": 300, "last_px": 50.05,
  "leaves_qty": 700, "cum_qty": 300, "trade_id": 5512, "exch_seq": 991100232 }
{ "msg": "Reject", "client_order_id": "BRK7-000393", "reason": "PRICE_COLLAR" }` },
        { t: "list", ordered: false, items: [
          "**Idempotency**: `(session, client_order_id)` is unique for the day. A client that reconnects after a timeout resends the same id; the gateway or engine recognises it and returns the original outcome instead of creating a second order ([[idempotency-exactly-once]]). Check for the duplicate before risk reserves anything; the engine's own record, rebuilt by replay, has the final say, and a rejected duplicate releases any reservation. Prices are integers in ticks internally, never floating point.",
          "**Sequence numbers both ways**: each session numbers its messages; after a reconnect, the client asks for a resend from the last number it saw. This is how FIX sessions recover.",
          "**Acks mean sequenced and durable**, not merely received: the ack is sent only after the order is in the replicated journal."
        ] },
        { t: "h", text: "Market data" },
        { t: "code", lang: "text", code: `Incremental feed (UDP multicast, every message numbered):
  seq=991100231  ADD     ACME bid 50.00 x 200  (order 8812230)
  seq=991100232  TRADE   ACME 300 @ 50.05
  seq=991100233  REDUCE  ACME ask 50.05 order 8812100 -300
Snapshot service (request/response):   GET snapshot(symbol) -> book as of seq N
Recovery:  client buffers increments, requests snapshot, discards increments with seq <= N, applies the rest.` , caption: "Multicast reaches all subscribers with one send and at the same moment (a fairness property). Gaps are detected by sequence number and repaired by retransmission or snapshot." },
        { t: "h", text: "Admin" },
        { t: "p", text: "Halt or resume a symbol, set price collars and limits, load reference data (symbols, tick sizes, lot sizes) before the open, and query account risk state. These are low-rate, strongly authenticated, and pass through the **same sequencer** as orders, so a halt takes effect at a defined position in the order stream and replays identically." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage",
      blocks: [
        { t: "p", text: "State splits into three categories with different homes: the **hot book** (in the engine's memory), the **journal** (append-only, the source of truth) and **reference and account data** (a relational database, updated outside the hot path)." },
        { t: "h", text: "The order book structure" },
        { t: "p", text: "A book has two sides. Bids are ordered highest price first, asks lowest first. At each **price level**, orders wait in a FIFO queue. We need four operations fast: add an order, cancel by id, match against the best price, and read the best bid and ask." },
        { t: "compare", title: "How to keep price levels sorted", items: [
          { name: "Balanced tree or skip list keyed by price (TreeMap)", pros: ["Works for any price range and sparse books", "Best price is the first key; insert is O(log L) in the number of levels"], cons: ["Pointer chasing and memory allocation hurt cache locality and latency", "Java TreeMap allocates nodes: GC pressure"], useWhen: "Simple, general; a fine interview answer for moderate latency." },
          { name: "Array indexed by price in ticks", pros: ["O(1) access to any level; contiguous memory, cache friendly", "No allocation per level"], cons: ["Needs a bounded price range (price collars give one); wastes space for wide, sparse books", "Finding the next best level after the best empties requires a scan (cheap in practice; a bitmap helps)"], useWhen: "Low latency venues with tick-bounded prices. Our choice." },
          { name: "Heap (priority queue) of orders", pros: ["Easy to get the best order"], cons: ["Cancel by id is O(n) or needs lazy deletion that bloats", "No efficient depth view per price"], useWhen: "Avoid. It is the common beginner answer." }
        ] },
        { t: "p", text: "Inside a level, use an **intrusive doubly linked list** of order objects (FIFO: append at tail, match from head), and keep a hash map `order_id -> order node` so **cancel is O(1)**: look up, unlink, adjust the level total. In US equity markets far more displayed orders are cancelled than executed, so cancel performance matters as much as matching." },
        { t: "code", lang: "java", code: `final class Order {
    long id; long account; int qtyLeft; int priceTicks; boolean buy;
    Order prev, next;              // position inside its price level (FIFO)
    PriceLevel level;
}

final class PriceLevel {
    final int priceTicks;
    long totalQty;
    Order head, tail;

    void append(Order o) {         // O(1): newest goes to the back of the queue
        o.level = this; o.prev = tail; o.next = null;
        if (tail != null) tail.next = o; else head = o;
        tail = o; totalQty += o.qtyLeft;
    }
    void unlink(Order o) {         // O(1): used by cancel and full fill
        if (o.prev != null) o.prev.next = o.next; else head = o.next;
        if (o.next != null) o.next.prev = o.prev; else tail = o.prev;
        totalQty -= o.qtyLeft;
    }
}`, caption: "Core book data structures. Production engines pre-allocate and pool these objects to avoid garbage collection." },
        { t: "h", text: "The journal" },
        { t: "p", text: "An append-only sequence of records per shard: `(exch_seq, receive_timestamp, message)`. It contains every input the engine consumed, including admin commands and timer events. It is written to local memory-mapped files and replicated to at least one other machine before the engine acts (see deep dive 2). Outputs (trades, reports) are derivable from inputs, but we persist them too for fast audit and downstream consumers. Think of it as a Kafka-like log specialised for microseconds ([[cs-message-queue]])." },
        { t: "h", text: "Reference, account and trade data" },
        { t: "table", head: ["Data", "Store", "Notes"], rows: [
          ["Symbols, tick size, lot size, trading calendar", "Relational DB; loaded into memory at start of day", "Changes are sequenced events during the day"],
          ["Accounts, balances, positions (persisted)", "Relational DB with transactions", "Source of truth after the day; the risk engine keeps an in-memory copy during trading"],
          ["Trades", "Journal, then streamed to a relational/warehouse store for reporting and clearing", "Immutable; corrections are new entries"],
          ["Snapshots of book and risk state", "Object storage, periodically", "Bounds replay time on restart"]
        ] },
        { t: "p", text: "**Sharding key is the symbol.** A symbol's whole book and its matching run on one shard, so no cross-shard transaction is needed to match. Symbol to shard is a small static table, reconfigured only between sessions ([[sharding-partitioning]]). The awkward case is risk: an account trades symbols on several shards, handled in deep dive 3." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "steps", title: "Evolving the design", items: [
          { title: "Version 0: web service and database", text: "An API receives orders, locks rows in an orders table, matches with SQL. Latency is milliseconds per order, lock contention serialises hot symbols unpredictably, and ordering is whatever the database decides." },
          { title: "Version 1: in-memory matching engine", text: "One process holds the book in memory and processes one order at a time. Fast and simple, but a crash loses everything and there is no record of what was done." },
          { title: "Version 2: journal and sequencer", text: "A sequencer assigns every incoming message a number and writes it to a journal before the engine sees it. Now a crash is recoverable by replaying, and ordering is explicit." },
          { title: "Version 3: hot standby", text: "A second engine consumes the same journal in real time and holds the same state. Failover is a switch, not a rebuild." },
          { title: "Version 4: gateways and risk around the edges", text: "Gateways handle sessions, parsing and validation; a risk component rejects orders that exceed limits before they enter the sequence; a market data publisher and trade capture consume the engine's output." },
          { title: "Version 5: shards", text: "Partition symbols across several sequencer and engine pairs." }
        ] },
        { t: "diagram", dir: "LR", caption: "One shard of the exchange. The sequencer and journal define the order of events; everything downstream is a pure function of that order.", nodes: [
          { id: "c", label: "Brokers / traders", kind: "client" },
          { id: "gw", label: "Order gateways", kind: "gateway", sub: "sessions, parse, auth" },
          { id: "rk", label: "Pre-trade risk", kind: "service", sub: "in-memory limits" },
          { id: "sq", label: "Sequencer", kind: "service", sub: "seq numbers, journal" },
          { id: "jr", label: "Replicated journal", kind: "stream", sub: "append-only" },
          { id: "me", label: "Matching engine", kind: "worker", sub: "single thread per shard" },
          { id: "st", label: "Hot standby engine", kind: "worker", sub: "replays journal" },
          { id: "md", label: "Market data publisher", kind: "service", sub: "UDP multicast + snapshots" },
          { id: "tc", label: "Trade capture", kind: "db", sub: "reporting, audit" },
          { id: "cl", label: "Clearing house", kind: "external", sub: "post-trade, T+1" }
        ], edges: [
          { from: "c", to: "gw", label: "orders (TCP)" },
          { from: "gw", to: "rk", label: "check" },
          { from: "rk", to: "sq", label: "accepted" },
          { from: "sq", to: "jr", label: "append + replicate" },
          { from: "sq", to: "me", label: "sequenced events" },
          { from: "jr", to: "st", label: "same events", dashed: true },
          { from: "me", to: "gw", label: "exec reports" },
          { from: "me", to: "md", label: "book changes" },
          { from: "me", to: "tc", label: "trades" },
          { from: "me", to: "rk", label: "fills update limits", dashed: true },
          { from: "tc", to: "cl", label: "submit trades", dashed: true }
        ] },
        { t: "h", text: "Core flow 1: a limit order that partly crosses the book" },
        { t: "sequence", caption: "Order, sequence, match, report. Market data and clearing happen after the ack path.", actors: [{ id: "c", label: "Client" }, { id: "g", label: "Gateway" }, { id: "r", label: "Risk" }, { id: "s", label: "Sequencer" }, { id: "m", label: "Engine" }, { id: "d", label: "Market data" }], steps: [
          { from: "c", to: "g", text: "NewOrder BUY 1000 ACME @ 50.10" },
          { from: "g", to: "r", text: "Validate format, session, tick size; check buying power and price collar", note: "Reserve 1000 x 50.10 = 50,100 from buying power" },
          { from: "r", to: "s", text: "Accepted" },
          { from: "s", to: "s", text: "Assign exch_seq, append to journal, wait for replica ack", note: "This is the point of no return: the order now exists" },
          { from: "s", to: "m", text: "Deliver event in sequence order" },
          { from: "m", to: "m", text: "Best ask 300 @ 50.05 crosses (50.05 <= 50.10): trade 300 at 50.05, leaves 700", note: "Fills at the resting order's price" },
          { from: "m", to: "g", text: "ExecReport FILL 300 @ 50.05 to both parties", dashed: true },
          { from: "m", to: "m", text: "No more asks at or below 50.10: rest 700 on the bid side at 50.10" },
          { from: "g", to: "c", text: "ExecReport NEW and PARTIAL_FILL", dashed: true },
          { from: "m", to: "d", text: "TRADE 300 @ 50.05; book delta: ask 50.05 reduced, bid 50.10 added" }
        ] },
        { t: "h", text: "Core flow 2: failover to the standby" },
        { t: "sequence", caption: "Because the engine is deterministic, the standby already has the same state.", actors: [{ id: "s", label: "Sequencer" }, { id: "p", label: "Primary engine" }, { id: "b", label: "Standby engine" }, { id: "f", label: "Failover controller" }, { id: "g", label: "Gateways" }], steps: [
          { from: "s", to: "p", text: "Events up to seq 991,100,500" },
          { from: "s", to: "b", text: "Same events, in the same order", note: "Standby computes outputs but suppresses them" },
          { from: "f", to: "p", text: "Heartbeat missed for N ms" },
          { from: "f", to: "p", text: "Fence: revoke epoch 7 so the old primary cannot emit", note: "Without fencing, a paused primary could resume and publish conflicting outputs" },
          { from: "f", to: "b", text: "Promote with epoch 8, resume from last published output seq" },
          { from: "b", to: "g", text: "Emit execution reports and market data for events after last confirmed output", dashed: true, note: "Consumers dedupe by (input exch_seq, output index)" }
        ] },
        { t: "p", text: "**Narrative.** The gateway does everything that can run in parallel and stateless per session: framing, authentication, syntax and static checks. Risk rejects orders that must not enter the market. The sequencer is the single point where 'what happened first' is decided, and it is deliberately tiny. The engine is a pure function `(state, event) -> (state, outputs)`; because it never reads a clock or random number or external database, any copy that sees the same events produces the same results." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: the matching engine and price-time priority",
      blocks: [
        { t: "h", text: "The matching rules" },
        { t: "list", ordered: true, items: [
          "An incoming **buy** matches the lowest-priced ask if the ask price is at or below the buy limit; a **sell** matches the highest bid at or above its limit.",
          "Among orders at one price, the **oldest trades first** (FIFO).",
          "The trade happens at the **resting order's price** (the price the passive side asked for). The aggressor gets price improvement if it was willing to pay more.",
          "Continue until the incoming order is filled, or no more prices cross. A leftover **limit** order rests; a leftover **market** or IOC order is cancelled. **FOK** (fill or kill) first checks that the full quantity is available and does nothing if not."
        ] },
        { t: "code", lang: "text", code: `Book before:   ASKS  50.20 x 500
                     50.05 x 300 (order A), 50.05 x 200 (order B)
               BIDS  49.95 x 400

Incoming: BUY 600 @ 50.10
  match A: 300 @ 50.05   (A fully filled)
  match B: 200 @ 50.05   (B fully filled)
  next ask is 50.20 > 50.10: stop
  rest 100 @ 50.10 on the bid side

Book after:    ASKS  50.20 x 500
               BIDS  50.10 x 100 , 49.95 x 400     best bid/ask = 50.10 / 50.20`, caption: "Worked example. A is ahead of B because it arrived first at the same price." },
        { t: "code", lang: "java", code: `// Asks indexed by tick; bestAsk is the lowest non-empty level.
void onBuy(Order in, Book book, Out out) {
    while (in.qtyLeft > 0 && book.bestAsk != null && book.bestAsk.priceTicks <= in.priceTicks) {
        Order rest = book.bestAsk.head;                       // oldest at best price
        int qty = Math.min(in.qtyLeft, rest.qtyLeft);
        out.trade(in.id, rest.id, book.bestAsk.priceTicks, qty);
        in.qtyLeft -= qty;
        rest.qtyLeft -= qty;
        book.bestAsk.totalQty -= qty;
        if (rest.qtyLeft == 0) {
            book.bestAsk.unlink(rest);
            book.byId.remove(rest.id);
            if (book.bestAsk.head == null) book.advanceBestAsk(); // next non-empty level
        }
    }
    if (in.qtyLeft > 0 && in.isLimit() && !in.isIoc()) {
        book.addBid(in);                                      // append to its level, index by id
    }
}`, caption: "The matching loop. A market buy is the same loop with priceTicks set to the collar limit, never infinity." },
        { t: "p", text: "**Complexity.** Cancel O(1); add O(1) with the tick array; each fill O(1); advancing the best price is a short scan or a bitmap find-first-set. A worst-case sweep across many levels is bounded by the number of fills, which price collars and size limits keep small." },
        { t: "h", text: "Why single-threaded" },
        { t: "compare", title: "Concurrency strategy for one symbol", items: [
          { name: "Single thread per shard (chosen)", pros: ["No locks, no contention, no memory barriers on the hot path: predictable latency", "Price-time priority is simply the processing order", "Deterministic: replay gives identical results", "Cache friendly: one core owns the data"], cons: ["One symbol cannot exceed one core (50k msg/s hot symbol uses about 10%)", "A slow operation stalls everyone on that shard"], useWhen: "Matching engines. It is the industry norm." },
          { name: "Multithreaded with per-level locks", pros: ["Theoretical parallelism across price levels"], cons: ["Matching spans levels and the best price, so locks collide exactly where the action is", "Non-deterministic interleaving: replay can give different fills, breaking recovery and audit", "Latency tail from contention"], useWhen: "Essentially never for matching." },
          { name: "Database transactions", pros: ["Easy correctness"], cons: ["Millisecond latency, contention on the hot rows, ordering defined by the lock manager"], useWhen: "A low-volume marketplace, not an exchange." }
        ] },
        { t: "h", text: "Order types and self-trade prevention" },
        { t: "list", ordered: false, items: [
          "**Market orders** are dangerous in a thin book, so convert them into limit orders at a protective collar (for example a few percent from the last trade).",
          "**Modify**: increasing quantity or changing price loses time priority (cancel plus new); decreasing quantity usually keeps it. State the rule; it affects fairness.",
          "**Self-trade prevention**: if the incoming order would match the same account or firm, cancel one side. Trading with yourself can be an unlawful wash sale (US commodity law, for example, bans wash sales).",
          "**Halts and collars** are sequenced events: in our design, once halted, new orders are rejected and cancels are still allowed."
        ] },
        { t: "callout", kind: "warn", title: "Determinism killers", text: "Reading the system clock, iterating an unordered hash map to decide priority, using floating point prices, or calling an external service from inside the engine all make replay diverge. Timestamps come from the sequencer in the event; prices are integer ticks; any iteration that affects output uses ordered structures." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: sequencing, journaling and recovery",
      blocks: [
        { t: "p", text: "The exchange must answer two questions after any failure: **which orders were accepted**, and **what trades did they produce**. Both follow from one idea: a single ordered, durable list of inputs, and a deterministic engine." },
        { t: "h", text: "The sequencer" },
        { t: "p", text: "The sequencer is a process per shard that receives accepted messages from gateways, stamps each with a monotonically increasing `exch_seq` and a timestamp, appends it to the journal and forwards it. It is a serialisation point by design: **the order it chooses is the order of the market**. Keep it minimal so it is fast and hard to break, and ensure only one is active per shard with an epoch number for fencing ([[distributed-locks]], [[leader-election]])." },
        { t: "h", text: "Making the journal durable fast" },
        { t: "compare", title: "When is an order safe to act on?", items: [
          { name: "fsync to local disk before processing", pros: ["Survives a process or power failure on that box"], cons: ["Adds a disk flush to every message unless writes are grouped; we plan on tens of microseconds on a fast NVMe drive and milliseconds on a slow disk (measure your own hardware)", "Still lost if the machine is destroyed"], useWhen: "Low-volume systems with group commit." },
          { name: "Replicate to another machine's memory, then act (chosen)", pros: ["We budget about 5-20 microseconds for the round trip on a local network with kernel bypass (a planning assumption)", "Survives single machine failure", "Disk persistence happens asynchronously"], cons: ["A simultaneous loss of both machines' power can lose the unflushed tail; use separate power and racks", "Needs a protocol for which replica is authoritative on failover", "If the replica is unreachable, stop accepting orders or bring in another replica; never acknowledge with a single copy"], useWhen: "Low-latency venues." },
          { name: "Consensus (Raft) across three nodes", pros: ["Well-defined leader election and no split brain; tolerates one failure"], cons: ["Each commit waits for a majority round trip; we would expect tens of microseconds or more", "Implementation complexity on the hot path"], useWhen: "A strong choice when you can afford the extra microseconds; see [[consensus-raft-paxos]]." }
        ] },
        { t: "p", text: "Several real systems use purpose-built low-latency messaging for this (Aeron is one open-source example, including a clustered Raft mode). The interview point is the principle: **an order is acknowledged only after a second machine has it**." },
        { t: "h", text: "Replay, snapshots and hot standby" },
        { t: "list", ordered: false, items: [
          "**Replay**: restart from an empty book, apply journal events in order. Assuming replay runs at a few million events per second, a full day of about 1e9 events would take several minutes, so also take **snapshots** (book plus risk state plus last applied seq) every few minutes. Recovery = load latest snapshot, replay the tail.",
          "**Hot standby**: a second engine applies the same events continuously and suppresses its outputs. Compare state hashes periodically to prove they agree. Promotion is sub-second.",
          "**Outputs after failover**: the new primary must not skip or duplicate reports. One input can produce several outputs, so identify each output by `(input exch_seq, index within that input)`, which a deterministic engine reproduces exactly. Keep the last published position, republish from there, and let consumers deduplicate on that pair. (Each market data feed also carries its own gap-free message number, derived inside the same deterministic state, for gap detection.) That is at-least-once delivery with idempotent consumers ([[delivery-semantics]]).",
          "**Fencing**: an old primary that was merely paused (GC, kernel stall) must not keep publishing. Epoch numbers checked by gateways and publishers discard its messages. The journal replica must also refuse appends that carry an old epoch, and the promotion decision needs a third party (a small consensus-backed coordinator), because two machines alone cannot tell a dead peer from a broken link."
        ] },
        { t: "p", text: "**Deploying a new engine version** is itself a determinism hazard: replaying yesterday's journal with today's code must give yesterday's trades, or your audit trail lies. Gate logic changes behind versioned rules that activate at a specific sequence number, and replay-test new builds against recorded days before release ([[deployment-strategies]])." },
        { t: "h", text: "What we deliberately do not do" },
        { t: "p", text: "Do not let two engines both be active for one symbol for availability: it gives two different markets. An exchange prefers to **halt** over diverging. This is a CP choice in [[cap-theorem]] terms: when the sequencer pair is partitioned, stop accepting orders for that shard, then resume with a well-defined state and, if needed, an auction to re-open." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: low latency, risk, market data and fairness",
      blocks: [
        { t: "h", text: "Latency principles at a high level" },
        { t: "steps", items: [
          { title: "Remove work from the path", text: "No database, no synchronous logging, no JSON parsing, no TLS termination in the engine. Do it in the gateway or afterwards." },
          { title: "Pin and isolate", text: "Dedicate CPU cores to the sequencer and engine, avoid context switches, keep data in cache, use huge pages; busy-poll the network card instead of sleeping." },
          { title: "Bypass the kernel where it matters", text: "Kernel-bypass networking skips most of the operating system's network stack; we budget a few microseconds of overhead instead of tens (measure it)." },
          { title: "Avoid allocation and GC pauses", text: "Pre-allocate and pool objects (or write in C++/Rust). A 50 ms garbage-collection pause is a market outage in slow motion." },
          { title: "Mechanical sympathy", text: "The LMAX Disruptor pattern passes messages between stages through a preallocated ring buffer with single-writer sequence counters, avoiding locks and false sharing. LMAX reported millions of orders per second on a single business logic thread, the point being that one well-designed thread is enough." }
        ] },
        { t: "h", text: "Risk checks: where and how" },
        { t: "p", text: "Risk must be **before** the sequencer (reject early) and also **consistent** with fills. Keep per-account limits in memory: buying power, open order exposure, position, max order size, order rate. On accept, **reserve** exposure; on fill, convert reservation to position; on cancel, release it." },
        { t: "compare", title: "An account trades symbols on two shards", items: [
          { name: "Risk engine partitioned by account, ahead of the shards", pros: ["One owner per account: no double spending", "Order flow is: gateway, risk (by account), sequencer (by symbol)"], cons: ["Extra network hop; risk learns about fills asynchronously, so buying power from a sale is available a few microseconds late"], useWhen: "Default. Conservative: reserve on send, release on confirmed cancel or fill." },
          { name: "Split the account's buying power across shards", pros: ["Local checks with no extra hop"], cons: ["Unused budget stranded on one shard; rebalancing needed"], useWhen: "Extreme latency requirements." },
          { name: "Synchronous distributed transaction per order", pros: ["Exact"], cons: ["Unacceptable latency and a new failure mode ([[distributed-transactions]])"], useWhen: "Never on this path." }
        ] },
        { t: "h", text: "Market data dissemination" },
        { t: "p", text: "Every subscriber should get the same information at about the same time. **UDP multicast** sends one packet that the network replicates to all subscribers, so fan-out cost does not grow with subscriber count and no one is served later because they are later in a loop ([[tcp-udp]]). UDP can drop packets, so each message carries a sequence number; publishers run redundant A and B feeds over different paths and consumers take whichever arrives first; a retransmission server and periodic snapshots repair remaining gaps." },
        { t: "table", head: ["Feed level", "Contents", "Consumers", "Delivery"], rows: [
          ["Level 1", "Best bid/ask and last trade", "Retail apps, tickers", "Conflated (throttled, latest value only)"],
          ["Level 2", "Aggregated quantity per price level", "Traders", "Incremental plus snapshot"],
          ["Level 3 / full order", "Every order add, modify, cancel", "Professional firms", "Multicast, sequence numbered"]
        ], caption: "Publish richer feeds to those who need them and conflate for the rest. Conflation is backpressure for slow consumers without slowing the market." },
        { t: "h", text: "Fairness" },
        { t: "list", ordered: false, items: [
          "**First come, first served at the sequencer**, with gateways designed so no gateway is systematically faster (load clients fairly, do not queue some behind batch work).",
          "**Physical equalisation**: some venues that offer colocation use equal-length cabling to the matching engine, so nobody wins by cable length.",
          "**Publish market data only after the engine has processed and the data is durable**, and to all subscribers simultaneously.",
          "**Order rate limits** per session protect the venue and keep one participant from crowding the gateway ([[rate-limiting-algorithms]])."
        ] },
        { t: "p", text: "**Hot symbols.** A meme-stock day can put 20% of all messages on one book. That is 100k msg/s, still only about 20% of a core at 2 microseconds each, so the mitigations are operational: put a hot symbol on its own shard with a dedicated core, rebalance between sessions, apply per-participant throttles, conflate market data, and use volatility halts to pause a runaway price. What you cannot do is split one book across two engines." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["Bottleneck", "Symptom", "Mitigation"], rows: [
          ["Sequencer throughput", "Rising latency at peak", "Shard by symbol group so each sequencer is independent; batch journal replication when queued (group commit adapts batch size to load)"],
          ["Engine core saturation", "Queue grows ahead of engine", "Move hot symbols to a dedicated shard; optimise hot path; conflate outputs"],
          ["Gateway fan-in", "Uneven latency between clients", "More gateways, connection placement, per-session rate limits"],
          ["Market data publisher", "Slow consumers or retransmit storms", "Multicast, conflated feeds, retransmit servers separate from the live path"],
          ["Journal storage", "Disk fill, slow replay", "Archive old segments to object storage, snapshot frequently"],
          ["Risk engine", "Extra latency", "Partition by account; keep it in memory with its own replicated journal"],
          ["Whole data centre loss", "Trading halt", "A secondary site receives the journal asynchronously; failover is a deliberate, operator-confirmed decision because an asynchronous copy may lack the last orders ([[disaster-recovery]])"]
        ] },
        { t: "h", text: "10x and 100x" },
        { t: "p", text: "**10x (5M msg/s peak):** more shards, symbols split by observed traffic rather than alphabet. Market data becomes the heaviest part: 5M updates/s at 50 B is 250 MB/s per stream, around 2 Gbps, needing multiple feed partitions by symbol. **100x** would mean a different product, probably many venues; the per-symbol single-thread limit (about 500k msg/s at 2 us each) is then the hard cap for the most active instrument and only faster code or hardware helps." },
        { t: "h", text: "Consistency and caching" },
        { t: "p", text: "There is no cache on the trading path; the engine **is** the memory copy of the state. Read traffic (charts, portfolio screens, historical trades) is served by separate read models built from the trade stream ([[cqrs]]), so reporting load can never slow matching." },
        { t: "h", text: "Failure drills" },
        { t: "p", text: "Rehearse: kill the primary engine mid-burst and verify state hashes; drop 1% of multicast packets and confirm recovery; restore from snapshot plus journal and diff trades; halt and re-open a symbol; lose a network switch. An exchange that has not practised failover does not have failover ([[chaos-engineering]])." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why not"], rows: [
          ["State location", "In memory, rebuilt from journal", "Relational database as book", "Milliseconds and lock contention"],
          ["Concurrency", "Single writer per shard", "Multithreaded matching", "Non-determinism and latency tail"],
          ["Ordering", "Sequencer per shard", "Global sequencer, or timestamps from gateways", "A global sequencer limits scale; gateway clocks disagree and cannot order fairly ([[time-and-clocks]])"],
          ["Durability", "Replicate then act, persist asynchronously", "Sync fsync; or Raft majority", "Fsync too slow; Raft is valid but costs a majority round trip"],
          ["Availability", "Hot standby with fencing; halt on ambiguity", "Active-active engines", "Two books diverge; correctness beats uptime"],
          ["Data feed", "Multicast plus snapshot recovery", "Per-client TCP or WebSocket push", "Fan-out cost and unequal delivery; fine for retail distribution downstream"],
          ["Order structure", "Tick array plus linked lists plus id map", "Heap or sorted list of orders", "O(n) cancel; poor depth queries"],
          ["Language", "C++/Rust or GC-disciplined Java", "Ordinary managed code", "GC pauses add tail latency"]
        ] },
        { t: "p", text: "**Where a cloud design fails here.** Managed queues and databases add milliseconds and do not give you control over placement and network. Cloud is fine for reporting, analytics, reference data, and the retail-facing app. Saying 'the matching core runs on dedicated low-latency hardware and everything around it can be ordinary services' is a sensible boundary. A marketplace that trades hundreds of orders a second (for example a crypto or collectibles venue) can use a simpler design with a database and one matching service; choose complexity by the latency requirement." },
        { t: "p", text: "**Auctions instead of continuous matching.** Some markets match in batches (opening and closing auctions, or frequent batch auctions) to reduce the value of raw speed: collect orders for an interval, then compute one clearing price that maximises volume. This trades immediacy for fairness and simplicity of latency." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions interviewers ask",
      blocks: [
        { t: "h", text: "1. Why not just use Kafka as the order log?" },
        { t: "p", text: "Kafka gives an ordered, replicated log, which is the right concept, but it is a general-purpose batched, disk-backed log, and we do not expect `acks=all` writes to fit a tens-of-microseconds budget. Use a specialised in-memory replicated log on the hot path, then feed Kafka asynchronously for downstream systems (reporting, clearing, analytics) where milliseconds are fine." },
        { t: "h", text: "2. How do you guarantee the two sides of a trade are both updated?" },
        { t: "p", text: "Within the engine a match is a single step in a single thread, so both sides update atomically in memory, and the trade is one output event carrying both order ids. Downstream (positions, balances) consume that one event idempotently by trade id. There is no distributed transaction between buyer and seller on the hot path." },
        { t: "h", text: "3. A client sends an order, the network drops, and they resend. What happens?" },
        { t: "p", text: "The gateway and engine keep the set of seen `(session, client_order_id)` for the day; the duplicate returns the existing order's state and does not create a second order. On reconnect the client also requests missed execution reports by sequence number. Make it clear that 'I did not get the ack' is different from 'the order does not exist'." },
        { t: "h", text: "4. How does the opening auction work?" },
        { t: "p", text: "Before the open, orders accumulate without matching. At the open, the engine computes the price that maximises matched volume (tie-breaking by rules such as minimal imbalance and closeness to reference), executes all crossing orders at that single price, and leaves the rest in the book. It is one sequenced event, so it replays deterministically." },
        { t: "h", text: "5. What if the sequencer fails?" },
        { t: "p", text: "A standby sequencer takes over after being promoted with a higher epoch, and resumes numbering after the last sequence number that was replicated. Messages that had not been replicated were never acknowledged, so gateways or clients resend them; idempotency prevents duplicates. Halting briefly is acceptable; assigning the same number twice is not." },
        { t: "h", text: "6. How do you handle clearing and settlement?" },
        { t: "p", text: "Trades flow to a clearing house that becomes the counterparty to both sides (novation), nets obligations across the day and manages default risk; securities and cash settle later (US equities moved to T+1 in May 2024). The exchange's job is to hand off an accurate, immutable trade record; it does not move shares on the matching path ([[cs-payment-system]] discusses reconciliation patterns)." },
        { t: "h", text: "7. How would you add a new order type such as stop-loss?" },
        { t: "p", text: "Keep stops in a separate structure indexed by trigger price; after each trade, the engine checks whether the last price crossed any trigger, converts those to market or limit orders and processes them as new internal events in a defined order. Because this happens inside the deterministic engine, replay still works, provided the activation order is specified." },
        { t: "h", text: "8. How do you make the risk check correct if fills come back asynchronously?" },
        { t: "p", text: "Be conservative: reserve full exposure when the order is sent, adjust on fill, release on confirmed cancel. Then asynchrony can only make you reject something you might have accepted, never accept something you should reject. That is the right direction for money." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "compare", title: "Adequate versus strong", items: [
          { name: "Adequate answer", pros: ["Order book with bids and asks sorted by price", "Knows price-time priority", "A matching service with a database and a queue"], cons: ["Uses a heap without considering cancel cost", "Locks the database to match", "No story for determinism or recovery", "Scales by adding matching instances for the same symbol", "No risk checks or market data design"], useWhen: "Passable for a generalist role." },
          { name: "Strong answer", pros: ["Says up front that latency and determinism, not throughput, drive the design, with numbers", "Order book with price levels, FIFO lists and an id map; O(1) cancel", "Single-threaded engine per shard, explains why", "Sequencer and replicated journal; engine as deterministic state machine; snapshots and hot standby with fencing", "Sharding by symbol; hot symbol handling; account risk across shards with reservations", "Multicast market data with sequence numbers and snapshot recovery; fairness considerations", "Chooses halting over divergence"], cons: [], useWhen: "Strong hire for systems-oriented teams." }
        ] },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "Floating point for prices.",
          "Two active engines for one symbol, or eventual consistency for balances.",
          "Synchronous database writes inside the matching loop.",
          "Engine reads the clock or external services while matching.",
          "No idempotency for resent orders.",
          "Ignoring that cancels far outnumber fills."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second pitch", text: "'Gateways authenticate and parse orders, a risk engine reserves exposure by account, and a per-shard sequencer numbers each message and replicates it to a journal before anything acts. A single-threaded in-memory engine per symbol group matches with price levels in a tick array, FIFO lists per level and an id map for O(1) cancel. Because it is deterministic, a hot standby consumes the same journal and takes over with fencing; recovery is snapshot plus replay. Outputs go to execution reports, multicast market data with sequence numbers and snapshots, and trade capture feeding clearing. Scale by symbol, never split a book, and halt rather than diverge.'" }
      ]
    }
  ],
  takeaways: [
    "An exchange is a deterministic state machine fed by an ordered, replicated log; correctness, replay and failover all follow from that.",
    "One thread per symbol shard is enough (a hot symbol at 50k messages/s uses about 10% of a core) and is what guarantees price-time priority and determinism.",
    "Order book: price levels in a tick-indexed array, FIFO linked list per level, and an id-to-node map so cancel is O(1).",
    "Acknowledge an order only after it is sequenced and replicated; fsync per message is too slow for the latency budget.",
    "Recover by snapshot plus journal replay; keep a hot standby that suppresses output, and fence the old primary with epochs.",
    "Scale by partitioning symbols; never split one book; risk per account reserves exposure before matching.",
    "Market data goes out by sequence-numbered multicast with snapshot recovery, for fairness and constant fan-out cost.",
    "When in doubt, halt instead of diverging: this is a CP system."
  ],
  interviewQuestions: [
    { q: "Design the data structure for an order book that supports add, cancel and match efficiently.", level: "SDE-2", hint: "Sorted price levels, FIFO per level, direct access by id.", answer: ["Two sides of price levels (tick array or TreeMap), each level an intrusive doubly linked list in arrival order.", "A hash map from order id to its node gives O(1) cancel; levels track total quantity for depth.", "Track best bid and best ask; matching walks from the best level and pops from the head."] },
    { q: "Why is the matching engine single-threaded, and how do you scale it?", level: "SDE-2", hint: "Priority, determinism, and contention.", answer: ["Matching must apply events in one order; a single writer gives price-time priority without locks and makes replay deterministic.", "A core handles millions of simple operations per second; even the hottest symbol uses a fraction of it.", "Scale by sharding symbols across engines; hot symbols get dedicated shards, never two engines per book."] },
    { q: "The engine crashes mid-day. How do you get back to the exact same state?", level: "SDE-2", hint: "Journal of inputs, snapshots, determinism.", answer: ["Every input was sequenced and replicated before processing, so replay the journal through the same engine code.", "Load the latest snapshot (book, risk, last seq) and replay only the tail to keep recovery fast.", "Prefer promoting a hot standby that has applied the same events; fence the failed primary with an epoch and resume output from the last published position, with consumers deduplicating."] },
    { q: "How do you make market data delivery fair and reliable to thousands of subscribers?", level: "SDE-3", hint: "Multicast plus sequence numbers plus recovery.", answer: ["Publish on UDP multicast so one send reaches everyone at about the same time and fan-out does not slow with subscriber count.", "Number every message; consumers detect gaps and use redundant feeds, retransmission or a snapshot plus incremental replay.", "Offer conflated feeds to slow consumers so they never back-pressure the engine."] }
  ],
  quiz: [
    { q: "Two buy orders rest at 50.00: order X (arrived 10:00:00, 100 shares) and order Y (arrived 10:00:01, 500 shares). A market sell of 200 arrives. What fills?", options: ["Y fills 200 because it is larger", "X fills 100, then Y fills 100", "Each fills 100 proportionally to size", "X fills 200 because it arrived first"], answer: 1, explain: "Price-time priority: both are at the same price, so the earlier order trades first. X has only 100 shares, so the remaining 100 go to Y. Size does not give priority (pro-rata matching exists on some derivatives venues but is not the rule here)." },
    { q: "You want cancel requests to be O(1). What do you need?", options: ["A map from order id to its node in a doubly linked list at its price level", "A max-heap of all orders", "A sorted array of orders by price", "A database index on order id"], answer: 0, explain: "The id map finds the node directly and the doubly linked list unlinks it in constant time. A heap needs a linear search or lazy deletion, a sorted array shifts elements, and a database lookup is far too slow for the hot path." },
    { q: "Which of these would break replay-based recovery?", options: ["Using integer ticks for prices", "Taking snapshots every few minutes", "Assigning sequence numbers in the sequencer", "The engine reading the current system time to decide whether an order has expired"], answer: 3, explain: "Replaying later gives a different clock value and thus different behaviour. Time must enter as part of the sequenced event (or as explicit timer events) so replay sees the same values. The other options support determinism and faster recovery." },
    { q: "To cut latency, a team proposes acknowledging orders as soon as the engine matches them and writing the journal afterwards. What is the risk?", options: ["None; the engine is in memory", "Market data becomes unordered", "A crash can lose acknowledged orders and trades because nothing durable records them", "Cancels become slower"], answer: 2, explain: "The point of no return must be the replicated journal. If the engine crashes before writing, clients hold confirmations for trades the recovered system never saw. Replicating to a second machine's memory first is cheap (microseconds) compared to this risk." },
    { q: "An account may trade symbols on two different matching shards. How do you stop it spending the same buying power twice without a distributed transaction per order?", options: ["Check balances after trading and reverse bad trades", "Route all pre-trade risk for an account through one in-memory risk owner that reserves exposure before the order is sequenced", "Allow overspend and reconcile at end of day", "Run both shards on one thread"], answer: 1, explain: "A single owner per account serialises its reservations, so it cannot double spend, and it needs no cross-shard transaction. Reversing trades after matching harms counterparties and is not acceptable; end-of-day reconciliation is too late." },
    { q: "The primary engine stalls for 800 ms and the standby is promoted. The old primary wakes up and tries to publish a fill. What protects the market?", options: ["The old primary checks its own clock", "Restarting the network", "Comparing order ids", "An epoch number: gateways and publishers discard messages from a stale epoch"], answer: 3, explain: "A paused process cannot know it was replaced. Fencing with a monotonically increasing epoch lets every consumer of its output reject stale messages. Self-checks based on local clocks are unreliable after a pause." }
  ],
  flashcards: [
    { front: "Price-time priority", back: "Best price matches first; at equal price the earliest order matches first. Trades execute at the resting order's price." },
    { front: "Order book structure", back: "Price levels (tick array or sorted map), FIFO doubly linked list per level, hash map order id to node for O(1) cancel." },
    { front: "Sequencer", back: "The single component that assigns the global order of events in a shard and journals them before processing." },
    { front: "Why single-threaded matching?", back: "No locks, predictable latency, natural price-time priority and deterministic replay; throughput is scaled by sharding symbols." },
    { front: "Deterministic state machine", back: "Same input sequence yields same state and outputs: no clock reads, randomness, unordered iteration or external calls inside." },
    { front: "Hot standby and fencing", back: "Standby applies the same journal and suppresses outputs; on promotion, a new epoch makes the old primary's messages rejected." },
    { front: "IOC vs FOK", back: "Immediate-or-cancel fills what it can now and cancels the rest; fill-or-kill executes entirely or not at all." },
    { front: "Why multicast market data?", back: "One send reaches all subscribers at once, constant cost as subscribers grow, with sequence numbers and snapshots to repair loss." },
    { front: "Self-trade prevention", back: "The engine stops an incoming order matching a resting order from the same account or firm." },
    { front: "Novation and T+1", back: "A clearing house becomes counterparty to both sides and settlement completes the next business day in US equities (since May 2024)." }
  ],
  resources: [
    { title: "The LMAX Architecture", url: "https://martinfowler.com/articles/lmax.html", type: "article", author: "Martin Fowler", why: "A real exchange built as a single-threaded in-memory business logic processor with an event-sourced journal; read this first.", free: true },
    { title: "LMAX Disruptor", url: "https://lmax-exchange.github.io/disruptor/", type: "docs", author: "LMAX Exchange", why: "The ring-buffer pattern for passing messages between stages with low latency and why locks and false sharing cost so much.", free: true },
    { title: "Aeron", url: "https://github.com/aeron-io/aeron", type: "repo", author: "Real Logic", why: "Open-source low-latency messaging with an archive and a clustered Raft mode used to build sequencer-style systems.", free: true },
    { title: "How to Build a Fast Limit Order Book", url: "https://web.archive.org/web/20110314134116/http://howtohft.wordpress.com/2011/02/15/how-to-build-a-fast-limit-order-book/", type: "article", author: "WK Selph (archived)", why: "A concrete discussion of order book data structures and the cost of each operation.", free: true }
  ],
  viz: ["estimation-calculator"],
  checked: '2026-12-13',
  sources: [
    { title: "The LMAX Architecture (Martin Fowler)", url: "https://martinfowler.com/articles/lmax.html", supports: "Single-threaded in-memory business logic processor at 6 million orders per second, event replay with snapshots, replicas, Disruptor ring buffer" },
    { title: "Aeron", url: "https://github.com/aeron-io/aeron", supports: "Open-source low-latency UDP transport with an archive and a Raft-based cluster" },
    { title: "FIX Session Layer specification", url: "https://www.fixtrading.org/wp-content/uploads/download-manager-files/FIX_Session_Layer_June_2020.pdf", supports: "Per-message sequence numbers, gap detection and resend requests" },
    { title: "Nasdaq MoldUDP64 protocol", url: "https://www.nasdaqtrader.com/content/technicalsupport/specifications/dataproducts/moldudp64.pdf", supports: "Market data over UDP multicast with sequence numbers and re-request servers" },
    { title: "CME Globex supported matching algorithms", url: "https://cmegroupclientsite.atlassian.net/wiki/spaces/EPICSANDBOX/pages/457218479/Supported+Matching+Algorithms", supports: "Price-time (FIFO) priority, loss of priority on price change or size increase, pro-rata matching" },
    { title: "SR-NASDAQ-2017-031 rule text (opening cross)", url: "https://www.sec.gov/file/exhibit-5-4415", supports: "Auction price maximises executed shares, then minimises imbalance" },
    { title: "SEC T+1 settlement FAQ", url: "https://www.sec.gov/exams/educationhelpguidesfaqs/t1-faq", supports: "US T+1 compliance date of May 28, 2024" },
    { title: "DTCC: Continuous Net Settlement", url: "https://www.dtcc.com/clearing-and-settlement-services/equities-clearing-services/cns", supports: "NSCC acts as central counterparty through novation and nets obligations" },
    { title: "SEC data highlight on order cancellations", url: "https://sec.gov/marketstructure/research/highlight-2014-03.html", supports: "Roughly 20 displayed orders cancelled per order executed in US equities (2012-2013 data)" }
  ]
});
