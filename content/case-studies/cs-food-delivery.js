SDH.addTopic({
  id: "cs-food-delivery",
  track: "case-studies",
  kind: "case-study",
  title: "Design Swiggy / DoorDash",
  subtitle: "Three parties, one hot meal: search nearby restaurants, take the order exactly once, and get a delivery partner to the door before the food goes cold.",
  level: 3,
  minutes: 55,
  importance: 2,
  tags: ["food-delivery", "swiggy", "doordash", "order-state-machine", "dispatch", "geo-search", "eta", "saga"],
  prereqs: ["geospatial-indexing", "saga-pattern", "caching-fundamentals", "realtime-comms"],
  related: ["cs-uber", "cs-payment-system", "cs-proximity-service", "cs-notification-system", "search-engines", "outbox-pattern", "idempotency-exactly-once", "change-data-capture", "cache-strategies", "timeouts-load-shedding", "kafka-deep-dive"],
  summary: "A food delivery platform connects customers, restaurants and delivery partners. The design has a read-heavy discovery side (geo search over restaurants and menus with fast-changing availability), a transactional order side (a state machine driven by three independent humans, each able to fail or stall), and a logistics side that assigns and batches delivery partners and predicts an honest ETA. Peak load arrives twice a day at meal times.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "We are building a service like Swiggy, Zomato or DoorDash. A customer opens the app, sees restaurants that deliver to their address, browses a menu, fills a cart, pays, and watches the order move from 'accepted' to 'being prepared' to 'on the way' to 'delivered'. A restaurant receives orders on a tablet, accepts or rejects them and marks them ready. A delivery partner receives an offer, rides to the restaurant, picks up, and delivers." },
        { t: "p", text: "What makes this harder than ride hailing ([[cs-uber]]) is that it is a **three-sided, multi-step process with waiting in the middle**. Food takes 10 to 30 minutes to cook, so the best moment to send a partner is not the moment the order is placed. Every participant can stall: the restaurant ignores the tablet, the partner's phone dies, the payment times out. And demand is sharply peaked: we assume most orders arrive around lunch and dinner. A strong design makes the order state machine explicit, makes every step idempotent and recoverable, and keeps discovery fast and separate from the transactional core." },
        { t: "callout", kind: "note", title: "What we borrow", text: "Location ingestion and the geospatial grid are the same as in [[cs-uber]]; payments follow [[cs-payment-system]]; the class-level design of an ordering system is in [[lld-food-ordering]]. We focus on what is specific here: menus and availability, the order lifecycle, batching, and ETA." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "Search and browse restaurants deliverable to an address, with filters and sort (cuisine, rating, delivery time, veg only, price)", "Geo plus text plus facets"],
          ["Functional", "View a menu with current item availability and prices", "Restaurants toggle items during the day"],
          ["Functional", "Build a cart (one restaurant per cart), apply offers, pay, place an order", "Price is revalidated at checkout"],
          ["Functional", "Restaurant accepts or rejects and updates preparation status", "Auto-cancel if no response in time"],
          ["Functional", "Assign a delivery partner, possibly batching two orders", "Offer, accept, decline, reassign"],
          ["Functional", "Live tracking and ETA for the customer; notifications on each step", "Push plus in-app"],
          ["Functional", "Cancellations, refunds, ratings", "Refund policy depends on state"],
          ["Non-functional", "Placing an order is exactly once in effect; money and order never disagree", "Idempotent everywhere"],
          ["Non-functional", "Search p99 under 300 ms; menu under 200 ms", "Read-heavy, cacheable"],
          ["Non-functional", "Order path availability 99.95% or better through meal peaks", "Degrade discovery before ordering"],
          ["Non-functional", "Handle 5x daily peak, more on match days and holidays", "Elastic plus load shedding"],
          ["Non-functional", "City-level isolation", "Failures and hot spots stay local"]
        ], caption: "Requirements." },
        { t: "h", text: "Out of scope" },
        { t: "list", ordered: false, items: [
          "Restaurant onboarding, menu digitization, partner hiring and payroll.",
          "Recommendation and ranking models beyond describing their inputs.",
          "Grocery or multi-stop dark-store fulfilment, scheduled orders, and group orders.",
          "Ads and sponsored listings, detailed promotion engine rules.",
          "Turn-by-turn navigation (routing is a service we call)."
        ] },
        { t: "h", text: "Clarifying questions" },
        { t: "list", ordered: false, items: [
          "Does the platform deliver with its own partner fleet, or do restaurants deliver? (We assume the platform's fleet.)",
          "Can a cart mix restaurants? (No; it simplifies the state machine and dispatch.)",
          "Is payment online only, or also cash on delivery? (Both; cash skips the payment gate and adds partner cash reconciliation.)",
          "How fresh must item availability be on the menu? (Seconds is fine, as long as checkout revalidates.)",
          "Is batching allowed, and how much extra delay may it add? (Yes, bounded, for example up to 8 minutes for the first customer.)"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **20 million daily active users**, each making about **10 discovery requests** (search, listing, menu) per day; **5 million orders per day**; meal peaks of **5x** the daily average; **500,000 delivery partners online** at peak, each sending a location every **5 seconds**; **500,000 restaurants** with about **100 menu items** each; an order lives about **40 minutes** from placement to delivery." },
        { t: "calc", title: "Food delivery: discovery, orders, locations, storage", lines: [
          { label: "Discovery requests per day", expr: "2e7 x 10", result: "2e8" },
          { label: "Average discovery QPS", expr: "2e8 / 86,400", result: "~2,315 /s" },
          { label: "Peak discovery QPS (5x)", expr: "2,315 x 5", result: "~11,600 /s" },
          { label: "Average order rate", expr: "5e6 / 86,400", result: "~58 /s" },
          { label: "Peak order rate (5x)", expr: "58 x 5", result: "~290 /s" },
          { label: "Partner location updates at peak", expr: "5e5 / 5 s", result: "100,000 /s" },
          { label: "Concurrent live orders at peak (Little's law)", expr: "290 /s x 2,400 s", result: "~696,000" },
          { label: "Tracking pushes at peak (upper bound: every live order)", expr: "696,000 / 5 s", result: "~139,000 messages/s" },
          { label: "Menu data", expr: "5e5 restaurants x 100 items x 500 B", result: "2.5e10 B = 25 GB" },
          { label: "Order data per day", expr: "5e6 x 5 KB (order, items, events)", result: "2.5e10 B = 25 GB/day" },
          { label: "Order data per year", expr: "25 GB x 365", result: "~9 TB/year" },
          { label: "Live location index size", expr: "5e5 x 100 B", result: "50 MB" }
        ], note: "Assumptions: 20M DAU, 10 discovery calls each, 5M orders/day, 5x meal peak, 500k partners online pinging every 5 s, 500k restaurants with 100 items of 500 B each, 40-minute order duration." },
        { t: "viz", id: "estimation-calculator", caption: "Enter 20M daily users, 10 actions each, a large read:write ratio and a 5x peak factor to get close to the 11,600 peak discovery requests per second, then change the peak factor and watch it move." },
        { t: "h", text: "What the numbers tell us" },
        { t: "list", ordered: false, items: [
          "**Discovery is 40 times the order traffic** (11,600 vs 290 per second at peak). It should be served from caches and a search index and must never run through the order database.",
          "**Menus are tiny (25 GB)** and read constantly, so they can be cached almost entirely in memory and pushed to the edge.",
          "**The order path is small in rate but high in value.** 290 per second fits a sharded relational store comfortably; the work is correctness across many steps.",
          "**Live state is about 700,000 orders.** Dispatch, ETA updates and tracking operate over this set, so per-order state machines must be cheap and recoverable.",
          "**Locations are 100,000 writes per second**, the same pattern as ride hailing but five times smaller: in-memory index, log for history, no database."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "REST over HTTPS with token auth ([[authn-authz]]) for customers; separate API surfaces for restaurant and partner apps, which also hold WebSockets ([[realtime-comms]]). Every mutating call accepts an `Idempotency-Key` ([[idempotency-exactly-once]])." },
        { t: "table", head: ["Endpoint", "Purpose", "Notes"], rows: [
          ["GET /v1/restaurants?lat=&lng=&q=&cuisine=&sort=&cursor=", "Discover deliverable restaurants", "Search index; cursor pagination; ETA estimate per result"],
          ["GET /v1/restaurants/{id}/menu", "Menu with availability", "CDN cacheable, short TTL, ETag"],
          ["PUT /v1/cart", "Replace cart contents", "Server-side cart, one restaurant, returns priced breakdown"],
          ["POST /v1/orders", "Place order from cart", "Idempotent; revalidates price, availability and serviceability"],
          ["GET /v1/orders/{id}", "Status, ETA, partner location", "Versioned; used on reconnect"],
          ["POST /v1/orders/{id}/cancel", "Cancel", "Allowed and priced by state"],
          ["POST /v1/restaurant/orders/{id}/accept|reject|ready", "Restaurant actions", "Idempotent per state; late accept returns 409"],
          ["POST /v1/partner/offers/{id}/accept|decline", "Partner response", "Offer expires; late accept returns 410"],
          ["POST /v1/partner/orders/{id}/picked-up|delivered", "Delivery progress", "Delivery confirmed with OTP or photo"]
        ], caption: "Endpoints by actor." },
        { t: "code", lang: "json", caption: "POST /v1/orders   (Idempotency-Key: cart_77-v3-attempt1)", code: `{
  "cart_id": "cart_77",
  "cart_version": 3,
  "address_id": "addr_12",
  "payment": { "method": "card_token", "token": "tok_9ab" },
  "expected_total_minor": 48700
}

201 Created
{ "order_id": "ord_01HZ", "state": "PAYMENT_PENDING", "total_minor": 48700,
  "eta": { "min_minutes": 32, "max_minutes": 40 } }

409 Conflict
{ "error": "CART_CHANGED", "changes": [
    { "item_id": "it_5", "change": "UNAVAILABLE", "old_minor": 10000 },
    { "item_id": "it_9", "change": "PRICE", "old_minor": 12000, "new_minor": 14000 } ],
  "new_total_minor": 40700 }` },
        { t: "p", text: "Three design points. `expected_total_minor` lets the server refuse to charge a different amount than the screen showed. `cart_version` prevents ordering from a stale cart on a second device. The `409 CART_CHANGED` body tells the client exactly what changed so it can ask the customer to confirm. Errors: `422` address not serviceable, `409` restaurant closed or order already placed for this cart, `429` with `Retry-After`, `503` when a city is in load-shed mode. Lists use cursor pagination ([[api-design-best-practices]])." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage choices",
      blocks: [
        { t: "table", head: ["Data", "Store", "Key and shard key", "Why"], rows: [
          ["Restaurants, menus, items, hours", "Relational (source of truth)", "restaurant_id", "Structured, edited by owners, needs constraints"],
          ["Discovery index", "Elasticsearch or OpenSearch", "Routed by city / geo shard", "Geo distance, text, facets, ranking ([[search-engines]])"],
          ["Menu cache", "Redis plus CDN", "restaurant_id + menu_version", "Read far more often than written"],
          ["Carts", "Redis with durable backing", "user_id", "Short lived, frequently updated"],
          ["Orders, items, events", "Relational, sharded", "user_id (shard number embedded in order_id); secondary view by restaurant", "State machine needs transactions and uniqueness"],
          ["Partner live location and state", "In-memory geo index per city", "cell id and partner_id", "100k writes/s, TTL liveness"],
          ["Delivery assignments", "Relational, owned by dispatch", "city_id (all assignments of a partner in one shard)", "One active assignment per partner slot must be a unique constraint; the user-sharded orders DB cannot enforce it"],
          ["Location history, event stream", "Kafka then object storage", "partition by partner_id / order_id", "Replay, ETA training, disputes"],
          ["Payments", "Payment service (own DB)", "order_id", "Isolated, ledgered ([[cs-payment-system]])"]
        ], caption: "Store per access pattern." },
        { t: "code", lang: "sql", caption: "Order tables. Price is copied onto the order line so later menu edits never change history.", code: `CREATE TABLE orders (
  order_id        CHAR(26) PRIMARY KEY,
  user_id         BIGINT NOT NULL,
  cart_id         VARCHAR(32) NOT NULL,
  cart_version    INT NOT NULL,
  restaurant_id   BIGINT NOT NULL,
  city_id         INT NOT NULL,
  state           VARCHAR(20) NOT NULL,
  version         INT NOT NULL DEFAULT 0,
  total_minor     BIGINT NOT NULL,
  currency        CHAR(3) NOT NULL,
  partner_id      BIGINT NULL,
  idempotency_key VARCHAR(64) NOT NULL,
  placed_at       TIMESTAMP NOT NULL,
  promised_by     TIMESTAMP NULL,
  UNIQUE (user_id, idempotency_key)
);
-- second guard: one live order per cart version, even if the client sends a new key
CREATE UNIQUE INDEX one_live_order_per_cart ON orders (user_id, cart_id, cart_version)
  WHERE state NOT IN ('PAYMENT_FAILED','CANCELLED','REJECTED');
CREATE TABLE order_items (
  order_id CHAR(26), line_no INT, item_id BIGINT, name_snapshot VARCHAR(120),
  unit_price_minor BIGINT, qty INT, options JSON,
  PRIMARY KEY (order_id, line_no)
);
CREATE TABLE order_events (
  order_id CHAR(26), seq INT, type VARCHAR(30), actor VARCHAR(20),
  payload JSON, at TIMESTAMP,
  PRIMARY KEY (order_id, seq)          -- one history, strictly ordered
);` },
        { t: "p", text: "**Shard key: user_id, with the shard number embedded in the order_id.** The `UNIQUE (user_id, idempotency_key)` rule is only enforced within one database, so all of a user's orders must land on one shard. Because the order id carries the shard number, every state transition, payment callback and partner action still routes directly and stays single-shard. 'This restaurant's open orders' is a secondary view fed by change data capture ([[change-data-capture]]) or the outbox. Sharding by restaurant would put a popular chain's dinner rush on one shard; sharding by city would put a whole metro on one shard ([[resharding-hotspots]])." },
        { t: "h", text: "The order state machine" },
        { t: "table", head: ["State", "Who moves it", "Next", "Timeout behavior"], rows: [
          ["PAYMENT_PENDING", "Payment result", "PLACED or PAYMENT_FAILED", "Query PSP; cancel after window"],
          ["PLACED", "Restaurant", "ACCEPTED or REJECTED", "No response in 3 min: alert, then auto-cancel and refund"],
          ["ACCEPTED", "Kitchen", "PREPARING, READY", "Prep far beyond estimate: notify, adjust ETA"],
          ["READY (partner assigned in parallel)", "Partner", "PICKED_UP", "No partner: widen search, raise incentive, escalate"],
          ["PICKED_UP", "Partner", "DELIVERED", "No movement: contact partner, ops ticket"],
          ["DELIVERED / CANCELLED / REJECTED", "terminal", "refund or settlement jobs", "n/a"]
        ], caption: "Partner assignment is a second state machine that runs beside the order: UNASSIGNED, OFFERED, ASSIGNED, ARRIVED, PICKED_UP, DELIVERED." },
        { t: "p", text: "Keeping **order state** and **delivery state** as two linked machines is important: a partner can drop out and be replaced without touching the kitchen's progress, and food can be ready while no partner is assigned. Every order transition is a compare-and-set on `(order_id, version)`, appends an event, and writes an outbox row in the same transaction; delivery transitions do the same in the dispatch database and reach the order service as events." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "h", text: "Version 1: a monolith" },
        { t: "p", text: "One application and one database. Search is a SQL query with a bounding box. The order endpoint charges the card, inserts the order, and texts a rider. It breaks in predictable places: search traffic starves orders; a slow payment gateway ties up request threads; a crashed request leaves a charged customer with no order; and a rider list scanned in SQL stops working at a few thousand riders." },
        { t: "h", text: "Version 2: split by workload" },
        { t: "list", ordered: true, items: [
          "**Discovery** (search and menu services) reads from an index and caches, fed asynchronously from the restaurant database.",
          "**Order service** owns the order state machine and is the only writer of orders. It calls payment and reacts to events.",
          "**Dispatch service** owns delivery assignments, using an in-memory geo index fed by **location service** (as in [[cs-uber]]).",
          "**Events** flow through Kafka via an outbox ([[outbox-pattern]], [[event-driven-architecture]]); notification, ETA and analytics consume them."
        ] },
        { t: "h", text: "Version 3: cities as cells" },
        { t: "p", text: "Each city (or group of small ones) gets its own dispatch partition, location index, ETA features and search routing. Orders for a restaurant are served in its city. A regional outage or a dinner spike in one metro stays contained ([[multi-region-architecture]])." },
        { t: "diagram", caption: "Full architecture. Discovery on the left is read-optimized and eventually consistent; ordering and dispatch are transactional and stateful.", dir: "LR", nodes: [
          { id: "cu", label: "Customer app", kind: "client" },
          { id: "rest", label: "Restaurant tablet", kind: "client" },
          { id: "dp", label: "Partner app", kind: "client" },
          { id: "gw", label: "API gateway", kind: "gateway", sub: "auth, limits" },
          { id: "disc", label: "Search + menu", kind: "service" },
          { id: "idx", label: "Search index", kind: "search" },
          { id: "mc", label: "Menu cache", kind: "cache" },
          { id: "os", label: "Order service", kind: "service", sub: "state machine" },
          { id: "odb", label: "Orders DB", kind: "db", sub: "sharded" },
          { id: "pay", label: "Payment service", kind: "service" },
          { id: "dis", label: "Dispatch + ETA", kind: "service" },
          { id: "geo", label: "Geo index", kind: "cache", sub: "partner positions" },
          { id: "kf", label: "Kafka", kind: "stream" },
          { id: "ntf", label: "Notify + push", kind: "worker" }
        ], edges: [
          { from: "cu", to: "gw" },
          { from: "rest", to: "gw", label: "accept / ready" },
          { from: "dp", to: "gw", label: "location, offers" },
          { from: "gw", to: "disc", label: "browse" },
          { from: "disc", to: "idx" },
          { from: "disc", to: "mc" },
          { from: "gw", to: "os", label: "cart, order" },
          { from: "os", to: "odb", label: "CAS + outbox" },
          { from: "os", to: "pay", label: "charge / refund" },
          { from: "gw", to: "dis", label: "offer replies" },
          { from: "dis", to: "geo", label: "nearby partners" },
          { from: "odb", to: "kf", label: "events", dashed: true },
          { from: "kf", to: "dis", label: "order accepted", dashed: true },
          { from: "kf", to: "ntf", dashed: true }
        ] },
        { t: "h", text: "Core flow 1: place an order" },
        { t: "sequence", caption: "Order placement with revalidation, payment and restaurant acceptance.", actors: [{ id: "c", label: "Customer" }, { id: "o", label: "Order service" }, { id: "m", label: "Menu service" }, { id: "p", label: "Payment" }, { id: "r", label: "Restaurant" }, { id: "k", label: "Kafka" }], steps: [
          { from: "c", to: "o", text: "POST /orders (Idempotency-Key, cart v3, expected total)" },
          { from: "o", to: "m", text: "revalidate items, prices, restaurant open, address serviceable", note: "read the primary or a fresh cache" },
          { from: "o", to: "o", text: "TX: insert order PAYMENT_PENDING + items + outbox", note: "unique (user_id, key) stops double placement" },
          { from: "o", to: "p", text: "charge(order_id, total) with key order_id" },
          { from: "p", to: "o", text: "captured (sync or via webhook)", dashed: true },
          { from: "o", to: "k", text: "TX: state PLACED; publish OrderPlaced", dashed: true },
          { from: "k", to: "r", text: "push new order to tablet", dashed: true, note: "repeat alarm until acknowledged" },
          { from: "r", to: "o", text: "accept, prep time 18 min", note: "CAS PLACED to ACCEPTED" },
          { from: "o", to: "c", text: "push: accepted, ETA updated", dashed: true }
        ] },
        { t: "p", text: "Narration. The order service revalidates the cart against current data because the menu the user saw may be minutes old. It persists the order before asking for money, so a crash never leaves a charge without an order. Only after payment succeeds is the restaurant notified: kitchens must never cook an unpaid order (cash orders skip this gate, with risk limits). The tablet notification is retried and alarmed because a silent tablet is a failure the design must expect; after a few minutes without acknowledgment the system calls the restaurant or cancels and refunds." },
        { t: "h", text: "Core flow 2: assign and deliver" },
        { t: "sequence", caption: "Dispatch is timed against food readiness, with a decline and reassignment.", actors: [{ id: "d", label: "Dispatch" }, { id: "g", label: "Geo index" }, { id: "a", label: "Partner A" }, { id: "b", label: "Partner B" }, { id: "o", label: "Order service" }], steps: [
          { from: "o", to: "d", text: "OrderAccepted (prep_eta = 18 min)", dashed: true },
          { from: "d", to: "d", text: "wait until travel_time(partner to restaurant) is near remaining prep time", note: "assigning too early wastes partner time" },
          { from: "d", to: "g", text: "candidates near restaurant (free or batchable)" },
          { from: "d", to: "a", text: "offer (pickup, drop, earnings), expires 30 s", note: "claim partner atomically first" },
          { from: "a", to: "d", text: "decline", dashed: true },
          { from: "d", to: "b", text: "offer" },
          { from: "b", to: "d", text: "accept" },
          { from: "d", to: "d", text: "TX in dispatch DB: insert assignment ASSIGNED + outbox", note: "unique per partner slot and per order" },
          { from: "d", to: "o", text: "partner assigned (idempotent event)", dashed: true },
          { from: "b", to: "o", text: "picked up, then delivered (OTP)" }
        ] },
        { t: "p", text: "Narration. Dispatch consumes the accepted event, predicts when the food will be ready, and starts looking a little before the partner's travel time equals the remaining prep time. It atomically claims a partner before offering, so two orders cannot be offered to the same person (the same two-layer guard as ride hailing). A decline or timeout moves to the next candidate. Pickup and delivery transitions drive customer notifications through the same event stream." },
        { t: "callout", kind: "interview", title: "The sentence to say early", text: "I will model the order and the delivery as two linked state machines, make every transition a compare-and-set with an outbox event, and keep discovery entirely off the transactional database." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: restaurant search, menus and availability",
      blocks: [
        { t: "p", text: "The home screen query is 'restaurants that will deliver to this point, open now, matching filters, ranked well, with an ETA'. Delivery feasibility is not a simple radius: each restaurant has a serviceable polygon or radius that can shrink during rain or rush, and road travel time matters." },
        { t: "compare", title: "How to find deliverable restaurants", items: [
          { name: "SQL with bounding box and filters", pros: ["Simple, one store, always fresh"], cons: ["Text search and multi-facet ranking are weak; heavy traffic competes with transactions"], useWhen: "A small city launch." },
          { name: "Search index with geo queries", pros: ["Combines geo distance, text, filters, facets and custom scoring in one query", "Scales reads with replicas; shards by city"], cons: ["Eventually consistent with the source (seconds of lag)", "Another system to feed and operate"], useWhen: "Default; our choice." },
          { name: "Precomputed cell-to-restaurant lists", pros: ["Extremely fast: look up the customer's cell, get candidate ids", "Handles polygon serviceability once, offline"], cons: ["Must be recomputed when zones change; filters and text still need another step"], useWhen: "As a candidate generator in front of ranking at large scale." }
        ] },
        { t: "p", text: "**Decision:** a search index routed by city, with the restaurant document containing location, serviceable area, cuisines, rating, price band, open hours and a coarse `is_accepting_orders` flag. Query flow: (1) filter to restaurants whose serviceable area covers the customer point (a geo-shape query, or precomputed geohash cells stored as a keyword field, see [[geospatial-indexing]]); (2) apply filters; (3) rank by a score mixing popularity, rating, predicted delivery time and personalization; (4) attach an ETA estimate from a cheap precomputed table (restaurant cell to customer cell by time of day) rather than calling routing for hundreds of results." },
        { t: "h", text: "Menus and item availability" },
        { t: "p", text: "We assume menus change rarely (price, new item) but availability toggles many times a day ('no more paneer'). Treat them differently:" },
        { t: "steps", title: "Menu read and update path", items: [
          { title: "Versioned menu blob", text: "Publishing a menu produces an immutable JSON with `menu_version`, cached in Redis and on the CDN keyed by restaurant and version. Immutable objects never need invalidation ([[cdn]])." },
          { title: "Separate availability overlay", text: "A small per-restaurant set of unavailable item ids in Redis, updated instantly when the restaurant toggles. The API (or the client) merges it with the menu. The CDN caches only the versioned blob (the small version pointer and the overlay have a very short TTL or none), so the big blob stays cacheable while availability stays fresh within seconds." },
          { title: "Propagation", text: "Restaurant DB changes flow via change data capture to Kafka, and consumers update the index, the cache and the overlay. Order of events is per restaurant id (the Kafka key)." },
          { title: "Checkout revalidation", text: "The authoritative check reads current price and availability in the order transaction path. A stale menu can cause a 409 with the changes, never a wrong charge." },
          { title: "Failure behavior", text: "If the overlay cache is lost, rebuild it from the database; if the search index lags, the restaurant may appear open for a few extra seconds and the order is rejected at checkout." }
        ] },
        { t: "h", text: "Caching the home feed" },
        { t: "p", text: "Two users 100 m apart see nearly the same list. Cache ranked candidate lists by `(geohash cell, filter set, time bucket)` with a TTL of about a minute, then apply per-user reranking cheaply in the service. Protect popular keys against stampedes with request coalescing and early refresh ([[cache-pitfalls]]). At 11,600 peak requests per second and a high hit ratio, the search cluster sees only a fraction of that." },
        { t: "h", text: "Cart and price integrity" },
        { t: "p", text: "The cart lives server-side, keyed by user, so it follows the user across devices. It stores item ids and quantities, not trusted prices; the server reprices on every read, applies offers and fees, and returns a breakdown with a `cart_version`. At checkout we recompute once more inside the order flow and compare with `expected_total_minor`. Never accept a price sent by the client." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: the order lifecycle and failure handling",
      blocks: [
        { t: "p", text: "Placing an order touches money, a restaurant, a partner and notifications. There is no distributed transaction across them, so this is a **saga** ([[saga-pattern]]) with compensations. The question is where to put the orchestration." },
        { t: "compare", title: "Orchestration vs choreography", items: [
          { name: "Choreography: services react to each other's events", pros: ["Loose coupling; each team owns its reaction"], cons: ["The end-to-end state is implicit; hard to answer 'why is this order stuck?' and hard to add a timeout across steps"], useWhen: "Side effects such as notifications and analytics." },
          { name: "Orchestration: order service drives the state machine and timers", pros: ["One place holds state, timeouts and compensations", "Easy to query and to debug", "Fits a workflow engine ([[task-scheduling-workflows]])"], cons: ["The orchestrator is a critical component and can grow into a god service"], useWhen: "The money and kitchen path; our choice." }
        ] },
        { t: "h", text: "Failure handling at each step" },
        { t: "table", head: ["Step", "Failure", "Response"], rows: [
          ["Place order", "Client times out and retries", "Unique (user_id, idempotency_key) returns the existing order"],
          ["Payment", "Unknown outcome", "Stay PAYMENT_PENDING; query PSP with the same key; resolve by webhook; cancel after window and refund if it later succeeds"],
          ["Payment succeeds, order service crashes", "Charged, order stuck", "Payment webhook and a sweeper over old PAYMENT_PENDING orders resume the transition"],
          ["Restaurant", "No acknowledgment", "Escalate (ring, call), then auto-cancel and refund at a deadline"],
          ["Restaurant", "Rejects or item out", "Compensate: full refund, offer alternatives; flag restaurant"],
          ["Dispatch", "No partner available", "Widen radius, raise incentive, delay promise honestly; cancel only as last resort with refund"],
          ["Partner", "Cancels after accept", "Release assignment, redispatch; order state unaffected"],
          ["Partner", "Phone dies after pickup", "No movement alert, contact attempts, ops workflow with refund or redelivery"],
          ["Notifications", "Push provider down", "Retry queue; app refetches order state on open; SMS fallback for critical steps ([[cs-notification-system]])"]
        ], caption: "Every step has an explicit timeout and a compensation." },
        { t: "h", text: "Making it recoverable" },
        { t: "list", ordered: false, items: [
          "**Every transition is conditional**: `UPDATE orders SET state=:next, version=version+1 WHERE order_id=:id AND state=:expected AND version=:v`. Duplicate events and double taps become no-ops.",
          "**Every effect is keyed**: charge key is the order id, refund key is order id plus reason, notification dedupe key is order id plus event sequence.",
          "**Timers are durable**: a `next_action_at` column scanned by a scheduler (or a workflow engine) drives auto-cancel and escalation, never in-memory timers that vanish on restart.",
          "**Outbox** publishes events in the same commit as the state change, so consumers never miss a transition and never see one that rolled back.",
          "**Sweeper** finds orders whose state has not progressed within the expected duration and re-drives or alerts. It is the safety net under everything else."
        ] },
        { t: "h", text: "Why not two-phase commit" },
        { t: "p", text: "The participants include a payment gateway, a human with a tablet and a human on a motorbike. None can vote 'prepared' and hold locks. Even between our own services, 2PC would couple availability ([[distributed-transactions]]). Sagas accept temporary intermediate states and fix them by compensation: refunds rather than rollbacks." },
        { t: "h", text: "Cancellation policy as data" },
        { t: "p", text: "Who pays for a cancellation depends on the state: free before acceptance, partial after cooking has started, none after pickup, always free if the platform or restaurant is at fault. Store the policy as configuration keyed by (state, actor, reason) and compute the refund as a pure function, so it is testable and auditable. The refund goes through [[cs-payment-system]] with its own key." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: partner assignment, batching, ETA and tracking",
      blocks: [
        { t: "h", text: "When and whom to assign" },
        { t: "p", text: "Assigning a partner the moment the order is placed makes him wait 20 minutes outside the kitchen. Assigning when food is ready makes the food wait and cool. The target: **the partner arrives at the restaurant at about the time the food is ready.** Dispatch estimates prep time (restaurant-specific, from history and current queue length) and the partner's travel time, and fires when `remaining_prep <= travel_to_restaurant + buffer`." },
        { t: "compare", title: "Assignment strategy", items: [
          { name: "Greedy nearest free partner per order", pros: ["Simple and fast"], cons: ["Ignores food readiness and future orders; produces long waits and poor use of partners"], useWhen: "Low density." },
          { name: "Periodic batch optimization (every 10 to 30 s)", pros: ["Solves a matching between unassigned orders and partners with a cost function: partner travel to restaurant, wait at kitchen, delivery time, fairness, batching gain", "Much better efficiency at peaks"], cons: ["Adds seconds of delay; optimizer complexity"], useWhen: "Dense city at peak. Our choice, with greedy as fallback." },
          { name: "Broadcast to nearby partners, first accept", pros: ["Robust when acceptance is low"], cons: ["Races and wasted attention; hard to optimize"], useWhen: "Last resort for unassigned orders." }
        ] },
        { t: "h", text: "Batching (stacked orders)" },
        { t: "p", text: "A partner carries two orders if it saves enough time without hurting either customer. A candidate batch is valid only if: the restaurants are the same or a short detour apart, both foods will be ready within a few minutes of each other, the drop-offs are roughly in the same direction, the first customer's added delay is below a bound (for example 8 minutes), and the food type tolerates it (not ice cream behind a soup). The dispatcher computes the best stop sequence for two orders (only a few permutations respecting pickup-before-drop), compares total cost against two separate trips, and batches only when cheaper. Each assignment then carries a list of ordered stops, and ETA for the second customer includes the first stop." },
        { t: "p", text: "The partner claim is atomic in the geo index (one of the partner's slots goes from FREE to OFFERED with a TTL) and backed durably by two constraints, one active assignment per partner slot and one per order (so a late accept of an expired offer cannot give an order two partners), in the dispatch database (sharded by city, so all of a partner rows are together; the orders database is sharded by user and could not check it). A partner with a batch has capacity 2, so the constraint is on the slot count, not on 'one active order'." },
        { t: "h", text: "ETA prediction, at a high level" },
        { t: "p", text: "The promise is a range, for example 32 to 40 minutes. Its parts: `ETA = assignment delay + max(remaining prep, partner travel to restaurant) + handoff time + travel to customer + building handoff`. Each component is estimated: prep from restaurant history and current load; travel from a routing service with traffic; handoff from typical values per restaurant and building type. A machine-learned model can predict the total directly from features (restaurant backlog, hour, weather, partner supply) and return quantiles, so we can show a range and set the promise at, say, the 80th percentile rather than the mean. The system **recomputes on events** (accepted, ready, partner assigned, picked up) and on a partner deviating from the route, and pushes changes only when they exceed a threshold so the screen does not flicker. Measure actual versus promised delivery time as the key quality metric." },
        { t: "h", text: "Live tracking" },
        { t: "list", ordered: false, items: [
          "Partner app pings every 5 s over its socket; the location service overwrites the geo index and appends to Kafka.",
          "While the order is PICKED_UP, a tracking fan-out forwards that partner's position to the subscribed customer over WebSocket or SSE, throttled to one per few seconds; about 139,000 messages per second at peak.",
          "Before pickup, show kitchen progress instead of the partner's position, both to save bandwidth and to avoid confusion.",
          "If the socket drops, the app polls `GET /orders/{id}` which returns the latest position from the index: the REST read is the truth, pushes are hints.",
          "Arrival detection uses a geofence around the restaurant and the drop-off, which also triggers automatic state hints ('partner is nearby')."
        ] },
        { t: "h", text: "Payments and settlement" },
        { t: "p", text: "Customer payment is captured before the kitchen is notified. Restaurant payouts and partner earnings are computed from completed orders and posted to a ledger, paid on a schedule, not per order ([[cs-digital-wallet]] covers the ledger mechanics). Cash on delivery flips the flow: the partner collects cash, which appears as a partner liability to be deposited, and limits and reconciliation apply." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["Pressure", "What breaks", "Mitigation"], rows: [
          ["Dinner peak (5x)", "Search cluster and order database", "Cache discovery by cell; scale read replicas and search nodes ahead of peak (predictable, so schedule it, [[auto-scaling]]); order shards sized for peak"],
          ["Match day or rainstorm (more orders, fewer partners)", "Dispatch backlog and long ETAs", "Honest ETAs, shrink serviceable radius, surge incentives, pause new orders for overloaded restaurants (backpressure)"],
          ["Hot restaurant (viral offer)", "Kitchen overwhelmed and one cache key hot", "Restaurant-level order rate cap, 'high demand' state that lengthens prep time or pauses; in-process cache for the menu"],
          ["Notification backlog", "Push provider throttling", "Priority queues: order-critical first, marketing paused ([[dead-letter-backpressure]])"],
          ["Payment gateway slow", "Threads blocked, orders pending", "Timeouts, circuit breaker, async result handling, secondary gateway for new attempts ([[circuit-breaker-bulkhead]])"],
          ["City index node failure", "Partner positions lost", "Replica takeover; partners repopulate within one ping; assignments are durable"],
          ["Regional outage", "City unavailable", "Standby in another region; live orders recovered from orders DB replica; apps refetch"]
        ], caption: "What breaks first and the countermeasure." },
        { t: "h", text: "Load shedding order" },
        { t: "p", text: "Under overload, drop value-adding features first: personalization and recommendations, then live map updates (reduce frequency), then promotional push, then new restaurant search refinements, and only then reject new orders with a clear message per city. Never drop state transitions of orders already placed ([[timeouts-load-shedding]])." },
        { t: "h", text: "Consistency choices" },
        { t: "list", ordered: false, items: [
          "Orders, assignments, payments: strong, single-shard, conditional updates.",
          "Menus, search, ratings: eventual, seconds of lag, revalidated at checkout.",
          "Locations and ETA: approximate and lossy.",
          "Cross-service effects: at-least-once events with idempotent consumers ([[delivery-semantics]])."
        ] },
        { t: "h", text: "Observability" },
        { t: "p", text: "Watch orders stuck by state and age, restaurant acknowledgment time, unassigned-order age, promised versus actual delivery time, cancellation rate by reason, and search latency by city ([[observability]]). A dashboard of 'orders older than their expected state duration' catches most failures before customers call." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why not"], rows: [
          ["Search", "Index with geo and facets", "SQL geo queries", "Weak ranking and text search; loads the transactional store"],
          ["Menu freshness", "Versioned blob plus availability overlay, checkout revalidation", "Invalidate whole menu on every toggle", "Cache churn and stampedes on popular restaurants"],
          ["Order workflow", "Orchestrated saga with durable timers", "Pure event choreography", "No single place to see a stuck order or enforce deadlines"],
          ["Dispatch timing", "Timed to food readiness", "Assign at order placement", "Partners idle outside kitchens, lower supply"],
          ["Matching", "Periodic batch optimization", "Greedy nearest", "Poor efficiency at peak; greedy kept as fallback"],
          ["Tracking", "Push with REST truth", "Client polling", "Polling 700k live orders every few seconds wastes capacity"],
          ["Order sharding", "By user id, embedded in order id", "By restaurant or city", "Creates hot shards at meal times"]
        ], caption: "Choices and their cost." },
        { t: "h", text: "Alternative: event-sourced orders" },
        { t: "p", text: "Storing only events and deriving order state gives a perfect history for disputes and analytics, and replaying fixes bugs in projections ([[event-sourcing]], [[cqrs]]). It adds snapshotting, event schema evolution and eventual read models. A state column plus an append-only events table captures most of the benefit with familiar tools, which is what we chose." },
        { t: "h", text: "What a small company should do instead" },
        { t: "p", text: "Do not start with microservices and Kafka. A modular monolith with one relational database, a search index, a cache, a background job queue and a managed push service handles tens of orders per second. Split services where scaling needs differ: discovery first, then location and dispatch ([[monolith-vs-microservices]])." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions",
      blocks: [
        { t: "h", text: "The customer's app times out on Place Order and they tap again. What happens?" },
        { t: "p", text: "The client reuses the idempotency key for the same checkout attempt. Only after a definitive payment failure does it start a new attempt with a new key, which the cart-version index allows because failed orders are excluded from it. The unique constraint on (user_id, key) returns the existing order, whose state may be PAYMENT_PENDING or PLACED. The payment call used the order id as its key, so no second charge occurs. If the client wrongly generated a new key, a secondary guard (the unique index on one live order per cart version) still blocks the duplicate." },
        { t: "h", text: "The restaurant accepts just as the auto-cancel timer fires. Who wins?" },
        { t: "p", text: "Both are conditional updates from PLACED with a version check; exactly one commits. If cancel wins, the accept returns 409 and the tablet shows cancelled; a refund is issued once. If accept wins, the timer's update affects zero rows and does nothing. No lock or coordination is needed beyond the row." },
        { t: "h", text: "How do you prevent ordering an item that just sold out?" },
        { t: "p", text: "The overlay marks it unavailable within seconds and checkout revalidates. A race remains between the checkout check and the kitchen; the restaurant can still reject or substitute, and the refund path handles it. For limited items with a stock count, decrement with a conditional update at order time, as in [[cs-flash-sale]]." },
        { t: "h", text: "How would you add scheduled orders?" },
        { t: "p", text: "Store the order as SCHEDULED with a target time and capture or authorize payment per policy. A scheduler moves it to PLACED at `target - prep - travel - buffer`, revalidating menu and restaurant hours at that moment. Cancellation is free until then." },
        { t: "h", text: "What if a partner's location stops updating mid-delivery?" },
        { t: "p", text: "The TTL marks the partner stale; tracking shows last known position with a 'location delayed' label rather than a frozen dot pretending to be live. After a threshold, notify support, call the partner, and if unreachable reassign (if food not picked up) or refund and redeliver (if it was)." },
        { t: "h", text: "How do you stop one large restaurant from dominating the order database?" },
        { t: "p", text: "Shard by user id, not restaurant. The restaurant's live order list is a secondary view served from a cache or a table keyed by restaurant id and populated by events, so writes stay spread." },
        { t: "h", text: "How do you test dispatch changes safely?" },
        { t: "p", text: "Replay recorded order and location streams in a simulator to compare the new optimizer with the current one on delivery time, partner utilization and fairness, then shadow it in production (compute but do not offer), then roll out city by city with a switch back ([[deployment-strategies]])." }
      ]
    },
    {
      id: "sde2-bar",
      title: "The SDE-2 bar",
      blocks: [
        { t: "table", head: ["Area", "Adequate", "Strong"], rows: [
          ["Scope", "Search, order, track", "Also restaurant and partner flows, cancellations, the peak pattern, and what is out of scope"],
          ["Estimation", "Orders per second", "Shows discovery dwarfs ordering, concurrent live orders by Little's law, location write rate, menu size in memory"],
          ["Search", "Use Elasticsearch", "Serviceable area, facet ranking, cell-based caching, menu version plus availability overlay, checkout revalidation"],
          ["Order flow", "Status field", "Two linked state machines, conditional transitions, outbox, timers, compensation table"],
          ["Dispatch", "Nearest rider", "Timing against prep time, atomic claim, batching with constraints, periodic optimization"],
          ["ETA", "Distance over speed", "Component breakdown, quantile promise, recompute on events, measured error"],
          ["Reliability", "Retries", "Idempotency keys per effect, unknown payment handling, sweeper, load-shed order"]
        ], caption: "Strong versus adequate." },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "One database serving search, menus, orders and locations.",
          "Trusting client-sent prices or skipping checkout revalidation.",
          "Charging after creating a kitchen ticket, or charging with no order record.",
          "No timeout for a silent restaurant or a missing partner.",
          "Assigning a partner immediately and ignoring prep time.",
          "Writing partner locations to a relational table.",
          "Batching with no bound on the first customer's delay."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second version", text: "Discovery: city-routed search index plus cell-keyed caches, menu blobs versioned with a live availability overlay. Ordering: an orchestrated saga on a sharded relational store, two linked state machines for order and delivery, conditional updates, outbox events, durable timers, idempotency keys on every effect. Dispatch: in-memory geo index, assignment timed to food readiness, periodic batch matching with bounded stacking, atomic partner claim. ETA: component estimate with a quantile promise, updated on events. Tracking: push with REST as truth." }
      ]
    }
  ],
  takeaways: [
    "Separate the read-heavy discovery side (about 11,600 peak requests per second, cache and search index) from the small but critical order side (about 290 per second, transactional).",
    "Cache menus as immutable versioned blobs with a small live availability overlay, and always revalidate price and availability at checkout.",
    "Model the order and the delivery as two linked state machines; a partner can change without touching the kitchen's progress.",
    "Every step needs a conditional transition, an idempotency key for its side effect, a durable timeout and a compensation. A sweeper catches anything that stalls.",
    "Time partner assignment to food readiness, not to order placement, and batch only when the extra delay for the first customer is bounded.",
    "Claim partners atomically in the in-memory index and back it with a durable constraint, exactly as ride hailing does for drivers.",
    "Promise an ETA range from quantiles of component estimates, recompute on events, and measure promised versus actual.",
    "Plan for predictable meal peaks: pre-scale, shed non-essential features first, and apply backpressure at the restaurant level."
  ],
  interviewQuestions: [
    { q: "Design a food delivery system like Swiggy or DoorDash.", level: "SDE-2", hint: "Split discovery, ordering and dispatch; state machines and failure handling are the core.", answer: ["Estimate discovery vs order traffic and live orders; use search index plus caches for discovery.", "Order service with a state machine, idempotent placement, outbox, saga with compensation and timers.", "Dispatch with a geo index, assignment timed to prep, batching, atomic claim; live tracking through push.", "City-level partitioning, peak handling, load shedding order."] },
    { q: "How do you keep menu item availability fresh without destroying your cache hit ratio?", level: "SDE-2", hint: "Separate what changes often from what does not.", answer: ["Versioned immutable menu blob cached at CDN and Redis.", "Small per-restaurant unavailable-items overlay updated instantly and merged at read time.", "CDC propagates changes to index and caches; checkout revalidates against current data and returns 409 with diffs."] },
    { q: "Payment succeeded but your order service crashed before marking the order placed. What happens?", level: "SDE-2", hint: "Where did you write before calling the gateway?", answer: ["The order was persisted as PAYMENT_PENDING before the charge, keyed to the payment by order id.", "The PSP webhook or a sweeper queries by the order id and applies PLACED idempotently.", "If the order can no longer be fulfilled, refund with its own idempotency key; never leave a charge without a resolution."] },
    { q: "When should a delivery partner be assigned and why?", level: "SDE-2", hint: "Balance partner idle time against food waiting.", answer: ["Estimate prep time and travel to the restaurant; assign when remaining prep approaches travel plus buffer.", "Too early wastes supply, too late cools food and breaks the promise.", "Use periodic batch matching at peak and include batching opportunities with delay bounds."] },
    { q: "How would you handle a sudden rainstorm that doubles orders and halves available partners?", level: "SDE-2", hint: "Supply and demand must be brought back into balance, honestly.", answer: ["Lengthen ETAs and show them honestly, shrink serviceable radius, offer incentives to partners, pause overloaded restaurants.", "Shed non-essential traffic, protect in-flight orders.", "Alert on unassigned-order age and use the optimizer to batch within delay limits."] }
  ],
  quiz: [
    { q: "A customer places an order, the app times out, and they tap Place Order again. Which mechanism most directly prevents two orders and two charges?", options: ["A faster database", "A unique constraint on (user_id, idempotency_key) for orders and the order id as the payment idempotency key", "A CDN in front of the order API", "Rate limiting the customer to one request per second"], answer: 1, explain: "The same key returns the same order, and the charge is keyed by the order so a retry cannot charge twice. Rate limiting only slows the duplicate; speed and CDN do not address it." },
    { q: "The restaurant toggles an item to unavailable, but the menu is cached at the CDN for 10 minutes. What design keeps the cache effective and customers protected?", options: ["Set CDN TTL to zero for all menus", "Purge the CDN on every toggle", "Cache the versioned menu, merge a small fresh availability overlay, and revalidate at checkout", "Let customers order and reject later"], answer: 2, explain: "Splitting stable content from volatile availability keeps the big object cacheable, while checkout revalidation is the guarantee. Zero TTL or constant purging destroys the hit ratio and causes origin spikes." },
    { q: "Partners often wait 15 minutes at restaurants and peak supply is short. What is the best change?", options: ["Assign earlier so partners are always ready", "Broadcast every order to all partners", "Remove restaurant acceptance", "Dispatch timed to predicted food readiness and partner travel time"], answer: 3, explain: "Arriving as the food is ready minimizes idle time and keeps food warm. Assigning earlier worsens waiting; broadcasting creates races and does not address timing." },
    { q: "The restaurant accepts at the same moment the auto-cancel timer fires. What guarantees a consistent outcome?", options: ["A conditional update from state PLACED with a version check; only one transition commits", "The tablet always wins because it is a human", "A 30 second sleep before cancelling", "Sending both events to Kafka"], answer: 0, explain: "Both transitions compete on the same row state and version; the loser affects zero rows and is told so. Sleeps only shrink the window, and Kafka ordering does not by itself prevent a conflicting state change." },
    { q: "Why is the order table sharded by user id (embedded in the order id) rather than by restaurant id?", options: ["Restaurant ids are not numbers", "It makes restaurant queries faster", "It avoids needing indexes", "Orders spread evenly and the per-user idempotency constraint stays enforceable on one shard; restaurant sharding would hot-spot popular restaurants at meal times"], answer: 3, explain: "A unique constraint only holds within one shard, and restaurant sharding concentrates a dinner rush. Transitions still route directly because the order id carries the shard. The cost is that per-restaurant lists need a secondary view built from events." },
    { q: "A partner is offered two orders from different dispatch cycles at once. What stops it?", options: ["Atomic claim of the partner's status with a TTL plus a durable constraint on active assignment slots", "The partner will decline one", "Longer offer timeouts", "Kafka partitioning by restaurant"], answer: 0, explain: "Claim-then-offer makes the check and update indivisible, and the durable constraint backs it up if in-memory state is lost. Relying on the human or timeouts does not guarantee correctness." },
    { q: "Why is a single distributed transaction across order, payment and restaurant the wrong tool?", options: ["It is too fast", "The gateway and humans cannot act as 2PC participants and holding locks for minutes is impossible; use a saga with compensations", "Sagas are always faster than transactions", "Transactions cannot include restaurants by law"], answer: 1, explain: "Steps take minutes and involve external actors that cannot prepare or hold locks. Sagas accept intermediate states and undo effects with refunds and cancellations." }
  ],
  flashcards: [
    { front: "Why keep order state and delivery state separate?", back: "A partner can cancel or be replaced while the kitchen keeps cooking; the two progress independently and each has its own timeouts." },
    { front: "What does checkout revalidation do?", back: "Re-reads current price, availability, hours and serviceability and compares to the expected total; returns 409 with a diff instead of charging a different amount." },
    { front: "How are menus cached?", back: "Immutable versioned blob at CDN and Redis, plus a small live unavailable-items overlay; no purge needed when availability changes." },
    { front: "When should dispatch assign a partner?", back: "When remaining prep time approaches the partner's travel time to the restaurant plus a buffer." },
    { front: "What constraints bound batching two orders?", back: "Nearby restaurants, similar ready times, same direction of drops, bounded extra delay for the first customer, and food suitability." },
    { front: "What is an ETA promise made of?", back: "Assignment delay, max of remaining prep and travel to restaurant, handoff, travel to customer; predicted as a quantile and updated on events." },
    { front: "What happens to a silent restaurant?", back: "Durable timer escalates (ring, call) and then auto-cancels and refunds; the state change is conditional so a late accept is rejected." },
    { front: "Why persist the order before charging?", back: "So a crash after a successful charge still leaves a record the webhook or sweeper can complete or refund." },
    { front: "Why shard orders by user_id and embed the shard in order_id?", back: "Even spread, a per-user idempotency constraint that is enforceable, and direct routing for every transition; restaurant views are built from events." }
  ],
  resources: [
    { title: "microservices.io: Saga pattern", url: "https://microservices.io/patterns/data/saga.html", type: "article", author: "Chris Richardson", why: "Orchestration versus choreography and compensations, directly applicable to the order flow.", free: true },
    { title: "microservices.io: Transactional outbox", url: "https://microservices.io/patterns/data/transactional-outbox.html", type: "article", author: "Chris Richardson", why: "Why the state change and the event must commit together.", free: true },
    { title: "Elasticsearch: Geo-distance query", url: "https://www.elastic.co/guide/en/elasticsearch/reference/current/query-dsl-geo-distance-query.html", type: "docs", author: "Elastic", why: "The building block for restaurant discovery queries.", free: true },
    { title: "H3 documentation", url: "https://h3geo.org/", type: "docs", author: "Uber / H3 project", why: "Cells for serviceability, partner lookup and demand heat maps.", free: true },
    { title: "Hello Interview: Design Gopuff (local delivery)", url: "https://www.hellointerview.com/learn/system-design/problem-breakdowns/gopuff", type: "article", author: "Hello Interview", why: "A related local-delivery breakdown with inventory and serviceability, good for contrast.", free: true }
  ],
  viz: ["estimation-calculator"],
  checked: "2026-12-13",
  sources: [
    { title: "microservices.io: Saga pattern", url: "https://microservices.io/patterns/data/saga.html", supports: "Compensating transactions, choreography versus orchestration, and lack of isolation in sagas" },
    { title: "microservices.io: Transactional outbox", url: "https://microservices.io/patterns/data/transactional-outbox.html", supports: "State change and message commit together; the relay can publish duplicates" },
    { title: "PostgreSQL: Partial indexes", url: "https://www.postgresql.org/docs/current/indexes-partial.html", supports: "A partial unique index constrains only rows matching its predicate" },
    { title: "Elasticsearch: Geo-shape query", url: "https://www.elastic.co/docs/reference/query-languages/query-dsl/query-dsl-geo-shape-query", supports: "The contains relation finds indexed service areas that enclose a point" },
    { title: "Stripe API: Idempotent requests", url: "https://docs.stripe.com/api/idempotent_requests", supports: "Payment retries with the same key return the saved result; keys can be removed after 24 hours" }
  ]
});
