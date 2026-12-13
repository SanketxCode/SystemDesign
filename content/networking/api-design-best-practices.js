SDH.addTopic({
  id: 'api-design-best-practices',
  track: 'networking',
  kind: 'concept',
  title: 'API Design: Pagination, Versioning, Idempotency & Errors',
  subtitle: 'The unglamorous contract details (pages, retries, error bodies, change management) that decide whether an API survives its first thousand clients.',
  level: 2,
  minutes: 40,
  importance: 3,
  tags: ['pagination', 'cursor', 'versioning', 'idempotency-key', 'error-handling', 'rate-limit-headers', 'bulk-api', 'backward-compatibility'],
  prereqs: ['rest-api-design'],
  related: ['grpc-protobuf', 'graphql', 'webhooks', 'idempotency-exactly-once', 'rate-limiting-algorithms', 'api-gateway', 'indexing', 'retries-backoff-jitter', 'cs-payment-system'],
  summary: "Most API pain is not in the happy path: it is in listing a million rows, retrying a payment safely, changing a field without breaking old apps, and explaining errors. This topic covers offset versus cursor pagination with SQL, versioning strategies, Stripe-style idempotency keys, a consistent error model, rate-limit headers, partial responses, bulk endpoints and the rules of backward compatibility.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: an API is a promise you cannot recall',
      blocks: [
        { t: 'p', text: "A database schema can be migrated in one coordinated step. A library can be upgraded at compile time. A **public or mobile API cannot**: once an app version is installed on a million phones, its requests will arrive for years, and you cannot ask the users to update. Every field you return, every status code you chose, every default you picked is a promise that someone has coded against. API design best practices are mostly techniques for **keeping those promises while still changing the system**." },
        { t: 'p', text: "The first day of an API feels easy (a few CRUD endpoints, see [[rest-api-design]]). The pain arrives later and in five predictable forms: **a list endpoint that times out** when a customer has 5 million records; **a retry that charges a card twice**; **a field rename that crashes the Android app**; **an error message nobody can act on**; and **one client that hammers you** until everyone else sees failures. This chapter gives a standard, defensible answer to each." },
        { t: 'callout', kind: 'analogy', title: 'The contract mindset', text: "Treat each response like a printed menu that customers have memorised. You may add dishes, but renaming 'chicken curry' to 'poultry preparation' or changing the price format will break regulars. Evolution means adding, deprecating with notice, and only removing when usage hits zero." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'Pagination: offset versus cursor',
      blocks: [
        { t: 'p', text: "Never return an unbounded list. Always paginate, with a **default and a maximum page size** (for example default 20, max 100). There are two main styles, and the choice has real consequences for performance and correctness." },
        { t: 'h', text: 'Offset pagination' },
        { t: 'p', text: "The client sends `?limit=20&offset=100000` (or `page=5001`). It is simple, supports jumping to page N, and is what people reach for first. It has two serious problems." },
        { t: 'code', lang: 'sql', caption: 'Offset pagination: the database must walk and discard every skipped row', code: `SELECT id, status, created_at
FROM orders
WHERE customer_id = 512
ORDER BY created_at DESC, id DESC
LIMIT 20 OFFSET 100000;
-- Even with an index, the engine reads 100,020 index entries and throws away 100,000.
-- Cost grows linearly with the offset: page 1 is fast, page 5,000 is slow.` },
        { t: 'list', ordered: false, items: [
          "**Performance degrades with depth.** `OFFSET N` costs O(N): the database cannot jump to the Nth row. Crawlers and exports that walk all pages become quadratic overall.",
          "**Inconsistent results under writes.** While the client reads page 1 and then page 2, new rows insert at the top. Every row shifts by one: the client sees the last item of page 1 **again** at the top of page 2 (a duplicate), and if a row was deleted, it **skips** one. On a feed with constant inserts, offset pagination is plainly wrong."
        ] },
        { t: 'h', text: 'Cursor (keyset) pagination' },
        { t: 'p', text: "Instead of 'skip N rows', the client says 'give me the rows after **this one**'. The server remembers the sort key of the last row returned and asks the database for rows strictly after it, using an index range scan. The cursor is returned as an **opaque** token the client passes back." },
        { t: 'code', lang: 'sql', caption: 'Keyset pagination: seek to the position using the index, then read 20 rows', code: `-- Supporting index (the ORDER BY columns, in order, ending in a unique tiebreaker):
CREATE INDEX idx_orders_customer_created ON orders (customer_id, created_at DESC, id DESC);

-- First page
SELECT id, status, created_at
FROM orders
WHERE customer_id = 512
ORDER BY created_at DESC, id DESC
LIMIT 21;                                   -- fetch limit+1 to learn if there is a next page

-- Next page: the cursor decodes to (created_at = '2025-01-14 10:15:00', id = 7731)
SELECT id, status, created_at
FROM orders
WHERE customer_id = 512
  AND (created_at, id) < ('2025-01-14 10:15:00', 7731)   -- row-value comparison
ORDER BY created_at DESC, id DESC
LIMIT 21;
-- Cost is O(log n + page size), independent of how deep you are.` },
        { t: 'code', lang: 'json', caption: 'A cursor-paginated response', code: `GET /customers/512/orders?limit=20&cursor=eyJ0IjoiMjAyNS0wMS0xNFQxMDoxNTowMFoiLCJpZCI6NzczMX0

{
  "data": [ { "id": "ord_7730", "status": "paid", "created_at": "2025-01-14T10:14:12Z" } ],
  "page": { "next_cursor": "eyJ0IjoiMjAyNS0wMS0xNFQxMDoxNDoxMloiLCJpZCI6NzczMH0", "has_more": true }
}
// the cursor is base64 of {"t":"2025-01-14T10:14:12Z","id":7730}: opaque to clients, free to change` },
        { t: 'list', ordered: false, items: [
          "**Always include a unique tiebreaker** (the primary key) in the sort. If 50 orders share the same `created_at`, sorting on it alone makes page boundaries ambiguous and rows get skipped or repeated.",
          "**Fetch `limit + 1`** rows and drop the extra to compute `has_more` without a `COUNT(*)`.",
          "**Treat cursors as opaque and versioned.** Base64 encode (and optionally sign) so you can change the internal format later; never let clients build them by hand.",
          "**Cursors survive concurrent inserts**: new rows land before the cursor position and do not shift your place. The exception is rows inserted *behind* the cursor, which appear on later queries only.",
          "**Limits:** you cannot jump to page 400 or show 'page 3 of 90', and sorting by an arbitrary column needs an index per sort order. Total counts are expensive on big tables; return an approximate count, or only on request (`?include_total=true`).",
          "**Link headers** or `next` URLs are a good place for HATEOAS-style convenience (GitHub uses RFC 8288 `Link` headers; Stripe uses `starting_after` / `ending_before` with `has_more`)."
        ] },
        { t: 'compare', title: 'Offset vs cursor', items: [
          { name: 'Offset / page number', pros: ['Trivial to implement and understand', 'Jump to any page; show page numbers; easy totals'], cons: ['O(offset) cost: deep pages are slow', 'Duplicates and skipped items when data changes between requests', 'Hard limits needed (many APIs cap offset at 10,000)'], useWhen: 'Small, mostly static datasets, admin UIs with page numbers, where depth is bounded.' },
          { name: 'Cursor / keyset', pros: ['Constant-time pages at any depth with the right index', 'Stable under inserts and deletes', 'Natural fit for feeds, logs, events, exports'], cons: ['No random access or page numbers', 'Needs a deterministic total order with a unique tiebreaker', 'Sort options constrained by available indexes'], useWhen: 'Default for any large, growing or frequently changing collection and for machine clients. See [[indexing]].' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'Distributed twist', text: "If the data is sharded, a global ordered cursor means merging sorted streams from every shard: each shard returns its next N after the cursor and the coordinator merges and keeps the top N. Cursors then must carry a position per shard. Search engines face the same deep-paging problem and offer `search_after` for the same reason ([[search-engines]], [[sharding-partitioning]])." }
      ]
    },
    {
      id: 'idempotency',
      title: 'Idempotency keys (Stripe-style)',
      blocks: [
        { t: 'p', text: "Networks fail ambiguously: the client sends `POST /payments`, the server charges the card, the response is lost. The client cannot tell success from failure and must retry or risk never completing. Without protection, the retry charges twice. The standard solution is the **idempotency key**: the client generates a unique value (a UUID) for each *logical operation* and sends it with the request in an `Idempotency-Key` header. The server stores the outcome of the first execution under that key and **returns the stored outcome on every repeat**, never re-executing." },
        { t: 'sequence', caption: 'Server-side flow for an idempotent POST. The unique constraint on the key is what makes concurrent duplicates safe.',
          actors: [{ id: 'c', label: 'Client' }, { id: 'a', label: 'API server' }, { id: 'k', label: 'Idempotency store (DB)' }, { id: 'p', label: 'Payment provider' }],
          steps: [
            { from: 'c', to: 'a', text: 'POST /payments  Idempotency-Key: K1, body B' },
            { from: 'a', to: 'k', text: 'INSERT (user, K1, hash(B), status=in_progress)', note: 'Unique (user_id, key). If it already exists, branch below' },
            { from: 'a', to: 'p', text: 'Charge card (itself passes K1 downstream)' },
            { from: 'p', to: 'a', text: 'Charge succeeded' },
            { from: 'a', to: 'k', text: 'UPDATE K1: status=done, response=201 + body' },
            { from: 'a', to: 'c', text: '201 Created (lost in transit)', note: 'Client times out' },
            { from: 'c', to: 'a', text: 'Retry: same K1, same body B' },
            { from: 'a', to: 'k', text: 'Key K1 exists, status=done, same hash' },
            { from: 'a', to: 'c', text: 'Replay stored 201 + body (no second charge)', note: 'Same key with a different body: 422. Key in progress: 409' }
          ] },
        { t: 'code', lang: 'sql', caption: 'Minimal idempotency table', code: `CREATE TABLE idempotency_keys (
  user_id        bigint      NOT NULL,
  key            text        NOT NULL,           -- client-supplied, e.g. UUID v4
  request_hash   text        NOT NULL,           -- hash of method + path + body
  status         text        NOT NULL,           -- 'in_progress' | 'done'
  response_code  int,
  response_body  jsonb,
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);

-- Step 1: claim the key (atomic)
INSERT INTO idempotency_keys (user_id, key, request_hash, status)
VALUES (512, '4f5a7b9c-...', 'sha256:ab12...', 'in_progress')
ON CONFLICT (user_id, key) DO NOTHING;
-- 1 row inserted  -> we own it: execute the operation.
-- 0 rows inserted -> read the existing row and branch (replay, 409, or 422).` },
        { t: 'list', ordered: false, items: [
          "**Scope keys per user or account**, so one customer's key cannot collide with or reveal another's.",
          "**Compare a hash of the request** with the stored one. The same key with different parameters is a client bug; return an error (Stripe returns an error) instead of silently replaying the wrong answer.",
          "**Store the response, including error responses** that resulted from processing, so retries are fully deterministic. Do not store results of requests that failed validation before any work started if you want clients to be able to fix and retry.",
          "**Concurrent duplicates** (the client retries while the first call is still running) should get a `409 Conflict` or wait; the unique constraint serialises them.",
          "**Expire keys** after a retention window (Stripe documents that keys may be pruned after 24 hours), and tell clients the window.",
          "**Atomicity**: ideally the business write and the key update share one transaction. When the operation has external side effects (a call to a payment provider), you need recovery points ('charge requested', 'charge completed') and you pass the same key downstream so the provider also deduplicates. This is the same reasoning as an outbox ([[outbox-pattern]]) and the deeper treatment is in [[idempotency-exactly-once]].",
          "**Naturally idempotent designs** need no key: `PUT /orders/{client-uuid}` with a client-chosen id, unique constraints on business keys (one payment per order id), or conditional updates (`UPDATE ... WHERE status='pending'`)."
        ] }
      ]
    },
    {
      id: 'errors',
      title: 'The error model',
      blocks: [
        { t: 'p', text: "Errors are part of the API, and clients write code against them. A good error response answers four questions: **what category** of failure (so code can branch), **which request** (for support), **what to do** (so a human or program can fix it), and **can I retry**. The standard container is **Problem Details for HTTP APIs** (RFC 9457, which obsoletes RFC 7807), media type `application/problem+json`." },
        { t: 'code', lang: 'json', caption: 'A validation error with problem+json and a stable machine-readable code', code: `HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json
X-Request-Id: req_8f3a21c9

{
  "type": "https://api.shop.example/problems/validation-error",
  "title": "Your request parameters did not validate.",
  "status": 422,
  "code": "validation_error",
  "detail": "2 fields failed validation.",
  "instance": "/orders",
  "request_id": "req_8f3a21c9",
  "errors": [
    { "field": "items[0].quantity", "code": "min_value", "message": "quantity must be at least 1" },
    { "field": "shipping_address.postal_code", "code": "invalid_format", "message": "must be 6 digits for country IN" }
  ]
}` },
        { t: 'list', ordered: false, items: [
          "**Use the HTTP status for the class, a stable `code` string for the specifics.** Clients switch on `code` (`card_declined`, `insufficient_stock`), not on the human `message`, which you are free to reword or translate.",
          "**Distinguish retryable from non-retryable.** 4xx (except 408, 409 in some cases, 429) will not succeed unchanged. 429 and 503 should carry `Retry-After`. Say explicitly in docs which codes are safe to retry.",
          "**Include a request id** in the body and an `X-Request-Id` header, logged on the server, so a user pasting the error lets you find the trace instantly ([[observability]]).",
          "**Never leak internals**: no stack traces, SQL, hostnames or library versions in 500s. Return a generic message and log the details server-side.",
          "**Validation errors list all failures at once,** by field path, not just the first one.",
          "**Be consistent across every endpoint**, including those produced by gateways, proxies and frameworks (a gateway returning an HTML 502 page breaks JSON clients; configure it to emit your error format).",
          "**Security-sensitive cases**: login errors should not reveal whether an account exists; authorisation failures may return 404 instead of 403 to avoid confirming existence ([[authn-authz]])."
        ] }
      ]
    },
    {
      id: 'rate-limits',
      title: 'Rate limiting, headers and quotas',
      blocks: [
        { t: 'p', text: "Rate limits protect your service from abuse and accidents (a client bug looping on retries) and give fairness among tenants. The algorithms (token bucket, sliding window) are in [[rate-limiting-algorithms]]; the API-design half is how you **communicate** limits so well-behaved clients adapt instead of hammering you." },
        { t: 'code', lang: 'text', code: `HTTP/1.1 200 OK
RateLimit-Limit: 100          # requests allowed in the window
RateLimit-Remaining: 12       # left in this window
RateLimit-Reset: 34           # seconds until the window resets (IETF draft style)

# De facto variant used by GitHub and many others:
X-RateLimit-Limit: 5000
X-RateLimit-Remaining: 4988
X-RateLimit-Reset: 1736850900     # epoch seconds

HTTP/1.1 429 Too Many Requests
Retry-After: 30               # seconds (or an HTTP date); the one header every client library understands
Content-Type: application/problem+json
{ "type": "https://api.shop.example/problems/rate-limited", "status": 429, "code": "rate_limited", "detail": "Limit of 100 requests per minute exceeded." }` },
        { t: 'list', ordered: false, items: [
          "`429 Too Many Requests` plus `Retry-After` is the core. The `RateLimit-*` headers are specified in an IETF HTTP API working-group draft and the `X-RateLimit-*` form is a widespread convention; pick one, document it, and keep semantics consistent.",
          "**Limit on the right key**: API key or account, not just IP (NATs share IPs; attackers rotate them). Add per-endpoint limits for expensive operations (search, export) and global concurrency caps.",
          "**Cost-based limits** for APIs where requests differ wildly in cost (GraphQL query cost, bulk endpoints counted per item) ([[graphql]]).",
          "**Tell clients how to behave:** exponential backoff with jitter on 429/503, respect `Retry-After`, do not retry non-idempotent requests without keys ([[retries-backoff-jitter]]).",
          "**Enforce at the edge** (gateway, CDN) so rejected traffic never reaches your servers ([[api-gateway]]), and reserve capacity so a single noisy tenant cannot starve others ([[multi-tenancy]])."
        ] }
      ]
    },
    {
      id: 'request-path',
      title: 'Where each concern lives in the request path',
      blocks: [
        { t: 'p', text: "Each practice in this chapter is enforced at a particular hop. Putting it in the wrong place (idempotency in the gateway, validation in the database) is a common design smell." },
        { t: 'diagram', caption: 'One request through a production API. The gateway handles cross-cutting policy; the service owns business semantics, idempotency and pagination; the database provides the uniqueness and index guarantees both depend on.', dir: 'LR',
          nodes: [
            { id: 'cl', label: 'Client / SDK', kind: 'client', sub: 'retries with backoff, reuses key' },
            { id: 'gw', label: 'API gateway', kind: 'gateway', sub: 'auth, rate limit, version routing, request id' },
            { id: 'sv', label: 'Order service', kind: 'service', sub: 'validate, idempotency, pagination, error mapping' },
            { id: 'ik', label: 'Idempotency store', kind: 'db', sub: 'unique (account, key)' },
            { id: 'db', label: 'Orders DB', kind: 'db', sub: 'index (customer, created_at, id)' },
            { id: 'pp', label: 'Payment provider', kind: 'external', sub: 'receives same key' }
          ],
          edges: [
            { from: 'cl', to: 'gw', label: 'Idempotency-Key, Authorization' }, { from: 'gw', to: 'sv', label: 'X-Request-Id, /v1' },
            { from: 'sv', to: 'ik', label: 'claim key' }, { from: 'sv', to: 'db', label: 'keyset query / write' }, { from: 'sv', to: 'pp', label: 'charge (key passed on)' },
            { from: 'gw', to: 'cl', label: '429 + Retry-After', dashed: true }
          ] }
      ]
    },
    {
      id: 'versioning',
      title: 'Versioning and backward compatibility',
      blocks: [
        { t: 'p', text: "The best version strategy is **not needing a new version**: evolve additively and keep old clients working. A new version is the last resort for changes that cannot be made compatibly. Know the rules first, then the mechanisms." },
        { t: 'table', head: ['Change', 'Compatible?', 'Notes'], rows: [
          ['Add a new endpoint', 'Yes', ''],
          ['Add an optional request field or query parameter with a safe default', 'Yes', 'The default must preserve old behaviour'],
          ['Add a field to a response', 'Yes, if clients are tolerant readers', 'Document that clients must ignore unknown fields; strict deserialisers (some Java/Go setups) break, so test major SDKs'],
          ['Add a new enum value', 'Risky', 'Old clients with exhaustive switches fail; document enums as open, or gate new values behind opt-in'],
          ['Add a required request field', 'No', 'Old clients do not send it'],
          ['Remove or rename a field, endpoint or parameter', 'No', 'Add the new name alongside the old, deprecate, remove later'],
          ['Change a field type or format (int to string, date format, id format)', 'No', ''],
          ['Tighten validation or change a default', 'No', 'Silent behaviour change is the worst kind'],
          ['Change error codes or status for existing situations', 'No', 'Clients branch on them'],
          ['Change sort order, pagination defaults or ID semantics', 'No', ''],
          ['Loosen validation, raise limits, speed up', 'Yes', 'Usually fine']
        ] },
        { t: 'compare', title: 'Versioning mechanisms', items: [
          { name: 'URL path: /v1/orders', pros: ['Obvious, visible in logs, easy to route, cache and document', 'Simple for clients to pin'], cons: ['The URL changes though the resource is the same', 'Encourages big-bang versions and maintaining N full copies'], useWhen: 'Public APIs and the default for most teams. Version only the major number (v1, v2).' },
          { name: 'Header / media type: Accept: application/vnd.shop.v2+json', pros: ['URLs stay stable; per-resource versioning possible', 'Closer to REST theory'], cons: ['Hidden from casual inspection and browsers', 'Caches need `Vary: Accept`; harder to test with a bare curl'], useWhen: 'Mature APIs with sophisticated clients and gateways.' },
          { name: 'Date-based (Stripe-Version: 2024-06-20)', pros: ['Many small, dated changes instead of a few big majors', 'Each account is pinned to the version at its first call and upgrades deliberately; the server holds transformation modules that convert the latest internal shape to each older version'], cons: ['Significant engineering to maintain compatibility layers', 'Testing matrix grows with each version'], useWhen: 'APIs where customers integrate deeply and rarely update, and you can afford the machinery (payments).' },
          { name: 'Query parameter: ?version=2', pros: ['Easy to try'], cons: ['Easy to forget; interacts badly with caching keys and routing'], useWhen: 'Rarely recommended.' }
        ] },
        { t: 'h', text: 'Deprecation as a process' },
        { t: 'steps', title: 'Retiring a field or version without a fire', items: [
          { title: 'Announce and document', text: 'Publish the change, replacement, and the end date; email owners of API keys that still use the old surface.' },
          { title: 'Signal in-band', text: 'Add `Deprecation` and `Sunset` response headers (the latter is RFC 8594) and a `Link` to the migration guide on responses from the deprecated endpoint.' },
          { title: 'Measure usage', text: 'Log which API key, app version and SDK calls the old surface; make the dashboard the gate for removal.' },
          { title: 'Brown out', text: 'Optionally reject the old calls for short, announced windows to flush out forgotten callers before the real removal.' },
          { title: 'Remove', text: 'Only when usage reaches zero or the contractual deadline passes. Keep returning a clear error pointing at the migration guide.' }
        ] },
        { t: 'p', text: "For internal gRPC/protobuf contracts the same principles apply through field-number discipline and breaking-change linting ([[grpc-protobuf]]); in GraphQL you deprecate fields with `@deprecated` and watch field-level usage ([[graphql]]). On mobile, also keep a **minimum supported app version** mechanism so you can force-upgrade clients that depend on a dangerous old behaviour." }
      ]
    },
    {
      id: 'shapes',
      title: 'Partial responses, bulk APIs and long operations',
      blocks: [
        { t: 'h', text: 'Partial responses and expansion' },
        { t: 'p', text: "Large resources hurt mobile clients and caches. Let callers choose: `GET /orders/7731?fields=id,status,total` returns only those fields; `GET /orders/7731?expand=customer,items.product` inlines related objects (Stripe's `expand[]`) to save round trips. Keep a sensible default, whitelist allowed fields (never pass a client string into a query), and remember responses with `fields` are separate cache entries (`Vary` on the query). If clients need highly variable shapes, that is a signal to consider [[graphql]]. Conditional requests (`ETag`, `If-None-Match`) save bandwidth on unchanged resources." },
        { t: 'h', text: 'Bulk and batch endpoints' },
        { t: 'p', text: "Creating 10,000 products with 10,000 sequential calls wastes round trips and hits rate limits. Offer a bulk endpoint, and design it carefully because a batch has **partial failure**:" },
        { t: 'code', lang: 'text', code: `POST /products:batchCreate
Idempotency-Key: 9d1b...
{ "items": [ { "sku": "A-1", "name": "Mug" }, { "sku": "A-2", "name": "" }, { "sku": "A-3", "name": "Plate" } ] }

HTTP/1.1 200 OK
{ "results": [
    { "index": 0, "status": 201, "id": "prd_1001" },
    { "index": 1, "status": 422, "error": { "code": "validation_error", "field": "name" } },
    { "index": 2, "status": 201, "id": "prd_1002" }
] }` },
        { t: 'list', ordered: false, items: [
          "**Decide atomic or partial** and document it. All-or-nothing (one transaction, any failure rolls back) is simpler for clients but limits batch size; per-item results with an overall 200 (or 207 Multi-Status) is more scalable and is the common choice.",
          "**Cap the batch size** (for example 100 or 1,000 items) and the body size; count items, not requests, against rate limits.",
          "**Report results by index or client-supplied id** so the caller can retry only the failures.",
          "**Make it idempotent** with a batch-level key and per-item natural keys (SKU).",
          "**For very large imports** use an asynchronous job: `POST /imports` (upload via pre-signed URL) returns 202 and an operation resource; results are fetched or pushed by [[webhooks]]. Bulk **reads** benefit from `ids=1,2,3` lookups, which also let GraphQL DataLoaders and gRPC callers avoid N+1."
        ] },
        { t: 'h', text: 'Long-running operations' },
        { t: 'p', text: "Anything that may take longer than a few seconds returns `202 Accepted` with an operation resource (`Location: /operations/op_88`) containing `status`, `progress`, `result` or `error`. Clients poll with `Retry-After` hints, or subscribe via webhook. Never keep an HTTP request open for minutes through proxies with 30-60 second timeouts ([[proxies]])." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and failure modes',
      blocks: [
        { t: 'table', head: ['Decision', 'You gain', 'You pay'], rows: [
          ['Cursor pagination', 'Fast, stable deep paging', 'No random access, index per sort order, opaque tokens to manage'],
          ['Idempotency keys', 'Safe retries, exactly-once effect', 'Storage and a lookup on every write, key lifecycle, careful concurrency handling'],
          ['URL major versions', 'Clear, cacheable, routable', 'Parallel code paths, migration campaigns'],
          ['Date-based versions', 'Smooth, per-account upgrades', 'Heavy compatibility machinery'],
          ['Strict validation', 'Fewer bad data surprises', 'Tightening later is a breaking change; start permissive where unsure, but never ambiguous'],
          ['Rich error bodies', 'Faster integration and support', 'Error codes become part of the contract; leaking info is a risk'],
          ['Bulk endpoints', 'Throughput, fewer round trips', 'Partial failure semantics, larger blast radius per request']
        ] },
        { t: 'callout', kind: 'warn', title: 'Hyrum\'s law', text: "With enough users, every observable behaviour of your API will be depended on by somebody: the order of fields, the exact error message, an accidental sort order, a rate-limit burst. Be deliberate about what you promise, deliberately randomise or document what you do not (for example 'order of items is not guaranteed'), and treat anything observable as potentially load-bearing before you change it." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world examples',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Stripe**: `Idempotency-Key` on POSTs, cursor pagination with `starting_after` and `has_more`, `expand[]`, a consistent error object with `type`, `code` and `request_id`, and date-based API versions pinned per account with a published upgrade guide and changelog.",
          "**GitHub**: `Link` header pagination (`rel=\"next\"`, `rel=\"last\"`), `X-RateLimit-*` headers, conditional requests where a `304` does not consume quota, and API versioning via an `X-GitHub-Api-Version` header with date-named versions.",
          "**Google Cloud (AIP guidelines)**: `page_size` and `page_token` opaque tokens, `field_mask` for partial updates and reads, long-running operations resources, a canonical error model with codes and details; published openly at google.aip.dev.",
          "**Twitter/X, Slack, Shopify**: cursor-based pagination (`next_cursor`, `cursor` parameters) for feeds and lists because offset breaks under writes; Shopify's cost-based rate limiting for GraphQL.",
          "**AWS**: pagination tokens (`NextToken`, `Marker`) across services, request ids in every response, and client-side retry guidance with exponential backoff and jitter in SDKs ([[retries-backoff-jitter]]).",
          "**Payments in general**: idempotency keys are close to mandatory for money-moving APIs ([[cs-payment-system]], [[cs-digital-wallet]])."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: offset vs cursor pagination', text: "\"Offset pagination is simple but costs O(offset) in the database because it scans and discards skipped rows, and it shows duplicates or gaps when rows are inserted between page requests. I default to cursor pagination: sort by an indexed column plus the primary key as a tiebreaker, return an opaque cursor encoding the last row's sort key, and query with a row-value comparison like `WHERE (created_at, id) < (?, ?)` and `LIMIT n+1`, which is constant-time at any depth. The trade-off is no random page jumps and total counts must be approximated.\"" },
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: how do you make POST /payments safe to retry?', text: "\"The client generates a UUID idempotency key per logical payment and sends it in a header. The server inserts the key into a table with a unique constraint along with a hash of the request, executes the payment once, and stores the response. A retry with the same key and same payload returns the stored response without charging again; the same key with a different payload is rejected; a concurrent duplicate gets a 409. I pass the key to the payment provider as well, scope keys per account, and expire them after a documented window like 24 hours.\"" },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**\"What if the sort column is not unique?\"** Add the primary key as a tiebreaker in the ORDER BY and the cursor, with a composite index.",
          "**\"Can users jump to page 50?\"** Not with pure cursors; offer search/filter, or cache cursors for known page boundaries, or use offset with a cap for admin tools.",
          "**\"How would you version this API?\"** Additive-only within `/v1`, deprecate with `Sunset` headers and usage tracking, new major only for incompatible change; mention date-based pinning for payments-like APIs.",
          "**\"What breaks old mobile clients?\"** Required new fields, renames, type changes, tightened validation, new enum values with exhaustive switches; keep a minimum-version gate.",
          "**\"How do you rate limit and communicate it?\"** Token bucket at the gateway keyed by API key, 429 with `Retry-After`, `RateLimit-*` headers, backoff guidance in docs.",
          "**\"Design bulk import of 1 million rows.\"** Upload to object storage via a pre-signed URL, create an import job (202), process in chunks with idempotent upserts, report per-row errors in a result file, notify via webhook."
        ] },
        { t: 'callout', kind: 'sde2', title: 'SDE-2 signal', text: "Writing the keyset SQL and naming the supporting index, explaining the idempotency table with its unique constraint and concurrency states, and stating compatibility rules as a checklist are the details that show you have shipped an API, not just sketched endpoints." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Cursor on a non-unique sort key** (timestamps collide), causing skipped or duplicated rows.",
          "**Exposing cursors as `?after_id=123`** so clients depend on internals; use opaque tokens.",
          "**`COUNT(*)` on every list call** for 'total results', which scans huge tables. Provide it on request or approximate.",
          "**Offset pagination on feeds** with writes in flight.",
          "**Idempotency keys generated by the server or per retry attempt:** the key must be created once per logical operation and reused on retries.",
          "**Not hashing the request** and so replaying the wrong response for a reused key.",
          "**Retrying non-idempotent requests blindly** in client libraries or gateways.",
          "**Returning error messages as the contract:** clients parse English strings and break when you fix a typo.",
          "**Versioning too early or too often:** every new version doubles your maintenance; try additive evolution first.",
          "**Deprecating without telemetry:** removing a field you believe is unused, breaking the one enterprise customer that is.",
          "**Strict enums and strict deserialisers** in your own SDKs that fail on unknown values.",
          "**Bulk endpoints with undefined failure semantics,** leaving callers unsure what was applied.",
          "**Rate limits that surprise:** no headers, no `Retry-After`, a different limit per endpoint nobody documented."
        ] }
      ]
    }
  ],
  takeaways: [
    "Offset pagination costs O(offset) and shows duplicates or gaps under concurrent writes; cursor (keyset) pagination uses an index seek on (sort key, unique id), is constant-time at any depth and should be the default for large or changing data.",
    "Cursor design: composite index matching the ORDER BY, unique tiebreaker, fetch limit+1, opaque and versioned cursor token, approximate totals only on request.",
    "Idempotency keys make retries safe: client-generated key per logical operation, unique constraint per account, request hash to detect misuse, stored response replayed on repeat, 409 for concurrent duplicates, expiry window; pass it downstream.",
    "Errors should use the right status for the class (RFC 9457 problem+json), a stable machine code, a request id, per-field validation details, retry guidance, and never leak internals.",
    "Communicate limits with 429, Retry-After and RateLimit-* headers; limit by key and by cost, and have clients back off with jitter.",
    "Prefer additive evolution; adding optional fields is safe, removing, renaming, retyping, tightening validation or changing defaults is breaking. Version majors in the URL or pin dates per account only when necessary, and deprecate with Sunset headers and usage telemetry.",
    "Offer partial responses (fields, expand), bulk endpoints with explicit partial-failure semantics and size caps, and 202 plus operation resources for long jobs.",
    "Hyrum's law: any observable behaviour becomes a dependency, so be deliberate about what you promise."
  ],
  interviewQuestions: [
    { q: 'Explain offset vs cursor pagination, including the SQL for each and why cursor scales better.', level: 'SDE-2', hint: 'LIMIT/OFFSET scans and discards; keyset seeks.',
      answer: ["Offset: LIMIT 20 OFFSET N; the database reads and discards N rows so cost is O(N); concurrent inserts shift rows causing duplicates and gaps.", "Cursor: ORDER BY created_at DESC, id DESC with WHERE (created_at, id) < (:last_created_at, :last_id) LIMIT n+1, backed by a composite index; O(log n + page) at any depth, stable under inserts.", "Cursor is opaque (base64 of last key), has_more from the extra row, needs a unique tiebreaker; no random page jumps or cheap totals.", "In sharded systems, merge per-shard streams with per-shard positions."] },
    { q: 'Design idempotency for POST /payments. What can go wrong?', level: 'SDE-2', hint: 'Unique key, request hash, in-progress state, expiry.',
      answer: ["Client sends a UUID Idempotency-Key per logical payment; server stores (account, key, request hash, status, response) with a unique constraint and claims the key before processing.", "Repeat with same key and hash returns the stored response; same key with a different hash is an error; in-progress duplicate returns 409 or waits.", "Pitfalls: server crash mid-operation (need recovery states and downstream idempotency with the provider), keys not scoped per account, no expiry policy, caching validation failures, storing the response outside the transaction.", "Natural alternatives: client-chosen resource id with PUT, unique business constraints."] },
    { q: 'You must rename a field and change a field\'s type in a public API that has mobile clients. How do you do it?', level: 'SDE-2', hint: 'Expand, migrate, contract.',
      answer: ["Do not change in place. Add the new field alongside the old, keep populating both, document the deprecation with Sunset and Deprecation headers.", "Measure which clients still read the old field (per API key and app version) and notify them; consider a minimum-app-version gate.", "Remove only when usage reaches zero or the published deadline passes; if truly incompatible, introduce a new major version or date-pinned version with a transformation layer.", "Test SDK deserialisers for tolerance to unknown fields."] },
    { q: 'What makes a good API error response?', level: 'SDE-2', hint: 'Class, code, request id, details, retry guidance.',
      answer: ["Correct HTTP status for the class, application/problem+json body with type, title, detail and a stable machine-readable code.", "Request id for support, field-level validation errors listing all failures, no internal details.", "Retry guidance: Retry-After on 429/503, documented retryable codes, idempotency for POST.", "Consistency across services and gateways."] },
    { q: 'How would you design a bulk import API for 5 million records?', level: 'SDE-2', hint: 'Async job, chunking, idempotency, partial failure.',
      answer: ["Client requests an upload URL, uploads a file to object storage; POST /imports creates a job and returns 202 with an operation resource.", "Workers process in chunks with idempotent upserts keyed by a business key, throttled to protect the database; progress is exposed via polling and a webhook on completion.", "Per-row errors are written to a result file; the job can be retried or resumed from a checkpoint; limits and quotas per account.", "Contrast with synchronous batch endpoints capped at 100-1000 items with per-item results."] }
  ],
  quiz: [
    { q: 'Your /orders feed uses ?page=N&per_page=20. Users report seeing the same order on two consecutive pages and some orders missing. The table receives new orders continuously. What is the cause and fix?', options: ['Caching bug; add Cache-Control', 'Offset pagination shifts when rows are inserted between requests; switch to cursor pagination with a unique tiebreaker', 'Page size is too small; raise it to 100', 'Use ORDER BY RANDOM()'], answer: 1, explain: "New rows at the top push existing rows down by one, so the boundary moves: duplicates on the next page, and deletions create gaps. A keyset cursor anchors on a specific row instead of a position." },
    { q: 'A keyset query uses ORDER BY created_at DESC LIMIT 20 with the cursor being only the last created_at. In production some orders never appear in any page. Why?', options: ['The index was dropped', 'LIMIT 20 is too small', 'Base64 encoding corrupts timestamps', 'Many orders share the same created_at, so the "created_at < cursor" condition skips the rest of that tie group'], answer: 3, explain: "Without a unique tiebreaker, rows with an identical timestamp straddling a page boundary are lost by the strict less-than comparison. Include id in the ORDER BY and cursor: (created_at, id) < (?, ?)." },
    { q: 'A client retries POST /payments with the same Idempotency-Key but a different amount. What should the server do?', options: ['Process it as a new payment', 'Replay the stored response for the first request silently', 'Reject it as an error because the key was reused with different parameters', 'Delete the old key and retry'], answer: 2, explain: "Silently replaying would hide a client bug that thinks a different amount was charged; processing it would break idempotency. Comparing the request hash lets the server return a clear error (such as 422)." },
    { q: 'You want to add a required field `currency` to an existing create-order request used by old mobile apps that cannot be force-updated. What is the safest approach?', options: ['Make it required and bump to /v2 immediately', 'Add it as optional with a documented default (for example the account\'s currency), and only require it in a new version', 'Return 500 when missing', 'Rename the endpoint'], answer: 1, explain: "Making a field required breaks every old client. An optional field with a sensible default is backward compatible; require it later only in a new major version." },
    { q: 'Your API returns 429 without any headers, and a partner\'s client retries instantly in a tight loop. What improvement helps most?', options: ['Send Retry-After (and RateLimit-* headers), and document backoff with jitter', 'Return 500 instead of 429', 'Block the partner permanently', 'Switch to GraphQL'], answer: 0, explain: "Clients need to know when to come back. Retry-After and limit headers allow well-behaved clients to adapt; documentation and SDK defaults should use exponential backoff with jitter." },
    { q: 'A POST /products:batchCreate with 100 items has 3 invalid entries. Which response design is most useful for clients?', options: ['400 for the whole request with only the first error', '200 with per-item results (index, status, id or error), so the client retries only the failures', '500 and discard everything', '201 with no body'], answer: 1, explain: "Per-item results with indexes tell the client exactly what was applied and what failed, enabling targeted retries. An all-or-nothing design is valid only if documented and transactional, but reporting only the first error wastes round trips." }
  ],
  flashcards: [
    { front: 'Why is OFFSET pagination slow for deep pages?', back: 'The database must read and discard OFFSET rows before returning the page, so cost grows linearly with depth.' },
    { front: 'Keyset pagination SQL pattern', back: 'WHERE (sort_col, id) < (:last_sort, :last_id) ORDER BY sort_col DESC, id DESC LIMIT n+1, backed by a composite index on (sort_col, id).' },
    { front: 'Why a unique tiebreaker in the cursor?', back: 'Non-unique sort keys make page boundaries ambiguous, so tied rows are skipped or repeated. Add the primary key to the ordering.' },
    { front: 'How do you get has_more without COUNT(*)?', back: 'Fetch limit+1 rows; if you got more than limit, there is a next page; drop the extra row.' },
    { front: 'Idempotency-Key flow', back: 'Client UUID per logical operation; server claims key (unique per account) with request hash, executes once, stores response; repeats replay it; mismatched payload errors; concurrent duplicate gets 409; keys expire (for example 24 h).' },
    { front: 'RFC 9457 Problem Details', back: 'application/problem+json error format with type, title, status, detail and instance, extended with fields like code and errors; obsoletes RFC 7807.' },
    { front: 'Which status codes are retryable?', back: 'Generally 429, 503, 502/504 and network errors with backoff and jitter; 4xx client errors are not retryable unchanged; POST needs an idempotency key.' },
    { front: 'Retry-After', back: 'Header on 429/503 giving seconds (or a date) to wait before retrying; understood by most HTTP client libraries.' },
    { front: 'Breaking vs non-breaking API changes', back: 'Non-breaking: add endpoints, optional request fields, response fields, loosen validation. Breaking: remove/rename, change types, add required request fields, tighten validation, change defaults or error codes.' },
    { front: 'Versioning options', back: 'URL path (/v1), header/media type, date-based per-account pinning (Stripe), query parameter. Prefer additive evolution and version only for incompatible changes.' },
    { front: 'Sunset header', back: 'RFC 8594 header announcing when a resource will become unavailable; paired with a Deprecation header and a Link to migration docs.' },
    { front: 'Bulk API partial failure', back: 'Return per-item results with index and status; cap batch size; make it idempotent; for huge imports use an async job with an operation resource.' },
    { front: 'Hyrum\'s law', back: 'With enough users every observable behaviour of an API will be depended on by someone, so changes can break clients even if undocumented.' }
  ],
  resources: [
    { title: 'Designing robust and predictable APIs with idempotency', url: 'https://stripe.com/blog/idempotency', type: 'article', author: 'Brandur Leach, Stripe', why: 'The canonical write-up of idempotency keys, recovery points and retries in a payments API.', free: true },
    { title: 'Stripe docs: Idempotent requests', url: 'https://stripe.com/docs/api/idempotent_requests', type: 'docs', author: 'Stripe', why: 'Concrete behaviour: key length, 24 hour pruning, parameter comparison and replayed responses.', free: true },
    { title: 'Stripe: APIs as infrastructure, future-proofing with versioning', url: 'https://stripe.com/blog/api-versioning', type: 'article', author: 'Stripe', why: 'How date-based API versions and compatibility layers keep old integrations working.', free: true },
    { title: 'We need tool support for keyset pagination (Use The Index, Luke)', url: 'https://use-the-index-luke.com/no-offset', type: 'article', author: 'Markus Winand', why: 'Clear explanation with SQL of why OFFSET is slow and how keyset (seek) pagination works.', free: true },
    { title: 'Google API Improvement Proposals: Pagination (AIP-158)', url: 'https://google.aip.dev/158', type: 'docs', author: 'Google', why: 'Opaque page tokens and page_size design as used across Google APIs.', free: true },
    { title: 'RFC 9457: Problem Details for HTTP APIs', url: 'https://www.rfc-editor.org/rfc/rfc9457', type: 'docs', author: 'IETF', why: 'The standard for machine-readable error bodies.', free: true },
    { title: 'RFC 6585: Additional HTTP Status Codes (429)', url: 'https://www.rfc-editor.org/rfc/rfc6585', type: 'docs', author: 'IETF', why: 'Defines 429 Too Many Requests and its use with Retry-After.', free: true }
  ],
  viz: []
});
