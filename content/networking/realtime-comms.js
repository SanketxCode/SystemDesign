SDH.addTopic({
  id: 'realtime-comms',
  track: 'networking',
  kind: 'concept',
  title: 'Polling, Long Polling, SSE, WebSockets & WebRTC',
  subtitle: 'Five ways to get data to a client the moment it exists, and the hard part nobody mentions: running a million long-lived connections.',
  level: 2,
  minutes: 40,
  importance: 3,
  tags: ['websocket', 'sse', 'long-polling', 'webrtc', 'realtime', 'pub-sub', 'heartbeat', 'reconnection'],
  prereqs: ['http-evolution', 'tcp-udp'],
  related: ['pub-sub', 'load-balancing', 'stateless-vs-stateful', 'proxies', 'webhooks', 'graphql', 'retries-backoff-jitter', 'cs-chat-system', 'cs-video-conferencing'],
  summary: "HTTP is request-response, but chat, live scores and notifications need the server to push. Short polling, long polling, Server-Sent Events, WebSockets and WebRTC are different answers with different costs. The interesting engineering is scaling stateful connections: load balancers, a pub/sub backplane, connection limits, heartbeats and reconnection storms.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: calling every minute versus leaving the line open',
      blocks: [
        { t: 'p', text: "HTTP was designed so the **client asks and the server answers**. The server cannot start a conversation. That is fine for loading a page, but wrong for a chat message from a friend, a driver's moving dot on a map, a stock price, a collaborative cursor or an order that just shipped. The server knows something the client does not, and has no way to say it." },
        { t: 'p', text: "Think of waiting for an important parcel. **Short polling** is walking to the door every 30 seconds to look: simple, wasteful, and you still might miss it by 29 seconds. **Long polling** is asking the courier to ring only when something arrives and waiting at the door; the moment they ring, you go back to wait again. **SSE** is a one-way intercom: the house can talk to you whenever it wants. **WebSocket** is a phone call: either side can speak at any time. **WebRTC** is giving two people each other's phone number so they can talk directly without going through the house at all." },
        { t: 'callout', kind: 'analogy', title: 'What each option optimises', text: "Short polling optimises for simplicity. Long polling for compatibility. SSE for easy one-way server push over plain HTTP. WebSocket for low-latency two-way messaging. WebRTC for peer-to-peer audio, video and data at minimum latency. The right choice depends on direction of data, frequency, and how many connections you can afford to hold." },
        { t: 'viz', id: 'realtime-protocols', caption: 'Compare the five mechanisms under the same event stream. Change the event rate and number of clients and watch requests per second, latency and open connections for each.' }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How each mechanism works',
      blocks: [
        { t: 'h', text: '1. Short polling' },
        { t: 'p', text: "The client calls `GET /orders/7731/status` every N seconds. Latency is up to N seconds, average N/2. Cost is requests per client per second, mostly returning \"no change\". With 1 million clients polling every 5 seconds, the backend sees **200,000 requests per second** of which most are empty. Use it when updates are rare or latency of seconds is fine, the system is small, and simplicity wins. Make polls cheap with `ETag` and `304 Not Modified` ([[caching-fundamentals]]), a cache in front, and a `Retry-After` or adaptive interval from the server. It also doubles as the **fallback** for everything else." },
        { t: 'h', text: '2. Long polling' },
        { t: 'p', text: "The client sends a request and the server **holds it open** until it has data (or a timeout of 20-60 seconds), then responds. The client immediately sends the next request. Delivery latency is near real time and it works through any proxy and old browser because it is plain HTTP. But each message costs a full HTTP request/response with headers, there is a gap between response and next request during which events must be buffered (or you lose them), and the server holds one open connection per client. Facebook's early chat and many 2010-era 'real-time' apps used it; Comet is its old name." },
        { t: 'sequence', caption: 'Long polling. The server parks the request until an event arrives; the client reconnects immediately. Events during the gap are replayed using a cursor.',
          actors: [{ id: 'c', label: 'Client' }, { id: 's', label: 'Server' }, { id: 'b', label: 'Event source' }],
          steps: [
            { from: 'c', to: 's', text: 'GET /events?cursor=41 (hold up to 30 s)' },
            { from: 'b', to: 's', text: 'event 42 arrives', note: 'Server wakes the parked request' },
            { from: 's', to: 'c', text: '200 [event 42], cursor=42' },
            { from: 'c', to: 's', text: 'GET /events?cursor=42', note: 'Cursor makes the gap between requests safe: the server returns anything newer than 42' },
            { from: 's', to: 'c', text: '200 [] (timeout, nothing new)', note: 'Client simply re-polls' }
          ] },
        { t: 'h', text: '3. Server-Sent Events (SSE)' },
        { t: 'p', text: "SSE is a standard way to stream events **from server to client** over one long-lived HTTP response with `Content-Type: text/event-stream`. The browser's `EventSource` API parses it and, importantly, **reconnects automatically** and sends the `Last-Event-ID` header so the server can resume where it left off. It is text-only, one direction, and rides ordinary HTTP, so it works with HTTP/2 multiplexing, proxies and standard auth cookies." },
        { t: 'code', lang: 'text', caption: 'An SSE exchange', code: `GET /orders/7731/events HTTP/1.1
Accept: text/event-stream
Last-Event-ID: 41            # sent automatically on reconnect

HTTP/1.1 200 OK
Content-Type: text/event-stream
Cache-Control: no-cache
Connection: keep-alive

retry: 3000                  # reconnect delay hint in ms

id: 42
event: order_status
data: {"orderId":"ord_7731","status":"SHIPPED"}

: heartbeat                  # comment line keeps proxies from closing an idle stream

id: 43
event: order_status
data: {"orderId":"ord_7731","status":"DELIVERED"}
` },
        { t: 'p', text: "Perfect for notification feeds, live dashboards, progress bars, LLM token streaming and anything where the client mostly listens. Limits: one-way (the client uses normal HTTP calls to send), text only, and under HTTP/1.1 browsers allow only about six connections per host, so several open tabs can exhaust them (HTTP/2 raises the limit; see [[http-evolution]])." },
        { t: 'h', text: '4. WebSocket' },
        { t: 'p', text: "A WebSocket (RFC 6455) starts as an HTTP request and then **upgrades** the same TCP connection to a persistent, full-duplex, message-oriented protocol. After the upgrade there are no more HTTP headers per message, only small frames (2 to 14 bytes of overhead), so chatty bidirectional traffic is cheap." },
        { t: 'code', lang: 'text', caption: 'WebSocket opening handshake (values from the RFC 6455 example)', code: `GET /chat HTTP/1.1
Host: ws.example.com
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13
Origin: https://app.example.com

HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=

# From here on the TCP connection carries WebSocket frames, in both directions:
# [FIN|opcode=text][len][payload]   opcodes: text, binary, close, ping, pong` },
        { t: 'p', text: "`Sec-WebSocket-Accept` is the base64 SHA-1 of the client's key concatenated with a fixed GUID. It proves the server understood the upgrade (it protects against confused HTTP caches, not authentication). The protocol has built-in `ping` and `pong` control frames, a `close` handshake with status codes, and optional per-message compression. Over TLS it is `wss://`. WebSockets are the engine behind chat, multiplayer and collaborative editing, trading UIs and live location, which is why you will meet them in [[cs-chat-system]] and [[cs-google-docs]]." },
        { t: 'h', text: '5. WebRTC' },
        { t: 'p', text: "WebRTC lets browsers and apps send audio, video and arbitrary data **peer to peer**, using UDP for low latency. Peers first need to find each other and agree on parameters through a **signaling** channel that WebRTC deliberately does not define (typically a WebSocket to your server) carrying **SDP** offers and answers: codecs, encryption fingerprints and candidate network addresses. Then **ICE** tries to connect: first direct addresses, then addresses discovered by asking a **STUN** server 'what is my public IP and port?', and if NAT or a firewall blocks a direct path, relaying through a **TURN** server. Media is encrypted with DTLS-SRTP; arbitrary data uses **data channels** (SCTP over DTLS) with configurable reliability and ordering." },
        { t: 'sequence', caption: 'WebRTC call setup. Your servers only carry signaling (and TURN relay when needed); media flows peer to peer when the network allows.',
          actors: [{ id: 'a', label: 'Alice' }, { id: 'sig', label: 'Signaling server (WebSocket)' }, { id: 'st', label: 'STUN / TURN' }, { id: 'b', label: 'Bob' }],
          steps: [
            { from: 'a', to: 'st', text: 'STUN: what is my public address?' },
            { from: 'a', to: 'sig', text: 'SDP offer + ICE candidates', note: 'Relayed to Bob by the signaling channel' },
            { from: 'sig', to: 'b', text: 'SDP offer + candidates' },
            { from: 'b', to: 'sig', text: 'SDP answer + candidates' },
            { from: 'sig', to: 'a', text: 'SDP answer + candidates' },
            { from: 'a', to: 'b', text: 'ICE connectivity checks, DTLS handshake, then SRTP media / data channel', note: 'Direct UDP path if possible; otherwise relayed via TURN' }
          ] },
        { t: 'p', text: "For calls with more than two people, a full mesh (everyone sends to everyone) explodes: 6 people means 5 upstream streams each. Production systems place an **SFU** (Selective Forwarding Unit) server in the middle: each participant uploads one stream, the SFU forwards it to the others, optionally choosing quality layers per receiver (simulcast). An **MCU** instead mixes everything into one composite stream, which is CPU heavy. See [[cs-video-conferencing]]." }
      ]
    },
    {
      id: 'compare',
      title: 'Choosing between them',
      blocks: [
        { t: 'table', head: ['', 'Short polling', 'Long polling', 'SSE', 'WebSocket', 'WebRTC'], rows: [
          ['Direction', 'Client pulls', 'Client pulls (held)', 'Server to client', 'Both, full duplex', 'Both, peer to peer'],
          ['Transport', 'HTTP', 'HTTP', 'HTTP (streaming response)', 'TCP after HTTP upgrade', 'UDP (DTLS/SRTP, SCTP)'],
          ['Latency', 'Up to the interval', 'Near real time', 'Near real time', 'Lowest on TCP', 'Lowest overall'],
          ['Per-message overhead', 'Full HTTP headers', 'Full HTTP headers', 'A few bytes', '2 to 14 bytes', 'Small, binary'],
          ['Works through restrictive proxies and firewalls', 'Always', 'Almost always', 'Almost always', 'Usually; some corporate proxies break it', 'Needs STUN/TURN; may need TCP/TLS relay'],
          ['Auto reconnect and resume built in', 'n/a', 'Manual', 'Yes (EventSource, Last-Event-ID)', 'No: you build it', 'ICE restart, manual'],
          ['Server resource per client', 'None between polls', 'One parked request', 'One open connection', 'One open connection', 'Signaling only (+ relay or SFU)'],
          ['Best for', 'Rare updates, simplicity, fallback', 'Legacy compatibility', 'Notifications, feeds, live dashboards, streaming text', 'Chat, games, collaboration, trading', 'Voice, video, screen share, P2P data']
        ] },
        { t: 'callout', kind: 'tip', title: 'A decision rule you can say aloud', text: "Does the client need to send frequent messages back? If no, use SSE (or long polling for ancient clients). If yes, WebSocket. Is it audio or video between people, or a latency-critical peer data stream? WebRTC. Are updates rare or is the user count tiny? Plain polling is fine, and cheaper to operate. Whatever you choose, keep a polling fallback that makes the product degrade gracefully when the connection cannot be held." }
      ]
    },
    {
      id: 'scaling',
      title: 'Scaling WebSockets (and SSE): the real engineering',
      blocks: [
        { t: 'p', text: "Stateless HTTP scales by adding servers behind a load balancer, because any server can handle any request. A WebSocket is the opposite: a **long-lived, stateful connection pinned to one server** for hours. That breaks three comfortable assumptions: requests are no longer short, load is no longer balanced by request, and the server that holds Alice's connection is not necessarily the server that receives the message addressed to Alice." },
        { t: 'h', text: 'Problem 1: connection capacity per server' },
        { t: 'p', text: "An idle connection costs a file descriptor, a kernel socket buffer pair and some application memory (an object, buffers, a subscription entry). Idle connections are cheap in CPU; what limits you is memory, file descriptors and **per-message fan-out CPU** when many connections are active. With an event-driven runtime (Netty, Go, Erlang, Node, Rust) and tuned limits (`ulimit -n`, kernel buffers, ephemeral ports on any intermediate hops), **tens of thousands to a few hundred thousand idle connections per server** is routine, and WhatsApp's engineers famously reported over a million connections on a single Erlang server. Plan with measured numbers for *your* message rates, not records." },
        { t: 'calc', title: 'Sizing a WebSocket fleet (illustrative assumptions)', lines: [
          { label: 'Peak concurrent connected users', expr: 'assume', result: '10,000,000' },
          { label: 'Practical connections per server (active chat, headroom)', expr: 'assume, measure in load test', result: '100,000' },
          { label: 'Servers for peak', expr: '10,000,000 / 100,000', result: '100' },
          { label: 'Headroom for failure of an AZ plus reconnect surge', expr: '100 x 1.5', result: '~150 servers' },
          { label: 'Memory per connection (buffers + app state)', expr: 'assume ~20 KB', result: '~2 GB per 100k connections' },
          { label: 'Average inbound messages per user', expr: '1 per 10 s', result: '1,000,000 msg/s total' },
          { label: 'Per server (inbound)', expr: '1,000,000 / 150', result: '~6,700 msg/s' }
        ], note: "Inbound is modest; fan-out dominates. A group message to 500 members is 500 outbound frames. The binding constraints are usually outbound bandwidth and CPU for encryption and serialisation, not connection count. Note the TCP 4-tuple: many clients to one server port is fine (distinct client IPs), but a proxy or load balancer opening connections to a single backend IP and port from one source IP is limited by roughly 28k-64k ephemeral ports; add source IPs or use more backend IPs ([[tcp-udp]])." },
        { t: 'h', text: 'Problem 2: load balancing' },
        { t: 'list', ordered: false, items: [
          "Use an L4 or L7 balancer that supports WebSocket upgrade. The balancer picks a backend once at connection time and the TCP connection then stays there; **no 'sticky session' is required for a pure WebSocket** because the connection itself is the stickiness. Sticky routing (cookie or IP hash) matters for **long-polling and SockJS-style fallbacks**, where successive HTTP requests belong to one logical session ([[load-balancing]]).",
          "Balance by **least connections**, not round robin, since connections last hours and uneven lifetimes skew load.",
          "**Raise idle timeouts.** Many load balancers drop idle connections after about 60 seconds (AWS ALB defaults to 60 s idle timeout); heartbeats must be more frequent than the shortest idle timeout on the path ([[proxies]]).",
          "**Deploys drain connections.** Rolling a server disconnects all its clients, who all reconnect at once. Drain gradually (send a `reconnect-in-N-seconds` hint, or spread closes over minutes)."
        ] },
        { t: 'h', text: 'Problem 3: delivering to the right server (the pub/sub backplane)' },
        { t: 'p', text: "User A is connected to server 1; user B to server 17. A sends B a message. Server 1 cannot write to B's socket. You need a way to route to wherever B lives. Two standard designs:" },
        { t: 'compare', title: 'Routing messages across WebSocket servers', items: [
          { name: 'Pub/sub backplane (broadcast by topic)', pros: ['Each server subscribes to channels for the users/rooms it currently hosts; a publisher just publishes to the channel', 'No need to know which server hosts the user; works for rooms and groups naturally', 'Redis Pub/Sub, NATS, or Kafka topics are common choices'], cons: ['Redis Pub/Sub is fire-and-forget: a server that is briefly disconnected misses messages (use streams or Kafka with offsets for durability)', 'Many topics (one per user) can load the broker; sharding the broker by channel is needed at scale'], useWhen: 'Chat rooms, live feeds, presence, collaborative docs. The default. See [[pub-sub]].' },
          { name: 'Connection registry + direct routing', pros: ['A fast store (Redis, DynamoDB) maps userId to the server (and connection) id; the sender looks up and forwards directly to that one server', 'Efficient for 1:1 messages and targeted notifications'], cons: ['Registry entries must be heartbeat-refreshed or expire; stale entries cause misrouting', 'Requires server-to-server messaging (RPC or per-server queue)', 'Group fan-out needs a lookup per member'], useWhen: 'Large user counts with mostly 1:1 traffic, where broadcasting every message to every server wastes work.' }
        ] },
        { t: 'diagram', caption: 'A scalable WebSocket architecture. Gateways hold connections and are otherwise stateless; messages are persisted first and routed through a backplane.', dir: 'LR',
          nodes: [
            { id: 'ca', label: 'Client A', kind: 'client' },
            { id: 'cb', label: 'Client B', kind: 'client' },
            { id: 'lb', label: 'L4/L7 LB', kind: 'lb', sub: 'WS upgrade, least-conn' },
            { id: 'w1', label: 'WS gateway 1', kind: 'service', sub: 'holds A' },
            { id: 'w2', label: 'WS gateway 17', kind: 'service', sub: 'holds B' },
            { id: 'bp', label: 'Pub/sub backplane', kind: 'stream', sub: 'Redis / NATS / Kafka' },
            { id: 'msg', label: 'Message service', kind: 'service', sub: 'validate, persist, id' },
            { id: 'db', label: 'Message store', kind: 'db' },
            { id: 'reg', label: 'Presence / registry', kind: 'cache', sub: 'user -> gateway' }
          ],
          edges: [
            { from: 'ca', to: 'lb', label: 'wss' }, { from: 'cb', to: 'lb', label: 'wss' }, { from: 'lb', to: 'w1' }, { from: 'lb', to: 'w2' },
            { from: 'w1', to: 'msg', label: 'A sends' }, { from: 'msg', to: 'db', label: 'persist first' }, { from: 'msg', to: 'bp', label: 'publish' },
            { from: 'bp', to: 'w2', label: 'deliver to B' }, { from: 'w1', to: 'reg', label: 'register', dashed: true }, { from: 'w2', to: 'reg', label: 'register', dashed: true }
          ] },
        { t: 'p', text: "Persist the message **before** you attempt delivery. The WebSocket is a delivery optimisation, not the source of truth. If B is offline or the push fails, B fetches missed messages from the store using a sequence number or timestamp on reconnect. This is the core of at-least-once delivery with client-side de-duplication by message id ([[idempotency-exactly-once]], [[delivery-semantics]])." }
      ]
    },
    {
      id: 'reliability',
      title: 'Heartbeats, reconnection and resume',
      blocks: [
        { t: 'p', text: "A long-lived connection is not a promise. Wi-Fi roams, phones go through tunnels, NAT tables expire, load balancers restart, servers deploy. TCP may not notice a dead peer for a very long time (a half-open connection, see [[tcp-udp]]). Real-time clients and servers therefore need their own liveness and recovery protocol." },
        { t: 'h', text: 'Heartbeats' },
        { t: 'list', ordered: false, items: [
          "**Send application-level pings** every 20-30 seconds (shorter than the smallest idle timeout in the path, commonly 60 s). Browser JavaScript cannot send WebSocket ping frames, so use a small message like `{\"t\":\"ping\"}`; servers may use protocol-level ping/pong.",
          "**Both sides enforce a deadline**: if no pong or any traffic within, say, 2-3 intervals, treat the connection as dead and close it. The server must reap dead connections or it leaks memory and file descriptors.",
          "**For SSE**, send a comment line (`: heartbeat`) periodically so intermediaries do not time out the stream and clients can detect stalls.",
          "**Add jitter to ping schedules** so millions of clients do not ping in the same second."
        ] },
        { t: 'h', text: 'Reconnection without a storm' },
        { t: 'p', text: "When a gateway dies or a deploy happens, all its clients reconnect at once. If each retries immediately and forever, you get a **thundering herd** that can take down the replacement servers, the auth service and the database behind them. The client policy: **exponential backoff with full jitter** (for example wait random(0, min(30 s, 0.5 s x 2^attempt))), cap the delay, reset it after a stable connection, and obey a server hint like `Retry-After` or a close code that says 'do not reconnect' ([[retries-backoff-jitter]]). On the server side, rate limit connection establishment and make the auth path cheap (validate a signed token locally rather than calling a database)." },
        { t: 'h', text: 'Resume, ordering and exactly-once illusions' },
        { t: 'list', ordered: false, items: [
          "Give every message a **monotonic per-conversation sequence number** (or the SSE `id`). The client remembers the last one it processed and sends it on reconnect: `{\"resume_from\": 8123}`. The server replays everything after it from durable storage (or a short in-memory ring buffer for ephemeral data).",
          "Delivery is **at-least-once**: after a reconnect the client may see duplicates, so de-duplicate by message id and make handlers idempotent. Ordering is guaranteed per connection but not across reconnects or servers unless you enforce it via sequence numbers.",
          "Use **acknowledgements** for messages that matter (the client confirms receipt; unacknowledged messages are re-sent). For presence ('online' dots), tolerate staleness with a TTL instead of precise tracking.",
          "**Authentication**: never put long-lived tokens in the URL query (logged by proxies). Use a short-lived ticket, a cookie, or authenticate with the first message. Validate the `Origin` header on upgrade to prevent cross-site WebSocket hijacking, and re-authorise on token expiry without silently keeping a revoked user connected ([[authn-authz]])."
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and failure modes',
      blocks: [
        { t: 'table', head: ['Risk', 'What happens', 'Mitigation'], rows: [
          ['Reconnect storm', 'A gateway failure or deploy makes every client reconnect simultaneously; auth and databases melt', 'Backoff with jitter, gradual draining, connection rate limits, cheap token validation'],
          ['Half-open connections', 'Server thinks a client is online; messages go into a black hole', 'Heartbeats with deadlines, acks, resume from sequence number'],
          ['Slow consumer', 'A client that reads slowly makes the server buffer unbounded outbound data', 'Per-connection send queue limit; drop, coalesce (latest state wins) or disconnect slow clients'],
          ['Hot rooms', 'A channel with a million subscribers (live event) overloads a gateway or broker partition', 'Shard by room into sub-channels, hierarchical fan-out, send small coalesced updates, move big broadcasts to CDN-backed polling or SSE'],
          ['Stateful deploys', 'Rolling updates kick everyone', 'Drain slowly, blue/green with connection migration, keep gateways thin and stateless apart from the socket'],
          ['Proxy and corporate network interference', 'Idle timeouts, buffering proxies that break streaming, blocked upgrades', 'Heartbeats, `X-Accel-Buffering: no` / disable response buffering for SSE, wss on 443, polling fallback'],
          ['Security', 'Cross-site WebSocket hijacking, unauthenticated floods, unbounded message sizes', 'Origin checks, token validation, max message size, per-connection rate limits ([[rate-limiting-algorithms]])']
        ] },
        { t: 'callout', kind: 'warn', title: 'Do not make the socket the source of truth', text: "Treat the real-time channel as a hint that says 'something changed, here is the data.' The authoritative state is in a database you can query. A client that missed events (offline, reconnecting) re-syncs via a normal API call. Designs where messages exist only on the wire lose data every time a connection blips." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Slack, Discord and many chat products** use WebSocket gateways that hold client connections, with internal pub/sub and per-guild or per-channel sharding to route messages.",
          "**WhatsApp** is known for very high connections-per-server on Erlang and for its persist-and-forward design, where undelivered messages wait on the server until the device reconnects.",
          "**Financial and sports tickers** use WebSockets or SSE for market and score updates, often coalescing to the latest value for slow clients.",
          "**ChatGPT-style LLM UIs** commonly stream tokens over SSE, because the traffic is one-way and plays well with HTTP infrastructure.",
          "**Google Meet, Zoom (web client), Discord voice** and similar use WebRTC-style media with SFUs; Zoom and others rely on TURN-like relays on restrictive networks.",
          "**Collaborative editors** such as Google Docs and Figma use WebSocket connections with operation-based or CRDT-style sync ([[crdts]], [[cs-google-docs]]).",
          "**Managed services** exist to avoid running this yourself: AWS API Gateway WebSocket APIs, Pusher, Ably, Firebase Realtime Database, Socket.IO (library with transport fallbacks) and Phoenix Channels (Elixir)."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: which real-time mechanism and why?', text: "\"If updates are rare I would just poll with ETags. For server-to-client streams like notifications or live dashboards I would use SSE, since it is plain HTTP with built-in reconnect and resume. For bidirectional low-latency messaging like chat or collaboration I would use WebSockets, and WebRTC for audio and video with a signaling server and TURN fallback. Whatever I pick I always keep a polling fallback and make the database the source of truth, so a client that missed events can resync.\"" },
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: how do you scale WebSockets?', text: "\"A WebSocket pins a client to one gateway, so I keep gateways thin and stateless apart from the sockets, put them behind a least-connections load balancer with long idle timeouts and heartbeats, and plan capacity by connections per box, around 100k with tuned limits. To deliver between users on different gateways I use a pub/sub backplane such as Redis or Kafka, or a registry of user to gateway for 1:1 routing. Messages are persisted first with sequence numbers so clients resume after reconnect, and clients reconnect with exponential backoff and jitter so a deploy does not cause a thundering herd.\"" },
        { t: 'h', text: 'Follow-ups to prepare for' },
        { t: 'list', ordered: false, items: [
          "**\"Why not just use long polling everywhere?\"** Header overhead per message, request churn and reconnect gaps; fine as a fallback.",
          "**\"How do you handle a user with multiple devices?\"** A registry maps userId to a set of connections; fan out to each; track per-device read cursors.",
          "**\"What if the backplane drops messages?\"** Persist first, use sequence numbers and gap detection to resync from the store; use durable logs such as Kafka for the backplane if loss is unacceptable.",
          "**\"How do you push to 10 million users for a live event?\"** Hierarchical fan-out, shard by channel, coalesce updates, consider CDN-cached polling for the broadcast case.",
          "**\"How do you do presence?\"** Heartbeat updates a key with a TTL in Redis; presence is eventually consistent; subscribe only to the contacts you display.",
          "**\"WebSocket vs gRPC streaming?\"** gRPC streaming is service-to-service (and not natively browser); WebSockets are the browser-facing choice ([[grpc-protobuf]])."
        ] },
        { t: 'callout', kind: 'sde2', title: 'SDE-2 signal', text: "Go beyond naming protocols: state per-server connection limits, explain why a pub/sub layer is required between gateways, describe the reconnect storm and its fix, and say that the socket is not the source of truth. Those four points separate someone who has drawn WebSocket boxes from someone who would be trusted to run them." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Reconnect loops without backoff or jitter,** turning an incident into an outage.",
          "**No heartbeats and no idle-timeout awareness:** connections die silently at the load balancer at exactly 60 seconds.",
          "**Using Redis Pub/Sub as a durable queue.** It does not buffer for disconnected subscribers.",
          "**Per-connection unbounded outbound buffers** and slow-client memory exhaustion.",
          "**Holding the database connection for the life of a socket,** so connection counts translate directly into DB connections and exhaust the pool.",
          "**Sticky sessions for pure WebSocket** (unneeded) while forgetting least-connection balancing (needed).",
          "**Authenticating once and never again,** keeping revoked users connected, or passing tokens in query strings that appear in logs.",
          "**Proxy buffering of SSE** (Nginx `proxy_buffering on`, compression middleware) that delays events until a buffer fills; disable buffering for the stream.",
          "**Ignoring message ordering and duplicates after reconnect;** use sequence numbers and idempotent handlers.",
          "**Choosing WebSockets for a one-way feed** that SSE would serve with less machinery, or polling for something that needs sub-second delivery.",
          "**Forgetting mobile reality:** the OS suspends background sockets, so push notifications (APNs, FCM) are the delivery path for backgrounded apps and the socket is only for the foreground."
        ] }
      ]
    }
  ],
  takeaways: [
    "HTTP is client-initiated; real-time push needs polling, long polling, SSE, WebSocket or WebRTC. Choose by direction and frequency: SSE for server-to-client, WebSocket for bidirectional, WebRTC for peer media, polling for rare updates and as the fallback.",
    "Short polling costs requests per client per interval (1M clients at 5 s = 200k req/s); long polling gives near real-time over plain HTTP but pays full headers per message and needs a cursor to cover reconnect gaps.",
    "SSE is a one-way text/event-stream over HTTP with automatic reconnect and Last-Event-ID resume; WebSocket upgrades via 101 Switching Protocols to a full-duplex framed protocol with 2-14 bytes of overhead.",
    "WebRTC needs a signaling channel (your own), ICE with STUN and TURN for NAT traversal, and an SFU for group calls; media flows over UDP with DTLS-SRTP.",
    "WebSockets are stateful: capacity is memory, file descriptors and fan-out (plan ~tens to hundreds of thousands of connections per server, measured), balance by least connections, and set idle timeouts longer than heartbeats.",
    "Route between gateways with a pub/sub backplane (Redis, NATS, Kafka) or a user-to-gateway registry; persist messages first and treat the socket as a delivery optimisation, not the source of truth.",
    "Heartbeats detect half-open connections; reconnect with exponential backoff and jitter; resume with sequence numbers; deliver at-least-once and de-duplicate by id.",
    "Mitigate reconnect storms, slow consumers and hot rooms with draining deploys, bounded send queues, sharded channels and coalescing."
  ],
  interviewQuestions: [
    { q: 'Compare polling, long polling, SSE and WebSockets. When would you use each?', level: 'SDE-2', hint: 'Direction, overhead, infrastructure friendliness.',
      answer: ["Short polling: simplest, latency up to the interval, wasteful; use for rare updates or as fallback, with ETags.", "Long polling: held request returns on event, near real time over plain HTTP, but full headers per message and reconnect gaps; legacy compatibility.", "SSE: one-way server push over HTTP with auto reconnect and Last-Event-ID; notifications, dashboards, token streaming.", "WebSocket: full-duplex low overhead; chat, games, collaboration; you must build reconnect, auth refresh and routing."] },
    { q: 'Design the infrastructure to support 10 million concurrent WebSocket connections for a chat app.', level: 'SDE-2', hint: 'Capacity per node, load balancing, routing, deploys.',
      answer: ["Capacity: ~100k connections per tuned gateway means ~100 plus headroom (about 150); file descriptors, memory (~20 KB per connection) and fan-out CPU are the limits; load test.", "Least-connections L4/L7 load balancer, long idle timeouts, app-level heartbeats; gateways stateless apart from sockets.", "Pub/sub backplane or registry to route messages across gateways; persist messages first and use sequence numbers for resume.", "Reconnect with backoff and jitter, draining deploys, rate limited connection establishment, separate push path (APNs/FCM) for backgrounded mobile apps."] },
    { q: 'A deploy restarts your WebSocket gateways and the database falls over minutes later. What happened and how do you prevent it?', level: 'SDE-2', hint: 'Thundering herd of reconnects.',
      answer: ["All clients of the restarted gateways reconnected simultaneously; each reconnect triggered auth lookups, presence updates and backlog queries.", "Prevent with client exponential backoff plus full jitter, server connection rate limits and gradual draining (spread closes across minutes).", "Make reconnect cheap: validate signed tokens locally, serve backlog from cache or a replay buffer, batch presence updates.", "Roll gateways in small batches and watch connection and database load."] },
    { q: 'How does a message from a user on gateway 1 reach a user on gateway 17?', level: 'SDE-2', hint: 'Backplane or registry; persist first.',
      answer: ["Message service validates and persists the message with a sequence id, then publishes it to a backplane topic for the conversation or user.", "Each gateway subscribes for the users/rooms it hosts and writes to the right sockets; alternatively a registry maps user to gateway for direct routing.", "Offline users receive pushes or sync from the store on reconnect using last seen sequence.", "Use a durable log (Kafka) or streams if loss in the backplane is unacceptable."] },
    { q: 'How do WebRTC peers connect across NATs, and when does a server carry media?', level: 'SDE-2', hint: 'Signaling, ICE, STUN, TURN, SFU.',
      answer: ["Peers exchange SDP offers/answers and ICE candidates via a signaling channel you provide (usually a WebSocket).", "ICE tries direct paths, using STUN to learn public addresses; if NAT blocks it, a TURN server relays the media.", "Group calls route through an SFU that forwards selected streams, since a full mesh does not scale.", "Media is encrypted (DTLS-SRTP); servers see it only when relaying or forwarding via the SFU."] }
  ],
  quiz: [
    { q: 'Your app shows live order status in the browser. Clients only listen; they never send messages over this channel. Updates are a few per minute per user, and you want automatic reconnection and resume with minimal code. Which fits best?', options: ['WebRTC data channels', 'WebSocket with a custom reconnect protocol', 'Server-Sent Events with Last-Event-ID', 'Short polling every 100 ms'], answer: 2, explain: "SSE is one-way, plain HTTP, and EventSource reconnects automatically and sends Last-Event-ID. A WebSocket works but you must build reconnect and resume, WebRTC is for peer media, and 100 ms polling is wasteful." },
    { q: 'All users of a chat app lose connection at the same moment when a gateway fleet restarts, and the auth database collapses 30 seconds later. What change best prevents recurrence?', options: ['Longer WebSocket idle timeouts', 'Client reconnect with exponential backoff and full jitter, plus cheap token validation and gradual drain', 'Switching to long polling', 'A larger load balancer'], answer: 1, explain: "The failure is a synchronised reconnect storm. Randomised backoff spreads load, local token validation avoids database calls, and gradual draining avoids mass disconnects. Idle timeouts and balancer size do not address the burst." },
    { q: 'User A is connected to gateway 3 and user B to gateway 12. A sends B a message. What is required for delivery?', options: ['A mechanism such as a pub/sub backplane or user-to-gateway registry so gateway 3 can reach gateway 12', 'Nothing, WebSocket connections are shared across servers', 'Sticky sessions on the load balancer', 'Sending the message over HTTP/3'], answer: 0, explain: "Each socket lives on exactly one gateway; other gateways cannot write to it. Messages must be routed via a backplane or registry. Sticky sessions only keep a client on one gateway; they do not connect gateways to each other." },
    { q: 'Connections through your cloud load balancer are closed after about 60 seconds of inactivity, though clients and servers think they are open. What should you do?', options: ['Retry the HTTP request on failure only', 'Switch from TLS to plaintext', 'Disable Nagle\'s algorithm', 'Send application heartbeats more often than the idle timeout, and/or raise the idle timeout'], answer: 3, explain: "Idle timeouts at intermediaries silently drop quiet connections. Regular traffic (pings every 20-30 s) refreshes them, and heartbeats also detect dead peers. Disabling TLS or Nagle does not affect idle timeouts." },
    { q: 'You use Redis Pub/Sub as the backplane. A gateway loses its Redis connection for 5 seconds. What happens to messages published during that time?', options: ['They are queued and delivered when it reconnects', 'They are lost for that subscriber, so clients must resync from the store using sequence numbers', 'Redis retries them with backoff', 'They are written to disk by Redis automatically'], answer: 1, explain: "Redis Pub/Sub does not store messages for absent subscribers. Persist messages first and let clients recover gaps from the database or use a durable stream like Kafka or Redis Streams." },
    { q: 'For a video call among 6 participants, a pure peer-to-peer mesh is replaced by an SFU. What problem does the SFU solve?', options: ['It encrypts media because WebRTC cannot', 'It removes the need for signaling', 'It avoids each client uploading 5 separate streams by receiving one stream and forwarding it to the others', 'It converts UDP to TCP'], answer: 2, explain: "A mesh needs each peer to upload N-1 copies; an SFU receives one upload per sender and forwards selected streams, saving uplink bandwidth and CPU. WebRTC is already encrypted, and signaling is still required." }
  ],
  flashcards: [
    { front: 'Short polling vs long polling', back: 'Short polling asks on a timer and mostly gets empty replies. Long polling holds the request open until data or timeout, then the client re-requests; near real time but full headers per message.' },
    { front: 'SSE key features', back: 'One-way server-to-client stream over HTTP (text/event-stream), automatic reconnect via EventSource, Last-Event-ID for resume, text only.' },
    { front: 'WebSocket handshake', back: 'HTTP GET with Upgrade: websocket and Sec-WebSocket-Key; server replies 101 Switching Protocols with Sec-WebSocket-Accept; then framed full-duplex messages over the same TCP connection.' },
    { front: 'Do WebSockets need sticky sessions?', back: 'Not for the connection itself, since it stays on one server. Stickiness matters for long-polling or fallback transports. Use least-connections balancing.' },
    { front: 'Why a pub/sub backplane?', back: 'A socket lives on one gateway; messages for it arrive anywhere. The backplane (Redis, NATS, Kafka) routes each message to the gateways hosting the recipients.' },
    { front: 'Heartbeat rule of thumb', back: 'Ping every 20-30 s (shorter than the smallest idle timeout, often 60 s), enforce a deadline of a few missed intervals, add jitter.' },
    { front: 'Reconnect storm fix', back: 'Client exponential backoff with full jitter and a cap, server connection rate limits, cheap token validation, gradual draining of gateways on deploy.' },
    { front: 'WebRTC components', back: 'Signaling (your channel, SDP offer/answer), ICE for path discovery, STUN for public address, TURN relay as fallback, DTLS-SRTP media, data channels over SCTP, SFU for groups.' },
    { front: 'SFU vs MCU vs mesh', back: 'Mesh: everyone sends to everyone (bandwidth O(N^2)). SFU: forwards streams selectively (scales well). MCU: mixes into one stream (CPU heavy).' },
    { front: 'Why persist before pushing?', back: 'The socket is a delivery optimisation; the store is the source of truth so offline or reconnecting clients can resync from a sequence number.' },
    { front: 'Slow consumer handling', back: 'Bound per-connection send queues; drop, coalesce to latest state, or disconnect slow clients to protect server memory.' },
    { front: 'Redis Pub/Sub caveat', back: 'Fire-and-forget with no buffering for disconnected subscribers; use Streams or Kafka when messages must not be lost.' }
  ],
  resources: [
    { title: 'RFC 6455: The WebSocket Protocol', url: 'https://www.rfc-editor.org/rfc/rfc6455', type: 'docs', author: 'IETF', why: 'The handshake, frame format and close semantics; section 1.3 has the exact example used above.', free: true },
    { title: 'MDN: Writing WebSocket client applications', url: 'https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API', type: 'docs', author: 'MDN', why: 'Practical API overview for browser-side WebSockets.', free: true },
    { title: 'MDN: Using server-sent events', url: 'https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events', type: 'docs', author: 'MDN', why: 'Clear guide to EventSource, event format and reconnection behaviour.', free: true },
    { title: 'WebRTC basics', url: 'https://web.dev/articles/webrtc-basics', type: 'article', author: 'Sam Dutton, web.dev', why: 'Readable introduction to signaling, STUN/TURN and peer connections.', free: true },
    { title: 'High Performance Browser Networking: WebSocket and WebRTC', url: 'https://hpbn.co/websocket/', type: 'book', author: 'Ilya Grigorik', why: 'Performance characteristics of each transport and when to choose them.', free: true }
  ],
  viz: ['realtime-protocols']
});
