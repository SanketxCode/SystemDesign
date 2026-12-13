SDH.addTopic({
  id: 'rest-api-design',
  track: 'networking',
  kind: 'concept',
  title: 'REST API Design',
  subtitle: 'Nouns for URLs, verbs for actions, status codes that tell the truth: the conventions that make an HTTP API guessable.',
  level: 1,
  minutes: 35,
  importance: 3,
  tags: ['rest', 'http', 'api-design', 'idempotency', 'status-codes', 'resources', 'hateoas', 'etag'],
  prereqs: ['client-server-model', 'http-evolution'],
  related: ['api-design-best-practices', 'grpc-protobuf', 'graphql', 'api-gateway', 'idempotency-exactly-once', 'webhooks', 'authn-authz', 'caching-fundamentals'],
  summary: "REST models an API as resources identified by URLs and manipulated through a small, uniform set of HTTP methods with meaningful status codes. This topic shows how to design the URLs, choose verbs and codes, make operations safe to retry and decide how far to follow the academic REST ideal, using an e-commerce API as the running example.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: a library with a uniform checkout desk',
      blocks: [
        { t: 'p', text: "Imagine a library where every book, member and loan has a unique shelf address, and there are only a few things you can do at any desk: look something up, add something, replace something, remove something. You do not need a custom manual for each shelf. A newcomer who learns the four actions and the address scheme can use any section. That uniformity is what REST tries to give HTTP APIs." },
        { t: 'p', text: "Without such conventions, every team invents its own: `POST /getUser`, `POST /deleteUserById`, `GET /doOrderCancel?id=7`. Clients cannot guess anything, proxies cannot cache anything (everything is `POST`), retries are dangerous (is `/doOrderCancel` safe to repeat?), and documentation becomes the only source of truth. REST (**Re**presentational **S**tate **T**ransfer, from Roy Fielding's 2000 dissertation) says: model your domain as **resources**, name them with **URLs**, act on them with the **standard HTTP methods**, and let the HTTP status codes, headers and caches do the rest of the work." },
        { t: 'callout', kind: 'analogy', title: 'Resource, representation, state transfer', text: "A resource is a thing (order 7731). A representation is a snapshot of it in some format (JSON). The client does not hold the order; it holds a representation, and 'transfers state' by sending back a modified representation (`PUT`) or a requested change (`PATCH`). The server remains the authority." },
        { t: 'p', text: "In practice, when engineers say \"REST API\" they mean a **resource-oriented JSON API over HTTP** with these conventions, not the full academic definition. This chapter teaches the practical version, and flags where the pure version (HATEOAS) rarely survives contact with real teams." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: the constraints and the mechanics',
      blocks: [
        { t: 'h', text: 'The architectural constraints' },
        { t: 'list', ordered: false, items: [
          "**Client-server**: separation of concerns, evolve independently ([[client-server-model]]).",
          "**Stateless**: every request carries all the information needed to process it (credentials, parameters). The server keeps no per-client session between requests. This is what lets you put any number of identical servers behind a load balancer ([[stateless-vs-stateful]]).",
          "**Cacheable**: responses declare whether they may be cached, so intermediaries can serve them ([[proxies]], [[cdn]]).",
          "**Uniform interface**: resources identified by URLs, manipulated via representations, self-descriptive messages (media type, status code), and, in the pure version, hypermedia links (HATEOAS).",
          "**Layered system**: clients cannot tell whether they talk to the origin or an intermediary.",
          "**Code on demand** (optional): servers can ship executable code, such as JavaScript."
        ] },
        { t: 'h', text: 'Resources and URLs: nouns, not verbs' },
        { t: 'p', text: "A URL names a thing, and the HTTP method says what to do with it. Use **plural nouns** for collections, an identifier for a member, and nesting to express containment, but keep nesting shallow (two levels is plenty; deeper trees make URLs long and rigid). Here is a concrete design for an online shop with customers, products, orders, payments and shipments:" },
        { t: 'table', head: ['Method and URL', 'Meaning', 'Success response'], rows: [
          ['GET /products?category=books&sort=-price&limit=20', 'List products with filtering, sorting, pagination', '200 with a page of items and next cursor'],
          ['GET /products/9021', 'Fetch one product', '200 with the product, or 404'],
          ['POST /orders', 'Create an order from the body', '201 Created, Location: /orders/7731, body of the order'],
          ['GET /orders/7731', 'Fetch an order', '200 (ETag included)'],
          ['PATCH /orders/7731', 'Partially update (for example the shipping address)', '200 with the updated order'],
          ['PUT /orders/7731/shipping-address', 'Replace one sub-resource wholesale', '200 or 204'],
          ['DELETE /orders/7731/items/3', 'Remove one line item', '204 No Content'],
          ['GET /customers/512/orders', 'Orders belonging to a customer (a collection scoped by parent)', '200'],
          ['POST /orders/7731/cancellation', 'Action that does not fit CRUD, modelled as creating a cancellation resource', '201 or 202'],
          ['POST /orders/7731/payments', 'Create a payment attempt for an order (requires an Idempotency-Key header)', '201, or 402/409 on failure'],
          ['GET /orders/7731/shipments', 'Shipments of an order', '200']
        ], caption: 'Note what is absent: no verbs in the paths (/createOrder, /getOrders), no file extensions, no ids in query strings for the primary identifier.' },
        { t: 'callout', kind: 'tip', title: 'When the action is not a noun', text: "Domain actions like cancel, refund, publish, approve do not map to a clean `PUT`. Three accepted patterns: (1) **model the result as a resource**: `POST /orders/7731/cancellation` creates a cancellation record you can later `GET`; (2) **update a state field** with `PATCH /orders/7731 {\"status\":\"cancelled\"}` when the transition is simple; (3) **controller endpoint** `POST /orders/7731:cancel` (Google's custom-method style) when the verb is the honest name. Pick one convention per API and stay consistent." },
        { t: 'diagram', caption: 'The shop domain as resources. Solid arrows are containment you express in URLs; keep nesting to two levels and expose other relations as top-level resources with filters.', dir: 'LR',
          nodes: [
            { id: 'cu', label: 'customers', kind: 'service', sub: '/customers/{id}' },
            { id: 'or', label: 'orders', kind: 'service', sub: '/orders/{id}' },
            { id: 'it', label: 'items', kind: 'service', sub: '/orders/{id}/items' },
            { id: 'pa', label: 'payments', kind: 'service', sub: '/orders/{id}/payments' },
            { id: 'sh', label: 'shipments', kind: 'service', sub: '/orders/{id}/shipments' },
            { id: 'pr', label: 'products', kind: 'service', sub: '/products/{id}' }
          ],
          edges: [
            { from: 'cu', to: 'or', label: 'GET /customers/{id}/orders' }, { from: 'or', to: 'it' }, { from: 'or', to: 'pa' }, { from: 'or', to: 'sh' },
            { from: 'it', to: 'pr', label: 'references', dashed: true }
          ] },
        { t: 'h', text: 'Methods: safe, idempotent, cacheable' },
        { t: 'table', head: ['Method', 'Typical use', 'Safe (no side effects)', 'Idempotent (repeat = same end state)', 'Cacheable'], rows: [
          ['GET', 'Read a resource or collection', 'Yes', 'Yes', 'Yes'],
          ['HEAD', 'Headers only, for existence/size checks', 'Yes', 'Yes', 'Yes'],
          ['POST', 'Create a subordinate resource or trigger a process', 'No', 'No (needs an idempotency key to be retried safely)', 'Rarely'],
          ['PUT', 'Replace the whole resource at a known URL (create-or-replace)', 'No', 'Yes', 'No'],
          ['PATCH', 'Apply a partial modification', 'No', 'Not guaranteed (depends on the patch)', 'No'],
          ['DELETE', 'Remove the resource', 'No', 'Yes (second delete leaves the same end state; may return 404)', 'No'],
          ['OPTIONS', 'Discover allowed methods; CORS preflight', 'Yes', 'Yes', 'No']
        ], caption: 'Idempotent means the *server state* after N identical calls equals the state after one, not that the response is identical. This property is what makes automatic retries safe ([[idempotency-exactly-once]], [[retries-backoff-jitter]]).' },
        { t: 'p', text: "Why this matters for design: a client or proxy that times out on a `GET`, `PUT` or `DELETE` may retry blindly. A timed-out `POST /orders` might have created the order, so a blind retry risks a duplicate order. Your design must either use `PUT` with a client-chosen id (`PUT /orders/{client-generated-uuid}`), or accept an `Idempotency-Key` header on `POST` (detailed in [[api-design-best-practices]]). Also never mutate state in a `GET`: crawlers, prefetchers and link scanners call `GET` freely, and one famous class of bug is a `GET /unsubscribe` or `GET /delete?id=` link that bots triggered." },
        { t: 'h', text: 'PUT versus PATCH' },
        { t: 'p', text: "`PUT` sends the **entire** representation and replaces the stored one; fields you omit are cleared or reset. `PATCH` sends only the changes. Two PATCH formats exist: **JSON Merge Patch** (RFC 7396), where the body is a partial document and `null` deletes a field, and **JSON Patch** (RFC 6902), an explicit list of operations (`add`, `replace`, `remove`, with a path) that can express array edits precisely. Merge Patch is simpler and covers most CRUD APIs; use JSON Patch when you must edit array elements or test preconditions." },
        { t: 'code', lang: 'text', caption: 'A full create-then-update exchange against the shop API', code: `POST /orders HTTP/1.1
Host: api.shop.example
Authorization: Bearer eyJhbGciOi...
Content-Type: application/json
Idempotency-Key: 4f5a7b9c-9c1e-4a3b-8d0e-2b1c7a6d9f10

{ "customer_id": "cus_512",
  "items": [ { "product_id": "prd_9021", "quantity": 2 } ],
  "shipping_address": { "line1": "12 Park Street", "city": "Pune", "postal_code": "411001", "country": "IN" } }

HTTP/1.1 201 Created
Location: /orders/ord_7731
ETag: "3"
Content-Type: application/json

{ "id": "ord_7731", "status": "pending_payment", "total": { "amount": 4598, "currency": "INR" },
  "items": [ { "id": "itm_1", "product_id": "prd_9021", "quantity": 2, "unit_price": 2299 } ],
  "created_at": "2025-01-14T10:15:00Z" }

PATCH /orders/ord_7731 HTTP/1.1
Content-Type: application/merge-patch+json
If-Match: "3"

{ "shipping_address": { "line1": "44 MG Road" } }

HTTP/1.1 200 OK
ETag: "4"

PATCH /orders/ord_7731 HTTP/1.1
If-Match: "3"        <- stale version, someone else changed it

HTTP/1.1 412 Precondition Failed` },
        { t: 'p', text: "The `ETag` plus `If-Match` pair is **optimistic concurrency control** over HTTP. Without it, two clients editing the same order produce a **lost update**: the second `PUT` silently overwrites the first. With it, the second writer gets `412 Precondition Failed` (or `428 Precondition Required` if you insist the header is present) and must re-read and re-apply. This is the HTTP expression of the compare-and-set idea from [[transactions-acid]]. Money is carried as an integer in minor units (4598 means 45.98) plus a currency code, never a float." },
        { t: 'sequence', caption: 'Creating an order safely over an unreliable network, using an idempotency key. The retry returns the original result instead of creating a second order.',
          actors: [{ id: 'c', label: 'Client' }, { id: 'g', label: 'API server' }, { id: 'd', label: 'Database' }],
          steps: [
            { from: 'c', to: 'g', text: 'POST /orders  Idempotency-Key: K1' },
            { from: 'g', to: 'd', text: 'INSERT key K1 + order (one transaction)', note: 'Unique constraint on the key makes concurrent duplicates fail' },
            { from: 'g', to: 'c', text: '201 Created (response lost / timeout)', note: 'Client never sees it' },
            { from: 'c', to: 'g', text: 'Retry: POST /orders  Idempotency-Key: K1' },
            { from: 'g', to: 'd', text: 'Lookup K1: already processed' },
            { from: 'g', to: 'c', text: '201 Created, same order ord_7731 (replayed)', note: 'No duplicate order' }
          ] }
      ]
    },
    {
      id: 'status-codes',
      title: 'Status codes that tell the truth',
      blocks: [
        { t: 'p', text: "Status codes are a shared vocabulary that clients, proxies, monitoring and retry logic all understand. Use the right class first: **2xx** success, **3xx** redirect or not modified, **4xx** the client did something wrong (do not retry unchanged), **5xx** the server failed (maybe retry). The worst anti-pattern is `200 OK` with `{\"success\": false}` in the body: monitoring shows 100% success during an outage, caches store errors, and retry logic cannot tell." },
        { t: 'table', head: ['Code', 'Use for', 'Notes'], rows: [
          ['200 OK', 'Successful GET, PATCH, or POST that returns a result', 'Body contains the representation'],
          ['201 Created', 'A new resource was created', 'Include `Location`; body is the new resource'],
          ['202 Accepted', 'Request accepted for asynchronous processing', 'Return a status resource URL to poll; or notify with a webhook ([[webhooks]])'],
          ['204 No Content', 'Success with nothing to return (DELETE, some PUTs)', 'No body'],
          ['304 Not Modified', 'Conditional GET: your cached copy is current', 'Saves the body bytes'],
          ['400 Bad Request', 'Malformed syntax or invalid parameter', 'Return details of which field'],
          ['401 Unauthorized', 'No or invalid credentials (really "unauthenticated")', 'Include `WWW-Authenticate`'],
          ['403 Forbidden', 'Authenticated but not allowed', 'Sometimes 404 is used to avoid revealing existence'],
          ['404 Not Found', 'Resource does not exist', ''],
          ['405 Method Not Allowed', 'Method not supported on this URL', 'Include `Allow`'],
          ['409 Conflict', 'State conflict: duplicate unique value, version mismatch, invalid transition', 'For example cancelling a shipped order'],
          ['412 Precondition Failed', 'If-Match / If-Unmodified-Since failed', 'Optimistic concurrency'],
          ['415 Unsupported Media Type', 'Wrong Content-Type', ''],
          ['422 Unprocessable Content', 'Well-formed but semantically invalid (validation errors)', 'Many APIs use 400 instead; be consistent'],
          ['429 Too Many Requests', 'Rate limited', 'Include `Retry-After` ([[rate-limiting-algorithms]])'],
          ['500 Internal Server Error', 'Unexpected server bug', 'Never leak stack traces'],
          ['502 / 503 / 504', 'Bad gateway / unavailable / upstream timeout', '503 with `Retry-After` for overload or maintenance']
        ] },
        { t: 'callout', kind: 'note', title: '401 versus 403, in one sentence', text: "401 means \"I do not know who you are\" (missing or invalid token); 403 means \"I know who you are and the answer is no.\" Returning 403 when a token is expired will make clients stop instead of refreshing it." },
        { t: 'p', text: "Return a **consistent machine-readable error body** along with the code, ideally the standard Problem Details format (RFC 9457). The details of error models are in [[api-design-best-practices]]." }
      ]
    },
    {
      id: 'hateoas',
      title: 'Richardson levels and the HATEOAS reality check',
      blocks: [
        { t: 'p', text: "Leonard Richardson's maturity model ranks how much of REST an API uses, which is a handy way to talk about it:" },
        { t: 'table', head: ['Level', 'What it adds', 'Example'], rows: [
          ['0: the swamp of POX', 'One endpoint, one method, a verb in the body (RPC over HTTP)', 'POST /api {"action":"cancelOrder","id":7}'],
          ['1: resources', 'Many URLs, one per resource', 'POST /orders/7/cancel'],
          ['2: HTTP verbs and status codes', 'Right methods, caching, meaningful codes', 'DELETE /orders/7 returns 204; 404 for unknown'],
          ['3: hypermedia (HATEOAS)', 'Responses contain links telling the client what it can do next', 'Order JSON includes `_links: { cancel: { href: "/orders/7/cancellation" } }`']
        ] },
        { t: 'p', text: "**HATEOAS** (Hypermedia As The Engine Of Application State) is the idea that clients should discover URLs and available actions from links in responses, like a browser follows links, instead of hard-coding URL templates. Done properly, the server can move or rename endpoints without breaking clients, and the available links encode what is currently allowed (a shipped order simply lacks the `cancel` link)." },
        { t: 'p', text: "Reality check: almost no widely used public API implements level 3 fully. Generic clients do not exist for JSON hypermedia (there is no universal 'browser' for APIs), developers write code against documented URLs and generated SDKs, and links bloat payloads. Where hypermedia does earn its place in practice is in **narrow, pragmatic forms**: `Location` headers on `201`, pagination links (`next` URL or cursor, as in GitHub's `Link` header), and returning allowed `actions` for a state machine so UIs do not duplicate business rules. The GitHub API and PayPal's include URLs in responses; Stripe, Twilio and most others stay at level 2 with excellent documentation and SDKs. **In an interview, design at level 2, mention HATEOAS, say you would add links only for pagination and workflow actions, and explain why.**" },
        { t: 'callout', kind: 'sde2', title: 'Honest framing wins', text: "Saying \"our API is RESTful, level 2 of the Richardson model, without full hypermedia\" is more credible than claiming purity. Interviewers care that you know the trade-off and the practical conventions, not that you have memorised Fielding's dissertation." }
      ]
    },
    {
      id: 'design-details',
      title: 'Design details that separate good APIs from fine ones',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Collections: filter, sort, paginate from day one.** `GET /products?category=books&min_price=500&sort=-price&limit=20&cursor=...`. Unbounded collections are an outage waiting for a customer with a million orders. Cursor pagination is preferred for large or changing data ([[api-design-best-practices]]).",
          "**Naming and shape.** Consistent casing (`snake_case` or `camelCase`, not both), ISO 8601 timestamps in UTC (`2025-01-14T10:15:00Z`), string ids with a type prefix (`ord_7731`) that you never reveal as sequential integers if enumeration is a concern, money as integer minor units plus currency.",
          "**Envelope or not.** Return the resource itself for a single item; wrap collections in an object (`{\"data\": [...], \"next_cursor\": ...}`) so you can add metadata later without breaking clients. Returning a bare top-level array paints you into a corner.",
          "**Long-running operations.** If it takes seconds or minutes, return `202 Accepted` with `Location: /operations/op_88`, and let the client poll `GET /operations/op_88` (status `running`, `succeeded`, `failed`) or receive a webhook ([[webhooks]]). Do not hold an HTTP request open for minutes.",
          "**Partial responses and expansion.** `?fields=id,status,total` to trim payloads, `?expand=customer` to inline a related object and save a round trip, a cheap alternative to GraphQL ([[graphql]]).",
          "**Content negotiation and media types.** `Accept` and `Content-Type`; `application/json` by default; versioning via path (`/v1/`) or headers, covered in [[api-design-best-practices]].",
          "**Authentication.** Bearer tokens (OAuth 2.0 access tokens, JWT) in the `Authorization` header; never in URLs, because URLs land in logs, browser history and proxies ([[authn-authz]]).",
          "**Caching.** `GET`s for stable data should send `ETag` and `Cache-Control` so clients and CDNs can serve or revalidate with `304` ([[caching-fundamentals]]).",
          "**CORS.** Browsers send a preflight `OPTIONS` for cross-origin calls with custom headers or methods; respond with the right `Access-Control-Allow-*` headers rather than disabling the check with `*` for authenticated APIs."
        ] },
        { t: 'h', text: 'Designing the same domain wrongly (and fixing it)' },
        { t: 'table', head: ['Smell', 'Why it hurts', 'Better'], rows: [
          ['POST /getOrdersByCustomer', 'Verb in the URL; POST is not cacheable or retry-safe for a read', 'GET /customers/512/orders'],
          ['GET /orders/7731/delete', 'GET with side effects; crawlers and prefetch will delete data', 'DELETE /orders/7731'],
          ['200 OK {"error":"not found"}', 'Breaks monitoring, caches and clients', '404 Not Found with a problem+json body'],
          ['PUT /orders/7731 with only {"status":"shipped"}', 'PUT replaces; this wipes other fields', 'PATCH, or POST /orders/7731/shipment'],
          ['/orders/7731/items/3/product/reviews/9', 'Deep nesting, brittle', 'GET /reviews/9 (top-level) with links or filters'],
          ['Returning 500 for validation errors', 'Retries will never succeed and alerts fire', '400/422 with field-level details']
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: when REST is and is not the right tool',
      blocks: [
        { t: 'compare', title: 'REST vs the alternatives', items: [
          { name: 'REST / JSON over HTTP', pros: ['Universally understood, works in browsers, curl and every language', 'Caching, proxies, CDNs, tooling (OpenAPI) all work out of the box', 'Human-readable and easy to debug', 'Natural for public and partner APIs'], cons: ['Over-fetching and under-fetching: fixed shapes mean multiple round trips or big payloads for UIs', 'No built-in streaming or strong typing; JSON is bulky and slow to parse compared with binary formats', 'Conventions vary; "REST" is a style, not a spec', 'Action-heavy domains fit awkwardly'], useWhen: 'Public APIs, CRUD-centred domains, anything where broad adoption and cacheability matter. The default.' },
          { name: 'gRPC / Protocol Buffers', pros: ['Compact binary, strongly typed contracts, code generation', 'Streaming and deadlines built in'], cons: ['Not directly browser-callable, harder to debug', 'Poor fit for public APIs and CDN caching'], useWhen: 'Internal service-to-service calls, latency-sensitive paths. See [[grpc-protobuf]].' },
          { name: 'GraphQL', pros: ['Clients ask for exactly the fields they need in one request', 'Strong schema and introspection'], cons: ['Caching and rate limiting are harder; N+1 risks', 'More server complexity'], useWhen: 'Many different clients with differing data needs, such as mobile and web UIs. See [[graphql]].' }
        ] },
        { t: 'p', text: "The common production pattern is mixed: REST (or GraphQL) at the edge for external clients, gRPC between internal services, and webhooks plus events for pushing changes outward ([[webhooks]], [[event-driven-architecture]]). An API gateway often translates between them ([[api-gateway]])." },
        { t: 'h', text: 'Failure modes to design for' },
        { t: 'list', ordered: false, items: [
          "**Duplicate submissions** from retries and double-clicks: idempotency keys, or client-generated ids with `PUT`.",
          "**Lost updates** from concurrent edits: ETag and `If-Match`, or a version field.",
          "**Partial failure in multi-step operations**: make each step idempotent and expose operation status.",
          "**Thundering herds of retries** when you return `503`: send `Retry-After`, ask clients to use exponential backoff with jitter ([[retries-backoff-jitter]]).",
          "**Breaking changes** that silently break old mobile apps: additive evolution only within a version ([[api-design-best-practices]])."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world APIs to study',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Stripe** is widely admired: resource-oriented URLs (`/v1/customers`, `/v1/payment_intents`), idempotency keys on `POST`, cursor pagination (`starting_after`, `limit`), `expand[]` for related objects, consistent error objects, date-based API versions pinned per account, and signed webhooks.",
          "**GitHub REST API**: nested resources (`/repos/{owner}/{repo}/issues`), `Link` headers for pagination, conditional requests with `ETag` that do not count against the rate limit when you get a `304`, and `X-RateLimit-*` headers.",
          "**Twilio, Shopify, Slack**: broadly resource-oriented with their own conventions; Slack is a good example of RPC-style (`chat.postMessage`) over HTTP, showing that pragmatic APIs mix styles.",
          "**Google Cloud APIs** follow a published resource-oriented design guide (standard methods plus custom methods with a colon, such as `:cancel`) and also expose the same surface over gRPC, with the REST variant generated from the protobuf definitions via annotations ([[grpc-protobuf]]).",
          "**AWS** mostly uses RPC-style actions on service endpoints (`Action=RunInstances`), while S3 is resource-oriented (`PUT /bucket/key`): evidence that REST is a style choice, not a requirement for success."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: design a REST API for orders', text: "\"I model orders as a resource: `POST /orders` creates one and returns 201 with a Location header; `GET /orders/{id}` reads it; `GET /customers/{id}/orders` lists them with cursor pagination; `PATCH /orders/{id}` edits fields with ETag and If-Match to avoid lost updates; cancellation is `POST /orders/{id}/cancellation` because it is an action. Creation takes an Idempotency-Key so client retries cannot create duplicates. Errors use the right 4xx or 5xx code with a problem+json body, and 429 carries Retry-After. Auth is a bearer token, and I version at `/v1` with additive-only changes inside a version.\"" },
        { t: 'h', text: 'Interview moves' },
        { t: 'list', ordered: false, items: [
          "In HLD interviews, write the **API section** early: 4-6 endpoints with method, path, key request and response fields, pagination and idempotency. It anchors the data model. Every case study in this hub has such a section.",
          "**PUT vs POST vs PATCH** and **idempotency** are the classic probes: know which methods are idempotent and why POST needs a key.",
          "**Pagination**: offset vs cursor, with the million-row reason ([[api-design-best-practices]]).",
          "**\"How would you handle a long-running export?\"** 202 plus operation resource plus webhook or polling.",
          "**\"REST vs gRPC vs GraphQL?\"** Use the table above: public and cacheable, internal and fast, many client shapes.",
          "**\"Is your API RESTful? What about HATEOAS?\"** Level 2, with links for pagination and workflow actions, and give the reason."
        ] },
        { t: 'callout', kind: 'sde2', title: 'SDE-2 signal', text: "Bring up failure semantics unprompted: what happens when the client times out on POST, what happens on concurrent updates, what the retry policy for each status code is. Candidates who only list CRUD endpoints sound junior; candidates who discuss idempotency, versioning and error contracts sound like they have operated an API." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Verbs in URLs and CRUD-only thinking** for domain actions; use sub-resources or custom methods consistently.",
          "**200 for everything.** Use real status codes.",
          "**Using POST for reads** (complex search) without noticing you lost caching and retry safety. If a query is too large for a URL, a `POST /searches` that creates a search resource, or the `QUERY` method where supported, is a defensible choice. Say so deliberately.",
          "**Exposing database ids and internal structure** as the API; model the domain, not your tables.",
          "**Unbounded lists** with no default or maximum page size.",
          "**Inconsistent error formats**, and leaking stack traces or SQL in errors.",
          "**Breaking changes in place**: renaming a field, changing a type, tightening validation without a version.",
          "**Nullable vs missing ambiguity** in PATCH: `null` means delete under Merge Patch; document it.",
          "**Secrets in URLs** (API keys in query strings) that end up in logs and referrer headers.",
          "**Floats for money**, local-time timestamps without offsets, and 32-bit ids that overflow."
        ] }
      ]
    }
  ],
  takeaways: [
    "Model the domain as resources named by plural-noun URLs; let HTTP methods supply the verbs, and model non-CRUD actions as sub-resources or documented custom methods, consistently.",
    "GET, PUT and DELETE are idempotent and safe to retry; POST is not, so creation needs an Idempotency-Key (or a client-generated id with PUT); never mutate on GET.",
    "Use status codes honestly: 2xx success (201 with Location, 202 for async, 204 for none), 4xx client errors that should not be retried unchanged, 5xx server errors; never 200 with an error body.",
    "PUT replaces, PATCH changes part (JSON Merge Patch is the simple choice); ETag with If-Match gives optimistic concurrency and prevents lost updates.",
    "Statelessness lets any server handle any request; combine with Cache-Control and ETag so GETs are cacheable at proxies and CDNs.",
    "HATEOAS is rarely implemented in full; level 2 REST with pragmatic links (Location, pagination, workflow actions) is the realistic target.",
    "Always paginate collections, return collections inside an object, use integer minor units for money and ISO 8601 UTC timestamps.",
    "Choose REST for public, cacheable APIs; gRPC for internal low-latency calls; GraphQL for client-driven data shapes."
  ],
  interviewQuestions: [
    { q: 'Design the REST API for an e-commerce order service. Which endpoints, methods and status codes?', level: 'SDE-2', hint: 'Nouns, idempotent creation, pagination, concurrency.',
      answer: ["POST /orders (201 + Location, Idempotency-Key), GET /orders/{id} (200, ETag), GET /customers/{id}/orders (cursor pagination), PATCH /orders/{id} with If-Match (200, 412 on conflict).", "Cancellation as POST /orders/{id}/cancellation (201 or 409 if already shipped).", "Errors: 400/422 validation with problem+json, 401 vs 403, 404, 429 with Retry-After, 503 on overload.", "Mention versioning (/v1), auth via bearer tokens, and money as integer minor units."] },
    { q: 'Which HTTP methods are idempotent and why does it matter?', level: 'SDE-2', hint: 'Retry safety after a timeout.',
      answer: ["GET, HEAD, PUT, DELETE and OPTIONS are idempotent; POST and generally PATCH are not.", "After a timeout the client cannot know whether the server processed the request; idempotent methods can be retried automatically by clients, proxies and libraries.", "For POST, require an Idempotency-Key and store the first result per key for a window (for example 24 hours), returning it on retries.", "Idempotent means same end state, not same response (a repeated DELETE may be 404)."] },
    { q: 'Two admins edit the same product at once. How do you prevent a lost update over REST?', level: 'SDE-2', hint: 'Optimistic concurrency with ETag.',
      answer: ["Return an ETag (or version number) on GET; clients send If-Match on PUT/PATCH.", "The server compares the version atomically (for example UPDATE ... WHERE id=? AND version=?) and returns 412 Precondition Failed on mismatch, or 428 if the header is required but missing.", "The client re-reads, merges or asks the user, then retries.", "Pessimistic locking over HTTP is rarely appropriate because locks outlive requests."] },
    { q: 'What is HATEOAS and would you use it?', level: 'SDE-2', hint: 'Know the idea and the pragmatic position.',
      answer: ["Responses carry links to related resources and permitted actions so clients discover URLs rather than hard-coding them (Richardson level 3).", "Benefits: server can evolve URLs, available links encode state-dependent actions.", "Reality: little generic client tooling, larger payloads, most successful APIs stay at level 2 with docs and SDKs.", "I would use Location headers, pagination links and optionally an actions list for workflows."] },
    { q: 'How would you design an endpoint that triggers a report taking two minutes to generate?', level: 'SDE-2', hint: 'Do not hold the connection open.',
      answer: ["POST /reports returns 202 Accepted with Location: /reports/{id} (an operation resource).", "Client polls GET /reports/{id} (status, progress, result URL) with Retry-After guidance, or the server calls a registered webhook on completion.", "Store the result in object storage and return a pre-signed URL; make the creation idempotent.", "Expire old results and rate limit report creation."] }
  ],
  quiz: [
    { q: 'A mobile client calls POST /orders and the connection times out. The client retries automatically. Two identical orders appear. What design change prevents this?', options: ['Switch the endpoint to GET', 'Accept an Idempotency-Key and return the stored result for repeated keys', 'Return 200 instead of 201', 'Increase the HTTP timeout to 5 minutes'], answer: 1, explain: "The first request succeeded on the server but the response was lost; POST is not idempotent, so the retry created another order. Deduplicating by key makes the retry return the original result. A GET cannot create, and codes or timeouts do not address the ambiguity." },
    { q: 'Which response is most appropriate when a client sends a valid token but is not allowed to view another customer\'s order?', options: ['401 Unauthorized', '200 with an empty body', '403 Forbidden (or 404 if you want to avoid revealing existence)', '500 Internal Server Error'], answer: 2, explain: "The caller is authenticated but not authorised, which is 403 (some APIs return 404 deliberately to hide existence). 401 would tell clients to re-authenticate, which will not help; 500 would trigger alerts and retries." },
    { q: 'Two support agents load the same order, and both PUT changes. The second silently overwrites the first. Which mechanism fixes this at the HTTP level?', options: ['ETag on GET with If-Match on the write, returning 412 on mismatch', 'Using PATCH instead of PUT', 'A longer Cache-Control max-age', 'Switch to HTTP/2'], answer: 0, explain: "The problem is a lost update. Conditional writes make the server check that the client edited the latest version. PATCH alone still races, caching headers do not serialise writes, and the HTTP version is irrelevant." },
    { q: 'An endpoint is GET /orders/7731/cancel and a link-preview bot starts cancelling orders. What principle was violated and how do you fix it?', options: ['Statelessness; add sessions', 'Cacheability; add Cache-Control', 'Uniform interface; add HATEOAS links', 'GET must be safe; change it to POST /orders/7731/cancellation (or DELETE) and require auth'], answer: 3, explain: "GET is defined as safe and is invoked freely by crawlers, prefetchers and scanners. State changes belong in POST, PUT, PATCH or DELETE behind authentication." },
    { q: 'A client needs a list of 5 million events. Your endpoint returns all of them as a top-level JSON array. Which two problems will you face?', options: ['The array cannot be cached', 'Slow responses and no room to add pagination metadata without breaking clients', 'JSON cannot represent arrays that large', 'HTTP forbids bodies over 1 GB'], answer: 1, explain: "Unbounded lists are slow, memory heavy and fragile, and a bare array leaves no place to add next_cursor or other metadata without a breaking change. Wrap in an object and paginate from day one." },
    { q: 'You are building a public API that partner developers will call from many languages and that CDNs should cache. Compared with gRPC, which advantage of REST/JSON matters most here?', options: ['Lower latency from binary encoding', 'Built-in bidirectional streaming', 'Universal reach and HTTP caching with simple tooling', 'Strict compile-time contracts'], answer: 2, explain: "REST over plain HTTP works from browsers and curl, and GET responses cache in CDNs. The other three options are gRPC strengths, which is why it is preferred for internal services, not public cacheable APIs." }
  ],
  flashcards: [
    { front: 'REST in one line', back: 'Resource-oriented API where URLs name nouns, standard HTTP methods act on them, status codes and headers convey outcome and caching, and the server is stateless.' },
    { front: 'Safe vs idempotent methods', back: 'Safe: no side effects (GET, HEAD, OPTIONS). Idempotent: repeating gives the same end state (GET, PUT, DELETE, HEAD, OPTIONS). POST and typically PATCH are neither.' },
    { front: 'PUT vs PATCH', back: 'PUT replaces the whole resource and is idempotent. PATCH applies a partial change (JSON Merge Patch or JSON Patch) and is not guaranteed idempotent.' },
    { front: '201 vs 202 vs 204', back: '201: created, include Location. 202: accepted for async processing, return a status URL. 204: success with no body.' },
    { front: '401 vs 403', back: '401: unauthenticated (missing or invalid credentials). 403: authenticated but not permitted.' },
    { front: '409 vs 412', back: '409 Conflict: state conflict (duplicate, invalid transition). 412 Precondition Failed: If-Match/If-Unmodified-Since check failed (optimistic concurrency).' },
    { front: 'How to avoid lost updates in REST', back: 'Return an ETag/version; require If-Match on updates; answer 412 on mismatch; client re-reads and retries.' },
    { front: 'How to model a non-CRUD action like cancel', back: 'As a sub-resource (POST /orders/7/cancellation), a state PATCH, or a custom method (POST /orders/7:cancel), applied consistently.' },
    { front: 'HATEOAS', back: 'Responses include links describing next valid actions so clients discover URLs. Richardson level 3; rarely fully adopted, but Location headers and pagination links are common.' },
    { front: 'Richardson maturity model', back: 'Level 0 single endpoint RPC, 1 resources, 2 HTTP verbs and status codes, 3 hypermedia controls.' },
    { front: 'Long-running operation pattern', back: 'POST returns 202 with an operation resource URL; client polls or gets a webhook; result stored and linked when done.' },
    { front: 'How to represent money in an API', back: 'Integer minor units plus a currency code (amount 4598, currency INR), never floating point.' }
  ],
  resources: [
    { title: 'Architectural Styles and the Design of Network-based Software Architectures (Chapter 5: REST)', url: 'https://www.ics.uci.edu/~fielding/pubs/dissertation/rest_arch_style.htm', type: 'paper', author: 'Roy Fielding', why: 'The original definition of REST; read it once to see how much the industry\'s "REST" differs from it.', free: true },
    { title: 'Richardson Maturity Model', url: 'https://martinfowler.com/articles/richardsonMaturityModel.html', type: 'article', author: 'Martin Fowler', why: 'Short, clear explanation of levels 0-3 with an example.', free: true },
    { title: 'Google API Design Guide', url: 'https://cloud.google.com/apis/design', type: 'docs', author: 'Google', why: 'A mature, opinionated resource-oriented design guide covering standard and custom methods, naming and errors.', free: true },
    { title: 'MDN: HTTP response status codes', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Status', type: 'docs', author: 'MDN', why: 'Reference with usage notes for every status code.', free: true },
    { title: 'RFC 9110: HTTP Semantics', url: 'https://www.rfc-editor.org/rfc/rfc9110', type: 'docs', author: 'IETF', why: 'The normative definition of methods, safety, idempotency and status codes.', free: true },
    { title: 'Designing robust and predictable APIs with idempotency', url: 'https://stripe.com/blog/idempotency', type: 'article', author: 'Brandur Leach, Stripe', why: 'Practical walkthrough of idempotency keys and retries from a payments API.', free: true }
  ],
  viz: []
});
