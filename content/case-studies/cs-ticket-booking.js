SDH.addTopic({
  id: "cs-ticket-booking",
  track: "case-studies",
  kind: "case-study",
  title: "Design BookMyShow / Ticketmaster",
  subtitle: "Sell each seat exactly once, hold it for ten minutes while the buyer pays, and survive a million fans arriving in the same second.",
  level: 2,
  minutes: 55,
  importance: 3,
  tags: ["ticketing", "bookmyshow", "ticketmaster", "seat-hold", "double-booking", "waiting-room", "inventory", "idempotency"],
  prereqs: ["transactions-acid", "caching-fundamentals", "distributed-locks", "back-of-envelope"],
  related: ["cs-flash-sale", "cs-hotel-booking", "cs-payment-system", "lld-bookmyshow", "isolation-levels-mvcc", "idempotency-exactly-once", "rate-limiting-algorithms", "search-engines", "saga-pattern", "outbox-pattern", "cache-pitfalls", "timeouts-load-shedding"],
  summary: "A ticketing system is an inventory problem with a clock. Every seat has to be sold at most once, buyers need a temporary hold while they pay, holds must expire reliably, and popular on-sales concentrate millions of users on a few thousand rows. The core choices are where the source of truth for seat state lives, how a hold is made atomic, how to meter demand with a virtual waiting room, and how to make confirmation idempotent when payment is slow or ambiguous.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "We are designing a platform like BookMyShow, Ticketmaster or Eventbrite. Venues (cinemas, theatres, stadiums) publish shows with a seat layout. Users browse and search events, open a seat map, pick seats, pay, and receive tickets. The two constraints that define the problem are **never sell the same seat twice** and **never let an abandoned checkout lock up a seat forever**." },
        { t: "p", text: "Two traffic regimes coexist. On an ordinary day the platform is a read-heavy catalog with a modest booking rate, spread over thousands of shows. On the day tickets for a famous concert go on sale, one event with 50,000 seats attracts a million fans in the same minute, almost all of whom will fail to get a seat. A good design is boring on the first day and graceful on the second, and the interview is about explaining how both are handled by one architecture." },
        { t: "callout", kind: "note", title: "Related problems", text: "Seat holds, expiry and overselling are shared with [[cs-hotel-booking]] (room-nights) and [[cs-flash-sale]] (counted stock). The object-oriented version of this problem, with classes for Show, Seat and Booking, is in [[lld-bookmyshow]]. This page is the distributed-systems version." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "Browse and search events by city, date, category, title", "Eventually consistent catalog is fine"],
          ["Functional", "View a show's seat map with live availability", "Seconds of staleness acceptable; final check happens at hold time"],
          ["Functional", "Select seats and place a temporary hold (about 10 minutes)", "Hold is all-or-nothing for the selected seats"],
          ["Functional", "Pay for held seats and receive a confirmed booking and ticket", "Payment via PSP, see [[cs-payment-system]]"],
          ["Functional", "Release holds on expiry, cancellation or payment failure", "Seats return to sale automatically"],
          ["Functional", "Cancel a confirmed booking and refund per policy", "Optional in the core; sketched in follow-ups"],
          ["Non-functional", "Strong correctness: a seat is never sold to two people", "Inventory is the one place we refuse eventual consistency"],
          ["Non-functional", "Availability of browse at 99.99%; booking at 99.9%", "Degrade browse features before degrading booking correctness"],
          ["Non-functional", "Handle 100x spikes on a single event without collapsing other events", "Isolation of hot events is a first-class requirement"],
          ["Non-functional", "Latency: seat map under 300 ms, hold under 200 ms, confirmation page after payment in seconds", "Hold latency matters for fairness in a rush"],
          ["Non-functional", "Fairness: roughly first-come-first-served for on-sales, with bots and scalpers throttled", "Perfect fairness is impossible; we aim for defensible"]
        ], caption: "Requirements for the ticketing core." },
        { t: "h", text: "Explicitly out of scope" },
        { t: "list", ordered: false, items: [
          "Dynamic and auction pricing (we mention it as an extension; seat price is read from the show's price tier).",
          "Resale and ticket transfer marketplace, barcodes rotating at the gate, and venue access control.",
          "Venue-side seat map authoring tools and promoter settlement accounting.",
          "Recommendations and ranking beyond a basic search.",
          "Multi-currency tax rules; we assume a single configured currency per event."
        ] },
        { t: "h", text: "Clarifying questions worth asking" },
        { t: "list", ordered: false, items: [
          "Reserved seating or general admission? (Reserved is harder because each seat is a distinct resource; GA is a counter and is a simpler subset.)",
          "How long may a user hold seats and is the timer extendable? (Fixed, 10 minutes, one extension at most.)",
          "Are there on-sale events with demand far above supply? (Yes; this drives the waiting room.)",
          "Must a user be able to choose exact seats, or is best-available acceptable? (Both; best-available is an allocator on top of the same hold primitive.)",
          "Is overbooking ever allowed, like airlines? (No. A sold seat is a promise.)"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **5 million daily active users** browsing, each viewing about **20 pages** (listing, detail, seat map) per day; **2 million bookings per day** with an average of **2.5 seats** each; shows are on sale for up to **30 days** ahead, with **100,000 new shows per day** and **300 seats** on average per show (cinemas dominate the count; stadiums are a tail); peak traffic of **5x** the average for browsing and **10x** for bookings (evening hours); a hold lasts **10 minutes**. For the flash on-sale: **1 million fans** for **50,000 seats**." },
        { t: "calc", title: "Ticketing: traffic, storage, holds, and the flash on-sale", lines: [
          { label: "Page views per day", expr: "5e6 DAU x 20", result: "1e8 (100 million)" },
          { label: "Average read QPS", expr: "1e8 / 86,400", result: "~1,157 /s (call it 1,200)" },
          { label: "Peak read QPS (5x)", expr: "1,200 x 5", result: "~6,000 /s" },
          { label: "Bookings per day", expr: "assumption", result: "2e6" },
          { label: "Average booking QPS", expr: "2e6 / 86,400", result: "~23 /s" },
          { label: "Peak booking QPS (10x)", expr: "23 x 10", result: "~230 /s" },
          { label: "Seats booked per day", expr: "2e6 x 2.5", result: "5e6 seats" },
          { label: "Shows on sale at once", expr: "1e5 shows/day x 30 days", result: "3e6 shows" },
          { label: "Seat rows in the inventory table", expr: "3e6 x 300", result: "9e8 (900 million)" },
          { label: "Inventory table size at ~100 B per row", expr: "9e8 x 100 B", result: "9e10 B = 90 GB" },
          { label: "Booking records per year (2 KB each)", expr: "2e6 x 365 x 2 KB", result: "~1.46 TB/year" },
          { label: "Concurrent holds at peak (Little's law)", expr: "230 /s x 600 s", result: "138,000 holds" },
          { label: "Seat holds in flight", expr: "138,000 x 2.5 seats", result: "~345,000 seats held (0.04% of inventory)" },
          { label: "Flash on-sale: fans per seat", expr: "1e6 / 5e4", result: "20 fans per seat" },
          { label: "Flash: time to admit all fans at 100 /s", expr: "1e6 / 100", result: "10,000 s = ~2.8 hours" },
          { label: "Flash: seat holds attempted if every admitted fan tries 4 seats", expr: "1e6 x 4", result: "4e6 hold attempts against 5e4 seats (80x oversubscribed)" }
        ], note: "Assumptions: 5M DAU, 20 pages each, 2M bookings per day, 2.5 seats per booking, 100k new shows per day with a 30-day horizon, 300 seats per show, 100 B per seat row, 2 KB per booking, 10-minute holds. The peak factors (5x and 10x) are evening and weekend peaks, not the flash on-sale, which is an event-specific spike of a different kind." },
        { t: "viz", id: "estimation-calculator", caption: "Set bookings to 2M a day and the peak multiplier to 10, then change the hold duration and see how concurrent holds (rate x duration) scale. Holds, not bookings, are the live state we must expire." },
        { t: "h", text: "What the numbers tell us" },
        { t: "list", ordered: false, items: [
          "**On a normal day this is a small system.** 230 bookings per second at peak and 90 GB of seat rows fit on a few relational shards. Do not over-engineer the steady state with exotic stores.",
          "**Reads outnumber writes by roughly 50:1 (1,200 vs 23 per second), so the catalog and seat map are cache problems** ([[caching-fundamentals]], [[cdn]]); the inventory database must be protected from browse traffic.",
          "**Holds are the live state.** About 345,000 seats are held at any moment, 0.04% of inventory. Expiry is a bulk background process, not a feature of every request.",
          "**The flash on-sale breaks every intuition.** One event, 20 fans per seat, and the whole load lands on a few thousand rows. At 80x oversubscription, the only honest design is to **meter admission** so the database sees tens of requests per second, not a million.",
          "**The fairness arithmetic matters.** Admitting 100 fans per second takes 2.8 hours to drain a million-person queue; most people will not wait. A better policy is to size the admission rate to the rate at which seats are actually consumed, discussed in deep-dive 2.",
          "**Isolate by event.** The hot event's rows and cache keys must live in their own partition and capacity pool so a Taylor Swift on-sale does not slow down a Tuesday cinema show."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "REST over HTTPS with token authentication ([[authn-authz]]). The browse endpoints are public and cacheable; hold, booking and payment endpoints require a signed-in user. Every state-changing call accepts an `Idempotency-Key` header ([[idempotency-exactly-once]]) so retries on poor mobile networks are safe." },
        { t: "table", head: ["Endpoint", "Purpose", "Notes"], rows: [
          ["GET /v1/events?city=&date=&category=&q=&cursor=", "Search and browse events", "Served from a search index and cache; cursor pagination ([[api-design-best-practices]])"],
          ["GET /v1/shows/{show_id}", "Show details, price tiers, venue", "CDN cacheable, `max-age` 60 s"],
          ["GET /v1/shows/{show_id}/seatmap", "Seat layout and availability", "ETag, `max-age` 2 s; availability is a hint, not a promise"],
          ["POST /v1/shows/{show_id}/holds", "Hold selected seats", "Idempotent, all-or-nothing, returns hold_id and expiry"],
          ["DELETE /v1/holds/{hold_id}", "Release a hold", "Idempotent; releasing an expired hold returns 204"],
          ["POST /v1/bookings", "Confirm and start payment for a hold", "Idempotent; returns booking in PENDING_PAYMENT"],
          ["GET /v1/bookings/{id}", "Booking status and tickets", "Polled after payment; also pushed by notification"],
          ["POST /v1/webhooks/psp", "Payment result from the PSP", "Signature verified; deduplicated on event id"]
        ], caption: "Core endpoints." },
        { t: "code", lang: "json", caption: "POST /v1/shows/sh_8821/holds  (Idempotency-Key: 5d2c0b3e-9a14-4be8-a3d9-0f8a1b7c42ee)", code: `{
  "seat_ids": ["D12", "D13", "D14"],
  "queue_token": "qt_eyJhbGciOi..."      // present for on-sale events, proves waiting room admission
}

201 Created
{
  "hold_id": "hld_7Qm2",
  "show_id": "sh_8821",
  "seats": [ { "seat_id": "D12", "price_minor": 150000 }, { "seat_id": "D13", "price_minor": 150000 }, { "seat_id": "D14", "price_minor": 150000 } ],
  "total_minor": 450000,
  "currency": "INR",
  "expires_at": "2026-12-13T19:40:00Z",
  "server_time": "2026-12-13T19:30:00Z"
}

409 Conflict   (one or more seats unavailable; nothing is held)
{ "error": "SEATS_UNAVAILABLE", "unavailable": ["D13"], "suggestions": ["D15", "D16", "D17"] }` },
        { t: "p", text: "Design points. The response returns both `expires_at` and `server_time` so the client can render a countdown that is immune to clock skew. A `409` for partial availability never creates a partial hold: all-or-nothing prevents a user from being stuck with seats that are not adjacent. The `queue_token` is a signed token issued by the waiting room (deep-dive 2); the hold endpoint rejects on-sale holds without a valid token with `403`, which stops people who bypass the queue UI." },
        { t: "code", lang: "json", caption: "POST /v1/bookings  (Idempotency-Key: 9c1f77ae-...). Then payment proceeds with the PSP.", code: `{ "hold_id": "hld_7Qm2", "payment_method": { "type": "card_token", "token": "tok_1Nf3..." } }

202 Accepted
{ "booking_id": "bk_55Q8", "state": "PENDING_PAYMENT", "hold_expires_at": "2026-12-13T19:40:00Z",
  "next": { "type": "poll", "url": "/v1/bookings/bk_55Q8", "interval_ms": 1500 } }` },
        { t: "p", text: "**Error behavior.** `409` seats unavailable or hold already consumed; `410 Gone` hold expired; `422` same idempotency key with a different body; `429` with `Retry-After` when rate limited; `503` with `Retry-After` when the show's partition is shedding load. Booking returns `202` because the final outcome depends on an asynchronous payment result; clients poll or receive a push. Card details never touch our servers: the client obtains a token directly from the PSP ([[security-fundamentals]])." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage choices",
      blocks: [
        { t: "p", text: "Seat inventory needs transactional integrity, row-level conditional updates and uniqueness guarantees. Those are relational database features. The data volume is small (90 GB), so we are not forced into NoSQL for size. The pain is contention on a few rows, which we handle with admission control rather than a different database. See [[sql-vs-nosql]] and [[db-selection-guide]]." },
        { t: "code", lang: "sql", caption: "Inventory and booking tables (PostgreSQL / MySQL style).", code: `CREATE TABLE show_seats (
  show_id         BIGINT      NOT NULL,
  seat_id         VARCHAR(8)  NOT NULL,      -- 'D12'
  price_tier      SMALLINT    NOT NULL,
  status          VARCHAR(10) NOT NULL,      -- AVAILABLE, HELD, SOLD
  hold_id         VARCHAR(16) NULL,          -- fencing token for the current hold
  hold_expires_at TIMESTAMP   NULL,
  booking_id      VARCHAR(16) NULL,
  version         INT         NOT NULL DEFAULT 0,
  PRIMARY KEY (show_id, seat_id)
);
-- partial index is PostgreSQL; in MySQL index (status, hold_expires_at)
CREATE INDEX seats_hold_expiry ON show_seats (hold_expires_at) WHERE status = 'HELD';

CREATE TABLE holds (
  hold_id     VARCHAR(16) PRIMARY KEY,
  show_id     BIGINT NOT NULL,
  user_id     BIGINT NOT NULL,
  seat_ids    JSON   NOT NULL,
  state       VARCHAR(10) NOT NULL,          -- ACTIVE, CONSUMED, RELEASED, EXPIRED
  expires_at  TIMESTAMP NOT NULL,
  idempotency_key VARCHAR(64) NOT NULL,
  UNIQUE (user_id, idempotency_key)
);

CREATE TABLE bookings (
  booking_id  VARCHAR(16) PRIMARY KEY,
  hold_id     VARCHAR(16) NOT NULL UNIQUE,   -- one booking per hold; a new payment attempt reuses the row
  user_id     BIGINT NOT NULL,
  show_id     BIGINT NOT NULL,
  state       VARCHAR(16) NOT NULL,          -- PENDING_PAYMENT, CONFIRMED, FAILED, FAILED_INVENTORY,
                                             -- CANCELLING, CANCELLED, REFUNDED
  amount_minor BIGINT NOT NULL,
  psp_ref     VARCHAR(64) NULL,
  idempotency_key VARCHAR(64) NOT NULL,
  created_at  TIMESTAMP NOT NULL,
  UNIQUE (user_id, idempotency_key)
);
CREATE TABLE booking_seats (
  show_id BIGINT, seat_id VARCHAR(8), booking_id VARCHAR(16),
  PRIMARY KEY (show_id, seat_id)             -- at most one live booking per seat (cancel deletes the row)
);` },
        { t: "p", text: "Several design choices here are deliberate. `PRIMARY KEY (show_id, seat_id)` on `booking_seats` is an unconditional uniqueness guarantee: even if every higher-level protection fails, the database refuses to insert the same seat into two bookings. The `hold_id` stored on the seat row is a **fencing token** ([[distributed-locks]]): only the holder of the matching hold id may convert the seat to SOLD (it need not be an increasing number, because the database compares it for equality with the current holder on the same row). The unique constraints on `holds` and `bookings` are enforced per shard; they still work for retries because a retry names the same show or hold and so reaches the same shard. The partial index on `hold_expires_at` makes the expiry sweeper cheap (it scans only held seats)." },
        { t: "h", text: "Shard key: show_id" },
        { t: "p", text: "Every operation that matters (seat map, hold, confirm, expire) is scoped to one show. Sharding `show_seats` by `show_id` (hash of the id, via [[consistent-hashing]] or a directory) keeps a multi-seat hold within one shard, so it is a single-node ACID transaction. No cross-shard transaction is needed for the correctness-critical path ([[sharding-partitioning]]). The alternative, sharding by user id, would scatter one show's seats over all shards and turn every hold into a distributed transaction. The cost of sharding by show: a very popular show is a hot shard. We handle that by giving hot events a dedicated shard (a directory entry maps show id to shard, and ops can move it) rather than splitting one show's seats, since splitting a show across shards would break the single-transaction hold ([[resharding-hotspots]])." },
        { t: "h", text: "Other stores" },
        { t: "table", head: ["Data", "Store", "Reason"], rows: [
          ["Catalog: events, venues, show listings", "Relational source of truth, replicated into a search index (Elasticsearch/OpenSearch)", "Full-text, facets by city/date/genre; eventual consistency is fine; see [[search-engines]]"],
          ["Seat map snapshots", "Redis, key per show, bitmap or compact string, refreshed on change", "Absorbs the read amplification; see deep-dive 3"],
          ["Waiting room state", "Redis sorted sets and counters per event", "Fast ordering and admission rates; ephemeral"],
          ["Idempotency records and sessions", "Redis with TTL backed by the DB uniqueness constraints", "Fast path with durable fallback"],
          ["Bookings, payment refs, processed webhook events", "Same shard as the show's seats; a per-user history view is built from events", "Confirm must convert seats, insert the booking and record the webhook event in one local transaction; ids encode the show id, so requests route through the same shard directory"],
          ["Tickets (PDF, QR)", "Object storage plus CDN, generated asynchronously", "Large, immutable; see [[object-storage]]"]
        ], caption: "Supporting stores." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "h", text: "Version 1: one app, one database" },
        { t: "p", text: "A monolith with one database. Search is `SELECT * FROM events WHERE city=?`. A booking does `BEGIN; SELECT status FROM show_seats WHERE ... FOR UPDATE; UPDATE ... SET status='SOLD'; COMMIT;` and charges the card inline. This is correct, and it is how many real cinema systems start. It fails in three ways at scale: browse traffic competes with booking transactions for the same database, a slow card charge holds row locks while the user is on the payment page (or we hold no seats at all and the user finds out after paying that the seat is gone), and a viral on-sale melts the one database." },
        { t: "h", text: "Version 2: separate the concerns" },
        { t: "list", ordered: true, items: [
          "**Catalog and search** move out of the inventory path: a read replica or a search index fed by change data capture ([[change-data-capture]]) serves browse, fronted by a CDN and cache.",
          "**Seat map reads** hit a cache (Redis snapshot per show, refreshed every second or two), not the inventory database.",
          "**Introduce the hold.** Selecting seats creates a short conditional update that marks them HELD with an expiry and a hold id. Payment can then take as long as it needs (within the timer) without holding database locks.",
          "**Inventory service** is the only writer to `show_seats`, sharded by show. **Booking service** orchestrates confirm and payment.",
          "**Payment** is delegated to a PSP with tokenization; results arrive via webhook and are applied idempotently.",
          "**Expiry sweeper** returns expired holds to AVAILABLE; a lazy check on read also treats an expired hold as available."
        ] },
        { t: "h", text: "Version 3: survive the on-sale" },
        { t: "list", ordered: true, items: [
          "A **virtual waiting room** in front of hot events at the edge (CDN or a dedicated queue service) admits users at a controlled rate and issues signed admission tokens (deep-dive 2).",
          "**Rate limiting and bot defense** at the gateway ([[rate-limiting-algorithms]]), per user, device and IP, plus proof-of-work or challenge for suspicious clients.",
          "**Hot events get dedicated capacity**: separate shard, separate cache cluster, and a load-shedding policy that returns a friendly queue page instead of errors ([[timeouts-load-shedding]]).",
          "**Outbox events** ([[outbox-pattern]]) publish BookingConfirmed to Kafka for ticket generation, email, analytics and search availability updates."
        ] },
        { t: "diagram", caption: "Full architecture. The inventory service and its sharded database are the only components allowed to decide who owns a seat.", dir: "LR", nodes: [
          { id: "u", label: "Users (web/app)", kind: "client" },
          { id: "cdn", label: "CDN / edge", kind: "cdn", sub: "static, show pages" },
          { id: "wr", label: "Waiting room", kind: "service", sub: "admission tokens" },
          { id: "gw", label: "API gateway", kind: "gateway", sub: "auth, rate limit" },
          { id: "cat", label: "Catalog / search", kind: "search", sub: "Elasticsearch" },
          { id: "sm", label: "Seat map cache", kind: "cache", sub: "Redis snapshots" },
          { id: "inv", label: "Inventory service", kind: "service", sub: "holds, confirm" },
          { id: "idb", label: "Inventory DB", kind: "db", sub: "sharded by show_id" },
          { id: "bk", label: "Booking service", kind: "service", sub: "orchestrator" },
          { id: "psp", label: "Payment PSP", kind: "external", sub: "webhooks" },
          { id: "kf", label: "Kafka", kind: "stream", sub: "outbox events" },
          { id: "tk", label: "Ticket + notify", kind: "worker" },
          { id: "sw", label: "Expiry sweeper", kind: "cron" }
        ], edges: [
          { from: "u", to: "cdn", label: "static + pages" },
          { from: "u", to: "wr", label: "join queue" },
          { from: "wr", to: "gw", label: "admitted (token)" },
          { from: "gw", to: "cat", label: "search" },
          { from: "gw", to: "sm", label: "seat map" },
          { from: "gw", to: "inv", label: "hold" },
          { from: "gw", to: "bk", label: "book" },
          { from: "inv", to: "idb", label: "conditional UPDATE" },
          { from: "inv", to: "sm", label: "refresh snapshot", dashed: true },
          { from: "bk", to: "inv", label: "confirm hold" },
          { from: "bk", to: "psp", label: "charge" },
          { from: "psp", to: "bk", label: "webhook", dashed: true },
          { from: "bk", to: "kf", label: "outbox", dashed: true },
          { from: "kf", to: "tk", label: "BookingConfirmed", dashed: true },
          { from: "sw", to: "idb", label: "release expired" }
        ] },
        { t: "h", text: "Core flow 1: hold seats" },
        { t: "sequence", caption: "Placing a hold is one conditional multi-row update inside a single shard transaction.", actors: [{ id: "c", label: "Client" }, { id: "g", label: "Gateway" }, { id: "i", label: "Inventory service" }, { id: "d", label: "Inventory DB (shard)" }, { id: "r", label: "Seat map cache" }], steps: [
          { from: "c", to: "g", text: "POST /shows/sh_8821/holds {D12,D13,D14, queue_token}", note: "Idempotency-Key header" },
          { from: "g", to: "g", text: "verify auth, rate limit, queue_token signature and expiry", note: "reject on-sale holds without a valid token" },
          { from: "g", to: "i", text: "hold(show, seats, user, key)" },
          { from: "i", to: "d", text: "BEGIN; UPDATE show_seats SET status='HELD', hold_id=:h, hold_expires_at=now()+10m WHERE show_id AND seat_id IN (...) AND (status='AVAILABLE' OR (status='HELD' AND hold_expires_at < now())); check rows == 3", note: "all-or-nothing: if rows < 3, ROLLBACK" },
          { from: "d", to: "i", text: "3 rows updated; COMMIT", dashed: true },
          { from: "i", to: "r", text: "mark D12-D14 held in snapshot", dashed: true, note: "best effort, async" },
          { from: "i", to: "g", text: "201 {hold_id, expires_at}", dashed: true },
          { from: "g", to: "c", text: "201 + countdown", dashed: true }
        ] },
        { t: "p", text: "Narration. The gateway verifies the user and the waiting-room token and applies per-user limits before any inventory work. The inventory service issues one UPDATE whose WHERE clause encodes the rule: a seat can be taken if it is AVAILABLE or if its previous hold has already expired (lazy expiry, so correctness does not depend on the sweeper). In the same transaction it first inserts the `holds` row; a retry with the same `Idempotency-Key` violates the unique constraint, and the service returns the original hold instead of reporting the user's own seats as taken. The service counts affected rows: if fewer than requested, someone else got at least one seat, so it rolls back and returns `409` with the unavailable seats. The row lock acquired by the UPDATE serializes concurrent attempts on the same seat inside the database, which is exactly the property we want. The cache update is a best-effort optimization; if it lags, a user may click a seat that is gone and get a clean `409`." },
        { t: "h", text: "Core flow 2: confirm and pay" },
        { t: "sequence", caption: "Confirming a booking with an asynchronous payment result, including the idempotent webhook.", actors: [{ id: "c", label: "Client" }, { id: "b", label: "Booking service" }, { id: "i", label: "Inventory service" }, { id: "p", label: "PSP" }, { id: "k", label: "Kafka / workers" }], steps: [
          { from: "c", to: "b", text: "POST /bookings {hold_id, payment token}", note: "Idempotency-Key" },
          { from: "b", to: "i", text: "validate hold is ACTIVE and unexpired; extend by a short grace (e.g. 2 min)", note: "grace protects slow payment; it is bounded" },
          { from: "b", to: "p", text: "create payment (amount, booking_id + attempt no. as PSP idempotency key)" },
          { from: "b", to: "c", text: "202 PENDING_PAYMENT", dashed: true },
          { from: "p", to: "b", text: "webhook: payment succeeded (event_id)", dashed: true, note: "verify signature, dedupe by event_id" },
          { from: "b", to: "i", text: "convert hold to SOLD: UPDATE ... SET status='SOLD', booking_id WHERE hold_id=:h AND status='HELD'; check rows == 3; insert booking_seats", note: "fenced by hold_id; one transaction, all seats or ROLLBACK" },
          { from: "b", to: "k", text: "outbox: BookingConfirmed", dashed: true, note: "ticket, email, search update" },
          { from: "c", to: "b", text: "poll GET /bookings/bk_55Q8 -> CONFIRMED", note: "or push notification" }
        ] },
        { t: "p", text: "Narration. The booking service validates the hold and extends it by a bounded grace period so a slow payment page does not lose the seats mid-payment. It asks the PSP to charge, using the booking id plus an attempt number as the PSP's idempotency key, so a retry of the same attempt cannot double charge while a fresh attempt with another card is not answered with the old failure ([[cs-payment-system]]). The client gets a `202` immediately. When the webhook arrives, the booking service converts HELD to SOLD with a conditional update fenced by `hold_id`: if the hold had been released or any of its seats taken by another buyer, the update touches fewer rows than the hold has seats, so we roll back and refund (deep-dive 3). Checking only for zero rows would sell part of a group. Only after the inventory transaction commits do we emit BookingConfirmed through the outbox." },
        { t: "callout", kind: "interview", title: "Three-sentence summary", text: "Inventory lives in a relational database sharded by show; a hold is one conditional UPDATE that is atomic per shard and expires lazily and by sweeper; confirmation converts the hold to sold fenced by the hold id. Everything else, from the cached seat map to the waiting room, exists to keep traffic away from those few rows." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: preventing double-booking and managing holds",
      blocks: [
        { t: "p", text: "Two buyers click seat D12 within a millisecond of each other. Exactly one must win, and the loser must learn quickly. The seat state also has to move HELD to AVAILABLE when the buyer walks away. We compare four ways to make the claim atomic." },
        { t: "compare", title: "Concurrency control for seat claims", items: [
          { name: "Pessimistic row lock (SELECT ... FOR UPDATE, then UPDATE)", pros: ["Easy to reason about; the database serializes contenders", "Works naturally with multi-seat transactions in one shard", "No new infrastructure"], cons: ["Under heavy contention many transactions queue behind the lock holder; lock wait timeouts and deadlocks if seats are locked in inconsistent order", "A round trip between select and update extends lock hold time"], useWhen: "Moderate contention and engineers who prefer explicit locks. Lock seats in a consistent order (sorted seat id) to avoid deadlocks." },
          { name: "Conditional update (optimistic): UPDATE ... WHERE status AVAILABLE, check affected rows", pros: ["One statement, no separate read, shortest lock time: the row lock exists only during the statement", "Natural fit for a version column or status predicate; retries are cheap", "Same atomic effect as the pessimistic option for this access pattern"], cons: ["Under extreme contention many statements still fail and the client must retry or choose different seats", "Need a policy for partial multi-seat success (we roll back)"], useWhen: "Default. Contention is on the same rows, and the 'read' is just the predicate." },
          { name: "Redis lock per seat (SET key NX PX) in front of the database", pros: ["Very fast; keeps contention off the database", "TTL provides automatic expiry"], cons: ["A lock is not the truth: a client paused past its TTL can still write (see [[distributed-locks]]), so you still need fencing in the database", "A Redis failover can lose locks; two writers may both believe they hold the seat", "Two systems to keep consistent; extra failure modes"], useWhen: "As a throttle or pre-filter for very hot events, never as the only guard. Fencing with the hold id is mandatory." },
          { name: "Serialize per show with a single-writer queue", pros: ["No contention at all: one consumer applies hold requests in order", "Order is explicit and easy to audit; natural for fairness"], cons: ["Throughput bounded by one worker per show; a hot show's latency is the queue depth", "More moving parts and failure handling for the queue"], useWhen: "The very hottest events, where we want to apply requests at a controlled pace. This is what the waiting room effectively does one level up." }
        ] },
        { t: "p", text: "**Decision: conditional update in the show's shard, fenced by hold id, with a unique constraint as the last line of defense.** The conditional update gives atomic, short claims; overlapping multi-seat updates can still occasionally deadlock, so retry when the database aborts one. The uniqueness constraint on `booking_seats (show_id, seat_id)` guarantees that no bug can sell a seat twice. Redis, if used, is a performance pre-filter (a quick `seat is held` check before touching the database) and is never trusted for correctness." },
        { t: "h", text: "Isolation level matters" },
        { t: "p", text: "Under READ COMMITTED a conditional UPDATE is safe, because the row lock and the re-evaluation of the WHERE clause on the locked row version give the right semantics in PostgreSQL and MySQL/InnoDB. A different mistake is read-then-write in application code: `SELECT status` followed by `UPDATE ... SET status='HELD'` without a predicate allows two transactions to read AVAILABLE and both write. Even REPEATABLE READ in PostgreSQL would detect it only as a serialization failure on the second; under MySQL it can silently double write. The robust rule: **put the condition in the UPDATE itself and check the affected row count** ([[isolation-levels-mvcc]], [[transactions-acid]])." },
        { t: "h", text: "Expiring holds" },
        { t: "compare", title: "How holds expire", items: [
          { name: "Lazy expiry only (predicate checks hold_expires_at < now())", pros: ["Always correct: no job needed for safety", "Zero background work"], cons: ["The seat map shows stale HELD seats unless readers apply the same predicate", "No hook to notify the user or release payment-side state"], useWhen: "As the safety layer, always." },
          { name: "Sweeper job (batch update expired holds to AVAILABLE every few seconds)", pros: ["Keeps stored status accurate for counts and the cached seat map", "Can emit HoldExpired events and mark the hold row EXPIRED"], cons: ["A big batch on a hot shard competes with live traffic; need small batches and an index on expiry"], useWhen: "In addition to lazy expiry, for cleanliness and events." },
          { name: "Redis key expiry notifications or a delay queue", pros: ["Precise timing"], cons: ["Redis keyspace notifications are not guaranteed delivery; delay queues add another stateful system; neither can be the sole mechanism"], useWhen: "Optional enhancement for timely UI updates." }
        ] },
        { t: "p", text: "**Decision: lazy expiry as the correctness mechanism plus a sweeper as hygiene.** The hold's `hold_expires_at` is evaluated by the claim predicate itself, so even if the sweeper is down for an hour, a held-and-abandoned seat is claimable the moment it expires. The sweeper runs every few seconds, processes expired holds in small batches using the partial index, marks the `holds` row EXPIRED, publishes HoldExpired, and refreshes the cached seat map." },
        { t: "h", text: "The payment-during-expiry race" },
        { t: "p", text: "The user pays at minute 9:55; the hold expires at 10:00; the PSP takes 20 seconds. If the sweeper releases the seat at 10:00 and another buyer takes it at 10:01, our webhook at 10:15 finds the seat sold to someone else. Three policies reduce the problem. (1) On confirm, **extend the hold** by a bounded grace period (for example two minutes) so a payment in flight outlives the original timer. (2) When the webhook arrives and the fenced conversion fails, **automatically refund** and tell the user, with a clear message; this must be a tested path, not an apology. (3) Optionally, try to **re-acquire** the same seats if still available before refunding. The fence (`WHERE hold_id = :h`) is what makes outcome (2) clean: we never convert a seat that someone else now owns." },
        { t: "callout", kind: "warn", title: "Do not hold a database transaction open during payment", text: "Beginners sometimes keep `SELECT ... FOR UPDATE` open while the user types card details. With a ten-minute checkout this stalls the shard, and a crashed client leaves locks until the connection times out. The hold row with an expiry timestamp is the way to move a long-lived reservation out of a transaction and into data." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: the on-sale spike and the virtual waiting room",
      blocks: [
        { t: "p", text: "At 10:00 sharp, a million people press the buy button for 50,000 seats. Even a perfectly correct hold endpoint is a failure if the infrastructure collapses, because then nobody can buy and the incident goes on the news. The right framing: **the database can safely sustain perhaps a few hundred hold attempts per second on the hot shard; the world will send a million. Something must absorb the difference and be fair about it.**" },
        { t: "compare", title: "Options for handling the flood", items: [
          { name: "Scale out everything and let them all in", pros: ["Simple story; no user-visible queue"], cons: ["The contention is on the same few rows; more app servers do nothing for lock contention on one shard", "Cost for capacity used for minutes per year", "Everyone sees 'seat taken' repeatedly: a terrible experience and thousands of retry storms"], useWhen: "Never for a true on-sale. Fine for ordinary shows." },
          { name: "Rate limit and reject excess (HTTP 429)", pros: ["Protects the system cheaply"], cons: ["Unfair and chaotic: whoever refreshes fastest wins, rewarding bots; users retry and amplify load", "No sense of progress"], useWhen: "As a backstop behind the queue, not as the primary strategy." },
          { name: "Virtual waiting room: queue at the edge, admit at a controlled rate", pros: ["The backend sees a flat, chosen load regardless of how many fans arrive", "Ordered and fair (random or arrival-ordered); users see position and estimates, so they do not hammer refresh", "Admission tokens bind a user to a place and enable bot defenses"], cons: ["More components; the queue itself must handle a million users and must not be the thing that fails", "Policy debates: first-come vs lottery, per-person limits"], useWhen: "Any event whose demand exceeds supply by a large factor. This is our choice." }
        ] },
        { t: "p", text: "**Design of the waiting room.** It is a separate, horizontally scaled service, ideally at the CDN or edge ([[cdn]]) so that a million connections do not reach the origin. The structure:" },
        { t: "list", ordered: true, items: [
          "**Pre-queue window.** For several minutes before the sale starts, fans can join the waiting room. Arrival order within the window is **randomized** (assign a random position at the open instant), which removes the incentive to join at the exact millisecond and defuses the thundering herd at 10:00:00.",
          "**Join.** The client calls `POST /queue/join`; the service assigns a position, stores `(user/device, position, joined_at)` in Redis (a sorted set scored by position, or a counter plus a hash) and returns a signed **queue ticket**. The service is stateless besides Redis; a million joins spread over a five-minute pre-queue is about 3,300 writes per second, which we expect one Redis node to absorb (load test it).",
          "**Wait.** The client polls `GET /queue/status` with a long interval chosen by the server (jittered, 5 to 20 s, growing with position) or holds one SSE/WebSocket per user ([[realtime-comms]]). Polling with server-directed intervals is cheaper and robust across mobile networks. The page is served as a static asset from the CDN, with status calls the only dynamic traffic.",
          "**Admit.** A controller computes an **admission rate** from backend health and remaining inventory (for example target: at most 3,000 users concurrently in seat selection) and moves the next N positions to ADMITTED, issuing a signed `queue_token` valid for 15 minutes with the event id and user id inside (HMAC or JWT).",
          "**Enforce.** The gateway requires a valid token on seat-map, hold and booking calls for that event. Without it there is no way around the queue. Tokens are single-user (bound to a session or device fingerprint) so they cannot be traded.",
          "**Recycle.** When an admitted user buys, abandons, or their token expires, the controller counts them out of the concurrent-shoppers quota and admits more. When the event sells out, the queue flips to a sold-out page and everyone behind is released at once."
        ] },
        { t: "h", text: "Sizing the admission rate" },
        { t: "p", text: "From the estimate: 50,000 seats and an average booking of about 4 seats for this event is at most 12,500 successful bookings. If we let 3,000 users shop concurrently and the average shopping session lasts 3 minutes (180 s), the admission rate is 3,000 / 180 = about 17 users per second, and the throughput of bookings is limited by conversions: if 30% of admitted users complete a purchase, that is about 5 bookings per second, and 12,500 bookings take roughly 2,500 seconds (about 42 minutes). That is slower than most fans hope. Raising the concurrency to 10,000 shoppers brings it to 56 admissions per second and a sell-out in about 12 minutes, at 3x the backend pressure. The decision is a dial: choose the largest concurrency the inventory shard has been load tested to handle with p99 hold latency under 200 ms. In practice the dial is adjusted live by the controller based on observed p99 and error rate." },
        { t: "h", text: "Bots and scalpers" },
        { t: "list", ordered: false, items: [
          "**Identity and limits:** require login before queue entry; one queue ticket per account, device and payment instrument; a purchase limit per event (for example 6 tickets).",
          "**Challenges:** invisible risk scoring at join time, escalate suspicious clients to a challenge; proof-of-work on join for anonymous traffic.",
          "**Randomized ordering** removes the advantage of faster scripts at the start.",
          "**Token binding** to user and device stops queue-position resale.",
          "**Post-hoc detection:** analyze purchases for clusters of related accounts or payment instruments, cancel and refund flagged orders. Acknowledge that no defense is perfect; the goal is raising the cost for bots."
        ] },
        { t: "h", text: "Isolating the hot event" },
        { t: "p", text: "Give the on-sale event its own failure domain: a dedicated inventory shard, a dedicated Redis for its seat map and queue, and its own pool of inventory and booking service instances (bulkheads, see [[circuit-breaker-bulkhead]]). Pre-warm caches and connection pools, scale out stateless tiers ahead of time (autoscaling reacts too slowly to a 100x step, see [[auto-scaling]]), and put the seat-map and event page behind the CDN with very short TTLs and request coalescing so one origin fetch serves thousands of identical requests ([[cache-pitfalls]]). Other events stay on their own shards and are unaffected." },
        { t: "callout", kind: "tip", title: "General admission is simpler", text: "For general admission events with no seat map, inventory is a counter per ticket type. A hold becomes `UPDATE tiers SET held = held + :n WHERE show_id AND capacity - held - sold >= :n`. It is the same conditional-update idea with a single hot row, which is worth discussing as a contrast to [[cs-flash-sale]] where the counter lives in Redis." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: the seat map at scale, and idempotent confirmation",
      blocks: [
        { t: "h", text: "Serving the seat map without hitting the inventory database" },
        { t: "p", text: "Every user in selection mode wants a seat map that looks live. If 10,000 shoppers each refresh every 2 seconds, that is 5,000 reads per second on one show, all of them reading 50,000 rows. Serving that from the inventory shard would compete with the hold transactions we are protecting. The seat map is a **derived read model** ([[cqrs]])." },
        { t: "steps", title: "Seat map read path", items: [
          { title: "Compact snapshot", text: "For each show, keep one compact structure in Redis: a status byte per seat (AVAILABLE, HELD, SOLD) in a bitmap or a short string. 50,000 seats at one byte is 50 KB; two bits per seat would be about 12.5 KB. Layout (coordinates, price tiers) is static and cached separately at the CDN." },
          { title: "Update on change", text: "The inventory service, after a successful hold, confirm or release, updates the changed seats in the snapshot (best effort), and the sweeper refreshes expired holds. If an update is lost, a periodic full rebuild from the database (every 10 to 30 seconds) heals it." },
          { title: "Serve with short caching", text: "The API returns the snapshot with an ETag and `max-age=2`; conditional requests answer `304` when nothing changed. A CDN or an in-process cache coalesces identical requests, so the origin sees at most a handful of fetches per second per show regardless of users." },
          { title: "Push deltas for hot shows", text: "For on-sale events, push seat-change deltas over WebSocket or SSE so the map updates in place without polling. Deltas are hints; any click goes through the real hold, which is authoritative." },
          { title: "Treat availability as advisory", text: "A user may click a seat that was just taken. That is not a bug; the hold returns `409` with alternatives, and the UI refreshes. The design accepts a small number of stale clicks to avoid putting every viewer on the database." }
        ] },
        { t: "h", text: "Search and browse" },
        { t: "p", text: "Catalog data changes slowly relative to its read rate, so it lives in the relational system of record and is projected into a search index (Elasticsearch or OpenSearch, see [[search-engines]]) by change data capture. Queries filter by city, date range and category, and rank by popularity and proximity. Index lag of a few seconds is invisible. The index should store **coarse availability only** (for example sold-out flag, remaining seat bucket) and be updated from the BookingConfirmed and HoldExpired events; showing a precise seat count in search would drag search into the write path. A sold-out flag that is wrong for a few seconds just means one user clicks into a show and sees the truth." },
        { t: "h", text: "Idempotent confirmation: the same booking exactly once" },
        { t: "p", text: "Confirmation is where users double-click, networks retry, the PSP resends webhooks, and workers crash mid-flow. The goal is an exactly-once **effect** from at-least-once delivery ([[idempotency-exactly-once]], [[delivery-semantics]])." },
        { t: "list", ordered: true, items: [
          "**Client retries:** `POST /bookings` carries an `Idempotency-Key`. The booking table has `UNIQUE (user_id, idempotency_key)` and `UNIQUE (hold_id)`. A retry hits the unique constraint, and the service returns the original booking rather than creating another or charging again. If a retry arrives while the first is in progress, return the current state (`202 PENDING_PAYMENT`).",
          "**PSP idempotency:** the charge call uses the booking id plus an attempt number as the PSP idempotency key, so a retried charge request returns the original result ([[cs-payment-system]]). PSPs keep keys only for a limited time (Stripe may remove them after 24 hours), so later reconciliation looks the payment up instead of re-sending it.",
          "**Webhook duplicates:** deduplicate on the PSP's event id in a `processed_events` table inside the same transaction that converts the seats. The conversion is also naturally idempotent: `UPDATE ... WHERE hold_id = :h AND status = 'HELD'` affects zero rows on replay, and the booking state is CONFIRMED already.",
          "**Unknown payment status:** if the charge call times out, we do not know whether the card was charged. The booking stays PENDING_PAYMENT, we look the payment up at the PSP by the booking reference we attached (or re-send the identical request with the same key while the PSP still remembers it), and a reconciliation job resolves stragglers. We never release the seats until the payment status is known, or the grace window expires and we have an explicit refund path.",
          "**Crash between payment and seat conversion:** the webhook handler is re-driven by PSP retries and by a reconciler that scans PENDING_PAYMENT bookings older than a threshold and asks the PSP for the truth. The conversion is a single database transaction, so partial states do not exist.",
          "**Downstream effects** (tickets, emails) are driven by the outbox, which publishes BookingConfirmed exactly when the transaction commits; consumers dedupe by booking id so a duplicate event does not send two emails ([[outbox-pattern]])."
        ] },
        { t: "p", text: "**The booking as a saga.** Hold, pay, convert, notify is a small saga ([[saga-pattern]]): each step has a compensation (release hold, refund, mark failed). We choose orchestration in the booking service rather than choreography because the order and the compensations are simple and the state needs to be queryable by the user. We cannot enlist a PSP's HTTP API in a two-phase commit with our database, which is why the compensation (refund) must exist." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["Pressure", "What breaks", "Mitigation"], rows: [
          ["10x browse traffic", "Search and catalog databases", "CDN for static and show pages; cache search results for popular queries; replicas; the inventory DB is not in the browse path"],
          ["Hot on-sale (100x on one show)", "Lock contention on one shard, cache stampede on the seat map, thundering herd at T=0", "Waiting room with randomized order, dedicated shard and Redis, pre-warmed capacity, request coalescing ([[cache-pitfalls]])"],
          ["Many simultaneous hot shows (festival season)", "Shared shard now contains several hot shows", "Directory-based placement: hot shows get dedicated shards in advance; move shows between shards with a controlled cutover ([[resharding-hotspots]])"],
          ["Sweeper vs live traffic", "Large batch updates on the same rows", "Small batches, indexed on expiry, rate limited, lazy expiry covers correctness"],
          ["PSP slowness or outage", "Pending payments pile up, holds expire", "Grace extension, circuit breaker with a clear 'payments unavailable' state that does not take new holds, retries with jitter ([[retries-backoff-jitter]])"],
          ["Cache failure (Redis down)", "Seat map falls through to the database", "Serve a degraded map from replicas with longer TTLs; rate limit; hold endpoint stays correct because it never reads the cache"],
          ["Replica lag on read replicas", "Seat map shows a sold seat as available", "Acceptable: advisory only. The hold uses the primary"],
          ["Primary shard failure", "Holds and bookings on that shard fail", "Synchronous replica with automated failover; sold state and the pending booking written before the PSP call must commit synchronously; if holds alone commit asynchronously, losing a few seconds of them is safe because confirm is fenced and simply fails"]
        ], caption: "What breaks and what we do." },
        { t: "h", text: "Consistency choices summarized" },
        { t: "list", ordered: false, items: [
          "**Seat ownership:** strongly consistent, single-shard ACID, committed to a synchronous replica before acknowledging a booking.",
          "**Seat map and search:** eventually consistent and advisory; always revalidated by the hold.",
          "**Payment and booking:** at-least-once with idempotent consumers; reconciliation closes the gaps.",
          "**Waiting room:** best effort ordering; correctness does not depend on it, only fairness and load."
        ] },
        { t: "h", text: "Degrading gracefully" },
        { t: "p", text: "When the system is overloaded, shed in a deliberate order: first disable recommendations and non-essential widgets, then freeze seat-map push and fall back to polling with longer intervals, then lengthen waiting room admission intervals, and only as a last resort reject holds with a `503` and a retry hint. Never relax the correctness path. Overselling is far worse than slowness, because each oversold seat is an angry customer at the gate and a refund plus compensation, while slowness is merely a longer queue ([[timeouts-load-shedding]])." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why not the alternative"], rows: [
          ["Inventory store", "Relational, sharded by show_id", "Redis as the primary seat store", "Persistence and failover semantics are weaker; a lost lock or a replication gap would sell a seat twice. Redis is fine as a cache and for the queue, not for ownership"],
          ["Claim mechanism", "Conditional UPDATE with fencing hold id", "Distributed lock per seat", "A lock without fencing is unsafe under pauses and failover; the DB row is already a perfect lock"],
          ["Hold expiry", "Lazy predicate plus sweeper", "Only TTL keys in Redis", "Notifications are not guaranteed; correctness would depend on a non-durable timer"],
          ["Hot-event handling", "Waiting room, admission control", "Autoscale and absorb", "Contention is on rows, not CPU; users see repeated failures and retry storms"],
          ["Ordering in the queue", "Randomized within the pre-queue window", "Strict arrival order", "Strict order rewards bots and millisecond timing and creates a thundering herd at the exact open time"],
          ["Seat map consistency", "Cached, advisory, 2 s stale", "Always read the primary", "Browse traffic would overwhelm the shard we are trying to protect; the hold revalidates anyway"],
          ["Payment integration", "Async with webhooks, idempotent", "Synchronous charge inside the hold request", "A slow PSP would hold database resources and kill hold latency; unknown outcomes need a reconciliation path anyway"],
          ["Cross-shard bookings", "Not supported (one booking per show)", "Multi-show cart with 2PC", "Complexity for rare use; model as separate bookings with a combined payment, handled by a saga ([[distributed-transactions]])"]
        ], caption: "What we chose and what we gave up." },
        { t: "h", text: "Lottery or verified fan instead of a race" },
        { t: "p", text: "For extreme demand, some operators replace first-come-first-served with a **registration and lottery** phase: fans register in advance, a random subset is invited to buy, and only the invited can enter the sale. This shrinks the race to a size you choose (invited fans may still compete first-come-first-served, without a guaranteed ticket) and gives bots less leverage because accounts are checked ahead of time. It changes the product (you may not get a chance to buy at all), but from an engineering view it turns the spike into a scheduled, bounded workload. It is a valid answer to 'how would you make this fairer' and worth naming." },
        { t: "h", text: "Event sourcing the seat state" },
        { t: "p", text: "Modeling each seat as an append-only stream of events (Held, Released, Sold) gives a perfect audit trail and trivial rebuilding of the seat map ([[event-sourcing]]). The cost is complexity of snapshots and the need for per-seat optimistic concurrency on streams. For a seat that changes state a handful of times, the audit value is real but a conventional row plus an append-only `seat_events` table delivers most of it with much less machinery." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions",
      blocks: [
        { t: "h", text: "Two users click the same seat at the same instant. Walk me through exactly what happens." },
        { t: "p", text: "Both requests reach the inventory service and issue the conditional UPDATE to the show's shard. The database takes a row lock for the first statement; the second waits. When the first commits, the second re-evaluates its WHERE clause against the committed row (now HELD with a future expiry), matches zero rows, and the service returns `409` with the unavailable seat list and suggestions. Nothing was held for the loser, so no cleanup is needed. If the first user later abandons, the seat becomes claimable after expiry through the lazy predicate." },
        { t: "h", text: "What if the user's payment succeeds after the hold expired and someone else booked the seat?" },
        { t: "p", text: "The webhook's fenced conversion (`WHERE hold_id = :h AND status = 'HELD'`) affects fewer rows than the hold has seats (often zero), so the transaction rolls back. The booking service marks the booking FAILED_INVENTORY, issues a refund through the PSP with an idempotency key, notifies the user with an apology, and optionally offers equivalent seats. We reduce its frequency by extending holds on confirm and by choosing a hold length longer than typical payment latency, but we always implement the refund path because it will happen." },
        { t: "h", text: "How do you handle best-available seat selection (the user wants 3 adjacent seats)?" },
        { t: "p", text: "A seat allocator runs inside the inventory service: read the show's available seats from the snapshot, find contiguous runs in each row that satisfy the group size and preference (price tier, closeness to stage), and attempt to hold the best candidate with the same conditional UPDATE. If it fails because someone else grabbed a seat, pick the next candidate and retry a bounded number of times. The allocator is advisory computation on top of the same atomic primitive, so correctness is unchanged." },
        { t: "h", text: "How would you implement cancellations and refunds?" },
        { t: "p", text: "Cancel is another saga: set the booking CANCELLING, call the PSP refund with an idempotency key derived from the booking id, on confirmation convert seats from SOLD to AVAILABLE (and delete from `booking_seats` in the same transaction), emit BookingCancelled to update search and send notifications. Policy (refund percentage by time to show) is configuration. Re-listing a cancelled seat must go through the same inventory path so there is no second source of availability." },
        { t: "h", text: "How do you keep the seat map consistent for users in different regions?" },
        { t: "p", text: "Inventory is authoritative in the show's home region (shows are local to a city). Users anywhere read a cached snapshot from the nearest edge with a 2-second TTL, and every hold goes to the home region. This costs cross-region latency for holds for distant users (acceptable; most customers are local) and avoids multi-region writes to seat state ([[multi-region-architecture]])." },
        { t: "h", text: "How do you test the on-sale before the real thing?" },
        { t: "p", text: "Load test with a synthetic crowd that includes the waiting room, bots, retries and slow clients, at 2x the expected peak, against a production-shaped environment with the same shard and cache layout. Inject failures: kill a Redis node, add 200 ms latency to the PSP, fail over the primary mid-test. Verify invariants with a checker that scans for any seat that appears in two bookings (it must be impossible) and any hold that outlives its expiry by more than the sweeper interval. Also rehearse the runbook: manual admission rate changes, enabling the sold-out page, shifting the event to a standby shard." },
        { t: "h", text: "Why not let the database handle the queue too?" },
        { t: "p", text: "A million clients polling a position cannot live in the transactional inventory database; the queue is a separate ephemeral system whose failure should degrade fairness, not correctness. Keeping it separate also lets it live at the edge, where its traffic never reaches the origin." }
      ]
    },
    {
      id: "sde2-bar",
      title: "The SDE-2 bar",
      blocks: [
        { t: "table", head: ["Area", "Adequate", "Strong"], rows: [
          ["Estimation", "Computes bookings per second", "Derives concurrent holds with Little's law, shows normal load is small, and quantifies the flash on-sale as 20 fans per seat to justify admission control"],
          ["Double-booking", "Says 'use a transaction' or 'use a lock'", "Compares row lock, conditional update, Redis lock and serialization; picks a conditional UPDATE with row-count check, explains fencing, adds a uniqueness constraint as the last guard"],
          ["Holds", "Mentions a timer", "Holds stored as data with expiry, lazy predicate plus sweeper, grace extension for in-flight payment, and the pay-after-expiry race with refund path"],
          ["Sharding", "Shards by seat or user", "Shards by show so a hold is a single-shard transaction; dedicated shards for hot shows; explains why not user id"],
          ["Spike handling", "Autoscaling and caching", "Virtual waiting room with randomized order, signed tokens, admission-rate control from backend health, bot defenses, isolation of the hot event"],
          ["Read path", "Reads from the database", "Cached compact seat snapshot, ETag and coalescing, advisory availability revalidated by the hold, search index with coarse availability"],
          ["Payments", "Calls the PSP after the hold", "Idempotency keys end to end, webhook dedupe, unknown-status handling, reconciliation, outbox, booking as a saga with compensation"]
        ], caption: "Strong versus adequate answers." },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "Read-then-write seat claiming in application code without a conditional predicate.",
          "Holding an open database transaction or lock for the duration of checkout.",
          "A Redis lock presented as the only protection with no fencing or database constraint.",
          "No answer for what happens when payment succeeds after the hold expired.",
          "Treating the flash sale as a pure scaling problem and ignoring row contention and fairness.",
          "Using the seat map cache as the source of truth for holds.",
          "Sharding by user id, so a single hold becomes a distributed transaction.",
          "No idempotency on booking confirmation or webhooks."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second version", text: "Inventory in a relational DB sharded by show. A hold is one conditional UPDATE (AVAILABLE or expired-hold) with an affected-rows check, storing a hold id and expiry; expiry is lazy by predicate and cleaned by a sweeper. Confirmation is a saga: extend hold, charge the PSP with an idempotency key, apply the webhook idempotently, convert HELD to SOLD fenced by hold id, refund if the fence fails. Browse is cache and search index; the seat map is an advisory snapshot. On-sales go through a randomized virtual waiting room that admits users at a rate the hot shard can sustain, with signed tokens and bot controls, on isolated capacity." }
      ]
    }
  ],
  takeaways: [
    "On a normal day ticketing is small: 230 bookings per second at peak and 90 GB of seat rows. The hard part is correctness of each seat and the 100x spike on a single event, not raw volume.",
    "Make the seat claim one conditional UPDATE (WHERE status is AVAILABLE or the old hold has expired) and check the affected row count; never read then write in application code.",
    "Store holds as data with an expiry timestamp and a hold id used as a fencing token; expire lazily through the claim predicate and clean up with a sweeper, so correctness does not depend on any timer.",
    "Never keep a database transaction open while the user pays. The hold row replaces the long lock, and a bounded grace extension protects payments in flight.",
    "Shard inventory by show_id so a multi-seat hold is a single-shard ACID transaction; give hot shows dedicated shards and caches.",
    "For on-sales, meter demand with a virtual waiting room: randomized order in a pre-queue window, signed admission tokens, an admission rate tied to backend health, and bot defenses. Rate limiting alone is unfair and invites retry storms.",
    "The seat map is a cached, advisory read model; the hold endpoint revalidates against the primary, so staleness costs a clean 409, never an oversold seat.",
    "Booking is a saga with idempotency at every hop (client key, PSP key, webhook event id, unique constraints), reconciliation for unknown payment status, and a tested refund path for pay-after-expiry."
  ],
  interviewQuestions: [
    { q: "Design a movie or concert ticket booking system that never double-books a seat.", level: "SDE-2", hint: "Start with the conditional update and the hold with expiry, then add caching and the waiting room.", answer: ["Relational inventory sharded by show_id; hold = conditional UPDATE with expiry and hold id, all-or-nothing in one shard transaction.", "Lazy expiry via predicate plus sweeper; unique constraint on booking_seats(show_id, seat_id) as the last guard.", "Confirm via saga: extend hold, charge with an idempotency key, apply webhook idempotently, convert fenced by hold id, refund on failure.", "Seat map cached and advisory; search index for browse; waiting room for hot on-sales."] },
    { q: "A million fans try to buy 50,000 tickets at 10:00. How do you design for it?", level: "SDE-2", hint: "The bottleneck is row contention and fairness, not CPU.", answer: ["Virtual waiting room at the edge with a randomized pre-queue ordering, signed admission tokens and an admission rate sized from backend capacity.", "Dedicated shard, cache and service pool for the event; pre-warm; CDN with request coalescing for static and seat-map data.", "Bot defenses: login required, per-account limits, challenges, token binding, post-hoc detection.", "Degradation order and a sold-out page when inventory is exhausted."] },
    { q: "Compare pessimistic locking, optimistic concurrency and a Redis lock for seat holds.", level: "SDE-2", hint: "What does each give up, and what happens on a pause or failover?", answer: ["Pessimistic row lock: simple, serialized, but longer lock hold and deadlock risk if seat order is inconsistent.", "Conditional update / version: shortest lock time, one statement, retry on failure; default for this workload.", "Redis lock: fast but not authoritative; without fencing a paused client can write after expiry and failover can lose locks; use only as a pre-filter.", "Whatever the choice, keep a database uniqueness constraint as the final guard."] },
    { q: "The user's payment succeeded, but the hold had expired and the seat was sold. What do you do?", level: "SDE-2", hint: "Think fencing and compensation.", answer: ["The fenced conversion (WHERE hold_id = :h AND status='HELD') matches fewer rows than the hold has seats and is rolled back, so no double sale and no partial sale.", "Mark the booking failed for inventory reasons and refund with an idempotency key; notify the user and offer alternatives.", "Reduce frequency by extending the hold on confirm and choosing a hold length above typical payment latency; but always build and test the refund path."] },
    { q: "How do you keep the seat map fast and mostly accurate for thousands of concurrent viewers?", level: "SDE-2", hint: "Derived read model, caching and revalidation at hold time.", answer: ["Compact per-show snapshot in Redis, updated on holds, confirms and expiries, rebuilt periodically from the database.", "ETag with max-age of a couple of seconds, CDN or in-process request coalescing, optional push deltas for hot shows.", "Availability is advisory; clicks go through the authoritative hold which returns 409 with suggestions."] }
  ],
  quiz: [
    { q: "Your hold code does `SELECT status FROM seats WHERE id=D12` in the application and, if AVAILABLE, runs `UPDATE seats SET status='HELD' WHERE id=D12`. Under load you find a few seats held by two users. What is the fix?", options: ["Add a Redis cache in front to make the select faster", "Move the condition into the UPDATE (WHERE status='AVAILABLE') and check the affected row count", "Increase the transaction timeout", "Run the select with a stronger consistency level on a replica"], answer: 1, explain: "Between the select and the unconditional update, another transaction can change the row, so both pass the check. A conditional UPDATE makes the check and the change one atomic statement guarded by the row lock. Caching or replicas make the race window larger, not smaller." },
    { q: "Why is a Redis SET NX PX lock per seat, with no other protection, unsafe for seat ownership?", options: ["Redis cannot store seat identifiers", "A client paused beyond the TTL may still write, and a failover can lose the lock, so two buyers can both believe they own the seat", "NX is not atomic", "Redis locks cannot expire"], answer: 1, explain: "Locks with TTLs are leases: a stalled process can resume after expiry and act on stale authority, and asynchronous replication can drop a lock on failover. Safety needs a fencing token checked by the database, plus a uniqueness constraint. SET NX is atomic and does expire, which is why it works as a pre-filter." },
    { q: "Why shard the show_seats table by show_id rather than by user_id?", options: ["Show ids are smaller than user ids", "It spreads load evenly under any traffic pattern", "It makes the seat map cache unnecessary", "A multi-seat hold touches seats of one show, so it stays a single-shard transaction; user sharding would scatter seats and require distributed transactions"], answer: 3, explain: "Atomic all-or-nothing holds need all rows of the show on one shard. The cost is hot shards for popular shows, handled by dedicated placement and admission control. Sharding by show does not spread load evenly; that is exactly the hotspot trade-off." },
    { q: "During a flash on-sale you add 50 more API servers but hold latency still spikes and many holds time out. What is the most likely root cause?", options: ["Contention on the same inventory rows and shard; more stateless servers cannot reduce row lock contention", "The CDN is misconfigured", "TLS handshakes are slow", "The seat map snapshots are too large"], answer: 0, explain: "The bottleneck is the few thousand rows and the shard that owns them. Scaling the stateless tier only forwards more concurrent writers to the same rows. The fix is to meter demand (waiting room) so the shard sees a sustainable arrival rate." },
    { q: "A user's PSP charge request times out. What should the booking service do with the held seats?", options: ["Release the seats immediately and tell the user to retry", "Assume success and mark the booking confirmed", "Keep the booking PENDING_PAYMENT, check the outcome with the PSP and let reconciliation resolve it, extending the hold within a bounded grace", "Charge the card again to be sure"], answer: 2, explain: "A timeout means unknown, not failed. Releasing may sell the seat to someone else after the user was charged; assuming success may confirm unpaid seats; charging again risks a double charge unless the idempotency key is reused. Look the payment up and reconcile." },
    { q: "Why randomize queue positions in a pre-queue window instead of strict arrival order?", options: ["It is cheaper to implement", "It removes the advantage of scripts that join at the exact opening millisecond and avoids a thundering herd at T=0", "Strict order violates payment regulations", "Random positions make the queue shorter"], answer: 1, explain: "Strict order rewards the fastest connection, which means bots, and concentrates a million joins in one instant. Randomizing within a window makes arrival time irrelevant for people who show up in the window and spreads load. The queue length is unchanged." },
    { q: "The sweeper that releases expired holds crashes for an hour. What is the impact on correctness?", options: ["Expired seats can never be sold again", "Double bookings become likely", "None for correctness: the claim predicate treats an expired hold as available; only the cached counts and events are stale until the sweeper returns", "All active holds are lost"], answer: 2, explain: "Lazy expiry in the UPDATE predicate means that the sweeper is hygiene, not a safety mechanism. The seat map snapshot and sold-out flags may be stale, and HoldExpired events are delayed, but no seat is oversold." }
  ],
  flashcards: [
    { front: "What is a safe way to claim a seat in SQL?", back: "A single conditional UPDATE: SET status=HELD WHERE seat is AVAILABLE or its hold expired, then check the affected row count. Never read-then-write in application code." },
    { front: "Why store hold_id on the seat row?", back: "It is a fencing token: only the holder of the matching hold id can convert the seat to SOLD, so a stale or expired holder cannot overwrite a newer owner." },
    { front: "Why use lazy expiry plus a sweeper?", back: "Lazy expiry (predicate hold_expires_at < now()) makes correctness independent of any timer; the sweeper keeps counts, caches and events accurate." },
    { front: "Why shard seat inventory by show_id?", back: "All seats of a multi-seat hold live on one shard, so the hold is a single-node ACID transaction. Cost: hot shows become hot shards, handled by dedicated placement." },
    { front: "What does a virtual waiting room do?", back: "It absorbs a flood at the edge, orders users (randomized in a pre-queue window), and admits them at a controlled rate with signed tokens so the backend sees a flat, sustainable load." },
    { front: "How is the seat map served at scale?", back: "A compact per-show snapshot in Redis, refreshed on changes and periodically rebuilt, served with an ETag and a 2 s TTL; availability is advisory and the hold revalidates." },
    { front: "What if payment succeeds after the hold expired and the seat was resold?", back: "The fenced conversion updates fewer rows than the hold has seats and rolls back, so there is no double sale. Mark the booking failed, refund idempotently, notify, offer alternatives." },
    { front: "How many concurrent holds at 230 bookings per second and a 10 minute hold?", back: "Little's law: 230 x 600 = 138,000 holds, about 345,000 seats at 2.5 seats each, roughly 0.04% of the 900 million seat rows." },
    { front: "Why must you not keep a DB transaction open during checkout?", back: "It holds locks for minutes, stalls the shard and leaks on client crashes. Store the reservation as a hold row with an expiry instead." },
    { front: "What makes confirmation idempotent?", back: "Unique constraints on (user_id, idempotency_key) and hold_id, a PSP idempotency key per payment attempt, webhook dedupe by event id, and a conversion update that is a no-op on replay." }
  ],
  resources: [
    { title: "Hello Interview: Design Ticketmaster", url: "https://www.hellointerview.com/learn/system-design/problem-breakdowns/ticketmaster", type: "article", author: "Hello Interview", why: "A practitioner breakdown of seat reservation and the waiting room; compare its lock and queue choices with the ones here.", free: true },
    { title: "How to do distributed locking", url: "https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html", type: "article", author: "Martin Kleppmann", why: "The clearest argument for fencing tokens; apply it to why a Redis seat lock needs a database check.", free: true },
    { title: "Cloudflare Waiting Room documentation", url: "https://developers.cloudflare.com/waiting-room/", type: "docs", author: "Cloudflare", why: "See how a production waiting room describes queueing, session tokens and traffic thresholds.", free: true },
    { title: "PostgreSQL: Explicit Locking", url: "https://www.postgresql.org/docs/current/explicit-locking.html", type: "docs", author: "PostgreSQL Global Development Group", why: "Row-level locks, SELECT FOR UPDATE and SKIP LOCKED, the primitives behind seat claims.", free: true },
    { title: "Stripe: Idempotent requests", url: "https://docs.stripe.com/api/idempotent_requests", type: "docs", author: "Stripe", why: "The canonical description of idempotency keys for safe payment retries.", free: true }
  ],
  viz: ["estimation-calculator"],
  checked: '2026-12-13',
  sources: [
    { title: "PostgreSQL: Transaction Isolation", url: "https://www.postgresql.org/docs/current/transaction-iso.html", supports: "Read Committed re-checks an UPDATE's WHERE clause on the newly committed row; Repeatable Read raises a serialization error" },
    { title: "MySQL 8.4: Consistent Nonlocking Reads", url: "https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html", supports: "InnoDB's snapshot applies to SELECT, not to UPDATE or DELETE" },
    { title: "How to do distributed locking (Martin Kleppmann)", url: "https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html", supports: "A paused client can act after its lease expired; storage-side fencing is needed" },
    { title: "Redis: Distributed locks", url: "https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/", supports: "Asynchronous replication means failover can let two clients hold the same lock" },
    { title: "Redis keyspace notifications", url: "https://redis.io/docs/latest/develop/pubsub/keyspace-notifications/", supports: "Notifications are fire-and-forget and expired events can be delayed" },
    { title: "Cloudflare Waiting Room: scheduled events", url: "https://developers.cloudflare.com/waiting-room/additional-options/create-events/", supports: "A pre-queue that is shuffled randomly when the event starts" },
    { title: "Stripe: Idempotent requests", url: "https://docs.stripe.com/api/idempotent_requests", supports: "Saved result replayed for the same key, parameters compared, keys removable after 24 hours" },
    { title: "Ticketmaster: Weekends with Adele registration", url: "https://discover.ticketmaster.com/adele-vegas/", supports: "Registration with random selection of fans, unique access codes and no guarantee of tickets" }
  ]
});
