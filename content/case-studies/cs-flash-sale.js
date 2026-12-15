SDH.addTopic({
  id: "cs-flash-sale",
  track: "case-studies",
  kind: "case-study",
  title: "Design an E-commerce Flash Sale",
  subtitle: "Two million people, ten thousand phones, one minute: reject almost everyone cheaply and never sell unit 10,001.",
  level: 3,
  minutes: 55,
  importance: 3,
  tags: ["flash-sale", "inventory", "redis", "lua", "oversell", "waiting-room", "rate-limiting", "graceful-degradation"],
  prereqs: ["caching-fundamentals", "distributed-cache", "rate-limiting-algorithms", "idempotency-exactly-once"],
  related: ["cs-ticket-booking", "cs-payment-system", "cs-rate-limiter", "cdn", "message-queues", "dead-letter-backpressure", "timeouts-load-shedding", "circuit-breaker-bulkhead", "auto-scaling", "outbox-pattern", "cache-pitfalls"],
  summary: "A flash sale is a tiny inventory under a hundredfold traffic spike. The design filters load in layers (CDN, waiting room, rate limits), decides winners with an atomic counter in Redis, turns winners into orders asynchronously at a rate the database can absorb, and keeps the database as the authority with a conditional update and reconciliation so that stock is never oversold.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "An online store announces that 10,000 units of a popular phone go on sale at noon at a steep discount. Two million people are waiting. At 12:00:00 they all press Buy. The site must stay up, sell exactly 10,000 units (not 10,050), give each buyer one unit, take payment, and not bring down the rest of the store while it does so." },
        { t: "p", text: "This inverts the usual priorities. Normally we try to serve every request well; here **99.5% of buy requests must fail**, so the key design goal is to fail them as early, cheaply and politely as possible, while the lucky 0.5% go through a path that is slow enough for the database to be correct. The interview is about where each request dies, how the counter stays correct, and what happens when a component fails mid-sale." },
        { t: "callout", kind: "note", title: "Difference from ticketing", text: "[[cs-ticket-booking]] allocates distinct seats and lets users choose. A flash sale allocates interchangeable units from a counter, which is simpler per request but hotter: every request touches the same one number." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "Show the product page with a countdown and stock status before and during the sale", "Mostly static"],
          ["Functional", "At sale start, let eligible users attempt to buy one unit each", "One per user, per sale"],
          ["Functional", "Reserve a unit for a winner and give them time to pay", "For example 10 minutes"],
          ["Functional", "Create an order, take payment, confirm", "Payment as in [[cs-payment-system]]"],
          ["Functional", "Return unpaid reservations to stock", "Waiting users can win released units"],
          ["Functional", "Admin can configure sale start, stock and pause", "Kill switch"],
          ["Non-functional", "Never oversell; never sell one user two units", "Hard invariants"],
          ["Non-functional", "Buy attempt answered in under 500 ms at p99 even under peak", "Answer can be 'sold out' or 'queued'"],
          ["Non-functional", "The rest of the store is unaffected", "Isolation"],
          ["Non-functional", "Fairness: no obvious advantage to bots; first-come or random, documented", "Best effort"],
          ["Non-functional", "Durability of confirmed orders", "No lost paid orders"]
        ], caption: "Requirements." },
        { t: "h", text: "Out of scope" },
        { t: "list", ordered: false, items: [
          "Cart with multiple products, recommendations, coupons and complex promotions.",
          "Shipping and warehouse allocation beyond a single stock pool.",
          "Returns and post-sale support.",
          "Building the CDN or DDoS scrubbing service (we use them)."
        ] },
        { t: "h", text: "Clarifying questions" },
        { t: "list", ordered: false, items: [
          "One unit per user? Is identity a logged-in account with verified phone? (Yes.)",
          "Is underselling acceptable if it prevents overselling? (Yes briefly; released units return to the pool.)",
          "Must the winner pay immediately? (Within 10 minutes.)",
          "How many concurrent sales? (A few; isolate each.)",
          "Is first-come fairness required? (No strict order; we can use a queue or lottery.)"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **10,000 units**; **2 million interested users**; the site normally serves about **2,000 requests per second**; in the first **60 seconds** each user produces about **5 requests** (page, stock status, buy and retries); buy clicks concentrate in the first **10 seconds**; **500 B** per request and response of dynamic traffic and a **200 KB** page that is mostly static; orders average **2 KB**." },
        { t: "calc", title: "Flash sale: arrival rate, rejection ratio, downstream load", lines: [
          { label: "Total requests in first minute", expr: "2e6 x 5", result: "1e7" },
          { label: "Average rate in that minute", expr: "1e7 / 60", result: "~167,000 /s" },
          { label: "Spike vs normal", expr: "167,000 / 2,000", result: "~83x (call it 100x)" },
          { label: "Buy clicks in first 10 s", expr: "2e6 / 10", result: "200,000 /s" },
          { label: "Fraction of users who can win", expr: "1e4 / 2e6", result: "0.5%" },
          { label: "Page bytes if served from origin", expr: "2e6 x 200 KB", result: "400 GB (serve from CDN)" },
          { label: "Page bandwidth over 60 s at the edge", expr: "400 GB / 60", result: "~6.7 GB/s = ~53 Gbps" },
          { label: "Dynamic API egress", expr: "167,000 x 500 B", result: "~83 MB/s" },
          { label: "Orders to create", expr: "1e4 winners", result: "1e4" },
          { label: "DB order rate if drained at 1,000/s", expr: "1e4 / 1,000", result: "10 s to persist all orders" },
          { label: "Order storage", expr: "1e4 x 2 KB", result: "20 MB" }
        ], note: "Assumptions: 10k units, 2M users, 5 requests each in the first minute, buys concentrated in 10 s, 200 KB mostly static page, 500 B dynamic payloads, 2 KB orders. The 2,000 /s normal load is an assumption for scale." },
        { t: "viz", id: "estimation-calculator", caption: "Compare the peak request rate with the tiny order volume: the whole system exists to turn 200,000 clicks per second into 10,000 orders." },
        { t: "h", text: "What the numbers tell us" },
        { t: "list", ordered: false, items: [
          "**The data is trivial; the burst is the problem.** 20 MB of orders, but 200,000 buy clicks per second and 53 Gbps of page traffic.",
          "**The static page must come from a CDN** ([[cdn]]). Serving 400 GB from origin servers in a minute is pointless.",
          "**Only 0.5% of users can win**, so admission must be cheap: reject as early as possible, ideally before the application servers.",
          "**One Redis key is a bottleneck candidate.** A single Redis shard handles on the order of 100,000 simple operations per second, so 200,000 per second on one key needs upstream filtering or stock splitting.",
          "**The database needs to absorb only 10,000 orders**, which is easy if we feed it through a queue at a steady rate, and impossible if 200,000 transactions per second hit one row."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "The product page and its assets are static files on the CDN. Dynamic calls are few and tiny. All purchase calls need an authenticated session ([[authn-authz]]) and are rate limited." },
        { t: "table", head: ["Endpoint", "Purpose", "Notes"], rows: [
          ["GET /v1/sales/{id}/status", "Coarse state: UPCOMING, LIVE, SOLD_OUT, plus server time", "Cached at the edge for 1 s; this drives the countdown"],
          ["POST /v1/sales/{id}/queue", "Join the waiting room", "Returns a signed ticket and position"],
          ["POST /v1/sales/{id}/purchase", "Attempt to claim a unit", "Idempotent; needs queue token; returns 202 or 409"],
          ["GET /v1/purchases/{id}", "Reservation and order state", "Poll with server-directed interval"],
          ["POST /v1/purchases/{id}/pay", "Pay for the reservation", "Idempotent; unknown results resolved by webhook"],
          ["POST /v1/admin/sales/{id}/pause", "Kill switch", "Propagates to edge and service within seconds"]
        ], caption: "Endpoints." },
        { t: "code", lang: "json", caption: "POST /v1/sales/sale_77/purchase   (Idempotency-Key: user_42-sale_77)", code: `{ "queue_token": "eyJhbGciOiJIUzI1NiJ9..." }

202 Accepted
{ "purchase_id": "pur_9Qa1", "state": "RESERVED",
  "pay_by": "2026-12-13T12:10:04Z", "poll_after_ms": 1000 }

409 Conflict
{ "error": "SOLD_OUT" }                 // client must stop retrying; released units are announced via /status

429 Too Many Requests
{ "error": "SLOW_DOWN", "retry_after_ms": 3000 }` },
        { t: "p", text: "The idempotency key is derived from user and sale, so double clicks and retries map to the same purchase. `409 SOLD_OUT` is explicitly final so clients stop hammering. `429` carries a server-chosen delay with jitter to prevent synchronized retries ([[retries-backoff-jitter]]). Server time is returned so the client countdown does not depend on the device clock." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage choices",
      blocks: [
        { t: "p", text: "Two stores with distinct jobs. **Redis** holds the fast, disposable admission state: remaining stock, who already claimed, and a stream of accepted claims. The **relational database** is the source of truth for sales, stock and orders, with constraints that make overselling impossible regardless of what Redis says." },
        { t: "table", head: ["Redis key", "Type", "Meaning"], rows: [
          ["sale:{77}:stock", "string (integer)", "Units still claimable"],
          ["sale:{77}:buyers", "hash", "User id -> claim id for users that hold a claim"],
          ["sale:{77}:claims", "stream", "Accepted claims to be turned into orders"],
          ["sale:{77}:reservations", "sorted set by expiry", "Unpaid reservations to release"],
          ["sale:{77}:status", "string", "UPCOMING, LIVE, PAUSED (sold out is derived from stock, so released units can be claimed again)"]
        ], caption: "The braces are a Redis Cluster hash tag so all keys of a sale live in one slot and a script can touch them atomically." },
        { t: "code", lang: "sql", caption: "Source of truth. The stock check and the unique key are the final guards.", code: `CREATE TABLE sale_stock (
  sale_id   BIGINT PRIMARY KEY,
  sku_id    BIGINT NOT NULL,
  total     INT NOT NULL,
  sold      INT NOT NULL DEFAULT 0,       -- reserved or paid
  CHECK (sold >= 0 AND sold <= total)
);
CREATE TABLE orders (
  order_id     CHAR(26) PRIMARY KEY,
  sale_id      BIGINT NOT NULL,
  user_id      BIGINT NOT NULL,
  state        VARCHAR(16) NOT NULL,      -- PENDING_PAYMENT, PAID, EXPIRED, CANCELLED
  amount_minor BIGINT NOT NULL,
  pay_by       TIMESTAMP NOT NULL,
  claim_id     VARCHAR(32) NOT NULL,      -- id of the Redis stream entry
  created_at   TIMESTAMP NOT NULL,
  UNIQUE (sale_id, claim_id),
  active_user_key BIGINT NULL,            -- user_id while active, NULL once expired
  UNIQUE (sale_id, active_user_key)
);` },
        { t: "p", text: "`UNIQUE (sale_id, claim_id)` makes consumption of the stream idempotent: redelivery inserts nothing new. `UNIQUE (sale_id, active_user_key)` enforces one active order per user while allowing a user whose reservation expired to try again (NULLs do not collide). PostgreSQL users would use a partial unique index instead. Order creation first inserts the order, then does `UPDATE sale_stock SET sold = sold + 1 WHERE sale_id = :s AND sold < total` in the same transaction; zero rows affected means roll back and reject the claim. Insert comes first so that a redelivered claim is recognised as a duplicate; the other way round, redelivery of the last unit would find `sold = total` and tell the winner it is sold out. See [[transactions-acid]]." },
        { t: "h", text: "Why not put the counter only in the database?" },
        { t: "p", text: "One row updated 200,000 times a second serializes on a row lock. Each update holds the lock until commit, typically milliseconds, giving roughly hundreds to a few thousand commits per second on one row. Connection pools fill, timeouts cascade, and the store goes down with the sale. The database is fine for **10,000** accepted writes paced by a queue, not 2,000,000 attempts." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "h", text: "Version 1: naive" },
        { t: "p", text: "`POST /buy` reads stock from the database, checks it is positive, inserts an order and decrements. Under load two requests read `stock = 1` and both proceed: oversell. Fixing that with `SELECT ... FOR UPDATE` turns the single row into a queue of blocked connections and the whole site falls over." },
        { t: "h", text: "Version 2: atomic counter and asynchronous orders" },
        { t: "list", ordered: true, items: [
          "Serve the page from the **CDN**; only tiny dynamic calls reach us.",
          "Decide winners with an **atomic script in Redis** that checks status, duplicate buyer and stock, decrements and records the claim.",
          "Publish claims to a **stream or queue** ([[message-queues]]) and let **order workers** create orders in the database at a fixed rate.",
          "Keep **checkout and order services for the sale isolated** from the main store (separate deployments, pools and databases or schemas), so a meltdown does not spread ([[circuit-breaker-bulkhead]])."
        ] },
        { t: "h", text: "Version 3: protect and harden" },
        { t: "list", ordered: true, items: [
          "A **waiting room** and **edge rate limiting** that admit users at a controlled rate and filter bots ([[rate-limiting-algorithms]]).",
          "A **stock-exhausted flag** cached at the edge and in each API instance, so after the sell-out almost all requests are rejected locally.",
          "A **reservation expiry** job returning unpaid stock, and a **reconciliation** job comparing Redis with the database.",
          "Pre-warming, load testing and a kill switch."
        ] },
        { t: "diagram", caption: "Full architecture. Each layer from left to right rejects more traffic than the one before.", dir: "LR", nodes: [
          { id: "u", label: "Users", kind: "client" },
          { id: "cdn", label: "CDN + edge rules", kind: "cdn", sub: "static, bot filter" },
          { id: "wr", label: "Waiting room", kind: "service", sub: "admission tokens" },
          { id: "gw", label: "API gateway", kind: "gateway", sub: "per-user limits" },
          { id: "buy", label: "Purchase service", kind: "service", sub: "stateless" },
          { id: "rd", label: "Redis (sale slot)", kind: "cache", sub: "stock + claims" },
          { id: "w", label: "Order workers", kind: "worker", sub: "paced consumers" },
          { id: "db", label: "Orders DB", kind: "db", sub: "source of truth" },
          { id: "pay", label: "Payment service", kind: "service" },
          { id: "exp", label: "Expiry + recon", kind: "cron" },
          { id: "n", label: "Notify", kind: "worker" }
        ], edges: [
          { from: "u", to: "cdn" },
          { from: "cdn", to: "wr", label: "join" },
          { from: "wr", to: "gw", label: "admitted" },
          { from: "gw", to: "buy" },
          { from: "buy", to: "rd", label: "Lua claim" },
          { from: "rd", to: "w", label: "claims stream", dashed: true },
          { from: "w", to: "db", label: "TX insert + sold++" },
          { from: "buy", to: "db", label: "read order" },
          { from: "u", to: "pay", label: "pay" },
          { from: "pay", to: "db", label: "mark PAID" },
          { from: "exp", to: "db", label: "expire" },
          { from: "exp", to: "rd", label: "release stock" },
          { from: "db", to: "n", label: "events", dashed: true }
        ] },
        { t: "h", text: "Core flow 1: claim a unit" },
        { t: "sequence", caption: "The hot path never touches the database.", actors: [{ id: "u", label: "User" }, { id: "g", label: "Gateway" }, { id: "p", label: "Purchase svc" }, { id: "r", label: "Redis" }, { id: "w", label: "Order worker" }, { id: "d", label: "DB" }], steps: [
          { from: "u", to: "g", text: "POST /purchase (queue_token)" },
          { from: "g", to: "g", text: "verify token, rate limit, local sold-out flag", note: "most requests end here after sell-out" },
          { from: "g", to: "p", text: "forward" },
          { from: "p", to: "r", text: "EVAL claim.lua (stock, buyers, claims)" },
          { from: "r", to: "p", text: "OK + claim_id | SOLD_OUT | ALREADY", dashed: true },
          { from: "p", to: "u", text: "202 RESERVED, poll order", dashed: true },
          { from: "r", to: "w", text: "XREADGROUP claim", dashed: true },
          { from: "w", to: "d", text: "TX: insert order PENDING_PAYMENT; sold++ if sold < total, else ROLLBACK", note: "idempotent on claim_id" },
          { from: "w", to: "r", text: "add to reservations (or record rejection), then XACK", dashed: true }
        ] },
        { t: "p", text: "Narration. The gateway rejects requests without a valid admission token, over the rate limit, or after sold-out. The purchase service runs one script that is atomic because Redis executes scripts without interleaving other commands. Winners get `202` at once; an order worker then writes the order to the database at a controlled pace. If the database refuses a claim (`sold = total`), the worker records it as rejected so that polling returns sold out, and does not give the unit back to Redis. The client polls until the order is visible. The database never sees losers." },
        { t: "h", text: "Core flow 2: pay, or release" },
        { t: "sequence", caption: "Payment success or expiry, with stock returned exactly once.", actors: [{ id: "u", label: "User" }, { id: "p", label: "Payment" }, { id: "d", label: "DB" }, { id: "e", label: "Expiry job" }, { id: "r", label: "Redis" }], steps: [
          { from: "u", to: "p", text: "pay(order_id) with idempotency key" },
          { from: "p", to: "d", text: "CAS PENDING_PAYMENT -> PAID", note: "only if pay_by not passed" },
          { from: "d", to: "p", text: "ok", dashed: true },
          { from: "e", to: "d", text: "find overdue PENDING_PAYMENT orders" },
          { from: "e", to: "d", text: "TX: CAS -> EXPIRED; sold--; active_user_key = NULL", note: "loses cleanly if payment won" },
          { from: "e", to: "r", text: "release.lua: INCR stock once per order_id; remove from buyers", note: "only after DB commit" }
        ] },
        { t: "p", text: "Narration. Payment and expiry race on the same order row, and the conditional state update lets exactly one win. Only after the database commits the expiry do we return the unit to Redis, guarded by a per-order release marker so it cannot be returned twice. If payment succeeds at the provider after the order expired, refund it ([[cs-payment-system]])." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: keeping the inventory counter correct",
      blocks: [
        { t: "p", text: "The counter must answer 'may this user have a unit?' atomically, extremely fast, and without double-counting on retries." },
        { t: "compare", title: "Ways to decrement stock", items: [
          { name: "GET, check, then DECR in application code", pros: ["Obvious"], cons: ["Race between read and write: oversell"], useWhen: "Never." },
          { name: "DECR and undo if negative", pros: ["Single atomic op", "Very simple"], cons: ["Counter goes negative and the compensating INCR races with other logic; no one-per-user check in the same step"], useWhen: "Only for loose limits." },
          { name: "Lua script: check status, buyer set, stock, then decrement and record", pros: ["All rules atomic in one round trip", "Enforces one per user and emits the claim together"], cons: ["Scripts block the shard while running, so keep them tiny; all keys must be in one hash slot"], useWhen: "Our choice." },
          { name: "Database conditional update", pros: ["Durable and exact"], cons: ["Hot row limits throughput to about thousands per second at best"], useWhen: "As the authoritative second check, fed at a controlled rate." }
        ] },
        { t: "code", lang: "text", caption: "claim.lua (Lua run by Redis, shown as text). KEYS: status, stock, buyers, claims. ARGV: user_id.", code: `local prev = redis.call('HGET', KEYS[3], ARGV[1])      -- retry: hand back the same claim
if prev then return {'ALREADY', prev} end
if redis.call('GET', KEYS[1]) ~= 'LIVE' then return {'NOT_LIVE'} end
local left = tonumber(redis.call('GET', KEYS[2]) or '0')
if left <= 0 then return {'SOLD_OUT'} end
redis.call('DECR', KEYS[2])
local id = redis.call('XADD', KEYS[4], '*', 'user', ARGV[1])
redis.call('HSET', KEYS[3], ARGV[1], id)
return {'OK', id}` },
        { t: "p", text: "Because the decrement and the claim record happen in the same script, we cannot lose a claim between two separate calls. An `ALREADY` result lets a retrying client fetch its existing purchase, so retries are harmless ([[idempotency-exactly-once]])." },
        { t: "h", text: "What Redis does not guarantee" },
        { t: "p", text: "Redis persistence and replication are asynchronous by default. If the primary fails, the replica may be missing the last writes: claims acknowledged to users may vanish, and the stock counter may be **higher** than it should be, which invites overselling. With `appendfsync everysec` up to about a second of writes can be lost. Therefore:" },
        { t: "list", ordered: false, items: [
          "**The database check is mandatory.** Order creation decrements `sale_stock` only if `sold < total`. Even if Redis admits too many claims, the database rejects the extra ones and the user is told sold out.",
          "**After a failover, pause and rebuild.** Set status PAUSED, compute `remaining = total - sold` from the database (minus any recovered claims still waiting to be persisted, which already own a unit), repopulate the buyers hash from active orders and those claims, then resume.",
          "**Accept brief underselling.** Losing a claim means a unit remains unsold for a while; it returns to the pool by reconciliation. That is far better than overselling.",
          "**WAIT or synchronous replication** reduces loss at the cost of latency, but does not make Redis a consensus system; do not claim it does."
        ] },
        { t: "h", text: "Beating the single-key limit: split stock" },
        { t: "p", text: "If admitted load still exceeds one shard, split 10,000 units into 10 buckets of 1,000, each a separate key on a different shard. Route each user to bucket `hash(user_id) mod 10`. The invariant still holds because each bucket only decrements itself. The costs: a bucket can sell out while others have units (let the client be redirected once to another bucket, or rebalance with a controller moving stock), and the one-per-user check must be in the same bucket, which user-based routing provides until a redirect breaks it (the home bucket does not know about a claim made elsewhere, so also record it there, or let the database unique key reject the second order). The database remains the global authority. Prefer filtering upstream before splitting: a waiting room that admits 50,000 users per second makes splitting unnecessary." },
        { t: "h", text: "Database write path" },
        { t: "p", text: "Workers consume the stream with a consumer group. Each order is one transaction: insert the order, then the conditional update of `sale_stock`. Contention on the `sale_stock` row is bounded by the number of workers; at about a thousand orders per second (which needs the row lock held only about 1 ms) the 10,000 orders drain in ten seconds; at 5 ms per lock hold it is about 200 per second and 50 seconds, still acceptable. Batching several claims into one transaction reduces commits. If a worker crashes after committing but before acking, the redelivery hits `UNIQUE (sale_id, claim_id)` and is ignored, and the worker acks ([[delivery-semantics]]). Poison entries go to a dead letter stream and raise an alert ([[dead-letter-backpressure]])." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: absorbing the spike and stopping bots",
      blocks: [
        { t: "p", text: "Design the funnel: each layer should remove most of what remains, using the cheapest possible check." },
        { t: "table", head: ["Layer", "What it removes", "Mechanism", "Cost per request"], rows: [
          ["CDN", "Page, images, scripts", "Cached static assets, status cached for 1 s", "Lowest"],
          ["Edge security", "Obvious bots, floods", "IP and fingerprint rules, challenges, DDoS protection", "Very low"],
          ["Waiting room", "Excess users", "Queue ticket, controlled admission, signed tokens", "Low"],
          ["Gateway", "Abusive clients, repeats", "Token verification, per-user rate limit, local sold-out flag", "Low"],
          ["Redis script", "Everyone after stock is gone", "Atomic check and decrement", "One network round trip"],
          ["Database", "Nothing should be rejected here except as a safety net", "Conditional update and constraints", "Highest"]
        ], caption: "Defence in depth." },
        { t: "h", text: "Waiting room choices" },
        { t: "compare", title: "Admission strategies", items: [
          { name: "No queue, pure rate limit", pros: ["Very little to build"], cons: ["Arbitrary winners, retry storms, bot advantage"], useWhen: "Small sales." },
          { name: "Queue with admission tokens", pros: ["Flat load, visible progress, fair-ish ordering"], cons: ["One more system that must itself scale"], useWhen: "Our default for large sales." },
          { name: "Lottery among registrants", pros: ["No race at all, strongest bot resistance with verified identities"], cons: ["Product change; not a 'flash' experience"], useWhen: "Scarcest items." }
        ] },
        { t: "p", text: "Admission rate: there is no point letting in more users than the sale can serve. With 10,000 units, admitting a few tens of thousands covers expected conversion and drop-outs. A controller admits in waves, watching remaining stock and Redis load, and announces sold out to everyone still queued. The queue itself must be served from the edge or a horizontally scalable service; users poll with server-chosen, jittered intervals. See the waiting room deep-dive in [[cs-ticket-booking]]." },
        { t: "h", text: "Bot and abuse protection" },
        { t: "list", ordered: false, items: [
          "Require a verified account created before the sale window; limit one purchase per account, device, payment instrument and address.",
          "Challenge suspicious clients (managed challenge or CAPTCHA) at queue join, not at the buy instant.",
          "Randomize queue position for users who arrive before start, so script speed does not matter.",
          "Sign tokens bound to user and session with short expiry; reject replayed tokens.",
          "Do not expose the sale product id or purchase endpoint before start; release it with the status change.",
          "Post-sale: detect clusters (same address, card, device) and cancel with refunds before shipping."
        ] },
        { t: "h", text: "Warm-up and capacity" },
        { t: "list", ordered: false, items: [
          "Autoscaling reacts in minutes; a flash sale ramps in seconds ([[auto-scaling]]). **Pre-scale** the gateway, purchase service and workers before noon.",
          "Pre-load the Redis keys, pre-open database and Redis connections, warm application code paths with synthetic requests, and prime the CDN.",
          "Load test with realistic retry behavior at two or three times the expected peak.",
          "Prepare the runbook: pause button, lower admission rate, enable a static 'sale over' page."
        ] },
        { t: "h", text: "Local caching of sold-out" },
        { t: "p", text: "Once Redis reports sold out, publish the event; every gateway and purchase instance sets a flag in memory and the CDN flips the status object. From then on almost all 200,000 requests per second are answered without any shared-state access. If units come back from expiry, publish again and clear the flag; a few seconds of staleness is fine. This also protects Redis from hot-key load ([[cache-pitfalls]])." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: orders, payment, reconciliation and degradation",
      blocks: [
        { t: "h", text: "Idempotent order creation" },
        { t: "p", text: "Three keys prevent duplicates: the client's `Idempotency-Key` (user plus sale), the script's buyers hash (one active claim per user), and the database uniqueness on claim id and active user. Payment uses the order id as its provider idempotency key. Each protects a different retry: a client retry, a second device, and a redelivered stream entry." },
        { t: "h", text: "Payment window and release" },
        { t: "p", text: "Give winners a fixed window (for example 10 minutes) to pay. Short windows free stock quickly; long windows are kinder to users with slow banking apps. The expiry job scans a sorted set or an index on `pay_by`, flips the order to EXPIRED with a state-conditional update, restores the database count, and then releases the unit in Redis. A released unit may be offered to the next person in the queue, or to everyone who is still waiting. Communicate honestly: 'more units may become available in 10 minutes'." },
        { t: "h", text: "Reconciliation" },
        { t: "p", text: "Run a periodic check during and after the sale: `redis_stock + claims not yet persisted + database sold` should equal `total`. Discrepancies mean lost claims (stock too low in Redis: add back), duplicate releases (too high: subtract and investigate), or stuck stream entries (redrive). The two stores cannot be read at one instant, so act only on differences that persist, ideally with the sale paused, and add stock back through the same per-order release marker so a late release cannot add it twice. The database always wins. After the sale, reconcile orders against payment provider records so every paid order exists and every captured payment has an order." },
        { t: "h", text: "Graceful degradation" },
        { t: "table", head: ["Failure", "Behavior"], rows: [
          ["Redis primary fails", "Pause the sale, fail over, rebuild counters from the database, resume"],
          ["Database slow", "Claims accumulate in the stream (bounded by stock); workers slow; users see 'reserving your order' rather than errors"],
          ["Order workers crash", "Unacked entries stay pending; another consumer takes them over (XAUTOCLAIM, Redis does not redeliver by itself); inserts are idempotent"],
          ["Payment provider down", "Extend pay_by, show a message, do not release stock prematurely; circuit break"],
          ["Gateway overloaded", "Serve static queue page from CDN; shed non-essential calls ([[timeouts-load-shedding]])"],
          ["Bot surge", "Tighten edge rules, raise challenge level, slow admission"]
        ], caption: "Each failure has a defined, rehearsed response." },
        { t: "p", text: "The stream between Redis and the database is also a buffer: even a minute of database trouble loses nothing as long as Redis survives, because at most 10,000 entries are waiting. If you prefer a durable log, write claims to Kafka ([[kafka-deep-dive]]), but then the claim and publish are no longer one atomic step, so you need the Redis stream plus a relay, which is the outbox idea ([[outbox-pattern]])." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["Pressure", "What breaks", "Mitigation"], rows: [
          ["10x more users (20M)", "Waiting room and edge", "Queue at the edge provider, longer polling intervals, lottery model"],
          ["Much larger stock (1M units)", "Single hot Redis key and order write rate", "Bucketed stock, partitioned stream and order tables, more workers"],
          ["Many concurrent sales", "Shared Redis and DB contention", "Separate slots or clusters per sale, per-sale bulkheads"],
          ["Sold-out thundering polls", "Status endpoint", "CDN-cached status, jittered intervals, stop polling on final answers"],
          ["Login service load", "Authentication collapses before the sale starts", "Require login in advance, long-lived sessions, verify tokens locally at the gateway"],
          ["Database hot row", "sold counter contention", "Batch inserts per worker, or split stock rows by bucket"]
        ], caption: "Bottlenecks." },
        { t: "h", text: "Consistency choices" },
        { t: "list", ordered: false, items: [
          "Stock in Redis: fast and approximately right, used for admission.",
          "Stock in the database: exact, used to commit orders.",
          "Status shown to users: eventually consistent within a second.",
          "Payment: idempotent and reconciled."
        ] },
        { t: "h", text: "Isolation from the main store" },
        { t: "p", text: "Run the sale's services, Redis and database separately, with their own limits. A shared database or thread pool lets a promotion for one product slow checkout for everyone else. The sale domain is a bulkhead; the only shared pieces should be identity (verified locally with tokens), catalog data (cached) and payments (with its own quota)." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why not"], rows: [
          ["Admission counter", "Redis Lua script", "Database row lock", "One row cannot take the request rate and takes the site down"],
          ["Order creation", "Asynchronous via stream", "Synchronous insert in request", "Ties user latency and concurrency to the database"],
          ["Authority", "Database conditional update", "Redis only", "Asynchronous replication can lose writes and oversell"],
          ["Reserve timing", "Claim on click, pay later", "Charge at click", "Payment latency and failures would block the hot path"],
          ["Fairness", "Waiting room with randomized start", "First request wins", "Rewards bots and causes stampede"],
          ["Stock layout", "Single key, filtered upstream", "Bucketed keys from the start", "Extra rebalancing complexity; adopt only if measured"]
        ], caption: "Choices." },
        { t: "h", text: "Alternative: pre-issued tokens" },
        { t: "p", text: "Generate exactly 10,000 purchase tokens in advance and push them into a Redis list; a claim is `LPOP`. It is simple and atomic, with nothing to decrement, and tokens can carry random ids that are hard to guess. The downside is that returns, per-user limits and dynamic stock changes need extra handling. It is a good answer when stock is fixed." },
        { t: "h", text: "Alternative: queue everything" },
        { t: "p", text: "Put all buy requests into a queue and have a consumer process them in order. It is strictly ordered and simple to reason about, but the queue must accept 200,000 messages per second, users wait for processing of requests that mostly lose, and a backlog of 2 million is wasteful when the outcome can be decided in one Redis call." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions",
      blocks: [
        { t: "h", text: "How do you guarantee you do not oversell if Redis loses data?" },
        { t: "p", text: "Redis only admits; the database commits. The order transaction increments `sold` only while `sold < total`, and the CHECK constraint backs it. Extra admitted claims are rejected there and users are told it sold out. After a failover we pause and rebuild counters from the database." },
        { t: "h", text: "A user double-clicks Buy on two devices. What happens?" },
        { t: "p", text: "The script checks the buyers hash, so the second call returns ALREADY with the same claim id without decrementing and the client fetches the existing purchase. The database's unique active-user key protects against any path that bypasses Redis." },
        { t: "h", text: "Why not decrement in the database with optimistic locking?" },
        { t: "p", text: "Optimistic retries under heavy contention on one row mostly fail and retry, multiplying load. Optimistic concurrency suits low contention; a flash sale is the worst case ([[isolation-levels-mvcc]])." },
        { t: "h", text: "How would you sell 1,000 units to 10 million users?" },
        { t: "p", text: "The winning fraction is 0.01%, so decide as early as possible: register in advance, run a lottery, and give winners a purchase window. This removes the spike entirely. If it must be live, push the queue to the edge and admit a few thousand." },
        { t: "h", text: "How do you handle a user whose payment succeeds after their reservation expired?" },
        { t: "p", text: "The conditional PENDING_PAYMENT to PAID update fails; refund automatically with an idempotency key and notify. Reduce frequency by extending the window while a payment is genuinely in progress." },
        { t: "h", text: "What would you monitor during the sale?" },
        { t: "p", text: "Admission rate, claims per second, stream lag, order creation latency, stock in Redis versus database, payment success rate, 429 and error rates, p99 latency of the buy call, and queue length. A dashboard showing the reconciliation equation live makes problems visible immediately ([[observability]])." },
        { t: "h", text: "What changes if each user may buy up to two units?" },
        { t: "p", text: "Keep a hash of user to quantity instead of a set, check `current + requested <= 2` in the script, decrement by the quantity, and make the database constraint per user quantity." }
      ]
    },
    {
      id: "sde2-bar",
      title: "The SDE-2 bar",
      blocks: [
        { t: "table", head: ["Area", "Adequate", "Strong"], rows: [
          ["Framing", "Scale out servers", "Says most requests must lose and designs where each one dies"],
          ["Counter", "Use Redis DECR", "Atomic script with one-per-user, explains replication loss and database as authority"],
          ["Orders", "Insert on click", "Async with idempotent consumers, bounded write rate, constraints"],
          ["Traffic", "Add rate limiting", "CDN, edge, waiting room, local sold-out flag, pre-warming"],
          ["Failure", "Retries", "Pause and rebuild, reconciliation, degradation table, kill switch"],
          ["Fairness", "Not mentioned", "Bot controls, randomized ordering or lottery"]
        ], caption: "Strong versus adequate." },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "Reading stock, checking it, then decrementing in separate steps.",
          "Sending all traffic to the database.",
          "Trusting Redis as durable truth.",
          "No plan for unpaid reservations.",
          "No idempotency for retries.",
          "Relying on autoscaling to catch a spike that lasts 60 seconds.",
          "Sharing resources with the main checkout."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second version", text: "CDN serves the page; a waiting room and edge limits admit a trickle; a Redis Lua script atomically checks sale status, one-per-user and stock, decrements and writes a claim to a stream; workers create orders in the database at a steady rate with a conditional stock update and unique keys; unpaid orders expire and return stock; the database is the source of truth, with reconciliation and a rebuild procedure if Redis fails." }
      ]
    }
  ],
  takeaways: [
    "Design for rejection: with 10,000 units and 2 million users, 99.5% must lose, so reject them at the cheapest layer possible.",
    "Decide winners with one atomic Redis script (status, one per user, stock, record claim); never read then write.",
    "Create orders asynchronously from a stream at a rate the database can absorb, with idempotent consumption.",
    "Redis is admission, the database is truth: a conditional stock update and constraints prevent overselling even when Redis loses writes.",
    "Release unpaid reservations exactly once using state-conditional updates, and reconcile the stock equation continuously.",
    "Pre-warm and pre-scale, cache the sold-out answer everywhere, and isolate the sale from the main store.",
    "Fairness and bot defense (verified accounts, randomized ordering, limits) are part of the design."
  ],
  interviewQuestions: [
    { q: "Design a flash sale for 10,000 items and millions of users.", level: "SDE-2", hint: "Layered filtering, atomic counter, async orders.", answer: ["CDN plus waiting room plus rate limits to cut load.", "Redis script for atomic claim and one-per-user; stream to workers.", "Database conditional update and unique keys as authority; expiry and reconciliation."] },
    { q: "How do you prevent overselling?", level: "SDE-2", hint: "Two layers.", answer: ["Atomic script in Redis for admission.", "Database increment only while sold < total, with a CHECK constraint.", "Rebuild Redis from the database after failover; prefer underselling briefly."] },
    { q: "What happens if Redis fails mid-sale?", level: "SDE-2", hint: "Think asynchronous replication.", answer: ["Pause the sale, fail over, reconstruct stock and buyers from the database, resume.", "Database rejects any excess claims.", "Communicate clearly to users rather than erroring."] },
    { q: "How do you handle abandoned carts after winning?", level: "SDE-2", hint: "Time-boxed reservations.", answer: ["pay_by deadline; expiry job conditionally expires and restores stock once.", "Payment arriving late is refunded.", "Released units offered to the queue."] },
    { q: "How do you keep the rest of the site healthy?", level: "SDE-2", hint: "Isolation and degradation.", answer: ["Separate services, pools, caches and database for the sale.", "Static page on CDN and cached sold-out status.", "Load shedding and kill switch."] }
  ],
  quiz: [
    { q: "Your code does GET stock, and if it is positive, DECR stock. Under load you sell 10,200 of 10,000 units. Why?", options: ["DECR is not atomic", "Redis cannot count above 10,000", "The CDN cached the stock", "The check and decrement are two separate operations, so many requests pass the check before any decrement is applied"], answer: 3, explain: "DECR is atomic by itself, but the decision was taken on a stale read. A script or a single atomic operation must check and change together." },
    { q: "The Redis primary dies and the replica promoted is missing the last second of writes. What protects against overselling?", options: ["Nothing", "The database increments sold only while sold < total, so excess claims are rejected", "Redis Cluster automatically replays missing writes", "The waiting room"], answer: 1, explain: "Redis replication is asynchronous and can lose acknowledged writes. The authoritative database condition is what bounds sales." },
    { q: "Why are orders created asynchronously from a stream rather than inside the buy request?", options: ["It lets the database write at a steady, bounded rate and keeps the hot path to one Redis call", "Streams are free", "Databases cannot handle inserts", "To make the user wait longer"], answer: 0, explain: "A burst of synchronous inserts on a contended row would exhaust connections. The stream is a buffer of at most the stock size." },
    { q: "A worker commits an order, then crashes before acknowledging the stream entry. What happens on redelivery?", options: ["A second order and stock decrement", "The claim is lost", "The unique (sale_id, claim_id) constraint rejects the duplicate, and the worker acks", "The sale pauses"], answer: 2, explain: "At-least-once delivery is made effectively-once by a unique business key in the same transaction." },
    { q: "200,000 buy clicks per second target one Redis key that can do about 100,000 operations per second. What is the best first response?", options: ["Add more application servers", "Filter upstream with a waiting room and local sold-out flags, and split stock into buckets only if still needed", "Move the counter to SQL", "Remove the one-per-user check"], answer: 1, explain: "More app servers do not add capacity to one key, and SQL is slower. Reducing arrivals is cheapest; bucketing adds complexity and rebalancing." },
    { q: "A user pays 12 minutes after winning, with a 10 minute window, and the unit was already released. What is correct?", options: ["Ship it anyway", "Charge twice", "Ignore the payment", "The conditional PENDING_PAYMENT to PAID update fails; refund and notify"], answer: 3, explain: "The unit may belong to someone else. A state-guarded update prevents an oversell and the captured money is returned." },
    { q: "Why pre-scale before the sale instead of relying on autoscaling?", options: ["New capacity takes minutes to start, while the spike ramps in seconds and may be over before it arrives", "Autoscaling is illegal", "Autoscaling costs nothing", "Servers cannot be added under load"], answer: 0, explain: "Reactive scaling lags by the time to observe metrics and boot instances. A scheduled event should be provisioned in advance." }
  ],
  flashcards: [
    { front: "What is the main goal in a flash sale design?", back: "Reject the vast majority of requests early and cheaply while committing the few winners correctly." },
    { front: "What does the claim script do atomically?", back: "Checks sale status, duplicate buyer and remaining stock, decrements, records the buyer and appends the claim to a stream." },
    { front: "Why is the database still needed?", back: "Redis replication is asynchronous; the database's conditional update and constraints prevent overselling." },
    { front: "How are unpaid units returned?", back: "An expiry job conditionally marks the order EXPIRED, decrements sold, then releases one unit in Redis once." },
    { front: "What is bucketed stock?", back: "Splitting stock into several keys on different shards, routing users by hash, to exceed one key's throughput; can strand units in a bucket." },
    { front: "What should a client do on SOLD_OUT?", back: "Treat it as final and stop retrying; the server returns 409 to make that explicit." },
    { front: "Why cache the sold-out flag locally?", back: "After sell-out almost all requests can be answered without touching shared state." },
    { front: "What is the reconciliation equation?", back: "Redis stock + unpersisted claims + database sold should equal total; the database wins on disagreement." },
    { front: "Why isolate the sale?", back: "So the spike cannot exhaust pools or databases used by normal checkout." }
  ],
  resources: [
    { title: "Redis: Scripting with Lua", url: "https://redis.io/docs/latest/develop/interact/programmability/eval-intro/", type: "docs", author: "Redis", why: "How scripts execute atomically and why they must be short.", free: true },
    { title: "Cloudflare Waiting Room documentation", url: "https://developers.cloudflare.com/waiting-room/", type: "docs", author: "Cloudflare", why: "A production admission-control product to study.", free: true },
    { title: "AWS Builders Library: Timeouts, retries and backoff with jitter", url: "https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/", type: "article", author: "Amazon", why: "Why synchronized retries magnify a spike and how to avoid it.", free: true },
    { title: "How to do distributed locking", url: "https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html", type: "article", author: "Martin Kleppmann", why: "Useful warning about relying on Redis for correctness without a fencing authority.", free: true },
    { title: "Shopify Engineering", url: "https://shopify.engineering/", type: "article", author: "Shopify", why: "Posts on handling large sale events in production.", free: true }
  ],
  viz: ["estimation-calculator"],
  checked: "2026-12-13",
  sources: [
    { title: "Redis: Scripting with Lua", url: "https://redis.io/docs/latest/develop/programmability/eval-intro/", supports: "Scripts execute atomically, block the server while running, and must declare their keys" },
    { title: "Redis: Cluster specification", url: "https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/", supports: "Hash slots and hash tags; acknowledged writes can be lost on failover" },
    { title: "Redis: Replication", url: "https://redis.io/docs/latest/operate/oss_and_stack/management/replication/", supports: "Asynchronous replication; WAIT does not give strong consistency" },
    { title: "Redis: Persistence", url: "https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/", supports: "appendfsync everysec can lose about a second of writes" },
    { title: "Redis: XAUTOCLAIM", url: "https://redis.io/docs/latest/commands/xautoclaim/", supports: "Another consumer must claim idle pending stream entries" },
    { title: "Redis: Benchmarks", url: "https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/benchmarks/", supports: "Order of magnitude of single-instance throughput without pipelining" },
    { title: "MySQL: CREATE INDEX", url: "https://dev.mysql.com/doc/refman/8.4/en/create-index.html", supports: "A unique index permits multiple NULLs" },
    { title: "Cloudflare Waiting Room: About", url: "https://developers.cloudflare.com/waiting-room/about/", supports: "Admission by active-user and new-user thresholds with a virtual queue" }
  ]
});
