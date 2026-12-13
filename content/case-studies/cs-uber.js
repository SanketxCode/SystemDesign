SDH.addTopic({
  id: "cs-uber",
  track: "case-studies",
  kind: "case-study",
  title: "Design Uber (Ride Hailing)",
  subtitle: "Ingest half a million driver locations a second, find the best nearby driver in tens of milliseconds, and never send two riders to the same car.",
  level: 3,
  minutes: 60,
  importance: 3,
  tags: ["uber", "ride-hailing", "geospatial", "h3", "dispatch", "surge-pricing", "websocket", "state-machine"],
  prereqs: ["geospatial-indexing", "realtime-comms", "distributed-cache", "back-of-envelope"],
  related: ["cs-food-delivery", "cs-proximity-service", "cs-payment-system", "sharding-partitioning", "kafka-deep-dive", "stream-processing", "idempotency-exactly-once", "distributed-locks", "multi-region-architecture", "saga-pattern", "outbox-pattern", "cs-chat-system"],
  summary: "A ride-hailing platform has three hard parts: absorbing a firehose of driver GPS pings into an in-memory geospatial index, matching a rider to a nearby driver using road-network ETA while guaranteeing a driver is offered to one trip at a time, and pricing dynamically by supply and demand per map cell. Everything else, from the trip state machine to payment, is a careful application of idempotency and partitioning by city.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "We are building the backend for a ride-hailing app in the style of Uber, Lyft or Ola. A rider opens the app, sees nearby cars, requests a ride from A to B, is matched with a driver who accepts, watches the car approach on a map, rides, and is charged automatically. Drivers go online, stream their location, receive trip offers, accept or decline, navigate to the pickup, and get paid." },
        { t: "p", text: "Three properties make this different from a typical CRUD system. First, the dominant write load is not business data but **location telemetry**: every online driver reports a position every few seconds, and that position is only useful for a few seconds. Second, the core read is a **spatial query with a deadline**: find the best available driver near this point right now, where best means lowest road-network ETA, not straight-line distance. Third, there is a **scarce physical resource** (a driver's car) that must be assigned to exactly one trip at a time, with a human who can ignore the offer, so assignment is a negotiation, not a database update." },
        { t: "p", text: "This walkthrough designs the whole loop: location ingestion, the geospatial index, matching and dispatch, the trip state machine, real-time delivery to both apps, surge pricing, and payment at the end. We keep the architecture partitioned by city, because almost nothing in ride hailing needs to be global." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "Rider requests a ride (pickup, drop-off, vehicle type) and sees an upfront fare estimate", "Estimate is locked for a short time as a quote"],
          ["Functional", "Rider sees nearby available cars on the map before requesting", "Approximate, refreshed every few seconds"],
          ["Functional", "System matches the request to a nearby driver; driver accepts or declines", "Offer has a timeout; decline or timeout moves to the next candidate"],
          ["Functional", "Both parties see live location and ETA during pickup and the trip", "Server push, not polling"],
          ["Functional", "Trip lifecycle: requested, matched, driver arriving, in progress, completed, cancelled", "Explicit state machine"],
          ["Functional", "Charge the rider at trip end, pay the driver, support receipts and ratings", "Payment is a downstream service, see [[cs-payment-system]]"],
          ["Non-functional", "Match latency: a driver is offered the trip in under 2 seconds of request, in the common case", "Search itself must finish in tens of milliseconds"],
          ["Non-functional", "A driver is never assigned to two active trips; a rider is never charged twice", "Correctness beats availability for assignment and money"],
          ["Non-functional", "High availability of the request and tracking path (99.99% target); location data may be lossy", "Losing one GPS ping is fine, losing a trip is not"],
          ["Non-functional", "Scale: tens of millions of trips per day, millions of concurrently online drivers", "See estimation"],
          ["Non-functional", "Regional isolation: an outage in one city or region must not affect others", "Drives sharding by geography"]
        ], caption: "Requirements table for the ride-hailing core." },
        { t: "h", text: "Explicitly out of scope" },
        { t: "list", ordered: false, items: [
          "Turn-by-turn navigation and map rendering (we consume a routing and ETA service as a black box with a stated contract).",
          "Driver onboarding, background checks, document verification, and the fraud and safety stack beyond a mention.",
          "Ride pooling and shared rides in the core design; we cover how the design would extend in the follow-ups.",
          "Airport queues, scheduled rides, and multi-stop trips (we mention them as extensions).",
          "The ML models for ETA and demand forecasting; we describe their inputs and the serving contract only."
        ] },
        { t: "h", text: "Clarifying questions worth asking" },
        { t: "list", ordered: false, items: [
          "Is this global with one design, or per city? (Per city, and the answer shapes the whole sharding story.)",
          "How fresh must driver positions be, and may we lose some? (A few seconds stale and lossy is acceptable; this simplifies ingestion enormously.)",
          "Do we dispatch to one driver at a time or broadcast the offer to several? (We choose sequential or small-batch offers; broadcast creates races and bad driver experience.)",
          "Is the fare upfront or metered? (Upfront with a quote, which affects the API and surge design.)",
          "Do we need pooling, scheduled rides, or multiple vehicle classes at launch? (One class first; classes are an index dimension, not a redesign.)"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions, stated first: **20 million completed trips per day** worldwide, **2 million drivers online at the global daily peak** (about 1 million on average over the day), drivers report location every **4 seconds**, a location record is about **100 bytes** (driver id, lat, lng, heading, speed, accuracy, timestamp, status), an average trip lasts **15 minutes** on the road plus **5 minutes** from request to pickup, and peak traffic is **3x** the daily average." },
        { t: "calc", title: "Ride hailing: trips, location firehose, connections, index size", lines: [
          { label: "Trips per day", expr: "assumption", result: "2e7 (20 million)" },
          { label: "Average trip creation rate", expr: "2e7 / 86,400", result: "~231 /s (call it 230)" },
          { label: "Peak trip creation rate (3x)", expr: "230 x 3", result: "~700 /s" },
          { label: "Online drivers, average and peak", expr: "assumption", result: "1e6 avg, 2e6 peak" },
          { label: "Location updates, average", expr: "1e6 / 4 s", result: "250,000 /s" },
          { label: "Location updates, peak", expr: "2e6 / 4 s", result: "500,000 /s" },
          { label: "Ingress bandwidth at peak", expr: "500,000 x 100 B", result: "50 MB/s = 400 Mbps" },
          { label: "Raw location data per day (average rate)", expr: "250,000 x 86,400 x 100 B", result: "2.16e12 B = ~2.2 TB/day" },
          { label: "Kafka retention of 3 days, before replication", expr: "2.2 TB x 3", result: "~6.5 TB (x3 replication = ~20 TB)" },
          { label: "Concurrent trips (Little's law)", expr: "230 /s x (20 min x 60 s)", result: "230 x 1,200 = 276,000 avg; ~830,000 at 3x peak" },
          { label: "Rider-bound location pushes at peak", expr: "830,000 trips / 4 s", result: "~207,000 messages/s" },
          { label: "Persistent connections at peak", expr: "2,000,000 drivers + 830,000 riders", result: "~2.8 million WebSockets" },
          { label: "Gateway nodes at 50,000 connections each", expr: "2.83e6 / 5e4", result: "~57 nodes (provision ~100 for headroom)" },
          { label: "Geo index size (live position only)", expr: "2e6 drivers x 100 B", result: "200 MB (whole planet, one copy)" },
          { label: "Trips table growth", expr: "2e7 x 1 KB x 365", result: "~7.3 TB/year before replication" }
        ], note: "Assumptions: 20M trips/day, 2M peak online drivers, 4 s location interval, 100 B per ping, 20 min request-to-dropoff, 3x peak factor. Little's law says concurrent items equals arrival rate times time in system. The 50,000 connections per gateway figure is a conservative planning number for tuned servers, not a hard limit." },
        { t: "viz", id: "estimation-calculator", caption: "Change the ping interval from 4 s to 2 s and watch the ingress rate double, then change it to 10 s. This one parameter is the biggest lever on the whole system." },
        { t: "h", text: "What the numbers tell us" },
        { t: "list", ordered: false, items: [
          "**The bottleneck is write throughput of tiny records, not storage.** 500,000 updates per second is the scary number. The live index is only 200 MB for the whole planet. We are building a high-rate, in-memory, overwrite-heavy system, not a big database.",
          "**Location data is overwrite-mostly and expires in seconds.** Persisting every ping in a transactional database would be absurd. The authoritative current position lives in memory; history goes to a log (Kafka) and then cheap storage.",
          "**Sharding by city is for throughput and blast radius, not capacity.** One machine could hold every driver on Earth, but it could not absorb 500k writes per second with low latency, and a global single instance is a global single point of failure. Partition by region.",
          "**Trip creation is only about 700 per second at peak.** The transactional core is small and can live on a conventional, strongly consistent store with a few shards. All the scale is in telemetry and fan-out.",
          "**Connection count dominates the realtime tier.** 2.8 million sockets and about 700,000 pushes per second (drivers inbound, riders outbound) means a dedicated gateway fleet, which is a stateful tier we must operate carefully.",
          "**Reducing ping frequency is a design lever.** Adaptive pings (slower when idle or on a straight highway, faster near a turn or pickup) can cut volume by half with no product impact."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "Two kinds of traffic: low-rate request/response APIs for the transactional flow (REST over HTTPS, see [[rest-api-design]]), and a persistent bidirectional channel (WebSocket, see [[realtime-comms]]) for location and offers. All calls carry a short-lived access token ([[authn-authz]]) identifying the rider or driver; the gateway resolves the home region and routes to that region's shard." },
        { t: "h", text: "Request a ride" },
        { t: "code", lang: "json", caption: "POST /v1/ride-requests with header Idempotency-Key: 8b6c1e9a-7f0d-4c5e-9d0a-2b3b5d1f7a44", code: `{
  "quote_id": "q_9f3a21",
  "pickup":  { "lat": 12.9352, "lng": 77.6245, "address_hint": "Gate 2, Koramangala" },
  "dropoff": { "lat": 12.9718, "lng": 77.5946 },
  "vehicle_class": "economy",
  "payment_method_id": "pm_4411"
}

201 Created
{
  "trip_id": "trp_01HZX8K3Q7",
  "state": "REQUESTED",
  "fare_estimate": { "currency": "INR", "amount_minor": 21800, "surge_multiplier": 1.4, "valid_until": "2026-12-13T10:42:10Z" },
  "poll_hint_ms": 0
}` },
        { t: "p", text: "The `Idempotency-Key` header (see [[idempotency-exactly-once]]) matters because a rider on a bad mobile connection will retry. The server stores the key with the response for 24 hours, scoped to the user. A retry returns the same `trip_id`; a retry with the same key but a different body returns `422`. The `quote_id` carries the surge multiplier and route estimate the rider saw, so the price shown is the price used even if surge changes a second later." },
        { t: "h", text: "Other endpoints" },
        { t: "table", head: ["Endpoint", "Purpose", "Behavior notes"], rows: [
          ["POST /v1/quotes", "Fare estimate and ETA for a pickup, drop-off, class", "Returns quote_id valid ~2 minutes; read-mostly, cacheable per cell"],
          ["GET /v1/nearby-drivers?lat=&lng=&class=", "Cars shown on the map", "Returns up to 8 obfuscated points; rate limited; data is a few seconds stale"],
          ["GET /v1/trips/{id}", "Authoritative trip state", "Used on app resume; supports `If-None-Match` on a version etag"],
          ["POST /v1/trips/{id}/cancel", "Rider cancels", "Idempotent; fee depends on state; `409` if trip already in progress"],
          ["POST /v1/driver/status", "Go online or offline", "Online registers the driver in the city shard's index"],
          ["POST /v1/trips/{id}/offer-response", "Driver accepts or declines an offer", "Carries `offer_id`; late accept returns `410 Gone`"],
          ["POST /v1/trips/{id}/events", "Driver app reports arrived, started, ended", "Each event has a client-side sequence number; invalid transitions return `409`"],
          ["GET /v1/trips?cursor=&limit=", "Trip history", "Cursor pagination over (user_id, requested_at desc); see [[api-design-best-practices]]"]
        ], caption: "Transactional REST API surface." },
        { t: "h", text: "Realtime channel" },
        { t: "p", text: "A driver app holds one WebSocket. Inbound frames are location updates; outbound frames are offers and trip updates. A rider app opens a socket when a trip exists, or when the map is open. Frames are small JSON or protobuf messages:" },
        { t: "code", lang: "json", caption: "Driver to server: location frame, sent every ~4 s. Server to driver: offer frame.", code: `// driver -> server (no ack required, loss tolerated)
{ "t": "loc", "seq": 48213, "lat": 12.93521, "lng": 77.62449, "hdg": 87, "spd": 6.2, "acc": 8, "ts": 1765622400123 }

// server -> driver
{ "t": "offer", "offer_id": "off_77ac", "trip_id": "trp_01HZX8K3Q7",
  "pickup": { "lat": 12.9352, "lng": 77.6245 }, "eta_to_pickup_s": 190,
  "fare_hint_minor": 21800, "expires_in_ms": 15000 }` },
        { t: "p", text: "Location frames are fire and forget (no per-frame ack), with a monotonic `seq` so the server drops reordered frames. Offers and trip events are the opposite: they carry ids, require explicit responses over REST or the socket, and are retried and deduplicated. **Error behavior:** `429` with `Retry-After` for rate limits, `409` for state conflicts (the client must refetch the trip), `410` for expired offers or quotes, and `503` with a retry hint during regional failover. Pagination on history is cursor based because trips are appended continuously." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage choices",
      blocks: [
        { t: "p", text: "Ride hailing has two very different data classes, and the most important modeling decision is to **not** put them in the same store." },
        { t: "table", head: ["Data", "Shape", "Store", "Why"], rows: [
          ["Live driver position and status", "Key: driver_id; value: lat, lng, status, cell, ts; overwritten every 4 s; TTL ~30 s", "In-memory store per city shard (Redis or a custom service)", "500k writes/s, loss tolerated, only latest matters; see [[distributed-cache]]"],
          ["Cell membership", "Key: cell_id; value: set of available driver ids", "Same in-memory store", "Answers 'who is in these cells' without scanning"],
          ["Trips", "Row per trip with state machine and version", "Relational, sharded (MySQL or Postgres) or a strongly consistent NewSQL store", "Money and assignment correctness need transactions, unique constraints, ACID; see [[transactions-acid]]"],
          ["Trip event log", "Append-only events per trip", "Same DB (events table) plus Kafka stream", "Audit, dispute handling, and feeding downstream consumers"],
          ["Location history and trip traces", "Time-ordered points per driver or trip", "Kafka then object storage in Parquet; trip trace in a wide-column or blob", "Write once, read rarely (disputes, route reconstruction, ML); see [[object-storage]]"],
          ["Riders, drivers, vehicles, payment tokens", "Profiles", "Relational, sharded by user id", "Classic OLTP, read-heavy, small"],
          ["Surge and demand", "Per cell, per minute aggregates", "Stream processor state plus a small KV for current multiplier", "Computed, not authored; see [[stream-processing]]"]
        ], caption: "Storage map: choose the store from the access pattern." },
        { t: "h", text: "Trips table" },
        { t: "code", lang: "sql", caption: "Core trip table. The partial unique index is the last line of defence against a double-booked driver.", code: `CREATE TABLE trips (
  trip_id        VARCHAR(40) PRIMARY KEY,         -- city id prefix + ULID: routable, sortable
  rider_id       BIGINT      NOT NULL,
  driver_id      BIGINT      NULL,                -- set at match time
  offer_id       VARCHAR(32) NULL,                -- the one live offer
  offer_driver   BIGINT      NULL,
  offer_expires  TIMESTAMP   NULL,
  city_id        INT         NOT NULL,
  state          VARCHAR(20) NOT NULL,            -- REQUESTED, OFFERED, MATCHED, ARRIVING, IN_PROGRESS, COMPLETED, CANCELLED
  pickup_lat     DOUBLE, pickup_lng DOUBLE,
  dropoff_lat    DOUBLE, dropoff_lng DOUBLE,
  quote_id       VARCHAR(32) NOT NULL,
  fare_minor     BIGINT      NULL,
  version        INT         NOT NULL DEFAULT 0,  -- optimistic concurrency
  idempotency_key VARCHAR(64) NOT NULL,
  requested_at   TIMESTAMP   NOT NULL,
  UNIQUE (rider_id, idempotency_key)
);
-- A driver may have at most one non-terminal trip. PostgreSQL syntax:
CREATE UNIQUE INDEX one_active_trip_per_driver
  ON trips (driver_id)
  WHERE state IN ('MATCHED','ARRIVING','IN_PROGRESS');
CREATE INDEX trips_by_rider ON trips (rider_id, requested_at DESC);` },
        { t: "p", text: "**Shard key: city_id (the region cell that owns the pickup).** A unique index is only enforced inside one database, so the constraint above works only if every trip a driver could be assigned to lives on the same shard. Hashing by trip_id would scatter one driver's trips and silently break the guarantee. Sharding by city keeps them together, keeps accept a single-shard transaction, and the load is small (about 700 trip creations per second across all cities). The city id is encoded in the trip id so any request routes without a lookup. While a driver has an active trip, the region that owns that trip also owns the driver, even if the trip ends across a border. Rider history across cities is a secondary view keyed by rider id, fed through the outbox ([[outbox-pattern]])." },
        { t: "h", text: "Why not a single geospatial database?" },
        { t: "p", text: "PostGIS and MongoDB 2dsphere handle radius queries, but writing 500,000 updates per second to a disk-based index with write-ahead logging is a poor fit for data that is stale after four seconds. The right split is a purpose-built in-memory index for the present, and a durable database only for facts we must never lose. See [[sql-vs-nosql]] and [[db-selection-guide]] for the general heuristic: pick the store from the access pattern and durability requirement of each data class." },
        { t: "h", text: "The trip state machine" },
        { t: "list", ordered: false, items: [
          "**REQUESTED** to **OFFERED** (matching picked a candidate) to **MATCHED** (driver accepted) to **ARRIVING** (driver en route, then arrived) to **IN_PROGRESS** (rider picked up) to **COMPLETED** (drop-off and fare computed).",
          "**OFFERED** may return to REQUESTED when the driver declines or times out (next candidate). It may go to **CANCELLED** when the rider cancels or no driver is found after a deadline.",
          "**CANCELLED** is reachable from every non-terminal state, with a fee policy that depends on the state. **COMPLETED** and **CANCELLED** are terminal.",
          "Every transition is a compare-and-set on `(trip_id, version)`; a transition outside the allowed graph is rejected. Every transition writes an event row and publishes to Kafka through an outbox so downstream services (payment, notifications, analytics) see an ordered, durable stream."
        ] }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "h", text: "Version 1: one box" },
        { t: "p", text: "A single server with one database table `drivers(id, lat, lng, status)`. A rider request runs `SELECT ... WHERE status='available' ORDER BY distance LIMIT 5`. This works for a demo with a few hundred drivers and breaks at about the first thousand: the distance sort scans everything, location writes lock rows, and the app polls." },
        { t: "h", text: "Version 2: separate the three workloads" },
        { t: "list", ordered: true, items: [
          "**Location ingestion** gets its own tier. Drivers connect over WebSocket to a **realtime gateway**; it writes each ping to an in-memory **location index** and appends it to Kafka ([[kafka-deep-dive]]) for history and stream consumers.",
          "**The geospatial index** keeps the latest position per driver and a cell-to-drivers map (deep-dive 1) so that nearby search touches a handful of cells, not all drivers.",
          "**Trip service** owns the transactional state machine on a relational store. **Matching (dispatch) service** reads the index and calls the trip service to create offers (deep-dive 2).",
          "**Pricing service** computes quotes and surge from stream aggregates (deep-dive 3). **Routing/ETA service** answers road-network travel times.",
          "**Payment service** is invoked asynchronously from trip completion events, never inline in the trip state machine."
        ] },
        { t: "h", text: "Version 3: partition by city and harden" },
        { t: "list", ordered: true, items: [
          "Everything above is deployed as a **cell per region** (a city or group of cities). The gateway routes by the user's or the pickup's home region. State is not shared across cells, so one cell failing cannot take down another ([[multi-region-architecture]]).",
          "Drivers' sockets are held by gateway nodes; a **session registry** (driver id to gateway node) lets other services push a message to the right node (pub/sub or direct RPC).",
          "Trip events flow through an outbox into Kafka; payment, notifications, receipts, analytics and surge consume them independently ([[event-driven-architecture]]).",
          "Rate limiting and authentication live at the API gateway ([[api-gateway]]); abuse such as GPS spoofing is flagged by consumers of the location stream."
        ] },
        { t: "diagram", caption: "Full architecture of one regional cell. Solid arrows are synchronous calls; dashed are asynchronous or push paths.", dir: "LR", nodes: [
          { id: "rider", label: "Rider app", kind: "client" },
          { id: "driver", label: "Driver app", kind: "client" },
          { id: "gw", label: "API gateway", kind: "gateway", sub: "auth, rate limit" },
          { id: "rt", label: "Realtime gateway", kind: "service", sub: "WebSockets, 50k conns/node" },
          { id: "loc", label: "Location service", kind: "service", sub: "ingest + index owner" },
          { id: "idx", label: "Geo index", kind: "cache", sub: "driver state + cell sets" },
          { id: "match", label: "Dispatch service", kind: "service", sub: "candidates, offers" },
          { id: "trip", label: "Trip service", kind: "service", sub: "state machine" },
          { id: "tdb", label: "Trips DB", kind: "db", sub: "sharded, replicated" },
          { id: "eta", label: "Routing / ETA", kind: "service" },
          { id: "price", label: "Pricing / surge", kind: "service" },
          { id: "kf", label: "Kafka", kind: "stream", sub: "locations, trip events" },
          { id: "pay", label: "Payment service", kind: "service" },
          { id: "arch", label: "Object storage", kind: "storage", sub: "history, traces" }
        ], edges: [
          { from: "rider", to: "gw", label: "REST" },
          { from: "driver", to: "rt", label: "WebSocket" },
          { from: "rider", to: "rt", label: "WebSocket" },
          { from: "gw", to: "trip", label: "create trip" },
          { from: "gw", to: "price", label: "quote" },
          { from: "rt", to: "loc", label: "location frames" },
          { from: "loc", to: "idx", label: "upsert" },
          { from: "loc", to: "kf", label: "append", dashed: true },
          { from: "trip", to: "tdb", label: "CAS transitions" },
          { from: "trip", to: "match", label: "find driver" },
          { from: "match", to: "idx", label: "nearby cells" },
          { from: "match", to: "eta", label: "rank by ETA" },
          { from: "match", to: "rt", label: "offer push", dashed: true },
          { from: "trip", to: "kf", label: "outbox events", dashed: true },
          { from: "kf", to: "price", label: "demand / supply", dashed: true },
          { from: "kf", to: "pay", label: "trip completed", dashed: true },
          { from: "kf", to: "arch", label: "archive", dashed: true }
        ] },
        { t: "h", text: "Core flow 1: driver location ingestion" },
        { t: "sequence", caption: "A location ping travels from the phone into the index and the log. The path is short on purpose.", actors: [{ id: "d", label: "Driver app" }, { id: "rt", label: "Realtime gateway" }, { id: "ls", label: "Location service" }, { id: "ix", label: "Geo index" }, { id: "kf", label: "Kafka" }], steps: [
          { from: "d", to: "rt", text: "loc frame (lat, lng, seq, ts)", note: "every ~4 s, over the existing socket" },
          { from: "rt", to: "ls", text: "forward (batched per 100 ms)", note: "batching cuts RPC count 10x" },
          { from: "ls", to: "ls", text: "drop if seq <= last_seq, validate speed and bounds", note: "reject teleporting GPS" },
          { from: "ls", to: "ix", text: "HSET driver:{id} ...; move id between cell sets if cell changed", note: "pipelined; TTL 30 s refreshed; pings never overwrite status or claim fields" },
          { from: "ls", to: "kf", text: "append to locations topic", dashed: true, note: "partition key = driver_id; async, batched" },
          { from: "rt", to: "d", text: "no ack (next ping is the heartbeat)", dashed: true }
        ] },
        { t: "p", text: "Narration. The gateway terminates the socket and batches frames. The location service validates (monotonic sequence, plausible speed, inside the city bounds) and then does two writes: an overwrite in the in-memory index, and an append to Kafka. Neither is transactional with the other and that is fine: the index is the present, Kafka is history. If the index node restarts, drivers repopulate it within one ping interval, about four seconds. There is deliberately no acknowledgement per frame; the next ping implies liveness. A driver who stops pinging expires out of the index after the TTL, which doubles as failure detection ([[failure-detection]])." },
        { t: "h", text: "Core flow 2: request, match, accept" },
        { t: "sequence", caption: "From ride request to a confirmed driver assignment, including a decline.", actors: [{ id: "r", label: "Rider app" }, { id: "t", label: "Trip service" }, { id: "m", label: "Dispatch" }, { id: "ix", label: "Geo index" }, { id: "e", label: "ETA service" }, { id: "d", label: "Driver app" }], steps: [
          { from: "r", to: "t", text: "POST /ride-requests (Idempotency-Key, quote_id)", note: "trip row created in REQUESTED" },
          { from: "t", to: "m", text: "dispatch(trip)" },
          { from: "m", to: "ix", text: "drivers in pickup cell + k-ring (status = available, class)", note: "k-ring of 1, expand to 2 if few candidates" },
          { from: "m", to: "e", text: "ETA for top ~10 by straight-line distance", note: "one batched call, road network ETA" },
          { from: "m", to: "ix", text: "claim best driver: CAS available -> offered(trip, offer_id, ttl 15 s)", note: "atomic; fails if another dispatch claimed first" },
          { from: "m", to: "t", text: "record offer on trip: OFFERED (offer_id, driver, expiry)" },
          { from: "m", to: "d", text: "push offer (offer_id, pickup, ETA, fare hint)" },
          { from: "d", to: "t", text: "decline or timeout", dashed: true, note: "claim released, driver cooldown for this trip" },
          { from: "m", to: "ix", text: "claim next best driver, push offer", note: "repeat until accepted or deadline (~60-90 s)" },
          { from: "d", to: "t", text: "accept(offer_id)", note: "trip CAS OFFERED -> MATCHED if offer_id is current; unique index guards double-booking" },
          { from: "t", to: "r", text: "push: matched, driver, ETA", dashed: true }
        ] },
        { t: "p", text: "Narration. The trip service creates the trip durably first, so a crash after this point cannot lose the request. Dispatch asks the index for available drivers in the pickup cell and its neighbors, narrows to about ten by cheap straight-line distance, and asks the ETA service to rank them by road time. It then **claims** the best driver in the index with an atomic compare-and-set from available to offered; this is what stops two concurrent trips from offering the same car at the same time. The driver has about fifteen seconds to respond. Decline or timeout releases the claim and moves down the list. On accept, the trip service performs the authoritative transition in the database, where the partial unique index makes a double assignment impossible even if every upstream guard failed." },
        { t: "callout", kind: "interview", title: "Say this out loud", text: "Location is lossy, overwrite-only and in memory; trips are durable, transactional and small. Matching is a short-lived claim in the fast store, backed by a unique constraint in the slow store. If you say both halves of that sentence you have covered the central tension of the problem." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: ingesting locations and indexing space",
      blocks: [
        { t: "p", text: "The hard question: given a stream of 500,000 position overwrites per second, how do we answer 'which available drivers are within about 2 km of this point' in a few milliseconds? Background on the data structures is in [[geospatial-indexing]]; here we choose among them for this workload." },
        { t: "compare", title: "Spatial indexing options for moving points", items: [
          { name: "Geohash cells in a hash map (or Redis GEO)", pros: ["Trivial to implement; a driver id lives in a set keyed by the geohash prefix", "Redis GEOADD/GEOSEARCH gives a ready-made implementation backed by a sorted set"], cons: ["Rectangular cells distort with latitude and have edge discontinuities: two points meters apart can have unrelated prefixes", "Neighbor lookup needs care (8 neighbors, different sizes); Redis GEO keeps one sorted set per key, so a hot city key is a single-threaded bottleneck unless you shard it manually"], useWhen: "A smaller system or a prototype, or where you can shard Redis keys by city and by cell prefix." },
          { name: "Quadtree (in-memory tree of adaptive cells)", pros: ["Adapts to density: dense downtown splits into small cells, rural areas stay large", "Nearest-neighbor queries are natural"], cons: ["Tree rebalancing and concurrent updates are complex; with 500k moves per second, every cell crossing is a delete plus an insert in a tree needing fine-grained locking", "Harder to partition and replicate than a flat key space"], useWhen: "Mostly static points (businesses) where the tree is rebuilt rarely; see [[cs-proximity-service]]." },
          { name: "Hexagonal hierarchical grid (H3) or S2 cells", pros: ["Every cell has a stable 64-bit id, so the index is a plain hash map from cell id to a set: O(1) insert and delete", "Hexagons have six equidistant neighbors, so a k-ring (cell plus rings of neighbors) approximates a circle without the diagonal distortion of squares", "Hierarchy lets you aggregate for surge at a coarser resolution using the parent cell"], cons: ["Hexagons cannot nest perfectly (H3 children only approximately cover the parent)", "Needs a library; engineers must learn the resolution table"], useWhen: "Default for moving objects at scale. This is what Uber open sourced as H3 and what Google's S2 provides for squares on a sphere." }
        ] },
        { t: "viz", id: "geohash-quadtree", caption: "Zoom a grid over a dense downtown and a sparse suburb. Notice that a fixed grid is wasteful in one and overloaded in the other, and that nearby points can land in non-adjacent cell ids. This is why we search the cell and its neighbors, not only the cell." },
        { t: "p", text: "**Decision: a hexagonal or S2 grid as a flat map from cell id to set of driver ids.** The index is a hash map: `cell -> {driver ids}` plus `driver -> {cell, lat, lng, status, ts}`. When a ping arrives, compute the cell from lat/lng (a pure function, microseconds). If the cell is unchanged, overwrite the driver record. If it changed, remove the id from the old set and add it to the new one. Choose a resolution so one cell is about the size of a typical pickup radius: H3 resolution 8 is on the order of 0.7 km^2 (edge about half a kilometer), resolution 9 is about a seventh of that. Query: take the pickup cell, take its k-ring with k=1 (7 cells) or k=2 (19 cells), union the sets, filter by status and vehicle class." },
        { t: "h", text: "How the ingestion tier handles 500k writes per second" },
        { t: "list", ordered: true, items: [
          "**Partition by region and by driver.** The city shard owns every driver physically inside its boundary. Inside a city, location services are stateless in front of **index partitions**; a driver's record is owned by `hash(driver_id) mod N` so each ping is a single-partition write, and the cell sets are kept per partition. A query fans out to all partitions for a few cell ids and merges (scatter-gather over a small N), or the index partitions by **cell prefix** so a query touches one or two partitions. Driver-id partitioning gives even write load; cell-prefix partitioning gives fast reads but hot partitions downtown. We start with driver-id partitioning and scatter-gather because writes outnumber queries by roughly 700:1 (500,000 pings versus 700 matches per second).",
          "**Batch and pipeline.** The gateway batches frames for 50 to 100 ms; the index applies a pipeline of commands. One Redis-like node can sustain on the order of 100,000 simple operations per second with pipelining, so 500,000 updates per second across all regions is about 5 to 10 shards globally if perfectly spread, and we would use several times that for headroom and city isolation.",
          "**Filter at the source.** The driver app skips a ping if the device moved under a few meters (for example waiting at a light) and sends every 8 to 10 seconds when idle. Adaptive reporting is cheaper than any server-side trick.",
          "**TTL as liveness.** Each driver record carries a 30-second TTL refreshed by pings. A crashed app or a dead tunnel silently drops the driver with no explicit disconnect handling. Members of a cell set do not expire on their own (Redis sets have no per-member TTL), so a query ignores ids whose driver record is gone and removes them lazily, or a sweeper does.",
          "**Separate current from history.** The same frame is appended to Kafka keyed by driver id; consumers build trip traces, train ETA models, and detect spoofing. Losing the index loses nothing permanent."
        ] },
        { t: "h", text: "Edge cases that interviewers probe" },
        { t: "list", ordered: false, items: [
          "**Cell boundary:** a driver 20 m from the pickup may be in a neighboring cell. Always query a k-ring, never only the center cell.",
          "**Sparse areas:** if the k=2 ring returns fewer than the needed candidates, expand the ring (k=3, 4, ...) up to a cap, with a larger search radius at the cost of worse ETAs. Each expansion is another set of hash lookups, still microseconds.",
          "**Dense areas:** a downtown hexagon may contain thousands of available drivers. A set of 2,000 ids is fine to scan in memory, but the ETA call is not, which is why we pre-sort by straight-line distance and rank only the top ten by road ETA.",
          "**Driver is on a trip:** a driver on a trip is moved out of the available cell set but still pings so the rider sees the car and so the trip trace is recorded. Keep status as a field and the available set as a separate structure so matching never filters out busy drivers at query time.",
          "**Movement between shards at city borders:** a driver crossing a boundary is handed off by the gateway based on the position. Keep exactly one owning region that may claim the driver at any moment (use hysteresis so a car on the line does not flap). If two regions could both offer trips, their claims and unique indexes are separate and the double-booking guarantee is gone."
        ] },
        { t: "callout", kind: "tip", title: "Nearby-cars on the rider map", text: "The map shows a handful of cars, not all of them. Serve it from the same index with a short cache (2 to 3 seconds) keyed by the rider's cell and vehicle class, and add random jitter to displayed positions for privacy. This turns millions of idle map opens into a few cache fills per cell." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: matching, dispatch and never double-booking",
      blocks: [
        { t: "p", text: "Finding candidates is easy once we have the index. The hard part is turning candidates into exactly one confirmed assignment while thousands of requests race for the same drivers, drivers ignore offers, networks drop, and processes crash mid-flow." },
        { t: "h", text: "Matching policy: how to choose the driver" },
        { t: "compare", title: "Dispatch strategies", items: [
          { name: "Greedy nearest-first, one request at a time", pros: ["Simple, immediate, predictable latency", "Easy to reason about claims and failures"], cons: ["Locally optimal, globally wasteful: the nearest driver for rider A may be the only reasonable driver for rider B", "Sensitive to ordering of requests"], useWhen: "Low-density areas or a first version." },
          { name: "Batched matching on a short window (for example 2 seconds)", pros: ["Collect requests and available drivers in a cell group, then solve an assignment problem minimizing total pickup ETA", "Reduces total wait time and driver idle time at scale"], cons: ["Adds up to the window length to every request's latency", "Needs an optimizer (Hungarian or auction algorithm) and careful fairness rules"], useWhen: "Dense markets where many requests and drivers share the same neighborhood at the same moment. This is how the largest operators describe their dispatch systems at a high level." },
          { name: "Broadcast offer to N drivers, first accept wins", pros: ["Lowest time to match when drivers are slow to respond"], cons: ["Races: several drivers accept and all but one are told no, wasting trust and time", "Hammers driver experience; ties up N cars for one trip"], useWhen: "Rare; for example when no driver responds to sequential offers after repeated attempts." }
        ] },
        { t: "p", text: "**Decision:** sequential offers within a batched assignment. Every 1 to 2 seconds the dispatcher, per region, takes the pending requests and available drivers, computes candidate pairs by cell proximity, scores by road ETA (and secondary factors such as driver acceptance rate, vehicle class, and fairness to drivers who have been waiting), and picks assignments. Each assignment becomes a single offer to one driver. If declined, that request returns to the pool with that driver excluded." },
        { t: "h", text: "The concurrency problem: one driver, many suitors" },
        { t: "p", text: "Two dispatchers (or two requests handled in parallel by one dispatcher) might both pick driver D as their best. We need an atomic claim." },
        { t: "compare", title: "How to make 'claim driver D' atomic", items: [
          { name: "Row lock on the driver in the relational database", pros: ["Strongest guarantee, no new component", "SELECT ... FOR UPDATE SKIP LOCKED is a well known pattern for work assignment"], cons: ["Driver availability is hot data (updates every few seconds); putting it in the transactional DB reintroduces the write storm we avoided", "Lock hold times include network calls if you are careless"], useWhen: "Small scale, or for the final durable step only." },
          { name: "Compare-and-set in the in-memory index (Lua script or single-owner thread)", pros: ["Microsecond atomic check-and-update: if status == available then set status = offered, offer_id, expires_at", "Single-writer per driver partition means no locks at all; a Redis Lua script is atomic by construction"], cons: ["The index is not durable: after a crash, claim state may be lost", "A claim in memory is not by itself proof of assignment; it needs a TTL and a durable backstop"], useWhen: "The hot path claim. This is our choice." },
          { name: "Distributed lock service (etcd or ZooKeeper lease) per driver", pros: ["Explicit leases with fencing tokens; see [[distributed-locks]]"], cons: ["An extra network hop and consensus round for each offer; overkill given a single owner per driver already exists"], useWhen: "When ownership of the driver is not naturally single-writer." }
        ] },
        { t: "p", text: "**Decision: two-layer protection.** Layer one is an atomic claim in the index: `if driver.status == AVAILABLE then driver.status = OFFERED, offer_id = X, expires = now + 15 s`. It runs as a Lua script (or an owner-thread operation) so check and set are indivisible. A second dispatcher gets a failure and moves on to its next candidate. Layer two is the durable guard: when the driver accepts, the trip service updates the trip row from OFFERED to MATCHED with `driver_id = D` and `version = v`, only if the row still names this offer; the partial unique index `one_active_trip_per_driver` rejects the update if D already has an active trip. Layer one prevents wasted work and bad driver UX; layer two is the correctness guarantee that survives index loss, bugs, and split brain." },
        { t: "code", lang: "text", caption: "Pseudocode for the claim and the accept (labelled text: not tied to one client library).", code: `claim(driver_id, trip_id, offer_id, ttl):          // runs atomically in the index partition
  d = get(driver_id)
  lapsed = d.status == OFFERED and d.expires_at <= now
  if d.status != AVAILABLE and not lapsed:
      return FAIL
  set(driver_id, status=OFFERED, trip=trip_id, offer=offer_id, expires_at=now+ttl)
  return OK

accept(offer_id, driver_id):                       // trip service, durable store
  BEGIN
    t = SELECT * FROM trips WHERE trip_id = :t FOR UPDATE
    if t.state != 'OFFERED' or t.offer_id != :offer_id or t.offer_driver != :d
       or t.offer_expires <= now(): ROLLBACK; return 410
    UPDATE trips SET state='MATCHED', driver_id=:d, version=version+1 WHERE trip_id=:t AND version=:v
    -- unique partial index aborts here if driver has another active trip
  COMMIT
  index.set(driver_id, status=ON_TRIP)
  publish(TripMatched)                             // via outbox` },
        { t: "h", text: "Failure cases walked through" },
        { t: "list", ordered: false, items: [
          "**Driver accepts after the offer expired.** The offer id is no longer valid; the trip service returns `410` and the driver app shows 'trip no longer available'. The trip may already be offered to someone else; the expiry check plus the trip state CAS makes the late accept harmless.",
          "**Index node crashes between claim and accept.** The claim vanishes. The driver repopulates as AVAILABLE on the next ping while the offer is still on his screen. If he accepts, the trip CAS still succeeds if the trip row still names his unexpired offer; if the trip has since been offered or assigned to someone else, the CAS fails and he gets a 410. No double booking, just a wasted offer.",
          "**Dispatcher crashes mid-matching.** The trip row says REQUESTED, so a recovery loop (a sweeper that finds trips in REQUESTED or OFFERED older than the offer TTL with no live dispatcher) restarts matching. Dispatch is idempotent per trip because the claim is keyed by `trip_id`.",
          "**Rider cancels while the driver is accepting.** Both attempt a CAS on the trip row; exactly one wins by version. The loser sees `409` and refetches. If the driver wins, the cancellation is processed as a cancel from MATCHED with its fee rules.",
          "**Network partition between the driver and the gateway.** The driver's pings stop, the TTL expires the driver from the index, and an outstanding offer times out. When the driver reconnects, the app asks for the authoritative trip state (`GET /v1/trips/{id}`) and reconciles; the server state wins."
        ] },
        { t: "callout", kind: "warn", title: "Do not use the index claim as the source of truth", text: "A common mistake is to treat the Redis flag as proof the driver is booked. It is an optimization that reduces contention. The trip table with its unique constraint is the only authority, because the index can lose data on failover and a lock without fencing can be held by a paused process (see [[distributed-locks]])." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: ETA, surge pricing and real-time delivery",
      blocks: [
        { t: "h", text: "ETA and routing in the dispatch path" },
        { t: "p", text: "Straight-line distance is a poor proxy: a driver 300 m away across a river with no bridge may be 15 minutes from the pickup. Matching quality is dominated by the ETA, so the dispatcher uses a routing service built on a road graph with edge weights from current traffic. Querying a plain Dijkstra search per candidate is too slow at 700 matches per second times ten candidates, so production routers use precomputed speed-up structures (for example contraction hierarchies) and a many-to-one query: one batched call from ten driver positions to the pickup. On top of the graph time, an ML model corrects for time of day, weather, and historical error. At the interview level, the contract is enough: `eta(origins[], destination) -> seconds[]` with a latency budget of about 50 ms, a fallback to straight-line distance divided by an average speed if the service is slow, and a cache keyed by (origin cell, destination cell, time bucket) for the rider map." },
        { t: "h", text: "Surge pricing: balancing supply and demand" },
        { t: "p", text: "When requests exceed available drivers in an area, wait times grow. A higher price reduces demand and pulls drivers in. The mechanism is a feedback loop computed per cell." },
        { t: "steps", title: "Surge computation pipeline", items: [
          { title: "Emit signals", text: "Ride requests (with pickup cell), driver availability pings, and unfulfilled requests flow as events into Kafka." },
          { title: "Aggregate per cell and window", text: "A stream job ([[stream-processing]]) keeps, for each H3 cell at a coarser resolution (about 5 km^2) and each 1-minute sliding window: requests, available drivers, and the median ETA of accepted offers. Coarser cells give statistically stable counts." },
          { title: "Compute the multiplier", text: "multiplier = f(demand / supply) with a monotone, capped function, for example 1.0 up to a ratio of 1, then rising stepwise to a cap such as 3.0. Smooth it over time (exponential decay) so prices do not oscillate every minute, and smooth across neighboring cells so an invisible border does not create a price cliff across a street." },
          { title: "Publish and quote", text: "Write the current multiplier per cell to a small key-value store with a 60-second TTL. The pricing service reads it when producing a quote and embeds the multiplier into the quote with its expiry. The rider pays the quoted multiplier even if the cell changes afterwards." },
          { title: "Guardrails", text: "Hard caps by city and regulation, an emergency override to freeze surge, and monitoring on the rate of change. Surge also feeds driver heat maps that guide supply toward the area." }
        ] },
        { t: "p", text: "The stream job is approximate by design. Missing 2% of events changes the multiplier by a fraction of a step. What matters is that the quote is **stored**: the quote id makes the price auditable and stable, so the rider is not charged a different multiplier than the one shown. This is a small but frequent interview probe: 'what if surge changes between request and acceptance?'" },
        { t: "h", text: "Delivering updates to apps in real time" },
        { t: "p", text: "Three updates must reach phones fast: offers to drivers, match confirmation to the rider, and the driver's position to the rider during pickup and the trip. We use persistent WebSockets ([[realtime-comms]]) with a push fallback (APNs and FCM) for backgrounded apps, because mobile operating systems suspend sockets." },
        { t: "list", ordered: true, items: [
          "On connect, the gateway node registers `user_id -> node` in a session registry (a Redis hash with a TTL, refreshed by heartbeats).",
          "To push to a user, the producer looks up the node and publishes to that node's channel (or calls it directly). If the user has no live socket, fall back to a push notification, and rely on the app fetching the authoritative state on open.",
          "Driver position to rider: while a trip is in ARRIVING or IN_PROGRESS, the location service republishes that driver's pings (throttled to one per 4 s, with smoothing on the client) to the rider's channel. This is the 207,000 messages per second computed earlier.",
          "Each message carries the trip version. A client that sees a version gap refetches the trip. Messages are hints; the REST read is the truth.",
          "If a gateway node dies, 50,000 clients reconnect through the load balancer with jittered backoff ([[retries-backoff-jitter]]) to avoid a thundering herd; a connection limit per node and gradual draining on deploys prevent restarts from causing the same storm."
        ] },
        { t: "h", text: "Payment at the end of the trip" },
        { t: "p", text: "When the driver ends the trip, the trip service computes the final fare (quoted fare adjusted for route deviations, tolls and waiting rules), sets COMPLETED, and emits `TripCompleted` through the outbox. The payment service consumes it and charges the rider's stored method with an idempotency key equal to the trip id plus a charge purpose. A retry or duplicate event cannot charge twice because the payment service deduplicates on that key ([[idempotency-exactly-once]]). If the charge fails, the trip remains completed and the account is flagged; the driver's earnings are never held hostage to the rider's card. The full payment design, including double-entry bookkeeping, unknown-status handling and reconciliation, is in [[cs-payment-system]]. A pre-authorization at request time (to catch obviously broken cards) is a cheap optimization that reduces failed collections." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["Pressure", "What breaks first", "Mitigation"], rows: [
          ["10x location rate (5M updates/s)", "Gateway CPU and index single-threaded writes", "More index partitions; adaptive ping intervals; protobuf frames; shed pings from idle drivers first"],
          ["Hot city (New Year's Eve, stadium exit)", "One city's index partition and dispatcher saturate", "Sub-shard the city by cell range; scale dispatch workers; coarser surge cells; queue requests with a visible wait instead of failing"],
          ["Gateway fleet restart", "Reconnect storm of millions of sockets", "Connection draining, jittered reconnect, per-node connection caps, rolling deploys in small batches"],
          ["Kafka lag on locations", "Surge and traces go stale", "Surge reads from a rolling in-memory window rather than the lagging consumer; separate topics for matching-critical and analytics events; see [[dead-letter-backpressure]]"],
          ["ETA service latency", "Dispatch p99 grows with routing time", "Timeout at 50 to 100 ms and fall back to a straight-line estimate; cache by cell pair and time bucket; precomputed hierarchical graph"],
          ["Trips DB write rate", "Only ~700 trips/s at peak, plus ~5 transitions each", "Shard by city; give the largest cities dedicated shards; most scale is not here"],
          ["Cross-region trips", "Trip crosses a region boundary", "Region of the trip is fixed at request time; only drivers within the pickup region can be matched; the ride completes under that region's ownership"]
        ], caption: "Bottleneck table: what breaks at 10x and the countermeasure." },
        { t: "h", text: "Failure handling by tier" },
        { t: "list", ordered: false, items: [
          "**Index node loss:** replicate each partition with an asynchronous replica for fast takeover. Staleness of a second or two on failover is acceptable because drivers repopulate with the next ping. Never block the ping path on replication.",
          "**Region loss:** a cell is self-contained, so the loss affects only that region. Fail over to a standby cell in another region with replicated trip data (asynchronous, so a few seconds of recent trips may need reconstruction from client state). Active trips are recovered from the driver and rider apps reporting their last known state, which the server reconciles by version.",
          "**Dependency degradation:** if pricing, ETA or the map layer fails, degrade: use cached quotes, straight-line ETA, no surge update. Matching never fails because an optional enrichment is slow ([[circuit-breaker-bulkhead]] and [[timeouts-load-shedding]]).",
          "**Poison drivers:** a device with a broken GPS emitting 100 pings per second is rate limited at the gateway and flagged. The same applies to spoofers moving impossibly fast."
        ] },
        { t: "h", text: "Consistency choices summarized" },
        { t: "list", ordered: false, items: [
          "Locations: eventual, lossy, overwritten. No consistency needed beyond monotonic sequence per driver.",
          "Driver claim: linearizable per driver inside the owning partition.",
          "Trip state and assignment: strongly consistent, single-shard transactions with optimistic versions ([[isolation-levels-mvcc]]).",
          "Payment: at-least-once events plus idempotent consumers, giving an exactly-once effect.",
          "Surge: approximate and delayed by up to a minute, stored on the quote for auditability."
        ] }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why not the alternative"], rows: [
          ["Live position store", "In-memory hash map by cell, partitioned by driver", "PostGIS or MongoDB geo index", "Disk and WAL cost for data that is stale in 4 s; write amplification at 500k/s"],
          ["Grid", "H3/S2 cell ids (flat hash map)", "Quadtree or Redis GEO sorted set", "Quadtree rebalancing under constant movement; one sorted set per key is a single hot node"],
          ["Dispatch", "Batched matching, sequential offers", "Broadcast to many, first accept", "Races, wasted driver attention; harder to reason about consistency"],
          ["Claim mechanism", "CAS in the owning index partition plus DB unique constraint", "Distributed lock service for every offer", "Extra latency and complexity where a single owner already exists"],
          ["Client channel", "WebSocket with push fallback", "Long polling or SSE", "Two-way, low overhead at 2.8M connections; SSE is one-way only. Long polling would multiply request volume"],
          ["Sharding", "By city/region cells", "Global sharding by user id", "Matching needs locality; a global shard would put every nearby driver on a different machine"],
          ["Payment", "Async via outbox, idempotent", "Inline synchronous charge at trip end", "A slow or failed PSP would block trip completion and the driver"]
        ], caption: "What we chose and what we gave up." },
        { t: "h", text: "Ride pooling, in brief" },
        { t: "p", text: "Pooling matches several riders to one vehicle with compatible routes. The new constraints: a trip can have multiple pickup and drop-off stops, and a candidate driver is evaluated by the **detour** added to existing passengers, not just distance to the new pickup. Dispatch becomes a vehicle routing problem solved heuristically in the batched window: for each (new request, vehicle with capacity) compute the best insertion of the pickup and drop-off into the vehicle's stop list and reject insertions that violate each passenger's maximum detour or wait. The data model gains a `trip_leg` table (stop sequence per vehicle) and the driver has one active **vehicle assignment** with multiple riders, so the unique constraint moves from 'one active trip per driver' to 'one active vehicle plan per driver' with a version on the plan." },
        { t: "h", text: "What we would revisit at larger scale" },
        { t: "list", ordered: false, items: [
          "Replace a Redis-based index with a custom service in memory (actor per cell) if per-op overhead or failover behavior becomes the bottleneck. This is a common next step once a general-purpose store stops fitting the access pattern.",
          "Move from city cells to a hierarchy of cells with dynamic splitting when a city exceeds the capacity of one partition set.",
          "Introduce a global optimizer for supply positioning (repositioning idle drivers), which is a forecasting problem rather than a systems problem."
        ] }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions",
      blocks: [
        { t: "h", text: "How do you handle a driver who is offered a trip by two different dispatch workers at once?" },
        { t: "p", text: "The claim is a compare-and-set in the index partition that owns that driver. Only one worker wins; the other receives a failure and picks its next candidate. If the index state were lost, the durable guard is the partial unique index on active trips by driver: the second accept fails the update and the driver receives a 410. So the worst outcome is a wasted offer, never a double booking." },
        { t: "h", text: "Why not use Redis GEOADD and GEORADIUS for everything?" },
        { t: "p", text: "It is a legitimate answer for moderate scale and is easy to explain: GEOADD stores members in a sorted set using a geohash score and GEOSEARCH finds members in a radius. The limits are structural. A sorted set for a whole city is one key, which lives on one shard and is processed by one thread, so city-wide writes of tens of thousands per second contend on one key. It also has no concept of status or vehicle class, so we would either keep several sets or filter after the radius query. You can shard keys by cell prefix and keep separate sets per status, which at that point is our grid index implemented with more awkward primitives." },
        { t: "h", text: "How does the rider see the car moving smoothly if pings arrive every 4 seconds?" },
        { t: "p", text: "The client interpolates between points along the road geometry using the last speed and heading, and corrects gently when a new point arrives (map matching snaps the point to the road). The server sends only positions; smoothness is a client concern. For privacy and bandwidth we do not need faster pings." },
        { t: "h", text: "How would you shard the location index if one city has more drivers than one node can serve?" },
        { t: "p", text: "Partition by driver id hash inside the city and scatter-gather queries across partitions for the handful of cells in a k-ring. At about 700 matches per second against 500,000 writes per second, we optimize the write path. If queries grew heavy, we would instead partition by cell id range (so a k-ring touches one or two partitions) and handle hot downtown cells by splitting them to finer-resolution cells owned by separate partitions. Both approaches use [[consistent-hashing]] or range maps so that rebalancing moves a bounded fraction of data." },
        { t: "h", text: "What happens during a regional failover while trips are in progress?" },
        { t: "p", text: "Trip rows replicate asynchronously to a standby region, so the standby may be seconds behind. During the transition, apps keep working from local state: the driver app knows it is on a trip and keeps navigating; the rider app keeps its trip. When the new region takes over, apps reconnect and submit their local state and version; a reconciliation step takes the higher version and re-creates missing events. Payment idempotency keys make a replay of `TripCompleted` safe. This is a conscious choice of availability and bounded staleness over synchronous cross-region replication on every state change, which would add 50 to 150 ms to each transition." },
        { t: "h", text: "How do you prevent drivers and riders from cheating, for example by faking GPS?" },
        { t: "p", text: "Validate frames for impossible speed and teleportation, cross-check GPS with accelerometer and cell/Wi-Fi location, compare actual trip trace against the planned route and the quoted fare, and use stream consumers to flag accounts with patterns such as repeated cancel-and-rebook around surge. Flags feed a risk score used by dispatch (lower priority) and payment (extra checks), keeping the hot path simple." },
        { t: "h", text: "How would you add scheduled rides?" },
        { t: "p", text: "Store a trip in a SCHEDULED state with a pickup time and a quote. A scheduler ([[task-scheduling-workflows]]) wakes up some minutes before the time (more for airports) and begins normal dispatch, with a higher priority and a guarantee window. The data model barely changes; the new complexity is promise management: what to do when no driver can be found, and how many drivers to hold in reserve for committed trips." }
      ]
    },
    {
      id: "sde2-bar",
      title: "The SDE-2 bar",
      blocks: [
        { t: "table", head: ["Area", "Adequate", "Strong"], rows: [
          ["Estimation", "Gives rides per day and a rough QPS", "Derives 500k location updates/s as the real problem, shows the live index is only 200 MB, and concludes that sharding is for throughput and blast radius"],
          ["Location handling", "Writes each ping to a database", "In-memory overwrite index with TTL liveness, a log for history, lossy by design, no per-frame ack"],
          ["Geo index", "Names geohash or quadtree", "Chooses a flat cell hash map (H3 or S2), explains k-ring neighbor lookup, boundary and density cases, and resolution choice"],
          ["Matching", "Finds the nearest driver and sends an offer", "Ranks by road ETA, uses an atomic claim with TTL, sequential offers, batching for global efficiency, and a durable unique constraint as backstop"],
          ["Consistency", "Says 'use a lock'", "Separates lossy locations, linearizable driver claim, strongly consistent trip state; explains why a Redis flag is not the source of truth"],
          ["Failure handling", "Mentions retries", "Walks through accept after expiry, index crash, dispatcher crash, cancel race, with the recovery path for each"],
          ["Realtime", "Uses WebSockets", "Session registry, push fallback, versioned messages as hints with REST as truth, reconnect storm control"],
          ["Pricing and money", "Mentions surge", "Cell-level stream aggregation, smoothing, quote stored for audit, async idempotent payment via an outbox"]
        ], caption: "Strong versus adequate answers." },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "Storing driver locations in a relational database and updating rows every four seconds.",
          "Using straight-line distance as the matching criterion and never mentioning road-network ETA.",
          "Broadcasting a trip to all nearby drivers without explaining how the race is resolved.",
          "A single global geospatial index with no regional partitioning or blast-radius discussion.",
          "Treating a Redis lock as sufficient with no durable constraint and no mention of TTL or failure.",
          "Charging the rider inline and synchronously with no idempotency.",
          "Polling every second from the rider app for the driver's position.",
          "Ignoring the sparse and dense extremes of the spatial index."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second version", text: "Per-city cells. Drivers hold a WebSocket and ping every 4 seconds; the location service overwrites an in-memory H3-cell index (driver to cell, cell to set) and appends to Kafka. A request creates a durable trip, the dispatcher takes the k-ring around the pickup, ranks about ten candidates by road ETA, atomically claims the best in the index with a 15-second TTL, and pushes an offer; accept performs a CAS on the trip row guarded by a unique active-trip-per-driver index. Surge is a per-cell stream aggregate stored on the quote. Trip events leave through an outbox to payment, which charges with an idempotency key." }
      ]
    }
  ],
  takeaways: [
    "The scale problem in ride hailing is the location firehose: 2M online drivers pinging every 4 seconds is 500,000 writes per second of 100-byte records, yet the live index is only about 200 MB. Design an in-memory overwrite store, not a database.",
    "Use a flat cell grid (H3 or S2): a hash map from cell id to a set of driver ids, queried with a k-ring of neighbors. It handles movement as a cheap delete plus insert and avoids quadtree rebalancing under constant motion.",
    "Rank candidates by road-network ETA, not straight-line distance: prefilter by distance, then ask the routing service for the top ten in one batched call with a timeout and a fallback.",
    "Prevent double-booking in two layers: an atomic claim with a TTL in the owning index partition for speed, and a unique partial index on active trips per driver in the durable store for correctness. A Redis flag alone is never the source of truth.",
    "Treat the trip as an explicit state machine with optimistic versioning on every transition and an outbox that publishes events for payment, notifications and analytics.",
    "Shard by city or region cells: matching needs locality, a failure stays inside one cell, and cross-region trips are decided at request time by the pickup region.",
    "Surge is a per-cell, windowed stream computation (demand over supply) with smoothing and caps; the multiplier is frozen into a stored quote so the price shown is the price charged.",
    "Real-time delivery uses persistent WebSockets with a session registry and a push fallback; messages carry versions and are hints, while a REST read of the trip is the truth after reconnect."
  ],
  interviewQuestions: [
    { q: "Design the backend for matching riders with nearby drivers at the scale of tens of millions of trips per day.", level: "SDE-2", hint: "Separate lossy location telemetry from durable trip state, then design the cell index and the claim.", answer: ["Estimate: ~230 trips/s avg, ~700 peak, but ~500k location updates/s at peak; the live index is ~200 MB so sharding is by region for throughput and isolation.", "Drivers hold WebSockets; location service overwrites an in-memory cell index (H3/S2) and appends to Kafka; TTL provides liveness.", "Dispatch: k-ring candidates, road ETA ranking, atomic claim with TTL, sequential offers; accept is a CAS on the trip row with a unique active-trip-per-driver index.", "Surge via per-cell stream aggregation stored on the quote; payment asynchronous and idempotent through an outbox."] },
    { q: "How do you guarantee a driver is never assigned to two trips at once?", level: "SDE-2", hint: "There are two layers: one fast, one durable.", answer: ["Fast layer: compare-and-set in the single-owner index partition, available -> offered with offer_id and TTL; losers pick the next candidate.", "Durable layer: partial unique index on active trips by driver id in the trip store; the second MATCHED transition fails and returns 410.", "The in-memory claim is an optimization and can be lost on failover; correctness relies on the database constraint and optimistic versions.", "Mention timeouts: an expired offer cannot be accepted because the trip CAS checks state and offer id."] },
    { q: "Why use H3 or S2 cells instead of a quadtree or geohash for driver locations?", level: "SDE-2", hint: "Think about what a location update costs and about edges and neighbors.", answer: ["Cells have stable integer ids; the index is a hash map, so an update is O(1) delete plus insert, whereas a quadtree needs rebalancing and locking under constant movement.", "Hexagons have six equidistant neighbors, so a k-ring approximates a radius; geohash rectangles distort and have prefix discontinuities at borders.", "Always query the neighboring cells; expand the ring when sparse and pre-sort by distance when dense.", "Hierarchy gives cheap aggregation to a coarser resolution for surge."] },
    { q: "How does surge pricing work and what happens if the surge changes between the quote and the request?", level: "SDE-2", hint: "Think stream aggregation and what the quote object stores.", answer: ["Stream job computes demand and supply per cell per window, applies a monotone capped function, smooths in time and space, and writes the multiplier with a TTL.", "The pricing service embeds the multiplier and its expiry in a quote_id; the ride request references the quote, so the rider pays the shown price.", "If the quote expired, the client re-quotes and the rider confirms the new price; never silently charge a higher one.", "Guardrails: caps, regulator limits, a kill switch, and alerting on rapid changes."] },
    { q: "A gateway node holding 50,000 driver sockets crashes. What happens and how do you keep it from becoming an outage?", level: "SDE-2", hint: "Think reconnect storm and what state is lost.", answer: ["Index state is unaffected; drivers expire by TTL and repopulate on reconnect, outstanding offers time out and dispatch moves on.", "Clients reconnect with jittered exponential backoff through the load balancer; per-node connection caps and a warm pool absorb the shift.", "The session registry entries expire by TTL, and push falls back to APNs/FCM for users with no live socket.", "Deploys drain connections gradually rather than killing nodes."] },
    { q: "Estimate the number of WebSocket gateway nodes for the system.", level: "SDE-2", hint: "Use Little's law for concurrent trips and a conservative connections-per-node number.", answer: ["Concurrent trips = arrival rate times duration: 230/s x 1,200 s = 276k average, ~830k at 3x peak.", "Connections = 2M drivers + ~830k riders = ~2.8M; at 50,000 per node that is ~57 nodes, so provision ~100 for headroom and zone redundancy.", "Messages: ~500k inbound driver frames/s and ~207k rider pushes/s; check CPU and bandwidth (50 MB/s inbound) as well as connection count."] }
  ],
  quiz: [
    { q: "Two dispatch workers handling two different ride requests both pick driver D as the best candidate within the same millisecond. What prevents D from being offered both trips?", options: ["Each worker first reads D's status; whichever reads available first proceeds", "An atomic compare-and-set on D's record in the owning index partition: only one changes available to offered", "A global distributed lock held for the entire matching algorithm", "The rider app retries until a different driver appears"], answer: 1, explain: "A separate read then write is a race: both read 'available'. The check and set must be indivisible (a Lua script or single-owner thread), so exactly one claim succeeds. A global lock over the whole algorithm would serialize all dispatch. Retries from the app do not address the race." },
    { q: "Why is the live driver location index sharded by city if the whole planet's drivers fit in about 200 MB?", options: ["Because 200 MB is too much for one machine's RAM", "Because the write rate (hundreds of thousands per second) and failure isolation, not memory, are the constraint", "Because geohash cells cannot span cities", "Because riders only ever travel within their own city"], answer: 1, explain: "Memory is trivial; throughput of tiny overwrites and blast radius are what matter. A single global instance would be both a write bottleneck and a global single point of failure. The other options are false: 200 MB fits easily, and cell ids do not stop at city borders." },
    { q: "The Redis flag marking driver D as offered is lost during a failover, and D accepts two different trips from two dispatchers. What guarantees correctness?", options: ["Nothing; this is an accepted risk", "The ETA service will detect the conflict", "Kafka's exactly-once semantics", "The unique partial index on active trips per driver in the durable trip store rejects the second MATCHED transition"], answer: 3, explain: "The in-memory claim is an optimization. The durable backstop is a database constraint that makes a second active trip for the same driver impossible. Kafka and ETA services are not in the transactional path of the assignment." },
    { q: "A rider's quote showed 1.4x surge, but by the time they confirm the request the cell's multiplier is 1.8x. What should happen?", options: ["Charge the quoted 1.4x while the quote is valid, and re-quote with explicit confirmation if the quote has expired", "Charge 1.8x because it is the current price", "Cancel the request", "Average the two multipliers"], answer: 0, explain: "The quote stores the multiplier and its expiry, so the shown price is honoured within its validity window and is auditable. After expiry the rider must see and accept a new price. Silently charging more erodes trust and is often prohibited." },
    { q: "Your dispatch picks the geographically closest driver by straight-line distance. Customers complain about long pickups despite a driver being 'only 400 m away'. What is the likely root cause and fix?", options: ["The cell resolution is too coarse; use a finer grid", "Straight-line distance ignores the road network (one-way streets, rivers, no bridge); rank the top candidates by road ETA", "Driver pings are too infrequent", "Offers time out too fast"], answer: 1, explain: "Distance in a plane is not travel time. Prefilter by distance for speed, then rank about ten candidates with a batched road-network ETA call. A finer grid or more frequent pings do not change the underlying metric." },
    { q: "After a deploy restarts 40 gateway nodes at once, the system sees an extended outage even though the nodes come back in a minute. Which is the most likely cause?", options: ["The index lost all data", "Kafka lost its retention", "A reconnect storm: millions of clients retry simultaneously and overload the gateways and auth", "Surge computation crashed"], answer: 2, explain: "Mass simultaneous reconnects with no jitter overwhelm the TLS handshake, auth and registry tiers. Fixes: jittered backoff on the client, connection draining, rolling restarts in small batches, per-node limits. The index and Kafka are unaffected by gateway restarts." },
    { q: "Which store is the right home for the current position of every online driver?", options: ["A distributed in-memory structure with TTL, overwritten on each ping, with history appended to a log", "A sharded relational database with a geospatial index", "Object storage with hourly files", "A search engine like Elasticsearch with a geo field"], answer: 0, explain: "Positions are overwritten every few seconds and are meaningless after a short time, so durable transactional storage wastes write amplification. An in-memory structure with TTL gives both the throughput and the automatic expiry. Object storage is for history, and a search index is optimized for read-heavy data with slower refresh." }
  ],
  flashcards: [
    { front: "How many location updates per second does a ride-hailing platform with 2M online drivers see at a 4 s interval?", back: "2,000,000 / 4 = 500,000 updates per second. At 100 B each that is 50 MB/s, but the live index is only about 200 MB." },
    { front: "Why use an H3 or S2 cell grid for driver positions?", back: "Stable cell ids make the index a hash map (cell to driver set); updates are O(1); neighbors via k-ring approximate a radius; hierarchy supports surge aggregation." },
    { front: "Why query a k-ring instead of only the pickup cell?", back: "A driver a few meters away can sit in an adjacent cell. The k-ring covers boundaries and lets you widen the search when few candidates are found." },
    { front: "How is a driver double-booked prevented?", back: "Atomic CAS available to offered in the owning index partition (fast), plus a partial unique index on active trips by driver id in the durable store (correct)." },
    { front: "Why rank candidates by ETA and not distance?", back: "Road topology, one-way streets, barriers and traffic make straight-line distance a poor proxy for pickup time. Prefilter by distance, rank the top ten by batched ETA." },
    { front: "What is a surge quote?", back: "A stored record of the price estimate and multiplier shown to the rider, with an expiry. The ride is charged at the quoted price so what the rider saw is what they pay." },
    { front: "Why are location frames not acknowledged?", back: "They are overwrite-only and lossy; the next ping, four seconds later, supersedes a lost one and acts as a heartbeat. Acks would double the message rate for no benefit." },
    { front: "How do you compute concurrent trips?", back: "Little's law: arrival rate times time in system. 230 trips/s x 1,200 s = 276,000 average; about 830,000 at 3x peak." },
    { front: "How does a driver who crashes silently leave the available pool?", back: "The driver record has a 30 s TTL refreshed by pings; no ping means it expires from the index and from cell sets. No explicit disconnect handling is needed." },
    { front: "Why is trip payment asynchronous?", back: "A slow or failed PSP must not block trip completion or driver earnings. TripCompleted goes through an outbox; payment charges with an idempotency key derived from the trip id." }
  ],
  resources: [
    { title: "H3: Uber's Hexagonal Hierarchical Spatial Index (docs)", url: "https://h3geo.org/", type: "docs", author: "Uber / H3 project", why: "Read the resolution table and k-ring concepts; this is the grid most ride-hailing designs reference.", free: true },
    { title: "S2 Geometry Library", url: "https://s2geometry.io/", type: "docs", author: "Google", why: "The alternative cell hierarchy on a sphere; compare its cell ids and covering algorithm to H3.", free: true },
    { title: "Hello Interview: Design Uber", url: "https://www.hellointerview.com/learn/system-design/problem-breakdowns/uber", type: "article", author: "Hello Interview", why: "A practitioner's interview walkthrough; compare its matching and consistency discussion with the two-layer claim here.", free: true },
    { title: "Redis geospatial data type", url: "https://redis.io/docs/latest/develop/data-types/geospatial/", type: "docs", author: "Redis", why: "Understand what GEOADD and GEOSEARCH give you and where one sorted set per key limits you.", free: true },
    { title: "Designing Data-Intensive Applications", url: "https://dataintensive.net/", type: "book", author: "Martin Kleppmann", why: "Chapters on partitioning, transactions and stream processing underpin the claim, outbox and surge pipeline.", free: false }
  ],
  viz: ["geohash-quadtree", "estimation-calculator"]
});
