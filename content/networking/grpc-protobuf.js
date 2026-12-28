SDH.addTopic({
  id: 'grpc-protobuf',
  track: 'networking',
  kind: 'concept',
  title: 'RPC, gRPC & Protocol Buffers',
  subtitle: 'Typed contracts, compact binary messages and streaming over HTTP/2: why internal services increasingly talk this way.',
  level: 2,
  minutes: 35,
  importance: 2,
  tags: ['grpc', 'protobuf', 'rpc', 'http2', 'streaming', 'deadlines', 'schema-evolution', 'idl'],
  prereqs: ['http-evolution', 'rest-api-design'],
  related: ['graphql', 'api-design-best-practices', 'load-balancing', 'service-mesh', 'microservice-patterns', 'timeouts-load-shedding', 'retries-backoff-jitter'],
  summary: "gRPC is an RPC framework that defines services and messages in Protocol Buffers, generates typed clients and servers in many languages, and runs over HTTP/2 with built-in streaming, deadlines and status codes. Know the binary encoding, the four call types, deadline propagation, the schema evolution rules, and when to prefer it over REST.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: calling a function that happens to live elsewhere',
      blocks: [
        { t: 'p', text: "Inside one program you call `orderService.getOrder(id)` and get a typed object back. Across a network, you hand-write a URL, serialise JSON, send HTTP, parse the response, map errors, and hope both sides agree on field names and types. Every team repeats this, and the agreement lives in documentation that drifts out of date. **Remote Procedure Call (RPC)** is the old idea of hiding that plumbing: describe the function once, generate the client and server stubs, and let the framework move the bytes." },
        { t: 'p', text: "**gRPC** (originally from Google, open-sourced in 2015, now a CNCF project) is the modern, dominant RPC framework. It combines three things: **Protocol Buffers** (protobuf) as the interface definition language and compact binary serialisation; **HTTP/2** as the transport, giving multiplexing, flow control and streaming; and **code generation** for a dozen languages, so a Go service and a Java service share one typed contract. It descends from Google's internal RPC system, Stubby, which handles an enormous volume of internal calls." },
        { t: 'callout', kind: 'analogy', title: 'A contract written once, enforced by the compiler', text: "With REST + JSON the contract is a conversation. With gRPC the contract is a `.proto` file checked into a repository. Rename a field or change a type and the generated code stops compiling in every dependent service, instead of failing at 3 a.m. in production with a parsing error." },
        { t: 'p', text: "Why it matters in system design: in a microservice architecture a single user request may fan out into dozens of internal calls ([[microservice-patterns]]). Per-call overhead (text parsing, large headers, new connections) multiplies. gRPC cuts that overhead and adds the operational features internal calls need (deadlines, cancellation, streaming), which is why it is the default for service-to-service traffic in many companies, while REST remains the default for public APIs ([[rest-api-design]])." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: IDL, encoding and the wire',
      blocks: [
        { t: 'h', text: 'Step 1: define the contract' },
        { t: 'code', lang: 'text', caption: 'shop/v1/orders.proto', code: `syntax = "proto3";

package shop.v1;

import "google/protobuf/timestamp.proto";

service OrderService {
  rpc GetOrder(GetOrderRequest) returns (Order);                       // unary
  rpc ListOrders(ListOrdersRequest) returns (stream Order);            // server streaming
  rpc UploadItems(stream Item) returns (UploadSummary);                // client streaming
  rpc Chat(stream ChatMessage) returns (stream ChatMessage);           // bidirectional streaming
}

message GetOrderRequest { string order_id = 1; }

message Order {
  int64  id                    = 1;
  string status                = 2;   // "paid"
  int32  quantity              = 3;
  Money  total                 = 4;
  repeated Item items          = 5;
  google.protobuf.Timestamp created_at = 6;
  reserved 7, 9 to 11;                // removed fields: never reuse these numbers
  reserved "legacy_coupon";           // ...or this name
}

message Money { string currency = 1; int64 minor_units = 2; }
message Item  { string product_id = 1; int32 quantity = 2; }` },
        { t: 'p', text: "The compiler (`protoc` or Buf) turns this into client stubs and server interfaces. Your server implements `GetOrder(request) -> Order`; your client calls `stub.getOrder(request)` like a local method. Messages are plain typed objects in each language." },
        { t: 'h', text: 'Step 2: the binary encoding (this is the part interviewers love)' },
        { t: 'p', text: "Protobuf does not send field names. Each field is encoded as a **tag** followed by a value. The tag is a varint of `(field_number << 3) | wire_type`. The common wire types are 0 (varint: integers, bools, enums), 2 (length-delimited: strings, bytes, nested messages, packed repeated fields), 1 (fixed 64-bit) and 5 (fixed 32-bit). A **varint** stores an integer in 7-bit groups, least significant first, with the high bit set on every byte except the last, so small numbers take one byte." },
        { t: 'code', lang: 'text', caption: 'Encoding Order{ id: 150, status: "paid", quantity: 2 } byte by byte', code: `field 1 (id), varint:        tag = (1<<3)|0 = 0x08      value 150
    150 = 1001 0110b -> low 7 bits 0010110 with continuation = 0x96, then 0x01
    bytes: 08 96 01

field 2 (status), length-delimited:  tag = (2<<3)|2 = 0x12   length 4, UTF-8 "paid"
    bytes: 12 04 70 61 69 64

field 3 (quantity), varint:  tag = (3<<3)|0 = 0x18      value 2
    bytes: 18 02

Total on the wire: 08 96 01 12 04 70 61 69 64 18 02  = 11 bytes
Equivalent JSON  {"id":150,"status":"paid","quantity":2}   = 39 bytes` },
        { t: 'list', ordered: false, items: [
          "**Field numbers are the identity of a field**, not the names. Numbers 1-15 fit in a one-byte tag, so give the most frequent fields low numbers. Changing a number is a breaking change; changing a name is not (on the binary wire).",
          "**Absent fields cost zero bytes.** In proto3, default values (0, empty string, false) are not sent for plain scalars, which also means a receiver cannot tell \"zero\" from \"not set\" unless you declare the field `optional` (explicit presence) or use wrapper types.",
          "**Signed integers**: `int32` encodes negatives in 10 bytes; use `sint32/sint64` (ZigZag) when negatives are common.",
          "**Money, time, ids**: use `int64` minor units with a currency, `google.protobuf.Timestamp`, and strings or int64 for ids; never `double` for money.",
          "**Size and speed**: typical messages are several times smaller than JSON and parse much faster, with no reflection-heavy parsing. Binary is also unreadable to humans, so you need tools (`grpcurl`, server reflection, Postman or Buf Studio) to debug."
        ] },
        { t: 'h', text: 'Step 3: HTTP/2 transport' },
        { t: 'p', text: "Each RPC is one HTTP/2 **stream** on a long-lived connection ([[http-evolution]]). Many concurrent calls share one connection, so there is no per-call handshake. The request is a `POST` to a path built from the service and method names; messages are length-prefixed (a 1-byte compression flag plus a 4-byte length) so a stream can carry many messages, which is what makes streaming natural. The final status is sent in HTTP/2 **trailers**, headers after the body, which is why gRPC needs a full HTTP/2 implementation end to end." },
        { t: 'code', lang: 'text', caption: 'A gRPC unary call as HTTP/2 (decoded view)', code: `HEADERS (stream 7)
  :method: POST
  :scheme: https
  :path: /shop.v1.OrderService/GetOrder
  :authority: orders.internal.example
  content-type: application/grpc
  te: trailers
  grpc-timeout: 200m                     # deadline: 200 milliseconds remaining
  authorization: Bearer eyJ...
DATA (stream 7)   00 00 00 00 0b ...      # flag=0, length=11, then the protobuf bytes

HEADERS (stream 7)  :status: 200  content-type: application/grpc
DATA (stream 7)   00 00 00 00 2a ...      # response message
HEADERS (stream 7, END_STREAM)            # trailers
  grpc-status: 0
  grpc-message:` },
        { t: 'sequence', caption: 'A unary RPC end to end. Generated stubs hide serialization and HTTP/2; the interceptor chain is where auth, logging and metrics live.',
          actors: [{ id: 'c', label: 'Client code' }, { id: 'st', label: 'Client stub + channel' }, { id: 'sv', label: 'Server (HTTP/2)' }, { id: 'h', label: 'Handler' }],
          steps: [
            { from: 'c', to: 'st', text: 'stub.getOrder(GetOrderRequest{order_id}) with deadline 200 ms' },
            { from: 'st', to: 'sv', text: 'HTTP/2 stream: POST /shop.v1.OrderService/GetOrder + protobuf bytes + grpc-timeout', note: 'Reuses an existing connection from the channel pool' },
            { from: 'sv', to: 'h', text: 'Decode protobuf, run interceptors, call GetOrder()', note: 'The server sees the remaining deadline and can cancel work when it expires' },
            { from: 'h', to: 'sv', text: 'Order message (or error status)' },
            { from: 'sv', to: 'st', text: 'DATA (Order bytes) + trailers grpc-status: 0' },
            { from: 'st', to: 'c', text: 'Typed Order object, or exception with status code' }
          ] }
      ]
    },
    {
      id: 'streaming',
      title: 'The four call types',
      blocks: [
        { t: 'table', head: ['Type', 'Shape', 'Example in the shop domain', 'Notes'], rows: [
          ['Unary', 'One request, one response', 'GetOrder, CreatePayment', 'The 90% case; equivalent to a REST call'],
          ['Server streaming', 'One request, many responses', 'ListOrders streams 100k orders; WatchOrderStatus pushes updates', 'Replaces pagination for bulk reads and polling for updates; flow control applies back-pressure to the server'],
          ['Client streaming', 'Many requests, one response', 'UploadItems streams a large CSV of line items, returns a summary', 'Good for uploads and aggregation without huge single messages'],
          ['Bidirectional streaming', 'Both sides stream independently', 'Live chat, collaborative editing, telemetry with acknowledgements', 'Order is preserved per stream; both sides decide when to send']
        ] },
        { t: 'p', text: "Streaming is a first-class feature, which is a major difference from REST. A `ListOrders` stream avoids repeated page requests and keeps memory flat on both sides, because HTTP/2 flow control stops the sender when the receiver is slow. But a long-lived stream is also **state**: it pins to one server, must be restarted after a deploy or failure (design the client to resume from the last received id), and needs keepalive pings so idle streams survive proxies and NAT timeouts. For browser push use cases see [[realtime-comms]]." }
      ]
    },
    {
      id: 'deadlines',
      title: 'Deadlines, cancellation, errors and retries',
      blocks: [
        { t: 'p', text: "The single most valuable gRPC habit is to **set a deadline on every call**. A deadline is an absolute time by which the call must finish; the client sends the remaining time as `grpc-timeout`. Without it, a call to a hung service waits indefinitely and ties up threads, connections and memory, and failures cascade upward ([[timeouts-load-shedding]])." },
        { t: 'diagram', caption: 'Deadline propagation: the deadline is inherited down the call chain, so when the user-facing budget is spent every downstream call is cancelled instead of continuing to burn resources.', dir: 'LR',
          nodes: [
            { id: 'ui', label: 'Gateway', kind: 'gateway', sub: 'deadline 500 ms' },
            { id: 'ord', label: 'Order service', kind: 'service', sub: '480 ms left' },
            { id: 'inv', label: 'Inventory service', kind: 'service', sub: '300 ms left' },
            { id: 'pay', label: 'Pricing service', kind: 'service', sub: '300 ms left' },
            { id: 'db', label: 'Database', kind: 'db' }
          ],
          edges: [
            { from: 'ui', to: 'ord', label: 'grpc-timeout 500m' }, { from: 'ord', to: 'inv', label: 'remaining budget' }, { from: 'ord', to: 'pay', label: 'remaining budget' }, { from: 'inv', to: 'db' }
          ] },
        { t: 'list', ordered: false, items: [
          "**Propagation.** Server frameworks expose the incoming deadline through the request context; pass that context into downstream calls so the whole tree shares one budget. When it expires, every hop gets `DEADLINE_EXCEEDED` / cancellation and should stop work.",
          "**Cancellation.** A client can cancel an in-flight call; servers must check the context and abandon expensive work. Without this, abandoned requests keep consuming CPU (zombie work).",
          "**Status codes.** gRPC has its own small set, independent of HTTP: `OK`, `INVALID_ARGUMENT`, `NOT_FOUND`, `ALREADY_EXISTS`, `PERMISSION_DENIED`, `UNAUTHENTICATED`, `RESOURCE_EXHAUSTED` (quota, rate limit), `FAILED_PRECONDITION`, `ABORTED` (conflicts), `DEADLINE_EXCEEDED`, `UNAVAILABLE` (transient: safe to retry with backoff), `INTERNAL`, `UNIMPLEMENTED`. Rich error details can be attached with `google.rpc.Status` messages.",
          "**Retries.** Retry only `UNAVAILABLE` (and sometimes `RESOURCE_EXHAUSTED` after a delay) and only for idempotent methods or with idempotency keys; configure retry policy and `maxAttempts` in the service config, with exponential backoff and jitter ([[retries-backoff-jitter]]) and a retry budget so retries cannot multiply load during an incident. Hedging (send a second copy after a delay) can cut tail latency for idempotent reads.",
          "**Keepalive and connection age.** Configure client keepalive pings and a server `max connection age` so connections are recycled, which also lets load balancers rebalance and clients pick up new backends."
        ] }
      ]
    },
    {
      id: 'evolution',
      title: 'Schema evolution: the rules that keep old and new services compatible',
      blocks: [
        { t: 'p', text: "In a fleet of services, deployments are never simultaneous: for hours or weeks some clients run the old schema and some servers the new. Protobuf is designed for this. The design principle is that **unknown fields are skipped (and preserved), and missing fields take defaults**, so a message written by a new version is still readable by an old one and vice versa." },
        { t: 'table', head: ['Change', 'Safe?', 'Why or what to do'], rows: [
          ['Add a new field with a new number', 'Yes', 'Old readers ignore it; new readers see the default from old writers. The standard way to evolve.'],
          ['Remove a field', 'Yes, if you reserve it', 'Add `reserved 7;` and `reserved "name";` so nobody reuses the number or name with a different meaning.'],
          ['Reuse a field number for something new', 'Never', 'Old data on disk or in flight is decoded as the new type: silent corruption or parse errors.'],
          ['Rename a field', 'Binary yes, JSON/text no', 'The wire uses numbers, but JSON mappings and config files use names. Prefer not to rename published fields.'],
          ['Change a field number', 'Never', 'It is a delete plus an add.'],
          ['Change int32 to int64 (or uint32, uint64, bool)', 'Mostly compatible but risky', 'Values can truncate on old readers. Avoid unless necessary.'],
          ['Change a type between incompatible kinds (string to int, scalar to message)', 'No', 'Wire types differ, so the value is typically ignored as an unknown field (silent data loss) or decoding fails.'],
          ['Change `repeated` to a singular field or vice versa', 'Mostly no', 'Behaviour depends on wire type; avoid.'],
          ['Add an enum value', 'Yes, but receivers must handle unknown values', 'Old code sees the unrecognised number; define behaviour (treat as default `_UNSPECIFIED`). Always make value 0 an `UNSPECIFIED` default.'],
          ['Make a field required', 'Do not', 'proto3 removed `required` because it makes evolution impossible. Validate in application logic.']
        ] },
        { t: 'list', ordered: false, items: [
          "**Never delete without reserving.** The most common production corruption in protobuf systems is a reused field number.",
          "**Version the package, not the field**: when a change is truly breaking, create `shop.v2` side by side and migrate callers (like a new REST major version).",
          "**Use `optional` or wrapper types when absence matters** (a `discount_percent` of 0 versus unset).",
          "**Lint and break-checking in CI**: Buf (`buf breaking`) compares your proto against the main branch and fails on incompatible changes.",
          "**Persisted protobuf** (in Kafka, Bigtable, files) must remain readable for as long as the data lives, so the same rules apply to your stored data, and also to events ([[event-driven-architecture]]). Schema registries (Confluent) with Avro or protobuf exist to enforce compatibility modes for topics."
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: when to choose gRPC over REST',
      blocks: [
        { t: 'compare', title: 'gRPC vs REST/JSON', items: [
          { name: 'gRPC + protobuf', pros: ['Compact binary payloads and fast serialisation, lower CPU and bandwidth', 'Strong, versioned contract with generated clients in many languages', 'Streaming, deadlines, cancellation and rich status codes built in', 'HTTP/2 connection reuse and multiplexing; low per-call overhead'], cons: ['Not directly callable from browsers (needs gRPC-Web with a proxy such as Envoy, or Connect-style protocols)', 'Binary payloads are harder to inspect; needs tooling', 'Long-lived HTTP/2 connections defeat L4 load balancing (see below)', 'Not cacheable by HTTP caches and CDNs in the usual way; weaker ecosystem for public third-party developers', 'Requires HTTP/2 end to end, including proxies and gateways'], useWhen: 'Internal service-to-service calls, polyglot microservices, latency-sensitive or high-volume paths, and streaming. Mobile apps talking to your own backend are a good fit too.' },
          { name: 'REST + JSON', pros: ['Works from any browser, curl and every language with no generator', 'CDN and HTTP caching, simple debugging', 'Familiar to every developer; ideal for public APIs'], cons: ['Larger payloads and slower parsing', 'Contract is documentation (OpenAPI) rather than enforced by the compiler', 'No native streaming or deadlines'], useWhen: 'Public and partner APIs, browser clients, simple CRUD and cacheable resources. See [[rest-api-design]].' }
        ] },
        { t: 'h', text: 'Load balancing: the gotcha' },
        { t: 'p', text: "A typical L4 load balancer picks a backend once per **TCP connection**. A gRPC client opens one connection and multiplexes thousands of calls over it, so all of its traffic lands on a single backend while others idle. Options: an **L7 proxy** that understands HTTP/2 and balances per request (Envoy, Nginx with gRPC support, an ALB); **client-side load balancing**, where the gRPC channel resolves all backend addresses (via DNS, a service registry or xDS) and spreads calls with round robin or weighted policies ([[service-discovery]]); or a **service mesh** that handles it in the sidecar ([[service-mesh]]). Setting a max connection age on servers helps clients re-resolve and re-balance after scale-out. See [[load-balancing]]." },
        { t: 'h', text: 'Exposing gRPC to the outside world' },
        { t: 'list', ordered: false, items: [
          "**gRPC-Web** is a browser-compatible variant (no trailers, limited streaming) translated by a proxy.",
          "**REST/JSON transcoding**: with `google.api.http` annotations in the proto, a gateway (grpc-gateway, Envoy's transcoder, Google Cloud Endpoints) exposes the same service as a JSON REST API, so you get one source of truth for both audiences.",
          "**Connect protocol** (Buf) offers browser-friendly RPC compatible with gRPC servers, a sign the ecosystem is converging on 'protobuf contract, flexible transport'."
        ] },
        { t: 'callout', kind: 'note', title: 'Other binary formats', text: "Apache Thrift (an RPC framework with an IDL, from Facebook), Apache Avro (schema-based, common for Kafka and Hadoop data), FlatBuffers and Cap'n Proto (zero-copy reads) solve overlapping problems. Protobuf plus gRPC dominates for service RPC because of ecosystem and tooling; Avro is common in data pipelines because schemas travel with files and the registry ([[kafka-deep-dive]])." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Google**: internal services use Stubby with protobuf; public Google Cloud APIs publish protobuf definitions and expose both gRPC and REST from the same definition.",
          "**Netflix, Square, Dropbox and Lyft** are among the early organisations listed by the gRPC project as adopters for internal service communication; Kubernetes' etcd uses gRPC for its client API, and its API server persists objects as protobuf.",
          "**Envoy and service meshes** treat gRPC as a first-class protocol with per-request balancing, retries, and metrics by method.",
          "**Mobile**: gRPC saves bandwidth and battery on constrained networks, and bidirectional streaming supports live features.",
          "**Observability and ML infrastructure**: OpenTelemetry's OTLP export protocol and TensorFlow Serving use gRPC with protobuf.",
          "**Tools you will meet**: `grpcurl` (curl for gRPC), `buf` (lint, breaking-change detection, registry), `protoc`, server reflection, health-checking protocol (`grpc.health.v1`)."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: gRPC vs REST', text: "\"gRPC defines services and messages in protobuf, generates typed clients and servers, and runs on HTTP/2, so calls are compact binary, multiplexed on a few long-lived connections, and support streaming and deadlines. I use it between internal services where latency, throughput and a strict contract matter, and keep REST for public or browser-facing APIs where caching, tooling and reach matter. Caveats: browsers need gRPC-Web or a gateway, long-lived HTTP/2 connections need L7 or client-side load balancing, and schema evolution means never reusing field numbers.\"" },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**\"Why is protobuf smaller and faster than JSON?\"** Field numbers instead of names, varints, no whitespace or quoting, no number-to-text conversion, absent defaults omitted. Show the 11 vs 39 byte example.",
          "**\"How do you evolve a schema safely?\"** Add fields with new numbers, reserve removed numbers and names, never change types or numbers, handle unknown enums, run `buf breaking` in CI.",
          "**\"What happens if a downstream service hangs?\"** Deadlines propagate and cancel the tree; retries only on UNAVAILABLE and idempotent methods with budget and jitter; circuit breaker ([[circuit-breaker-bulkhead]]).",
          "**\"Why do all requests hit one backend?\"** HTTP/2 connection reuse with an L4 balancer; use L7 or client-side balancing and connection age limits.",
          "**\"How do you call it from a browser or expose it to partners?\"** gRPC-Web, Connect, or transcode to REST via annotations.",
          "**\"Streaming vs pagination?\"** Streaming keeps memory flat and avoids repeated queries but ties a stream to one server and needs resume logic; pagination is stateless and cacheable."
        ] },
        { t: 'callout', kind: 'sde2', title: 'SDE-2 signal', text: "Mention deadline propagation and what it prevents (retry storms and zombie work), the load-balancing gotcha, and field-number discipline. These show you have run gRPC in production rather than read a feature list." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**No deadlines.** The default is no timeout; one hung dependency can exhaust every caller's threads.",
          "**Reusing or changing field numbers**, or removing a field without `reserved`.",
          "**Required-field thinking.** Do not rely on the schema to enforce presence; validate inputs and treat defaults carefully (`0` and \"unset\" look identical in proto3 for plain scalars).",
          "**Giant messages.** The default max message size is 4 MB on receive in many implementations. Stream large data or chunk it instead of raising limits everywhere.",
          "**L4 load balancing** of gRPC traffic and long-lived connections never rebalancing after scale-out.",
          "**Retrying non-idempotent calls blindly,** or retrying at every layer so retries multiply.",
          "**Leaking internal protos to external clients,** making every internal refactor a public breaking change. Keep a separate public API layer.",
          "**Using `double` or `float` for money,** `int32` for ids that will outgrow 2 billion, or `string` for everything.",
          "**Ignoring enum zero values.** The default value 0 must be a harmless `UNSPECIFIED`, not a real business state like `APPROVED`.",
          "**Treating streams as free.** Each is state on a server; deploys and failures break them, so clients need reconnect and resume logic."
        ] }
      ]
    }
  ],
  takeaways: [
    "gRPC = protobuf contract + generated code + HTTP/2 transport, giving typed, compact, multiplexed RPC with streaming, deadlines and cancellation built in.",
    "Protobuf identifies fields by number, not name: tag = (field_number << 3) | wire_type, varints for integers, length-prefixed strings and messages; absent defaults cost nothing. Order{id:150, status:'paid', quantity:2} is 11 bytes vs 39 in JSON.",
    "The four call types are unary, server streaming, client streaming and bidirectional streaming; streams are stateful, so clients need resume logic and keepalives.",
    "Always set deadlines and propagate them down the call tree; retry only UNAVAILABLE on idempotent calls, with backoff, jitter and a retry budget.",
    "Schema evolution rules: add fields with new numbers, reserve removed numbers and names, never reuse or renumber, handle unknown enum values, break-check in CI.",
    "Because HTTP/2 multiplexes calls over one connection, L4 load balancers pin a client to one backend; use L7 per-request balancing, client-side balancing or a mesh, and cap connection age.",
    "Prefer gRPC for internal, latency-sensitive, polyglot service calls and REST for public, browser-facing, cacheable APIs; transcoding lets one proto serve both.",
    "gRPC status codes are separate from HTTP codes and travel in trailers, so gateways and proxies must support HTTP/2 trailers."
  ],
  interviewQuestions: [
    { q: 'Why choose gRPC over REST for internal service-to-service calls? What do you give up?', level: 'SDE-2', hint: 'Performance, contract, streaming vs reach, caching, debuggability.',
      answer: ["Compact binary, fast serialisation, HTTP/2 multiplexing and connection reuse lower latency and CPU per call, which compounds with deep call graphs.", "Generated, typed clients from a shared proto catch breaking changes at compile time; streaming, deadlines and status codes are built in.", "You give up browser-native calls (need gRPC-Web), HTTP/CDN caching, human-readable debugging and the broad third-party ecosystem.", "Also need L7 or client-side load balancing because of long-lived connections."] },
    { q: 'How does protobuf encode Order{id: 150}, and why can you add fields without breaking old clients?', level: 'SDE-2', hint: 'Tag byte and varint; unknown fields skipped.',
      answer: ["Field 1 varint: tag byte 0x08, then 150 as varint 0x96 0x01, so three bytes on the wire.", "Fields are identified by number so names are never sent, and readers skip unknown field numbers while missing fields take defaults.", "Therefore adding a field with a fresh number is backward and forward compatible; reusing numbers or changing types is not, so reserve removed numbers."] },
    { q: 'A gRPC service behind an L4 load balancer shows one hot backend. Why, and how do you fix it?', level: 'SDE-2', hint: 'Connection-level vs request-level balancing.',
      answer: ["Each client holds a few long-lived HTTP/2 connections that carry all its calls; the L4 balancer decided once per connection.", "Fix with an L7 proxy that balances per request, client-side load balancing with service discovery (round robin, xDS), or a service mesh sidecar.", "Add server max connection age with graceful shutdown (GOAWAY) so clients reconnect and spread after scale-out.", "Verify with per-backend request metrics."] },
    { q: 'Explain deadline propagation and why it matters in a microservice chain.', level: 'SDE-2', hint: 'One budget for the whole tree.',
      answer: ["The edge sets an overall deadline (for example 500 ms); each hop passes the remaining time downstream via grpc-timeout using the request context.", "When the budget is spent, all in-flight downstream work is cancelled, preventing zombie work and retry amplification.", "Each service should also set a lower per-call timeout than the remaining budget and not retry if too little time remains.", "Without deadlines a slow dependency leads to thread exhaustion and cascading failure."] },
    { q: 'How would you expose a gRPC service to browsers and third-party developers?', level: 'SDE-2', hint: 'Transcoding or gRPC-Web, keep the public API separate.',
      answer: ["Browsers cannot use raw gRPC (no control over HTTP/2 frames or trailers): use gRPC-Web through a proxy, the Connect protocol, or transcode to REST/JSON from the same proto with http annotations (grpc-gateway, Envoy).", "For third parties prefer a stable REST or GraphQL facade with its own versioning, not the internal protos.", "Apply auth, rate limiting and caching at the gateway ([[api-gateway]])."] }
  ],
  quiz: [
    { q: 'You delete the field `int64 legacy_coupon_id = 7;` from a message, and months later another developer adds `int32 retry_count = 7;`. Old messages stored in a data lake are read by new code. What happens?', options: ['Nothing, protobuf ignores type differences', 'Old values for field 7 are decoded as the new type, causing garbage or parse errors; the number should have been reserved', 'The compiler rejects the new field', 'Only JSON clients are affected'], answer: 1, explain: "Field numbers are the wire identity. Reusing 7 makes old coupon ids (same varint wire type) show up as retry counts, possibly truncated, with no error at all. `reserved 7;` makes the compiler block reuse." },
    { q: 'All traffic from one gRPC client lands on a single server behind your L4 load balancer, although 10 servers are healthy. What is the best fix?', options: ['Increase the number of client threads', 'Use per-request (L7) or client-side load balancing instead of per-connection balancing', 'Switch the payloads from protobuf to JSON', 'Lower the TCP keepalive interval'], answer: 1, explain: "HTTP/2 multiplexes all calls over one connection, so a per-connection decision pins them. Balancing per request or in the client spreads load. Payload format and keepalive do not change where calls go." },
    { q: 'Service A calls B, which calls C. A sets a 500 ms deadline. B takes 450 ms of work before calling C. Without deadline propagation, what is the typical failure?', options: ['C uses a fresh timeout, continues long after A has given up, and wastes capacity', 'The call fails immediately with INVALID_ARGUMENT', 'The deadline is automatically extended', 'gRPC retries forever'], answer: 0, explain: "A has already returned an error to the user, but C keeps working on a request nobody awaits, and retries add load. Propagating the remaining 50 ms lets C reject or cancel fast." },
    { q: 'A field `int32 discount_percent = 5;` is 0 in the decoded message on the server. Which statement is correct about proto3 scalar semantics?', options: ['The client definitely sent 0', 'The field is required and missing', 'Protobuf sends defaults on the wire', 'The server cannot distinguish "sent 0" from "not sent" unless the field is declared optional'], answer: 3, explain: "Plain proto3 scalars have no presence tracking and defaults are not serialised. If \"0%\" differs from \"unset\", declare the field `optional` or use a wrapper type." },
    { q: 'Which retry policy is the most sensible for a gRPC unary call GetOrder (read-only) through a flaky network?', options: ['Retry all status codes immediately, unlimited times', 'Never retry anything', 'Retry UNAVAILABLE with exponential backoff and jitter, limited attempts, within the remaining deadline', 'Retry INVALID_ARGUMENT until it works'], answer: 2, explain: "UNAVAILABLE signals a transient condition, reads are idempotent, and bounded attempts with jitter inside the deadline avoid retry storms. INVALID_ARGUMENT will never succeed unchanged." },
    { q: 'You want a browser-based admin console to use the same service definitions as your internal gRPC services. Which approach is sound?', options: ['Call the gRPC port directly with fetch()', 'Expose it via gRPC-Web, Connect or REST transcoding at a gateway', 'Rewrite the services as REST and drop protobuf', 'Send protobuf over WebSockets without a gateway'], answer: 1, explain: "Browsers cannot read HTTP/2 trailers or control framing, so raw gRPC fails. A gateway that speaks gRPC-Web/Connect or transcodes JSON reuses the same proto contract." }
  ],
  flashcards: [
    { front: 'What does gRPC combine?', back: 'Protocol Buffers for IDL and encoding, HTTP/2 for transport (multiplexing, streaming, trailers) and generated client/server stubs in many languages.' },
    { front: 'Protobuf tag formula', back: 'tag = (field_number << 3) | wire_type. Wire types: 0 varint, 1 fixed64, 2 length-delimited, 5 fixed32.' },
    { front: 'Varint', back: 'Variable-length integer: 7 data bits per byte, little-endian groups, high bit set on all but the last byte. 150 encodes as 0x96 0x01.' },
    { front: 'The four gRPC call types', back: 'Unary, server streaming, client streaming, bidirectional streaming.' },
    { front: 'Protobuf evolution golden rules', back: 'Add with new numbers; never reuse or renumber; reserve removed numbers and names; avoid type changes; handle unknown enum values; make enum 0 UNSPECIFIED.' },
    { front: 'Why doesn\'t L4 balancing work well for gRPC?', back: 'One long-lived HTTP/2 connection carries all calls, so per-connection balancing pins a client to one backend. Use L7, client-side balancing or a mesh.' },
    { front: 'gRPC deadline', back: 'Absolute time limit for the whole call, sent as grpc-timeout and propagated downstream so the entire call tree is cancelled when it passes.' },
    { front: 'Which gRPC code is safe to retry?', back: 'UNAVAILABLE (transient) for idempotent calls, with backoff, jitter and limits. DEADLINE_EXCEEDED retries need care because the work may have happened.' },
    { front: 'How is gRPC status sent?', back: 'In HTTP/2 trailers (grpc-status, grpc-message) after the response body; the HTTP status is normally 200.' },
    { front: 'gRPC-Web', back: 'Browser-compatible protocol variant without trailers or full streaming, translated to gRPC by a proxy such as Envoy.' },
    { front: 'proto3 field presence', back: 'Plain scalars have no presence: default values are not serialised and cannot be distinguished from unset. Use optional or wrapper types when it matters.' }
  ],
  resources: [
    { title: 'takeUforward: Remote procedure calls', url: 'https://takeuforward.org/blogs/system-design/remote-procedure-calls', type: 'article', author: 'takeUforward', why: 'Plain introduction to RPC, contrasting local and remote calls in latency and failure behaviour.', free: true },
    { title: 'gRPC: Introduction and core concepts', url: 'https://grpc.io/docs/what-is-grpc/introduction/', type: 'docs', author: 'gRPC authors', why: 'Official overview of service definition, call types, deadlines, metadata and status codes.', free: true },
    { title: 'gRPC: Deadlines', url: 'https://grpc.io/docs/guides/deadlines/', type: 'docs', author: 'gRPC authors', why: 'Explains deadline setting and propagation with language examples.', free: true },
    { title: 'Protocol Buffers: Language Guide (proto3)', url: 'https://protobuf.dev/programming-guides/proto3/', type: 'docs', author: 'Google', why: 'Defines field rules, scalar types, enums, oneof and the updating-a-message-type rules.', free: true },
    { title: 'Protocol Buffers: Encoding', url: 'https://protobuf.dev/programming-guides/encoding/', type: 'docs', author: 'Google', why: 'The authoritative byte-level description of varints, tags and wire types used in the worked example.', free: true },
    { title: 'Protobuf Dos and Don\'ts', url: 'https://protobuf.dev/programming-guides/dos-donts/', type: 'docs', author: 'Google', why: 'Distilled schema-evolution and API-design lessons from large-scale protobuf use.', free: true }
  ],
  viz: []
});
