SDH.addTopic({
  id: "cs-hotel-booking",
  track: "case-studies",
  kind: "case-study",
  title: "Design Airbnb / Hotel Booking",
  subtitle: "Search millions of rooms by place and dates, and never promise the same room-night twice.",
  level: 3,
  minutes: 55,
  importance: 2,
  tags: ["airbnb", "hotel-booking", "inventory", "availability-calendar", "double-booking", "search", "payments", "cancellation"],
  prereqs: ["transactions-acid", "search-engines", "caching-fundamentals", "geospatial-indexing"],
  related: ["cs-ticket-booking", "cs-payment-system", "cs-proximity-service", "isolation-levels-mvcc", "change-data-capture", "saga-pattern", "idempotency-exactly-once", "cqrs", "replication-lag-patterns", "sharding-partitioning"],
  summary: "A booking platform sells room-nights: a capacity of each room type on each calendar date. The design combines a geo and date-range search that is allowed to be slightly stale, a strongly consistent inventory service that prevents overbooking with a single conditional update across the stay, and a reservation lifecycle with holds, payment authorization and capture, and policy-driven cancellation.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "We are designing a platform in the style of Airbnb or Booking.com. Hosts and hotels list properties with room types (or a single unique home), set prices and availability per date, and guests search by location and dates, view details and reviews, and book. The platform must take payment, confirm, and handle cancellations and changes." },
        { t: "p", text: "The unit being sold is not 'a room' but a **room-night**: one unit of capacity on one calendar date. A three-night stay consumes three of them, and they must all be available together. That shape drives the design. Search asks 'which places have capacity on every date of this range', which is expensive to compute for millions of places, while booking asks 'decrement capacity on each of these dates, atomically, never below zero', which needs strong consistency. The two questions have opposite requirements and belong in different systems." },
        { t: "callout", kind: "note", title: "Contrast with ticketing", text: "[[cs-ticket-booking]] sells distinct seats for one show and spikes violently. Hotel booking sells countable capacity across date ranges, with a long booking horizon, moderate write rates and very heavy search. Overbooking is sometimes deliberate in hotels and never acceptable for a unique home." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "Search by location, check-in, check-out, guests, with filters (price, type, amenities, rating) and map view", "Only places available for every night of the range"],
          ["Functional", "View property details, photos, reviews and the price for the dates", "Price computed per night plus fees and taxes"],
          ["Functional", "Reserve: hold inventory, collect payment, confirm", "Instant book; request-to-book is a variant"],
          ["Functional", "Hosts manage listings, calendar, prices, blocks, and external calendar sync", "Calendar is per date"],
          ["Functional", "Cancel or modify with policy-based refunds", "Releases inventory"],
          ["Functional", "Reviews after a completed stay, one per booking", "Moderation out of scope"],
          ["Non-functional", "No double booking of a unit; overbooking only if a hotel configures it", "Strong consistency on inventory"],
          ["Non-functional", "Search p99 under 500 ms; booking under 2 s excluding bank redirects", "Search may be seconds stale"],
          ["Non-functional", "High availability for search (99.99%); booking 99.95%", "Degrade search features before booking"],
          ["Non-functional", "Payments correct and auditable", "Authorize, capture, refund"]
        ], caption: "Requirements." },
        { t: "h", text: "Out of scope" },
        { t: "list", ordered: false, items: [
          "Messaging between host and guest, identity verification and trust and safety.",
          "Channel manager integrations beyond mentioning calendar sync.",
          "Recommendation models and ad placement.",
          "Host payouts in depth (a ledger posting and scheduled transfer, see [[cs-payment-system]]).",
          "Loyalty programmes, group bookings and multi-room itineraries across properties."
        ] },
        { t: "h", text: "Clarifying questions" },
        { t: "list", ordered: false, items: [
          "Hotels with many identical rooms, unique homes, or both? (Both: a unique home is a room type with capacity 1.)",
          "Is overbooking allowed for hotels? (A configurable limit, for example 105%, off by default.)",
          "Instant booking or host approval? (Instant by default.)",
          "How far ahead can guests book? (Up to 12 months.)",
          "Do we charge at booking or at check-in? (Authorize at booking, capture per policy.)"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **1 million properties** with on average **5 room types** (a unique home has one), so **5 million room types**; calendars go **365 days** ahead; **10 million daily active users** each running **10 searches**; **500,000 bookings per day** with an average **3 nights**; peak **3x** for search and **10x** for bookings (holiday releases and sales); **100 B** per inventory row." },
        { t: "calc", title: "Hotel booking: search, bookings, inventory size", lines: [
          { label: "Searches per day", expr: "1e7 x 10", result: "1e8" },
          { label: "Average search QPS", expr: "1e8 / 86,400", result: "~1,160 /s" },
          { label: "Peak search QPS (3x)", expr: "1,160 x 3", result: "~3,500 /s" },
          { label: "Average booking rate", expr: "5e5 / 86,400", result: "~5.8 /s" },
          { label: "Peak booking rate (10x)", expr: "5.8 x 10", result: "~58 /s" },
          { label: "Inventory rows touched per day", expr: "5e5 bookings x 3 nights", result: "1.5e6 updates/day = ~17 /s average" },
          { label: "Inventory rows", expr: "5e6 room types x 365 days", result: "1.825e9 rows" },
          { label: "Inventory table size", expr: "1.825e9 x 100 B", result: "~182 GB (before indexes and replicas)" },
          { label: "Search-to-booking ratio", expr: "1e8 / 5e5", result: "200 searches per booking" },
          { label: "Availability bitmap for all listings", expr: "5e6 x 365 bits", result: "~230 MB (5e6 x 46 B)" },
          { label: "Booking records per year (3 KB)", expr: "5e5 x 365 x 3 KB", result: "~550 GB/year" },
          { label: "Photo storage", expr: "5e6 room types x 10 photos x 300 KB", result: "~15 TB (object storage plus CDN)" }
        ], note: "Assumptions: 1M properties, 5 room types each, 365-day horizon, 10M DAU with 10 searches, 500k bookings per day at 3 nights, 100 B inventory rows. Photo sizes and counts are assumed for order of magnitude." },
        { t: "viz", id: "estimation-calculator", caption: "Double the booking volume and note that bookings remain tiny next to search: design effort goes to search for load and to inventory for correctness." },
        { t: "h", text: "What the numbers tell us" },
        { t: "list", ordered: false, items: [
          "**Search is 200 times the booking rate.** It gets caches, a search index and replicas; booking gets a small, strict, transactional core.",
          "**Booking writes are trivial (about 58 per second at peak).** A sharded relational database handles this easily; we choose it for constraints, not speed.",
          "**The inventory table is large but modest (about 180 GB)** and highly partitionable by property, with old dates archived.",
          "**A date-availability bitmap for every listing is about 230 MB.** Availability can be kept in memory on search nodes, which changes how we design search (deep-dive 2).",
          "**Photos dominate storage** and belong in object storage behind a CDN, never in the database ([[object-storage]], [[cdn]])."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "REST over HTTPS. Browsing is public and cacheable; reservation, payment and review calls need authentication ([[authn-authz]]) and an `Idempotency-Key` ([[idempotency-exactly-once]]). Dates are plain calendar dates in the property's local time zone, and a stay is the **half-open range** `[check_in, check_out)`: checking out on the 15th frees the 15th for the next guest." },
        { t: "table", head: ["Endpoint", "Purpose", "Notes"], rows: [
          ["GET /v1/search?lat=&lng=&radius=&check_in=&check_out=&guests=&filters&cursor=", "Available listings with total price", "Cursor pagination; results may be slightly stale"],
          ["GET /v1/listings/{id}?check_in=&check_out=", "Details, live price and availability", "Price quote id returned"],
          ["POST /v1/reservations", "Hold inventory and start payment", "Idempotent; returns hold expiry"],
          ["POST /v1/reservations/{id}/confirm", "Finalize after payment authorization", "Idempotent"],
          ["POST /v1/reservations/{id}/cancel", "Cancel with policy refund", "Returns refund breakdown"],
          ["PUT /v1/host/listings/{id}/calendar", "Set price and availability by date range", "Optimistic version; host only"],
          ["POST /v1/bookings/{id}/reviews", "Review a completed stay", "One per booking"]
        ], caption: "Core endpoints." },
        { t: "code", lang: "json", caption: "POST /v1/reservations   (Idempotency-Key: 4e1d...)", code: `{
  "room_type_id": "rt_551",
  "check_in": "2026-12-20",
  "check_out": "2026-12-23",
  "units": 1,
  "guests": 2,
  "quote_id": "q_7ac1",
  "payment_method_token": "pm_tok_90"
}

201 Created
{
  "reservation_id": "res_8842",
  "state": "PENDING_PAYMENT",
  "nights": 3,
  "total_minor": 1560000,
  "currency": "INR",
  "hold_expires_at": "2026-12-13T12:15:00Z",
  "cancellation_policy": "flexible"
}

409 Conflict
{ "error": "NOT_AVAILABLE", "unavailable_dates": ["2026-12-22"], "alternatives": ["rt_552"] }` },
        { t: "p", text: "The `quote_id` pins the price breakdown (nightly rates, fees, taxes, discounts) for a few minutes. If rates change after the quote expires, the server returns `409 PRICE_CHANGED` with the new total for the guest to accept. Other errors: `422` invalid date range (checkout not after check-in, beyond horizon, minimum-stay rule), `410` hold expired, `429` rate limited. Search uses cursor pagination over a stable ranking snapshot ([[api-design-best-practices]])." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage choices",
      blocks: [
        { t: "p", text: "Inventory, reservations and payments are relational: they need transactions, constraints and conditional updates ([[transactions-acid]]). Listing search lives in a search index. Photos live in object storage. Reviews can live in a relational or document store." },
        { t: "code", lang: "sql", caption: "Core schema.", code: `CREATE TABLE properties (
  property_id BIGINT PRIMARY KEY, host_id BIGINT, name VARCHAR(200),
  lat DOUBLE, lng DOUBLE, city_id INT, timezone VARCHAR(40), policy_id INT
);
CREATE TABLE room_types (
  room_type_id BIGINT PRIMARY KEY, property_id BIGINT NOT NULL,
  name VARCHAR(100), capacity_guests SMALLINT, total_units INT NOT NULL
);
CREATE TABLE room_inventory (
  room_type_id BIGINT NOT NULL,
  stay_date    DATE   NOT NULL,
  property_id  BIGINT NOT NULL,
  total_units  INT NOT NULL,       -- sellable today (host blocks reduce this)
  reserved     INT NOT NULL DEFAULT 0,
  price_minor  BIGINT NOT NULL,
  min_stay     SMALLINT NOT NULL DEFAULT 1,
  version      INT NOT NULL DEFAULT 0,
  PRIMARY KEY (room_type_id, stay_date),
  CHECK (reserved >= 0 AND reserved <= total_units)
);
CREATE TABLE reservations (
  reservation_id CHAR(26) PRIMARY KEY,
  user_id BIGINT NOT NULL, property_id BIGINT NOT NULL, room_type_id BIGINT NOT NULL,
  check_in DATE NOT NULL, check_out DATE NOT NULL, units INT NOT NULL,
  state VARCHAR(20) NOT NULL,      -- PENDING_PAYMENT, CONFIRMED, CHECKED_IN, COMPLETED, CANCELLED, FAILED, EXPIRED
  total_minor BIGINT NOT NULL, currency CHAR(3) NOT NULL,
  hold_expires_at TIMESTAMP NULL, payment_id CHAR(26) NULL,
  idempotency_key VARCHAR(64) NOT NULL, version INT NOT NULL DEFAULT 0,
  UNIQUE (user_id, idempotency_key)
);
CREATE TABLE reviews (
  reservation_id CHAR(26) PRIMARY KEY,   -- one review per stay
  property_id BIGINT NOT NULL, rating SMALLINT CHECK (rating BETWEEN 1 AND 5),
  text TEXT, created_at TIMESTAMP
);` },
        { t: "p", text: "The `CHECK (reserved <= total_units)` constraint is the backstop: even a buggy code path cannot push a date past capacity. A hotel that allows overbooking uses `total_units` set to the sellable number (for example 105 for a 100-room hotel), so the constraint still holds and the policy is visible in data. When a host blocks dates, `total_units` drops; a block that would fall below `reserved` is rejected." },
        { t: "h", text: "Why one row per room type per date" },
        { t: "compare", title: "Inventory representation", items: [
          { name: "Row per room type per date with counters", pros: ["Range check and decrement is one conditional update over N rows", "Price and restrictions live on the same row", "Works for hotels and unique homes alike"], cons: ["Many rows (about 1.8 billion); pre-generation and archiving jobs"], useWhen: "Default. Our choice." },
          { name: "Store bookings as date ranges and check overlaps", pros: ["Compact: only booked ranges stored", "PostgreSQL exclusion constraint on a daterange can forbid overlaps for a unique unit"], cons: ["Works naturally only for capacity 1; with N units you need counting overlaps, which is harder to constrain", "Per-date price needs a separate table"], useWhen: "Unique-home-only marketplaces; see range types in PostgreSQL." },
          { name: "Bitmap per listing (one bit per night)", pros: ["Tiny and extremely fast to intersect"], cons: ["No counts above one; concurrency control on a whole bitmap; not a source of truth"], useWhen: "As a derived search accelerator only." }
        ] },
        { t: "h", text: "Sharding" },
        { t: "p", text: "Shard inventory and reservations by **property_id**. All rows needed for a booking (every night of the stay for a room type) are on one shard, so the reservation is a single local transaction. `UNIQUE (user_id, idempotency_key)` is therefore enforced per shard only; that still dedupes retries, because a retried request names the same room type and reaches the same shard, but it cannot catch a key reused for a different property. Put the shard number in `reservation_id` so confirm and cancel can be routed. Guest history (bookings by user) is a secondary view maintained from events. A popular city does not concentrate on one shard because property ids are hashed ([[sharding-partitioning]], [[consistent-hashing]]). Old dates are archived by partitioning on `stay_date`." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "h", text: "Version 1" },
        { t: "p", text: "One database. Search does a join across properties and inventory with `HAVING COUNT(*) = nights`, filtered by a latitude-longitude box. Booking runs a transaction. It is correct and will serve a small catalog, but search aggregates over millions of rows on every request and competes with bookings." },
        { t: "h", text: "Version 2: split search from booking" },
        { t: "list", ordered: true, items: [
          "A **search service** backed by an inverted index with geo support ([[search-engines]]) holds listing attributes and a compact availability representation.",
          "An **inventory service** owns `room_inventory` and is the only writer. A **reservation service** orchestrates hold, payment and confirmation.",
          "**Change data capture** ([[change-data-capture]]) streams inventory and listing changes into Kafka, and indexers update the search index and caches."
        ] },
        { t: "h", text: "Version 3: production" },
        { t: "list", ordered: true, items: [
          "A **pricing service** computes nightly rates (host base price, weekend, seasonal, demand-based) and writes them to the inventory rows or a rate table.",
          "A **calendar sync** worker imports external iCal-style feeds, because hosts list on several sites.",
          "**Payment service** handles authorization, capture and refunds ([[cs-payment-system]]).",
          "CDN and cache layers for detail pages and photos, and notification workers."
        ] },
        { t: "diagram", caption: "Full architecture. Search is derived and eventually consistent; inventory is authoritative.", dir: "LR", nodes: [
          { id: "g", label: "Guest app", kind: "client" },
          { id: "h", label: "Host console", kind: "client" },
          { id: "cdn", label: "CDN", kind: "cdn", sub: "photos, pages" },
          { id: "gw", label: "API gateway", kind: "gateway" },
          { id: "ss", label: "Search service", kind: "service" },
          { id: "es", label: "Search index", kind: "search", sub: "geo + facets" },
          { id: "rs", label: "Reservation service", kind: "service" },
          { id: "inv", label: "Inventory service", kind: "service" },
          { id: "db", label: "Inventory + bookings", kind: "db", sub: "sharded by property" },
          { id: "pay", label: "Payment service", kind: "service" },
          { id: "price", label: "Pricing service", kind: "service" },
          { id: "kf", label: "Kafka", kind: "stream", sub: "CDC + events" },
          { id: "idxr", label: "Indexer", kind: "worker" },
          { id: "os", label: "Object storage", kind: "storage" }
        ], edges: [
          { from: "g", to: "cdn" },
          { from: "cdn", to: "os" },
          { from: "g", to: "gw" },
          { from: "h", to: "gw", label: "calendar" },
          { from: "gw", to: "ss", label: "search" },
          { from: "ss", to: "es" },
          { from: "gw", to: "rs", label: "reserve" },
          { from: "rs", to: "inv", label: "hold / release" },
          { from: "rs", to: "pay", label: "authorize / capture" },
          { from: "inv", to: "db", label: "conditional update" },
          { from: "price", to: "db", label: "rates" },
          { from: "db", to: "kf", label: "CDC", dashed: true },
          { from: "kf", to: "idxr", dashed: true },
          { from: "idxr", to: "es", label: "update", dashed: true }
        ] },
        { t: "h", text: "Core flow 1: search" },
        { t: "sequence", caption: "Geo and attribute filtering in the index, then a verification pass on the small result set.", actors: [{ id: "g", label: "Guest" }, { id: "s", label: "Search service" }, { id: "e", label: "Search index" }, { id: "c", label: "Availability cache" }, { id: "p", label: "Pricing" }], steps: [
          { from: "g", to: "s", text: "GET /search?geo, dates, guests" },
          { from: "s", to: "e", text: "geo filter + facets + availability filter, top 200", note: "availability here is a few seconds old" },
          { from: "e", to: "s", text: "candidates", dashed: true },
          { from: "s", to: "c", text: "verify dates for top candidates", note: "multi-get of per-listing calendars" },
          { from: "c", to: "s", text: "availability", dashed: true },
          { from: "s", to: "p", text: "total price for stay (batched)" },
          { from: "p", to: "s", text: "quotes", dashed: true },
          { from: "s", to: "g", text: "ranked page of 20 with cursor", dashed: true }
        ] },
        { t: "p", text: "Narration. The index does the cheap, broad work: location, filters and a coarse availability check. A second stage verifies the small top set against fresher data and prices it, so the guest rarely clicks into a sold-out place. Staleness is tolerated because the booking step is authoritative." },
        { t: "h", text: "Core flow 2: reserve, pay, confirm" },
        { t: "sequence", caption: "Hold the nights, authorize payment, confirm, with release on failure.", actors: [{ id: "g", label: "Guest" }, { id: "r", label: "Reservation" }, { id: "i", label: "Inventory DB" }, { id: "p", label: "Payment" }, { id: "k", label: "Kafka" }], steps: [
          { from: "g", to: "r", text: "POST /reservations (Idempotency-Key, quote)" },
          { from: "r", to: "i", text: "TX: reserved += 1 for each night WHERE reserved + 1 <= total_units; insert PENDING_PAYMENT", note: "rows updated must equal nights, else rollback" },
          { from: "i", to: "r", text: "committed", dashed: true },
          { from: "r", to: "p", text: "authorize total (key = reservation_id)" },
          { from: "p", to: "r", text: "authorized (or failed)", dashed: true },
          { from: "r", to: "i", text: "TX: state CONFIRMED, version check, outbox", note: "on failure: release nights, mark FAILED" },
          { from: "r", to: "g", text: "confirmation", dashed: true },
          { from: "i", to: "k", text: "ReservationConfirmed", dashed: true, note: "notify host, update search, schedule capture" }
        ] },
        { t: "p", text: "Narration. Inventory is consumed **when the hold is placed**, not after payment, so two guests cannot both proceed to pay for the last room. The hold has an expiry; if payment fails or times out past it, a compensating transaction returns the nights. Authorization reserves funds on the card without moving them; capture happens according to policy, often at or shortly before check-in. A card authorization lasts only days, so this works as described only for near-term stays; deep-dive 3 covers bookings made months ahead." },
        { t: "callout", kind: "interview", title: "State this early", text: "Search is allowed to be wrong for a few seconds; booking is not. The only place that decides availability is the inventory shard, inside one transaction over all the nights of the stay." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: preventing double booking across date ranges",
      blocks: [
        { t: "p", text: "The failure to avoid: two guests book the last room for overlapping nights. The subtlety versus a single seat is that the check spans several rows, and partial success must not happen." },
        { t: "code", lang: "sql", caption: "The atomic reservation across a stay (half-open range).", code: `BEGIN;
UPDATE room_inventory
   SET reserved = reserved + :units, version = version + 1
 WHERE room_type_id = :rt
   AND stay_date >= :check_in AND stay_date < :check_out
   AND total_units - reserved >= :units;
-- application: if rows_affected != nights(:check_in, :check_out) then ROLLBACK
INSERT INTO reservations (...) VALUES (...);
COMMIT;` },
        { t: "p", text: "One statement, one shard. Each row is locked as it is updated; a competing transaction on the same dates waits and then, under PostgreSQL's default Read Committed level, re-evaluates the predicate against the committed value ([[isolation-levels-mvcc]]). If any night lacks capacity, the row count is short and the whole thing rolls back. Note that a transaction could deadlock with another whose range overlaps if rows are locked in different orders; an index scan over the primary key `(room_type_id, stay_date)` processes dates in order, which avoids this in practice, and a deadlock retry handles the rest." },
        { t: "compare", title: "Concurrency options", items: [
          { name: "Pessimistic: SELECT ... FOR UPDATE the date rows, check, then update", pros: ["Easy to reason about; clear error for which date failed"], cons: ["Longer locks and an extra round trip", "Gap and lock ordering subtleties"], useWhen: "When business rules (min stay, closed to arrival) need to inspect the rows before writing." },
          { name: "Conditional update with row-count check", pros: ["Short, atomic, no application race", "Constraint as backstop"], cons: ["Error tells you only that something failed; query afterwards to name the date"], useWhen: "Default." },
          { name: "Optimistic version check per row", pros: ["No locks held while reading and deciding"], cons: ["Retries under contention; more code"], useWhen: "Low contention, such as host calendar edits." },
          { name: "Distributed lock on (room_type) then write", pros: ["Serializes a room type"], cons: ["Unnecessary when the database already serializes; a lock without fencing is unsafe ([[distributed-locks]])"], useWhen: "Almost never here." }
        ] },
        { t: "p", text: "**Decision:** conditional update in one transaction, with the CHECK constraint and a periodic audit that `reserved` equals the sum of active reservations per room type and date. That audit catches leaked holds and bugs." },
        { t: "h", text: "Business rules that touch dates" },
        { t: "list", ordered: false, items: [
          "**Minimum stay and closed-to-arrival** restrictions apply to the check-in date; read them in the same transaction.",
          "**Time zones:** dates are property-local; store dates, not instants, and compute cutoffs like 'same-day bookings close at 18:00' using the property's zone.",
          "**Modification** (changing dates) is one transaction: release old nights and reserve new ones together, so a failed change leaves the original intact.",
          "**Overbooking** for hotels: set sellable units above physical units, and run a 'walk' process (relocate a guest with compensation) if everyone shows up. It is a business decision, not a concurrency bug."
        ] },
        { t: "h", text: "Holds and expiry" },
        { t: "p", text: "A `PENDING_PAYMENT` reservation holds the nights until `hold_expires_at` (for example 15 minutes). A sweeper finds expired rows, and in one transaction moves the reservation to EXPIRED with a state predicate and decrements `reserved` for its nights. The predicate matters: it guarantees release happens exactly once, even if the sweeper and a payment callback race. If payment arrives after expiry, try to re-reserve; if the room is gone, void the authorization and tell the guest ([[cs-ticket-booking]] treats this race in detail)." },
        { t: "h", text: "External calendars" },
        { t: "p", text: "A host may also list on other sites. Importing their calendar by polling feeds means there is a window in which the same night can be sold twice, however good our database is. Mitigate with frequent sync, block on import, alert the host on conflicts, and offer a direct API (channel manager) for partners who need push updates. Say this out loud: cross-platform consistency is a business limitation that engineering can only shrink." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: search over location and date ranges",
      blocks: [
        { t: "p", text: "Query: 'homes within this map area, free from the 20th to the 23rd, for two guests, under a price, with a pool, best first'. Geo and facet filtering is what search engines do well. The date-range condition is the hard part: availability changes constantly and is a per-date property." },
        { t: "compare", title: "Where the availability filter lives", items: [
          { name: "Join to inventory database at query time", pros: ["Always accurate"], cons: ["Aggregating inventory rows for thousands of candidates per query at 3,500 queries per second will crush the primary"], useWhen: "Small catalogs." },
          { name: "Index a nested document per date", pros: ["Query in one engine"], cons: ["365 nested entries per listing; every booking reindexes; heavy write amplification and slow queries"], useWhen: "Rarely worth it." },
          { name: "Compact availability bitmap alongside the listing, updated by events", pros: ["About 46 bytes per room type for a year; a range check is a bitwise AND against a mask", "All 5 million fit in about 230 MB in memory on search nodes"], cons: ["Custom filter plugin or a separate filtering layer; eventual consistency", "Counts greater than one reduce to a has-capacity bit"], useWhen: "Large catalogs. Our choice." },
          { name: "Precomputed 'available for popular date ranges' caches", pros: ["Instant for weekends and holidays"], cons: ["Combinatorial; only covers popular queries"], useWhen: "As an optimization on top." }
        ] },
        { t: "p", text: "**Design.** The index stores listing attributes, location and a date bitmap where bit *i* means 'at least one unit free on day *i*'. A query builds a mask for `[check_in, check_out)` and keeps listings where `bitmap AND mask == mask`. The indexer updates bits from inventory change events keyed by property id, so updates are applied in order per property ([[kafka-deep-dive]]). Search is partitioned by geography (city or geohash region) so a map query touches only a few shards, with dense regions split further ([[geospatial-indexing]])." },
        { t: "p", text: "**Two stages.** Stage one returns a few hundred candidates using the index. Stage two verifies the top ones against the inventory cache and fetches live prices, then ranks. The guest therefore almost never sees a sold-out card. Ranking combines quality, price, predicted conversion and distance; keep the first stage cheap and make the second smart." },
        { t: "h", text: "Eventual consistency between index and inventory" },
        { t: "list", ordered: false, items: [
          "**False positive** (index says free, actually booked): detected at stage two or at reservation time, which returns 409 with alternatives. Acceptable.",
          "**False negative** (index says booked, actually freed by cancellation): the listing is invisible for a few seconds. Also acceptable, but measure index lag and alert on it.",
          "**Lost events:** reconcile with a periodic rebuild of bitmaps from the database, and use CDC positions so consumers can resume exactly.",
          "**Read your writes for hosts:** after a host blocks dates, show the host data from the primary so their console does not appear to have ignored them ([[replication-lag-patterns]])."
        ] },
        { t: "h", text: "Caching" },
        { t: "p", text: "Listing details and photos are CDN cached. Search results are less cacheable because of date and filter combinations, but popular city plus weekend queries hit a short TTL cache keyed by the normalized query. Prices for a stay are computed from nightly rates and cached per (room type, dates) briefly, with the reservation quote as the binding value ([[cache-strategies]])." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: the reservation lifecycle, payments and pricing",
      blocks: [
        { t: "h", text: "Authorize now, capture later" },
        { t: "p", text: "Authorization asks the issuer to reserve funds; capture moves them. Booking platforms often authorize at booking and capture at or near check-in or per the cancellation window, which lets them cancel without a refund round trip. The catch: **authorizations expire** (commonly within about a week for cards, though it varies by issuer and method), so for bookings months ahead you either capture at booking and refund on cancellation, or store a reusable token and authorize closer to the stay, accepting that the later authorization may be declined. Choose one, state the trade-off, and design the decline path (notify the guest, give a deadline to fix the card, then cancel and release inventory)." },
        { t: "h", text: "The state machine" },
        { t: "table", head: ["State", "Transitions", "Side effects"], rows: [
          ["PENDING_PAYMENT", "CONFIRMED, FAILED, EXPIRED", "Nights held"],
          ["CONFIRMED", "CANCELLED, MODIFIED (stays CONFIRMED), CHECKED_IN", "Host notified; capture scheduled"],
          ["CHECKED_IN", "COMPLETED", "Payout scheduled"],
          ["CANCELLED", "terminal", "Release nights; refund per policy"],
          ["COMPLETED", "terminal", "Review window opens"]
        ], caption: "Each transition is a conditional update and emits an outbox event." },
        { t: "p", text: "Confirming is a small saga ([[saga-pattern]]): hold inventory, authorize, confirm; compensations are release and void. If the authorization call times out, the reservation stays pending and is resolved by querying the payment service with the same key, not by a second charge ([[cs-payment-system]])." },
        { t: "h", text: "Pricing and dynamic rates" },
        { t: "p", text: "A nightly rate is a base price adjusted by day of week, season, events, length-of-stay discounts and demand. A pricing service recalculates rates (triggered by events or on a schedule) and writes them to the inventory rows or a rate table keyed by room type and date. Two rules: (1) the total shown is assembled from nightly rates, fees and taxes with explicit line items in minor units; (2) the **quote** is stored with an id and expiry, and the reservation charges the quoted total. Recomputing price at charge time after the guest saw a different number is both a trust and a regulatory problem." },
        { t: "h", text: "Cancellation policy as data" },
        { t: "p", text: "Policies (flexible, moderate, strict) are rows of rules: free cancellation until N days before check-in, then a percentage. Snapshot the policy onto the reservation at booking time so later policy edits do not change existing contracts. Cancellation computes the refund, moves the state, releases future nights (only dates not yet stayed), and calls refund with an idempotency key derived from reservation id and reason." },
        { t: "h", text: "Reviews" },
        { t: "p", text: "Reviews are allowed only for COMPLETED stays, one per reservation (primary key). Aggregate rating and count are maintained asynchronously from review events and pushed into the search index; an exact-to-the-second average is unnecessary. Many platforms hide both sides' reviews until both submit or a window closes, to discourage retaliation; that is a state on the review rows, not a new system." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["Pressure", "What breaks", "Mitigation"], rows: [
          ["10x search", "Search cluster CPU", "More replicas, geo-sharding, query caches, two-stage ranking with a tight first stage"],
          ["Holiday release or sale", "Contention on popular properties' date rows", "Single-shard transactions are short; queue or rate limit per property; waiting room for flash offers ([[cs-flash-sale]])"],
          ["Indexer lag", "Stale availability in search", "Partition by property id, scale consumers, alert on lag; stage-two verification catches most"],
          ["Inventory shard failure", "Bookings for its properties stop", "Synchronous replica with failover; search continues"],
          ["Payment provider outage", "Holds pile up", "Extend hold within a cap or stop accepting new ones, circuit breaker, clear message"],
          ["Calendar data growth", "Table and index bloat", "Partition by stay_date; drop or archive past partitions"],
          ["Host bulk calendar edits", "Large write bursts and reindex storms", "Batch and debounce per property before indexing"]
        ], caption: "Bottlenecks." },
        { t: "h", text: "Consistency summary" },
        { t: "list", ordered: false, items: [
          "Inventory and reservation: strong, single shard.",
          "Search and ratings: eventual, seconds.",
          "Payments: idempotent, reconciled.",
          "Host-facing reads of their own changes: from the primary."
        ] },
        { t: "h", text: "Multi-region" },
        { t: "p", text: "A property's inventory has a **home region**. Searches are served from regional read copies anywhere in the world, but writes for a property go to its home region. This avoids multi-master conflicts on counters, which cannot be merged safely without breaking the capacity invariant ([[multi-region-architecture]], [[consistency-models]])." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why not"], rows: [
          ["Inventory model", "Row per room type per date", "Range bookings only", "Counting overlaps for N units is harder to make atomic and to price"],
          ["Consume inventory", "At hold time", "At payment success", "Two guests could both pay for the last room"],
          ["Search availability", "Bitmap in index plus verification", "Query the primary", "Would overload inventory with search traffic"],
          ["Shard key", "property_id", "city_id or user_id", "City shards are hot; user shards make a stay cross-shard"],
          ["Payment", "Authorize then capture per policy", "Charge immediately", "Cheaper cancellations, but authorization expiry must be handled"],
          ["Cross-region writes", "Home region per property", "Multi-master", "Counters cannot be merged without risking oversell"]
        ], caption: "Choices." },
        { t: "h", text: "Request-to-book" },
        { t: "p", text: "Where hosts approve requests, add a REQUESTED state that holds nights (or does not, a product choice) for up to 24 hours with an auto-decline timer. Holding avoids double requests but blocks a calendar on a possibly unresponsive host; not holding means approval can fail. Say which you pick." },
        { t: "h", text: "Event-sourced calendar" },
        { t: "p", text: "Recording every block, hold, release and confirmation as events gives a full audit trail for disputes and lets bitmaps and reports be rebuilt ([[event-sourcing]], [[cqrs]]). The counter table remains the efficient guard. We keep an append-only `inventory_events` log beside it rather than replacing it." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions",
      blocks: [
        { t: "h", text: "Two people try to book the last room for overlapping but not identical ranges. What happens?" },
        { t: "p", text: "Both transactions update rows on the shared nights. The database serializes on those rows; the second re-evaluates the predicate after the first commits, finds no capacity on the shared nights, updates fewer rows than nights requested, and rolls back entirely, leaving none of its non-shared nights reserved." },
        { t: "h", text: "How do you handle a booking that spans two years of partitions or a very long stay?" },
        { t: "p", text: "Partitioning is within one database on the same shard, so a multi-partition transaction is still local. Cap stay length (for example 90 nights) and treat longer stays as monthly arrangements." },
        { t: "h", text: "The search index shows a listing as available but the booking fails. How often is that acceptable and how do you reduce it?" },
        { t: "p", text: "Measure the rate of 409 after search. Reduce by shortening indexing lag, adding the verification stage, and pushing removal events at high priority. It will never be zero, because someone can book between the page load and the click." },
        { t: "h", text: "How would you support a flexible-dates search (any weekend next month)?" },
        { t: "p", text: "Generate the candidate date windows and test each against the bitmap, which is cheap with bit operations, then pick the best price per listing. Precompute popular windows. Restrict to a few dozen windows to bound cost." },
        { t: "h", text: "A guest cancels while a payment capture job is running." },
        { t: "p", text: "Both act on the reservation with version checks. If the cancel commits first, the capture job sees CANCELLED and voids instead. If capture wins, the cancel triggers a refund. Capture and refund use idempotency keys so retries are safe." },
        { t: "h", text: "How do you stop scrapers from hammering search?" },
        { t: "p", text: "Rate limit per account, IP and device ([[rate-limiting-algorithms]]), cache popular queries, require auth for deep pagination, and cap page depth; offer an official API to legitimate partners." },
        { t: "h", text: "What if a host lowers the price after a guest has a quote?" },
        { t: "p", text: "The quote holds for its validity window. You may pass on a lower price automatically if policy says so; never raise it silently." }
      ]
    },
    {
      id: "sde2-bar",
      title: "The SDE-2 bar",
      blocks: [
        { t: "table", head: ["Area", "Adequate", "Strong"], rows: [
          ["Modeling", "Bookings table with dates", "Room-night inventory with counters, half-open ranges, CHECK constraint, price per date"],
          ["Double booking", "Lock the room", "Single conditional update across all nights with a row-count check, sharded by property"],
          ["Search", "Query the database by location", "Geo index plus availability bitmap, two-stage verification, honest eventual consistency"],
          ["Payments", "Charge on booking", "Hold, authorize, capture policy, expiry of authorizations, idempotency, refunds"],
          ["Lifecycle", "Book and cancel", "State machine, hold expiry, policy snapshot, compensations"],
          ["Operations", "Caching", "Index lag monitoring, inventory audit job, external calendar risk, regional home for writes"]
        ], caption: "Strong versus adequate." },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "Storing only a single 'available' flag on the room.",
          "Checking availability with a SELECT and then inserting a booking without atomicity.",
          "Using the search index as the authority for booking.",
          "Inclusive date ranges that block the checkout day.",
          "Sharding by user, so a booking spans shards.",
          "Ignoring authorization expiry for far-future bookings.",
          "No release path for abandoned holds."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second version", text: "Room-night inventory in a relational store sharded by property; reservation is one conditional update over every night plus a row-count check, consumed at hold time with expiry. Search uses a geo index with a date bitmap kept fresh by CDC and verifies the top results, accepting seconds of staleness. Payment authorizes at booking and captures per policy, with idempotency and compensation. Quotes pin prices; cancellation policy is snapshotted." }
      ]
    }
  ],
  takeaways: [
    "Sell room-nights: a row per room type per date with a reserved counter and a CHECK constraint, and stays as half-open ranges.",
    "Reserve all nights with one conditional update in one transaction and verify that the affected row count equals the number of nights; anything less rolls back.",
    "Shard inventory and reservations by property so the whole stay is a single-shard transaction.",
    "Search and booking have opposite needs: search uses a geo index with a date bitmap and tolerates seconds of staleness; booking is authoritative and strongly consistent.",
    "Consume inventory when the hold is created, release it exactly once through a state-predicated transaction, and audit reserved counts against active reservations.",
    "Authorize at booking and capture per policy, remembering that card authorizations expire; snapshot prices and policies onto the reservation.",
    "External calendars make double booking possible despite correct code; shrink the sync window and alert."
  ],
  interviewQuestions: [
    { q: "Design a hotel or Airbnb booking system.", level: "SDE-2", hint: "Room-nights, strict inventory, relaxed search.", answer: ["Inventory rows per room type per date sharded by property; atomic conditional update for a stay.", "Search index with geo and date bitmap fed by CDC, verification stage, cached details and photos on CDN.", "Reservation saga: hold, authorize, confirm, with expiry, compensation and idempotency.", "Cancellation policy, pricing quotes, reviews."] },
    { q: "How do you prevent double booking for date ranges?", level: "SDE-2", hint: "Atomicity over several rows.", answer: ["Single transaction updating every date row with a capacity predicate.", "Check affected rows equals nights; otherwise roll back.", "CHECK constraint and audit job as backstops; lock ordering by date to avoid deadlocks."] },
    { q: "Search must return only available listings. How do you do it without hammering the database?", level: "SDE-2", hint: "Denormalize availability compactly and accept staleness.", answer: ["Bitmap of availability per room type in the index, masked against the requested range.", "Updated from CDC events per property; periodic rebuild.", "Verify the top results and rely on the booking transaction as the authority."] },
    { q: "A booking is made six months ahead with a card. How do you handle payment?", level: "SDE-2", hint: "Authorizations expire.", answer: ["Either capture at booking and refund per policy, or store a token and authorize near check-in.", "Define the decline path and timeline, release inventory if it fails.", "Idempotency keys and reconciliation for every charge and refund."] },
    { q: "How would you handle overbooking in hotels?", level: "SDE-2", hint: "It is a policy, not a race.", answer: ["Set sellable units above physical units per date with a limit.", "Monitor no-show history to tune it.", "Process to relocate and compensate when demand exceeds rooms; never for unique homes."] }
  ],
  quiz: [
    { q: "A guest wants nights 20, 21 and 22 (check-out 23). The conditional update affects only 2 rows. What should happen?", options: ["Commit the 2 nights and ask the guest to pick another date", "Roll back the whole transaction and report which date is unavailable", "Add one night from another room type silently", "Retry until 3 rows update"], answer: 1, explain: "A stay is all-or-nothing. A partial reservation strands nights and can confirm a stay with a gap. Retrying will not create capacity." },
    { q: "Why is inventory decremented when the hold is created, not after payment succeeds?", options: ["It makes search faster", "Payments are always slower than databases", "Holds cannot be released later", "Otherwise two guests can both pass the availability check and pay for the last unit"], answer: 3, explain: "Between check and payment there is a long window; consuming at hold time closes it. Releasing on failure is what the expiry and compensation path does." },
    { q: "Why are stays modeled as [check_in, check_out)?", options: ["So the checkout date can be booked by the next guest, and night counting is simply check_out minus check_in", "Because databases cannot compare inclusive dates", "To avoid time zones", "So that one-night stays are free"], answer: 0, explain: "Checkout morning does not consume that night's inventory. Inclusive ranges block the checkout day and break back-to-back bookings." },
    { q: "Search shows a listing that was booked 5 seconds ago and the guest's reservation returns 409. Which statement is right?", options: ["Expected: search is eventually consistent and the inventory transaction is authoritative; monitor lag and 409 rate", "This is a bug; search must be strongly consistent", "The booking should override the earlier guest", "The index should be the source of truth"], answer: 0, explain: "Keeping search strongly consistent would couple a huge read workload to the inventory primary. The authoritative check prevents any harm beyond a retry." },
    { q: "Why shard by property_id?", options: ["Properties have small ids", "It evens out every query including global search", "All date rows for one booking are on one shard, giving a local ACID transaction", "It removes the need for indexes"], answer: 2, explain: "Cross-shard bookings would need distributed transactions. Global search does not use the inventory shards at all, so this choice does not hurt it." },
    { q: "A card authorization for a booking 8 months away is made at booking time. What is the problem?", options: ["The bank transfers money immediately", "Authorizations expire after days, so it will lapse before the stay", "Authorizations cannot be refunded", "Nothing"], answer: 1, explain: "Holds on a card are short lived. Either capture and refund per policy or reauthorize later with a stored token and handle declines." },
    { q: "A sweeper releases an expired hold while a payment callback is confirming it. What makes this safe?", options: ["The sweeper runs only at night", "Kafka guarantees ordering", "The callback always arrives first", "Both transitions are conditional on the current state and version, so only one applies and inventory is released at most once"], answer: 3, explain: "A state-predicated update means the loser affects zero rows. If confirm loses, the system voids or re-reserves; inventory is never double released." }
  ],
  flashcards: [
    { front: "What is the unit of inventory in hotel booking?", back: "A room-night: capacity of a room type on a single date." },
    { front: "How do you reserve a date range atomically?", back: "One conditional UPDATE over the date rows with total - reserved >= units, then check rows affected equals nights, else roll back." },
    { front: "Why half-open date ranges?", back: "The checkout day is free for the next guest; nights = check_out - check_in." },
    { front: "How is date availability filtered in search?", back: "A per-listing bitmap (about 46 bytes a year) ANDed with a mask for the requested nights, kept fresh by change events." },
    { front: "Why shard by property?", back: "All rows of a stay live together, so booking is a single-shard transaction." },
    { front: "Authorize vs capture?", back: "Authorize reserves funds; capture moves them. Authorizations expire, so long-horizon bookings need another plan." },
    { front: "What keeps a quote honest?", back: "A stored quote id with expiry; the reservation charges the quoted total." },
    { front: "How can double booking happen despite correct code?", back: "External calendar sync lag on other platforms; shrink the window and alert hosts." },
    { front: "What does the inventory audit job check?", back: "That reserved equals the sum of active reservations per room type and date, catching leaked holds." }
  ],
  resources: [
    { title: "PostgreSQL: Range types", url: "https://www.postgresql.org/docs/current/rangetypes.html", type: "docs", author: "PostgreSQL Global Development Group", why: "Range types and exclusion constraints, the alternative for unique-unit bookings.", free: true },
    { title: "PostgreSQL: Explicit locking", url: "https://www.postgresql.org/docs/current/explicit-locking.html", type: "docs", author: "PostgreSQL Global Development Group", why: "Row lock behavior under concurrent conditional updates and deadlocks.", free: true },
    { title: "Elasticsearch: Geo-point field type", url: "https://www.elastic.co/guide/en/elasticsearch/reference/current/geo-point.html", type: "docs", author: "Elastic", why: "How location filtering works in a search index.", free: true },
    { title: "Stripe docs: Payment Intents", url: "https://docs.stripe.com/payments/payment-intents", type: "docs", author: "Stripe", why: "Manual capture and authorization lifecycles in a real payment API.", free: true },
    { title: "Hello Interview: Design Ticketmaster", url: "https://www.hellointerview.com/learn/system-design/problem-breakdowns/ticketmaster", type: "article", author: "Hello Interview", why: "The closest reservation-and-inventory breakdown; compare the seat model with room-nights.", free: true }
  ],
  sources: [
    { title: 'PostgreSQL docs: Range types', url: 'https://www.postgresql.org/docs/current/rangetypes.html', supports: 'An exclusion constraint (EXCLUDE USING GIST with the overlap operator) on a range column forbids overlapping ranges, and can be scoped per room with btree_gist.' },
    { title: 'PostgreSQL docs: Transaction isolation', url: 'https://www.postgresql.org/docs/current/transaction-iso.html', supports: 'Under Read Committed, a second updater waits for the first, and if the first commits it re-evaluates the WHERE clause on the updated row before proceeding.' },
    { title: 'PostgreSQL docs: Explicit locking', url: 'https://www.postgresql.org/docs/current/explicit-locking.html', supports: 'Row-level lock behaviour and the possibility of deadlocks when transactions lock rows in different orders.' },
    { title: 'Stripe docs: Place a hold on a payment method (capture later)', url: 'https://docs.stripe.com/payments/capture-later', supports: 'Card authorizations expire: online card payments are typically held about 7 days, and an uncaptured authorization is released.' },
    { title: 'Airbnb Help: How reviews work', url: 'https://www.airbnb.com/help/article/13/how-do-reviews-work', supports: 'Reviews are published only once both sides have submitted or the 14-day window ends, whichever is first.' }
  ],
  checked: '2026-12-15',
  viz: ["estimation-calculator"]
});
