SDH.addTopic({
  id: 'graphql',
  track: 'networking',
  kind: 'concept',
  title: 'GraphQL',
  subtitle: 'Let the client describe the shape of the data it needs, and pay for it with a harder server, a harder cache and a new set of ways to hurt your database.',
  level: 2,
  minutes: 35,
  importance: 2,
  tags: ['graphql', 'api', 'resolvers', 'n+1', 'dataloader', 'federation', 'caching', 'subscriptions'],
  prereqs: ['rest-api-design', 'http-evolution'],
  related: ['grpc-protobuf', 'api-gateway', 'api-design-best-practices', 'caching-fundamentals', 'rate-limiting-algorithms', 'microservice-patterns', 'realtime-comms'],
  summary: "GraphQL exposes a typed schema and lets clients send a query naming exactly the fields they want, resolved by server functions called resolvers. It solves over- and under-fetching for varied clients, but introduces N+1 query problems (fixed with batching), difficult HTTP caching, query-cost abuse and operational complexity, so it is a deliberate choice rather than a default.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: ordering from a menu versus a fixed combo meal',
      blocks: [
        { t: 'p', text: "Picture a mobile app's order screen. It needs the order id, status, the first three item names with thumbnails, and the customer's first name. A REST API gives you fixed combo meals: `GET /orders/7731` returns forty fields you do not need (**over-fetching**), without item names, so you also call `GET /orders/7731/items`, then `GET /products/9021` for each thumbnail, and `GET /customers/512` for the name (**under-fetching** and a waterfall of round trips). On a 300 ms mobile network, five sequential calls are 1.5 seconds of staring at a spinner." },
        { t: 'p', text: "Facebook ran into exactly this around 2012 when rebuilding its mobile News Feed: many screens, each needing a different slice of a deeply connected graph of people, posts, comments and photos, over slow networks. Their answer, **GraphQL** (open-sourced in 2015, now stewarded by the GraphQL Foundation), moves the choice of shape to the client. There is one endpoint and a typed schema; the client sends a **query** that mirrors the JSON it wants, and the server returns exactly that." },
        { t: 'code', lang: 'text', caption: 'One request, exactly the data the screen needs', code: `POST /graphql
Content-Type: application/json

{ "query": "query OrderScreen($id: ID!) { order(id: $id) { id status items(first: 3) { quantity product { name thumbnailUrl } } customer { firstName } } }",
  "variables": { "id": "ord_7731" } }

HTTP/1.1 200 OK
{ "data": { "order": {
    "id": "ord_7731", "status": "PAID",
    "items": [ { "quantity": 2, "product": { "name": "Clean Code", "thumbnailUrl": "https://cdn.example/p/9021.jpg" } } ],
    "customer": { "firstName": "Asha" } } } }` },
        { t: 'callout', kind: 'analogy', title: 'Fixed combo vs a la carte', text: "REST endpoints are combo meals: the kitchen decides what is on the plate, and you order several plates to assemble a dinner. GraphQL is a la carte: you list the dishes (fields) and the waiter brings one tray. The kitchen (your backend) must now be prepared for any combination, which is where the cost of GraphQL lives." },
        { t: 'p', text: "The trade is deliberate. GraphQL makes **clients faster to build and cheaper on the network**, and moves complexity into the server and gateway. That is a good bargain when you have many different clients (iOS, Android, web, partners) evolving independently of the backend team, and a poor bargain for a single-client CRUD service." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: schema, queries and resolvers',
      blocks: [
        { t: 'h', text: 'The schema is the contract' },
        { t: 'p', text: "A GraphQL server publishes a **schema** written in the Schema Definition Language (SDL). It declares object types, the fields on them, relationships between types, and entry points. The schema is strongly typed and introspectable: tools can ask the server what it offers, enabling autocomplete (GraphiQL), generated TypeScript types and client code generation." },
        { t: 'code', lang: 'text', caption: 'schema.graphql for the shop domain', code: `type Query {
  order(id: ID!): Order
  products(category: String, first: Int = 20, after: String): ProductConnection!
}

type Mutation {
  placeOrder(input: PlaceOrderInput!): PlaceOrderPayload!
  cancelOrder(id: ID!): Order!
}

type Subscription {
  orderStatusChanged(orderId: ID!): Order!
}

type Order {
  id: ID!
  status: OrderStatus!
  items(first: Int): [OrderItem!]!
  customer: Customer!
  total: Money!
}

type OrderItem { quantity: Int!  product: Product! }
type Product   { id: ID!  name: String!  thumbnailUrl: String  price: Money! }
type Customer  { id: ID!  firstName: String!  orders(first: Int): [Order!]! }
type Money     { amount: Int!  currency: String! }

enum OrderStatus { PENDING_PAYMENT PAID SHIPPED CANCELLED }

input PlaceOrderInput { customerId: ID!  items: [OrderLineInput!]!  idempotencyKey: String! }
type PlaceOrderPayload { order: Order  userErrors: [UserError!]! }` },
        { t: 'list', ordered: false, items: [
          "**Types**: scalars (`Int`, `String`, `ID`, ...), objects, enums, input types, interfaces and unions. `!` means non-null; nullability is an explicit part of the contract, and a null in a non-null field propagates up to the nearest nullable parent.",
          "**Operations**: **queries** read, **mutations** write (executed serially, in order), **subscriptions** push updates over a long-lived connection, usually WebSocket or Server-Sent Events ([[realtime-comms]]).",
          "**Variables** are sent separately from the query text, which keeps the query constant and cacheable and prevents injection through string concatenation."
        ] },
        { t: 'h', text: 'Resolvers: functions that fill the fields' },
        { t: 'p', text: "Every field in the schema has a **resolver**, a function that returns that field's value given the parent object. The engine parses and validates the query against the schema, then walks the query tree, calling resolvers from the top: `Query.order` returns an order, then for that order the engine calls `Order.items`, `Order.customer`, then for each item `OrderItem.product`, and so on. Fields with no custom resolver default to reading the property of the same name from the parent." },
        { t: 'code', lang: 'js', caption: 'Resolvers in JavaScript (graphql-js / Apollo Server style)', code: `const resolvers = {
  Query: {
    order: (_parent, { id }, ctx) => ctx.db.orders.findById(id),
  },
  Order: {
    // parent is the order row; this runs once per order in the result
    items:    (order, { first }, ctx) => ctx.db.orderItems.findByOrder(order.id, first),
    customer: (order, _args, ctx)     => ctx.db.customers.findById(order.customerId),
  },
  OrderItem: {
    // runs once PER ITEM: the root of the N+1 problem
    product:  (item, _args, ctx)      => ctx.db.products.findById(item.productId),
  },
};` },
        { t: 'sequence', caption: 'Execution of the order screen query. The resolver tree fans out; independent branches run in parallel.',
          actors: [{ id: 'c', label: 'Client' }, { id: 'g', label: 'GraphQL server' }, { id: 'o', label: 'Orders DB' }, { id: 'u', label: 'Customer service' }, { id: 'p', label: 'Product service' }],
          steps: [
            { from: 'c', to: 'g', text: 'POST /graphql { query, variables }' },
            { from: 'g', to: 'o', text: 'Query.order(id) then Order.items(first: 3)', note: 'First the server parses, validates and cost-checks the query; resolvers then run top-down' },
            { from: 'g', to: 'u', text: 'Order.customer (parallel with items)' },
            { from: 'g', to: 'p', text: 'OrderItem.product for 3 items: batched into ONE call by a DataLoader', note: 'Without batching: 3 separate calls' },
            { from: 'g', to: 'c', text: '200 { data: ..., errors?: [...] }', note: 'Partial results are possible: a failed field becomes null plus an entry in errors' }
          ] }
      ]
    },
    {
      id: 'n-plus-one',
      title: 'The N+1 problem and DataLoader',
      blocks: [
        { t: 'p', text: "Look at the `OrderItem.product` resolver: it runs once for each item. An order with 3 items triggers 3 product lookups; a list of 50 orders with 10 items each triggers 500. This is the **N+1 problem**: 1 query for the parent list plus N queries for the children. Because the resolver for `product` knows nothing about its siblings, the naive implementation turns one GraphQL request into hundreds of database or service calls, and the shape is chosen by the client, not you." },
        { t: 'code', lang: 'sql', caption: 'What the database sees without batching, for 3 items', code: `SELECT * FROM orders WHERE id = 'ord_7731';
SELECT * FROM order_items WHERE order_id = 'ord_7731' LIMIT 3;
SELECT * FROM products WHERE id = 'prd_9021';   -- item 1
SELECT * FROM products WHERE id = 'prd_4410';   -- item 2
SELECT * FROM products WHERE id = 'prd_1188';   -- item 3   (N queries)

-- With a DataLoader the last three collapse into one:
SELECT * FROM products WHERE id IN ('prd_9021','prd_4410','prd_1188');` },
        { t: 'p', text: "The standard fix is a **DataLoader** (Facebook's pattern and library, ported to many languages). It does two things: **batching**, where `loader.load(id)` calls made during the same tick of the event loop are collected and a single batch function receives all the ids and fetches them with one `IN (...)` query or one bulk RPC; and **per-request caching**, so the same id requested twice in one query hits the database once. Create a **new loader instance per incoming request**, never a global one, or you will leak data between users and serve stale values." },
        { t: 'code', lang: 'js', code: `const DataLoader = require('dataloader');

// one set of loaders per request, created in the context factory
const makeContext = (req) => ({
  db,
  loaders: {
    productById: new DataLoader(async (ids) => {
      const rows = await db.query('SELECT * FROM products WHERE id = ANY($1)', [ids]);
      const byId = new Map(rows.map(r => [r.id, r]));
      return ids.map(id => byId.get(id) ?? null);   // MUST return results in the SAME ORDER as ids
    }),
  },
});

const resolvers = {
  OrderItem: { product: (item, _a, ctx) => ctx.loaders.productById.load(item.productId) },
};` },
        { t: 'callout', kind: 'warn', title: 'The batch function contract', text: "A DataLoader batch function must return an array with exactly one result per key, in the same order as the keys (use `null` or an Error for missing ones). Returning rows in database order is the most common bug and produces products attached to the wrong items, which is a data-leak class defect, not just a performance bug." },
        { t: 'p', text: "Other mitigations: join-aware resolvers or query-planning libraries that look ahead at the requested fields and build one SQL query with joins (powerful but ties the schema to the database); and **caching or denormalised read models** behind slow fields. For remote fields in a microservice setup, the batch call goes to a service that exposes a bulk endpoint such as `GetProducts(ids)`, which is another reason bulk APIs matter ([[api-design-best-practices]])." }
      ]
    },
    {
      id: 'caching',
      title: 'Why caching is hard (and what to do)',
      blocks: [
        { t: 'p', text: "REST gets caching almost for free: every resource has a URL, `GET`s are cacheable, and CDNs and browsers key on the URL. GraphQL breaks each of these assumptions:" },
        { t: 'list', ordered: false, items: [
          "**One endpoint, usually `POST /graphql`.** HTTP caches generally do not cache `POST`, and even with `GET` the URL contains a long, client-defined query string, so cache keys rarely repeat.",
          "**Every client asks for a different shape**, so the same underlying entity is embedded in thousands of distinct responses; you cannot invalidate 'the order' by purging one URL.",
          "**Mixed freshness and visibility** in one response: public product data next to private customer data cannot share one `Cache-Control`. The response is only as cacheable as its least cacheable field.",
          "**Status 200 even on errors**, which confuses edge caches and monitoring that rely on HTTP status codes."
        ] },
        { t: 'table', head: ['Layer', 'Technique', 'Notes'], rows: [
          ['Client', 'Normalised entity cache (Apollo Client, Relay, urql): store objects by `__typename:id`, update on mutation results', 'Gives instant UI and de-duplicates fetches; cache invalidation moves into the client'],
          ['Edge / CDN', 'Persisted queries: the client sends a hash (`sha256`) instead of the query text, the server maps hash to a stored query; allow `GET /graphql?id=abc123&variables=...` so CDNs can cache public queries', 'Also shrinks request size and lets you allow-list only known queries in production'],
          ['Response', '`@cacheControl` hints per type or field give each response a computed max-age (the minimum across fields) and a public/private scope', 'Supported by Apollo Server and others'],
          ['Resolver / data', 'DataLoader per-request cache; Redis or Memcached for entities; HTTP caches in front of downstream REST services', 'This is where most real savings live ([[caching-fundamentals]], [[distributed-cache]])'],
          ['Database', 'Read replicas and indexes on the access paths clients can reach', 'Any field can be a query, so every relationship needs an index']
        ] },
        { t: 'h', text: 'Defending the server from expensive queries' },
        { t: 'p', text: "Because clients write the query, a client can write a query that is *legal* but ruinous: `customer { orders { items { product { reviews { author { orders { ... } } } } } } }` nested ten levels deep, or a list field requested with `first: 100000`. In REST you control the cost per endpoint; in GraphQL you must enforce it per query. Standard defences:" },
        { t: 'list', ordered: false, items: [
          "**Depth limit** (reject queries nested deeper than, say, 8-12 levels) and **breadth/alias limits** (aliases can repeat an expensive field 1,000 times in one request).",
          "**Cost analysis**: assign each field a cost and each list a multiplier from `first/limit`, compute the query cost before executing, and reject above a threshold. GitHub's public API documents a node-limit and rate-limit model based on estimated cost, not request counts.",
          "**Required pagination** with a hard maximum page size on every list (Relay-style connections with `first`/`after`).",
          "**Persisted-query allow-list** for first-party clients: in production only execute pre-registered queries, which makes cost known in advance.",
          "**Timeouts and per-resolver budgets**, plus rate limiting by cost units rather than by request ([[rate-limiting-algorithms]]).",
          "**Disable or restrict introspection** for private APIs in production and authorise per field, not per endpoint: field-level authorisation must live in resolvers or a shared policy layer, since one query can touch many types ([[authn-authz]])."
        ] }
      ]
    },
    {
      id: 'federation',
      title: 'Federation: one graph, many teams',
      blocks: [
        { t: 'p', text: "A single GraphQL server owned by one team becomes a bottleneck in a company with fifty services. The usual evolution is: services each own a part of the data, and a **gateway** composes them into one graph for clients. The older approach, **schema stitching**, merged remote schemas imperatively inside the gateway. **Federation** (popularised by Apollo Federation, with comparable approaches from other vendors) is declarative: each service (a **subgraph**) publishes its own schema and marks *entities* with a key so other subgraphs can extend them; a **router** composes the supergraph and plans each query across subgraphs." },
        { t: 'diagram', caption: 'Federated GraphQL. Clients see one schema; the router splits each query into sub-queries to the subgraphs that own the fields, and joins results using entity keys.', dir: 'LR',
          nodes: [
            { id: 'c1', label: 'Mobile app', kind: 'client' },
            { id: 'c2', label: 'Web app', kind: 'client' },
            { id: 'r', label: 'Router / gateway', kind: 'gateway', sub: 'composed supergraph, query planner' },
            { id: 'o', label: 'Orders subgraph', kind: 'service', sub: 'Order @key(id)' },
            { id: 'p', label: 'Products subgraph', kind: 'service', sub: 'Product @key(id)' },
            { id: 'u', label: 'Customers subgraph', kind: 'service', sub: 'Customer @key(id)' },
            { id: 'odb', label: 'Orders DB', kind: 'db' },
            { id: 'pdb', label: 'Catalog DB', kind: 'db' }
          ],
          edges: [
            { from: 'c1', to: 'r', label: 'one query' }, { from: 'c2', to: 'r', label: 'one query' },
            { from: 'r', to: 'o', label: 'order(id)' }, { from: 'r', to: 'p', label: '_entities(product keys)' }, { from: 'r', to: 'u', label: '_entities(customer keys)' },
            { from: 'o', to: 'odb' }, { from: 'p', to: 'pdb' }
          ] },
        { t: 'code', lang: 'text', caption: 'Two subgraphs contributing to the Product entity (Apollo Federation 2 syntax)', code: `# products subgraph
type Product @key(fields: "id") {
  id: ID!
  name: String!
  price: Money!
}

# orders subgraph: references Product by key only, owns nothing about it
type OrderItem {
  quantity: Int!
  product: Product!
}
type Product @key(fields: "id", resolvable: false) { id: ID! }` },
        { t: 'p', text: "The router resolves `OrderItem.product.name` by first asking the orders subgraph for the order and the product keys, then batching a call to the products subgraph's `_entities` field with those keys: the same batching idea as DataLoader, applied across services. Federation gives teams ownership and independent deploys; it costs you a router to run and scale, query planning latency, harder debugging across subgraphs (tracing is essential, see [[observability]]), and a governance process for the shared schema. Netflix and Expedia are among the companies that have talked publicly about federated graphs; many smaller companies are well served by one GraphQL service in front of REST/gRPC backends (the **backend-for-frontend**, BFF, pattern) rather than full federation ([[api-gateway]])." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: when to use it and when not to',
      blocks: [
        { t: 'compare', title: 'GraphQL vs REST', items: [
          { name: 'GraphQL', pros: ['Client chooses fields: no over-fetching, fewer round trips (big win on mobile)', 'Strongly typed, introspectable schema; great tooling and generated types', 'Front-end teams iterate without waiting for new endpoints', 'Natural aggregation layer over many services (BFF/federation)', 'Schema evolution by deprecating fields (`@deprecated`) rather than versioned URLs'], cons: ['HTTP caching and CDN offload are much harder', 'N+1 queries and unbounded query cost need engineering (DataLoader, cost limits)', 'Single endpoint complicates monitoring, rate limiting, WAF rules and authorisation', 'Mutations and file uploads are awkward; error handling is non-standard (200 with errors)', 'More moving parts: schema registry, router, client cache, tracing'], useWhen: 'Many clients with different data needs, deeply connected data (social graphs, e-commerce storefronts), mobile-heavy products, a BFF over many backends.' },
          { name: 'REST', pros: ['Cache-friendly, simple, universally understood', 'Easy rate limiting and monitoring per endpoint', 'Lower operational overhead'], cons: ['Over- and under-fetching, endpoint proliferation for each UI', 'Waterfalls of requests for composed views'], useWhen: 'Public APIs with well-defined resources, simple CRUD, heavy CDN use, small teams. See [[rest-api-design]].' }
        ] },
        { t: 'callout', kind: 'warn', title: 'When not to use GraphQL', text: "A single client and a small team (just add the field to the endpoint); public APIs that rely on CDN caching and per-endpoint quotas; file or media-heavy services; internal service-to-service calls where gRPC is more efficient ([[grpc-protobuf]]); teams without the capacity to run cost controls, tracing and schema governance. A GraphQL API with no depth limits and no DataLoader is an outage that has not happened yet." },
        { t: 'h', text: 'Failure modes' },
        { t: 'list', ordered: false, items: [
          "**Partial failure**: one field's resolver throws, the field becomes `null`, and an entry appears in `errors`, while the HTTP status stays 200. Clients must check `errors`, and monitoring must parse them.",
          "**Cascading latency**: the response is as slow as the slowest resolver; deep trees add up. Set per-resolver timeouts, use parallel resolution and defer non-critical fields (`@defer`, `@stream` are emerging in the spec).",
          "**Schema coupling**: schema changes are visible to every client. Removing a field breaks apps still in the wild, so track field usage (schema registries report which clients use which fields) before deleting.",
          "**Hot paths hidden behind flexibility**: you no longer know which queries run. Use persisted queries and operation names to restore predictability."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Facebook/Meta** created GraphQL for its mobile apps and uses it pervasively with Relay on the client; much of the tooling concepts (connections, DataLoader, persisted queries) originated there.",
          "**GitHub** offers a public GraphQL API (v4) alongside its REST API, with node and rate-limit points derived from query cost, and the API is documented with an explorer.",
          "**Shopify** exposes GraphQL as its primary Admin and Storefront API, with query-cost-based throttling described in its documentation.",
          "**Netflix** has described moving to a federated GraphQL gateway for its studio and consumer apps, with domain teams owning subgraphs.",
          "**Backend-for-frontend**: many companies place a GraphQL layer (Apollo Server, Hasura, Yoga) over internal REST and gRPC services purely for their own web and mobile apps, keeping public APIs REST.",
          "**Hasura and PostGraphile** auto-generate GraphQL from a database schema: fast to start, but they expose your data model directly and require careful permission rules."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: GraphQL and its main problems', text: "\"GraphQL gives clients a single endpoint and a typed schema; the client sends a query describing exactly the fields it needs and gets back that shape, which removes over-fetching and multi-call waterfalls, especially on mobile. The server resolves each field with a resolver. The costs are the N+1 problem, which I solve with per-request DataLoader batching; caching, since POST to one endpoint defeats HTTP and CDN caches, so I use persisted queries, response cache hints and client-side normalised caches; and abuse of expensive queries, which I limit with depth and cost analysis and pagination caps. For many teams I would federate subgraphs behind a router; for a single client I would stay with REST.\"" },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**\"Walk me through N+1 and the fix.\"** Show the resolver-per-item pattern, then batching by key with a per-request loader that returns results in key order.",
          "**\"How would you rate limit a GraphQL API?\"** By computed query cost (points) per client per window, not by request count; mention node limits and depth limits.",
          "**\"How do you cache it?\"** Persisted queries over GET for public data, response-level cache hints, resolver-level and entity caches, client normalised cache.",
          "**\"How do you handle authorisation?\"** Field and object level checks in resolvers or a policy layer, never only at the endpoint, since a query traverses many types.",
          "**\"How do you evolve the schema?\"** Additive changes, deprecate then remove after usage drops to zero (tracked via operation reporting), no URL versions.",
          "**\"How do subscriptions work and scale?\"** WebSocket or SSE connections to subscription servers fed by a pub/sub backplane such as Redis or Kafka ([[realtime-comms]], [[pub-sub]])."
        ] },
        { t: 'callout', kind: 'sde2', title: 'SDE-2 signal', text: "Do not pitch GraphQL as strictly better than REST. Say where it wins (many varied clients, aggregation), where it loses (caching, simple public APIs), and name the three controls you would ship on day one: DataLoader, depth/cost limits and persisted queries." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**A global DataLoader** shared across requests: cross-user data leaks and stale cache.",
          "**Resolver per field hitting the database** with no batching, so a list of 100 items causes hundreds of queries.",
          "**No limits** on depth, aliases, list sizes or cost; introspection and a public endpoint invite abuse.",
          "**Authorisation only at the gateway**: sensitive fields on a type become reachable through another path in the graph (`customer.orders.payments`).",
          "**Ignoring `errors`** because the HTTP status is 200; dashboards show 100% success during outages. Emit error metrics from the GraphQL layer, tag by operation name.",
          "**Exposing your database schema one-to-one**, locking internal storage decisions into a public contract. Design the graph around client needs.",
          "**Leaky mutations**: mutations returning only a boolean. Return the changed object plus `userErrors` so clients can update caches.",
          "**Long-lived subscriptions without reconnect and auth refresh handling,** and subscriptions that fan out expensive resolvers to thousands of listeners.",
          "**Treating federation as the starting point.** Start with one graph server; split when team boundaries demand it."
        ] }
      ]
    }
  ],
  takeaways: [
    "GraphQL gives clients one typed endpoint where they request exactly the fields they need, solving over-fetching and request waterfalls, especially for varied mobile and web clients.",
    "Each schema field is filled by a resolver; the engine walks the query tree, so the cost of a query depends on the client-chosen shape.",
    "N+1 queries are the signature problem: fix with a per-request DataLoader that batches keys into one bulk fetch and returns results in key order.",
    "HTTP and CDN caching are hard because of POST, one URL and per-client shapes; use persisted queries (GET by hash), cache-control hints, entity and resolver caches and a normalised client cache.",
    "Protect the server with depth limits, query cost analysis, mandatory pagination caps, persisted-query allow-lists and cost-based rate limiting; authorise per field.",
    "Errors usually return HTTP 200 with a data and errors body, and partial results are normal, so monitor at the GraphQL layer.",
    "Federation composes subgraphs owned by different teams behind a router using entity keys; it brings team autonomy and a router, planner and governance burden. Start with a single graph or a BFF.",
    "Choose GraphQL for many differing clients and connected data; stay with REST for simple, cache-heavy or public resource APIs, and gRPC internally."
  ],
  interviewQuestions: [
    { q: 'What is the N+1 problem in GraphQL and how do you solve it?', level: 'SDE-2', hint: 'Per-item resolver, batching by key.',
      answer: ["A list query runs one query for the parent list and then one query per child via the child field's resolver, so 50 orders with 10 items each produce hundreds of calls.", "Use DataLoader-style batching: collect keys requested in the same tick and issue one bulk fetch (WHERE id IN ...), returning results in key order; cache per request.", "Create loaders per request, not globally; alternatives are join-aware resolvers or precomputed read models.", "Verify with query logs and tracing, and cap list sizes."] },
    { q: 'Why is caching GraphQL harder than caching REST, and what would you do about it?', level: 'SDE-2', hint: 'One endpoint, POST, bespoke shapes.',
      answer: ["Single endpoint, usually POST, bespoke query shapes and mixed public/private fields defeat URL-keyed HTTP caching and CDN invalidation.", "Persisted queries over GET with a hash for public data; per-field cache-control hints; response caching by operation and variables.", "Entity and resolver caches (Redis), DataLoader per-request cache, downstream HTTP caching, and a normalised cache on the client.", "Accept that some personalised queries are uncacheable at the edge."] },
    { q: 'A client sends a deeply nested query that takes down the database. How do you prevent this class of incident?', level: 'SDE-2', hint: 'Cost control before execution.',
      answer: ["Depth, alias and breadth limits; pagination required with maximum page size on every list.", "Static cost analysis: assign costs to fields and multipliers to lists, reject above a budget, and rate limit by cost points.", "Persisted query allow-list for first-party clients, per-resolver timeouts and database statement timeouts.", "Indexes on every relationship path and monitoring by operation name."] },
    { q: 'When would you choose federation, and what are its costs?', level: 'SDE-2', hint: 'Team boundaries vs operational complexity.',
      answer: ["When multiple teams own different domains and a single GraphQL server is an ownership and deploy bottleneck; each team publishes a subgraph and a router composes one supergraph using entity keys.", "Benefits: independent deploys, domain ownership, one graph for clients.", "Costs: running and scaling the router, query planning latency, cross-subgraph debugging and tracing, schema governance and breaking-change checks.", "For small teams, start with a single graph or a BFF in front of REST/gRPC."] },
    { q: 'Compare GraphQL, REST and gRPC for a product with web, iOS, Android and partner clients plus internal microservices.', level: 'SDE-2', hint: 'Different layers, different tools.',
      answer: ["Public/partner: REST for stability, cacheability and simple quotas.", "First-party apps with varied screens: GraphQL as a BFF/aggregation layer to cut round trips and over-fetching.", "Internal service-to-service: gRPC for efficiency, contracts and streaming.", "An API gateway or router connects them; cross-cutting auth, rate limiting and observability apply at each layer."] }
  ],
  quiz: [
    { q: 'A GraphQL query returns 50 orders, each with up to 10 items, and each item resolves its product with one database query. About how many product queries run without batching?', options: ['1', '500', '50', '10'], answer: 1, explain: "One per item: 50 x 10 = 500 queries (the N+1 pattern, here worse). A per-request DataLoader would collapse them to one IN query per batch." },
    { q: 'Your DataLoader batch function queries `WHERE id IN (...)` and returns the rows in the order the database produced them. Users report products showing on the wrong items. What is wrong?', options: ['DataLoader caches too aggressively', 'The query should use LEFT JOIN', 'The batch function must return results in the same order as the keys it received', 'DataLoader does not support SQL'], answer: 2, explain: "DataLoader maps results to callers by position. If the returned array is not aligned with the input keys, each caller receives someone else's row. Build a map by id and return `ids.map(id => map.get(id))`." },
    { q: 'You deploy a single global DataLoader instance at module level to maximise cache hits. What risk have you created?', options: ['Data from one user\'s request can be served to another and stale entries persist', 'Slower batching', 'GraphQL will refuse to start', 'Higher memory use only'], answer: 0, explain: "DataLoader's cache lives as long as the instance. A global instance becomes an unbounded cross-request cache that ignores per-user authorisation and never invalidates. Create loaders per request." },
    { q: 'Your edge CDN offers no benefit for your GraphQL API because every call is POST /graphql. Which change allows caching public, repeated queries?', options: ['Switch to WebSockets', 'Increase the DataLoader batch size', 'Disable introspection', 'Persisted queries sent as GET /graphql?id=<hash>&variables=... with cache headers'], answer: 3, explain: "A hash identifies a known query, so the request becomes a stable GET URL that CDNs can key on. Batching and introspection settings do not change HTTP cacheability." },
    { q: 'An attacker sends one query containing `a1: expensiveField a2: expensiveField ... a1000: expensiveField`. Which control stops this?', options: ['HTTPS', 'A longer TLS session ticket', 'Query cost analysis and an alias/breadth limit', 'Using subscriptions'], answer: 2, explain: "Aliases let the same field run many times in a single request, so request-count rate limits do not help. Cost analysis and alias limits bound the work per request." },
    { q: 'A resolver for `customer` throws an exception, but the rest of the query succeeds. What does the client typically receive?', options: ['HTTP 500 and no data', 'HTTP 200 with data containing null for the failed field and an errors array', 'HTTP 404', 'The server retries until it works'], answer: 1, explain: "GraphQL supports partial results: failed nullable fields become null and errors are reported in the body, usually with HTTP 200. That is why monitoring must inspect the errors array." }
  ],
  flashcards: [
    { front: 'Over-fetching vs under-fetching', back: 'Over-fetching: endpoint returns more fields than needed. Under-fetching: needing multiple requests to assemble one view. GraphQL lets the client specify exact fields in one request.' },
    { front: 'What is a resolver?', back: 'A function that returns the value of one schema field given its parent object, arguments and context. The engine calls resolvers down the query tree.' },
    { front: 'N+1 problem', back: '1 query for a list plus N queries for each child because per-item resolvers do not know about siblings. Fix with batching (DataLoader) or joins.' },
    { front: 'DataLoader in one sentence', back: 'A per-request utility that batches all keys requested in one event-loop tick into a single bulk fetch and caches results for the rest of the request.' },
    { front: 'Query vs Mutation vs Subscription', back: 'Query reads, mutation writes (executed serially), subscription pushes events over a long-lived connection.' },
    { front: 'Persisted queries', back: 'Queries registered ahead of time and sent by id/hash. Smaller requests, GET-cacheable at CDNs, and enable allow-listing of known queries.' },
    { front: 'Why is GraphQL HTTP caching hard?', back: 'Usually POST to a single URL with client-specific shapes and mixed public/private data, so URL-keyed caches and invalidation do not apply.' },
    { front: 'Ways to limit query abuse', back: 'Depth limit, alias/breadth limit, cost analysis with points, mandatory pagination caps, persisted-query allow-list, timeouts, cost-based rate limiting.' },
    { front: 'Federation', back: 'Composition of multiple subgraph schemas (each owned by a team, sharing entities by @key) into one supergraph served through a router that plans cross-service queries.' },
    { front: 'How GraphQL reports errors', back: 'Usually HTTP 200 with a body containing data (partial, nullable fields) and an errors array; monitor at the GraphQL layer.' },
    { front: 'When not to use GraphQL', back: 'Single client simple CRUD, CDN-heavy public APIs, internal high-volume RPC (use gRPC), or teams unable to operate cost limits, tracing and schema governance.' }
  ],
  resources: [
    { title: 'GraphQL: Learn', url: 'https://graphql.org/learn/', type: 'docs', author: 'GraphQL Foundation', why: 'Official introduction to queries, schemas, execution and best practices; start here.', free: true },
    { title: 'GraphQL Best Practices', url: 'https://graphql.org/learn/best-practices/', type: 'docs', author: 'GraphQL Foundation', why: 'Covers HTTP, pagination, nullability and versioning guidance from the spec authors.', free: true },
    { title: 'DataLoader', url: 'https://github.com/graphql/dataloader', type: 'repo', author: 'GraphQL Foundation (originally Facebook)', why: 'The reference batching and caching utility, with an excellent README on the N+1 problem.', free: true },
    { title: 'Apollo Federation documentation', url: 'https://www.apollographql.com/docs/federation/', type: 'docs', author: 'Apollo GraphQL', why: 'Explains subgraphs, entities, the router and query planning with diagrams.', free: true }
  ],
  viz: []
});
