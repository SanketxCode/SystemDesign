SDH.addTopic({
  id: 'client-server-model',
  track: 'networking',
  kind: 'concept',
  title: 'Client-Server Model & How the Web Works',
  subtitle: 'What really happens between pressing Enter on a URL and pixels appearing, and why every system design starts from this picture.',
  level: 1,
  minutes: 30,
  importance: 2,
  tags: ['client-server', 'http', 'url', 'three-tier', 'latency', 'fundamentals'],
  prereqs: [],
  related: ['tcp-udp', 'dns', 'http-evolution', 'https-tls', 'proxies', 'stateless-vs-stateful', 'load-balancing'],
  summary: "Almost every system you will design is a client asking a server for something over a network. This topic walks the full journey of a URL (DNS, TCP, TLS, HTTP, rendering), then shows how servers are split into tiers so each part can scale and fail on its own.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: a restaurant, not a kitchen you share',
      blocks: [
        { t: 'p', text: "Imagine you and a thousand neighbours all want to cook the same dish. You could each buy ingredients, own a stove and learn the recipe. Or you could agree that one place, a restaurant, owns the kitchen, and everyone else sends in an order and gets a plate back. The restaurant is the **server**, the diners are **clients**, the menu and the way you place an order is the **protocol**, and the waiter walking between them is the **network**." },
        { t: 'p', text: "Without this split, every user's device would need a copy of all the data, all the business rules and all the compute. Updating a price would mean shipping a new app to a billion phones. Two users editing the same document would have no shared truth to meet at. The client-server model fixes this by putting **shared state and trusted logic in one place that you control**, and keeping the thing that is replicated a million times (the client) as thin and replaceable as possible." },
        { t: 'callout', kind: 'analogy', title: 'The restaurant model', text: "The client is stateless about the world: it only knows what it asked for. The server is the authority: it decides if the dish exists, if you are allowed to order it and what it costs. Notice that the diner never walks into the kitchen. In software terms, clients must never be trusted to enforce rules, because anyone can send any order they like." },
        { t: 'p', text: "The model has two roles, not two machines. A server in one conversation is a client in the next: your web server is a server to the browser and a client to the database, the payment provider and the cache. Most of system design is drawing these arrows and asking what happens when one of them is slow, lost, duplicated or malicious." },
        { t: 'h', text: 'What the model gives you' },
        { t: 'list', ordered: false, items: [
          "**A single source of truth.** One place holds the account balance, so two clients cannot disagree about it.",
          "**Independent evolution.** You can redeploy the server ten times a day without asking users to do anything. The contract (the protocol and API) is what must stay stable.",
          "**Security boundary.** Secrets, authorization and validation live on the machine you control.",
          "**Client diversity.** A phone app, a browser, a smart TV and a partner's backend can all speak to the same server."
        ] },
        { t: 'p', text: "It also hands you the problems this whole track is about. The network is slow and unreliable, so you need transport protocols ([[tcp-udp]]). Humans type names, machines need addresses ([[dns]]). The same server must serve millions, so you replicate it behind a [[load-balancing]]. And everything on the wire can be read or altered unless you encrypt it ([[https-tls]])." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: from URL to pixels',
      blocks: [
        { t: 'p', text: "\"What happens when you type a URL into a browser and press Enter?\" is the most famous warm-up question in engineering interviews because it touches every layer. A great answer is not a memorised list; it is a sequence where each step exists because the previous step left something missing. Take `https://shop.example.com/products/42?ref=email`." },
        { t: 'h', text: 'Step 0: parse the URL' },
        { t: 'p', text: "A URL has parts: **scheme** (`https`, which implies port 443 and TLS), **host** (`shop.example.com`), optional **port**, **path** (`/products/42`), **query** (`ref=email`) and **fragment** (`#reviews`, which is never sent to the server). The browser first decides whether you typed a URL or a search term, then checks its HSTS list (if the site demanded HTTPS before, an `http://` request is silently upgraded) and its caches. If it holds a fresh cached response for this URL, the whole trip below is skipped." },
        { t: 'h', text: 'Step 1: resolve the name to an IP address' },
        { t: 'p', text: "Packets are routed by IP address, not by name, so the browser needs one. It checks its own DNS cache, then the operating system's cache and hosts file, then asks a **recursive resolver** (usually your ISP's, your company's, or a public one). If the resolver does not have the answer cached it walks the hierarchy: root, then the `.com` servers, then the authoritative server for `example.com`. The result is an A record (IPv4) or AAAA record (IPv6), plus a TTL that says how long everyone may cache it. Details, caching layers and failure modes are in [[dns]]. Cost when cold: roughly one to a few round trips; cost when warm: effectively zero." },
        { t: 'h', text: 'Step 2: open a TCP connection' },
        { t: 'p', text: "With an IP in hand the browser opens a connection to port 443. TCP does a three-way handshake (SYN, SYN-ACK, ACK) which costs **one round trip** before any data can flow. TCP gives the application a reliable, ordered byte stream on top of an unreliable packet network; see [[tcp-udp]]. Modern browsers also try IPv6 and IPv4 in parallel (\"Happy Eyeballs\") and take whichever connects first." },
        { t: 'h', text: 'Step 3: negotiate encryption' },
        { t: 'p', text: "Because the scheme is `https`, a TLS handshake runs inside the new connection. The browser sends which server name it wants (SNI), the server presents a certificate chain, the browser verifies the chain against trusted certificate authorities and checks the name matches `shop.example.com`, and both sides derive shared session keys. With TLS 1.3 this costs **one more round trip**; with TLS 1.2, two. Resumed sessions can be faster. See [[https-tls]]." },
        { t: 'h', text: 'Step 4: send the HTTP request' },
        { t: 'p', text: "Now the browser finally says what it wants. The request is a method, a path, headers and an optional body. Cookies for this site are attached automatically, which is how the server recognises you. The request often does not reach the origin server directly: it passes a CDN edge, a load balancer and perhaps an API gateway or reverse proxy ([[cdn]], [[proxies]], [[api-gateway]]). Each may answer from cache, reject, or forward it." },
        { t: 'h', text: 'Step 5: the server does its work' },
        { t: 'p', text: "The application server authenticates the cookie, checks authorization, reads from a cache, falls back to the database, perhaps calls other internal services and renders either HTML or JSON. This is the part you control, and it is where most of system design lives. The response goes back with a status code, headers (`Content-Type`, `Cache-Control`, `Set-Cookie`) and a body." },
        { t: 'h', text: 'Step 6: the browser renders, and the real work begins' },
        { t: 'p', text: "The HTML refers to CSS, JavaScript, images and fonts, each of which is another request, mostly reusing the already-open connection (HTTP/2 multiplexes them; see [[http-evolution]]). The browser builds the DOM and CSSOM, runs JavaScript, lays out and paints. A single page view commonly triggers dozens of requests to several hostnames, each of which may need its own DNS lookup and connection. That is why connection reuse, caching and CDNs matter so much." },
        { t: 'sequence', caption: 'The classic sequence for a cold first visit to an HTTPS page. Round trips are the unit of cost: DNS (1+), TCP (1), TLS 1.3 (1), HTTP (1).',
          actors: [{ id: 'b', label: 'Browser' }, { id: 'r', label: 'DNS resolver' }, { id: 'e', label: 'CDN / LB edge' }, { id: 'a', label: 'App server' }, { id: 'd', label: 'Database' }],
          steps: [
            { from: 'b', to: 'r', text: 'A/AAAA shop.example.com ?', note: 'Only after URL parse, HSTS check and HTTP cache miss.' },
            { from: 'r', to: 'b', text: '203.0.113.10, TTL 300', note: 'Resolver walks root, TLD, authoritative if not cached.' },
            { from: 'b', to: 'e', text: 'TCP SYN', note: 'Round trip 1 of the transport setup.' },
            { from: 'e', to: 'b', text: 'TCP SYN-ACK, then ACK' },
            { from: 'b', to: 'e', text: 'TLS ClientHello (SNI, key share)' },
            { from: 'e', to: 'b', text: 'ServerHello, certificate, Finished', note: 'TLS 1.3: keys ready after this round trip.' },
            { from: 'b', to: 'e', text: 'GET /products/42 (HTTP/2, cookies)' },
            { from: 'e', to: 'a', text: 'Forward request (cache miss)' },
            { from: 'a', to: 'd', text: 'SELECT product, price, stock' },
            { from: 'd', to: 'a', text: 'Rows' },
            { from: 'a', to: 'e', text: '200 OK + HTML/JSON' },
            { from: 'e', to: 'b', text: '200 OK, Cache-Control: max-age=60', note: 'Browser then fetches CSS/JS/images and renders.' }
          ] },
        { t: 'viz', id: 'dns-resolution', caption: 'Step 1 in detail: watch a resolver walk root, TLD and authoritative servers, and see what changes when the answer is cached.' },
        { t: 'viz', id: 'tcp-handshake', caption: 'Step 2 in detail: the three-way handshake and why it costs a full round trip before the first byte of the request.' }
      ]
    },
    {
      id: 'wire-level',
      title: 'What it looks like on the wire',
      blocks: [
        { t: 'p', text: "You can watch most of this yourself. `curl -v` prints each phase. The abbreviated output below is what you would see for a request over HTTP/2 (lines starting with `*` are curl's commentary, `>` is what the client sent, `<` what the server returned)." },
        { t: 'code', lang: 'text', caption: 'curl -sv -o /dev/null https://shop.example.com/products/42 (trimmed, illustrative)', code: `*   Trying 203.0.113.10:443...
* Connected to shop.example.com (203.0.113.10) port 443
* ALPN: curl offers h2,http/1.1
* TLSv1.3 (OUT), TLS handshake, Client hello (1)
* TLSv1.3 (IN), TLS handshake, Server hello (2)
* TLSv1.3 (IN), TLS handshake, Certificate (11)
* SSL connection using TLSv1.3 / TLS_AES_256_GCM_SHA384
* Server certificate: subject: CN=shop.example.com
* using HTTP/2
> GET /products/42?ref=email HTTP/2
> Host: shop.example.com
> User-Agent: curl/8.4.0
> Accept: */*
>
< HTTP/2 200
< content-type: text/html; charset=utf-8
< cache-control: public, max-age=60
< content-length: 18342
< set-cookie: sid=9f2c...; Path=/; Secure; HttpOnly; SameSite=Lax
< vary: Accept-Encoding
< server: cloudfront` },
        { t: 'p', text: "`curl -w` can also print timing for each phase, which is the quickest way to learn where a slow request spends its time:" },
        { t: 'code', lang: 'bash', code: `curl -s -o /dev/null https://shop.example.com/products/42 -w 'dns=%{time_namelookup} tcp=%{time_connect} tls=%{time_appconnect} ttfb=%{time_starttransfer} total=%{time_total}\\n'
# dns=0.018 tcp=0.041 tls=0.083 ttfb=0.131 total=0.152   (seconds, cumulative)` },
        { t: 'p', text: "Read the numbers as cumulative: DNS finished at 18 ms, TCP connected at 41 ms (so the handshake took 23 ms, about one round trip to the edge), TLS completed at 83 ms, and the first byte of the response arrived at 131 ms. Server think time is `ttfb - tls`, here about 48 ms. Everything before that is pure networking tax that a CDN, connection reuse or a closer region can shrink." }
      ]
    },
    {
      id: 'tiers',
      title: 'Tiers: how servers are organised',
      blocks: [
        { t: 'p', text: "A \"server\" is rarely one process. As a system grows, you split responsibilities into **tiers** so each can be scaled, secured, deployed and failed independently. Tiers are logical layers; the same machine can host several in a toy deployment." },
        { t: 'compare', title: '1-tier, 2-tier and 3-tier', items: [
          { name: '2-tier (client + database)', pros: ["Simplest possible thing; great for internal tools and prototypes", "Few moving parts, low latency to the data"], cons: ["Clients hold database credentials and business logic: a security and upgrade nightmare", "Every client opens its own database connections, which does not scale past hundreds", "Changing the schema breaks every deployed client"], useWhen: 'Internal tools, desktop apps in a trusted network, quick prototypes.' },
          { name: '3-tier (client, application, database)', pros: ["Business logic and authorization live in one deployable tier you control", "Application servers are stateless and horizontally scalable behind a load balancer", "Connection pooling to the database; clients never touch it"], cons: ["One more network hop on every request", "The application tier can become a monolith that is hard to change"], useWhen: 'The default for almost every web product. Start here.' },
          { name: 'N-tier / service-oriented', pros: ["Teams own separate services with separate scaling and release cycles", "Specialised tiers: gateway, cache, search, queue, auth"], cons: ["Many more network hops, partial failures, version skew and operational load", "Debugging requires distributed tracing"], useWhen: 'When team size or scaling profile forces independent deployment. See [[monolith-vs-microservices]].' }
        ] },
        { t: 'diagram', caption: 'A realistic 3-tier web deployment. Every arrow is a network call with its own latency and failure mode.', dir: 'LR',
          nodes: [
            { id: 'c', label: 'Browser / mobile app', kind: 'client' },
            { id: 'cdn', label: 'CDN', kind: 'cdn', sub: 'static assets, edge cache' },
            { id: 'lb', label: 'Load balancer', kind: 'lb', sub: 'TLS termination' },
            { id: 'a1', label: 'App server 1', kind: 'service' },
            { id: 'a2', label: 'App server 2', kind: 'service' },
            { id: 'ca', label: 'Cache', kind: 'cache', sub: 'Redis' },
            { id: 'db', label: 'Primary DB', kind: 'db' },
            { id: 'rr', label: 'Read replica', kind: 'db' }
          ],
          edges: [
            { from: 'c', to: 'cdn', label: 'HTTPS' }, { from: 'cdn', to: 'lb', label: 'cache miss' },
            { from: 'lb', to: 'a1' }, { from: 'lb', to: 'a2' },
            { from: 'a1', to: 'ca' }, { from: 'a2', to: 'ca' },
            { from: 'a1', to: 'db', label: 'writes' }, { from: 'a2', to: 'rr', label: 'reads' },
            { from: 'db', to: 'rr', label: 'replication', dashed: true }
          ],
          groups: [{ label: 'Presentation', nodes: ['c', 'cdn'] }, { label: 'Application tier', nodes: ['lb', 'a1', 'a2'] }, { label: 'Data tier', nodes: ['ca', 'db', 'rr'] }] },
        { t: 'p', text: "The load balancer can spread requests over identical app servers only if those servers hold no per-user state in memory. Session data goes into a shared store (cache, database) or into a signed token on the client. This is the single most important design consequence of the model; it is developed in [[stateless-vs-stateful]]." },
        { t: 'h', text: 'Client-server is not the only shape' },
        { t: 'list', ordered: false, items: [
          "**Peer-to-peer** (BitTorrent, parts of WebRTC): every node is both. No central authority, hard to secure and moderate, great for bandwidth cost.",
          "**Push models**: the server initiates (notifications, chat). Needs a long-lived connection or a callback; see [[realtime-comms]] and [[webhooks]].",
          "**Server-to-server**: your \"client\" is another backend. Same protocols, but you can use stronger auth (mTLS), binary formats ([[grpc-protobuf]]) and tight timeouts."
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and failure modes',
      blocks: [
        { t: 'p', text: "Centralising state is a bargain. You gain consistency and control, and you accept that the server is now a **single logical point of failure and a bottleneck**, and that every interaction crosses a network that can fail in ways a function call never does." },
        { t: 'table', head: ['Concern', 'What the model costs you', 'Typical mitigation'], rows: [
          ['Latency', 'Every interaction pays at least one network round trip; 100 ms to a far region is common.', 'CDN, regional deployments, connection reuse, fewer round trips per page (batching, GraphQL, HTTP/2).'],
          ['Availability', 'If the server or the path to it is down, the client is useless.', 'Redundant stateless servers, health checks, retries with backoff ([[retries-backoff-jitter]]), offline-capable clients.'],
          ['Scalability', 'All load converges on the server side; the client count is unbounded.', 'Horizontal scaling, caching ([[caching-fundamentals]]), async work via queues.'],
          ['Consistency of the client view', 'Clients hold stale copies and double-submit when they time out.', 'Cache headers, idempotency keys ([[api-design-best-practices]]), optimistic UI with reconciliation.'],
          ['Trust', 'The client is under the attacker\'s control.', 'Validate and authorize everything server-side ([[authn-authz]]); never ship secrets in clients.'],
          ['Partial failure', 'A request can fail after the server did the work, so the client cannot tell success from failure.', 'Timeouts, idempotent operations, status endpoints.']
        ], caption: 'Each row is a standard "what if" an interviewer will ask.' },
        { t: 'callout', kind: 'warn', title: 'The ambiguity that defines distributed systems', text: "If a client sends a payment request and the connection drops before the response arrives, there are three possible truths: the server never got it, the server processed it and the reply was lost, or the server is still processing. The client cannot distinguish them. Every robust API design (idempotency keys, retries, reconciliation) exists to make this ambiguity safe." },
        { t: 'h', text: 'Thin versus thick clients' },
        { t: 'p', text: "A **thin client** renders what the server tells it (server-rendered HTML). A **thick client** (single-page app, mobile app) holds logic and some state, calls APIs for data and can work offline. Thick clients feel faster and reduce server rendering cost, but they push versioning problems onto you: old app versions in the wild call your API for months, so your server must stay backward compatible. That is why API evolution rules matter ([[api-design-best-practices]])." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world shapes',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**A typical web company**: browser or app, CDN, load balancer or gateway, a fleet of stateless application servers, a cache (Redis or Memcached), a primary database with read replicas, and asynchronous workers fed by a queue. Almost every case study in this hub starts from this drawing.",
          "**Content sites and news**: most requests never reach the origin at all. A CDN serves the HTML and assets from the edge, and the origin only sees cache misses and logged-in traffic. The 3-tier picture is correct but most traffic stops at the first tier.",
          "**Mobile apps**: a thick client talking to a JSON or gRPC API through a gateway. Release cycles are slow (app store review), so servers carry several API versions at once.",
          "**Streaming (Netflix, YouTube style)**: the control plane (login, browse, recommend) is classic client-server over HTTPS; the data plane (video bytes) is delivered from CDN caches placed close to or inside ISPs. Two very different servers behind one client."
        ] },
        { t: 'p', text: "One useful habit: whenever you see an architecture box in an interview, label each arrow with its protocol and its failure behaviour. \"Browser to CDN is HTTPS over HTTP/3; CDN to origin is HTTP/2 with a 5 s timeout; app to DB is a pooled TCP connection with a 50 ms query timeout.\" That level of specificity separates senior answers from boxes-and-arrows sketches." }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'callout', kind: 'interview', title: 'The 30-second spoken answer: what happens when you type a URL', text: "\"The browser parses the URL, checks its caches and HSTS list, then resolves the hostname to an IP through DNS, using cached answers where it can. It opens a TCP connection to port 443, then does a TLS handshake where the server proves its identity with a certificate and both sides derive session keys. Over that encrypted connection it sends an HTTP request with cookies. The request typically hits a CDN or load balancer, which forwards it to a stateless app server; that checks auth, reads from cache or database and returns a response with caching headers. The browser parses the HTML, fetches subresources over the same connection using multiplexing, builds the DOM and renders. I can go deeper on any step, for example how DNS caching or TLS 1.3 reduces round trips.\"" },
        { t: 'h', text: 'What interviewers probe next' },
        { t: 'list', ordered: false, items: [
          "**\"Where could this be slow?\"** Count the round trips: DNS, TCP, TLS, HTTP. Then name the fix for each: DNS caching and prefetch, connection reuse and keep-alive, TLS 1.3 and session resumption, CDN and HTTP/3.",
          "**\"What if the DNS answer is stale or the server moved?\"** TTLs, and why changing an IP is not instant ([[dns]]).",
          "**\"Where does the load balancer sit and what does it see?\"** L4 sees TCP; L7 can read HTTP and route by path ([[load-balancing]]).",
          "**\"How would you make this tier scale?\"** Stateless servers, shared session store, cache, read replicas, then partitioning.",
          "**\"What changes for HTTP vs HTTPS?\"** An extra handshake, encrypted payload, and the LB may terminate TLS ([[https-tls]])."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What distinguishes an SDE-2 answer', text: "A junior answer lists the steps. An SDE-2 answer attaches a cost and an optimisation to each step (\"this is one round trip, which is why we keep connections alive\"), points out which steps are skipped by caching, and knows where state lives. It also volunteers the failure story: what the client sees when step N fails and who retries." },
        { t: 'p', text: "In a design interview, state the client-server shape early: who are the clients, what protocol do they speak (REST, gRPC, WebSocket), what tier owns which responsibility. Doing it in the first two minutes anchors the rest of the conversation and tells the interviewer you think in contracts, not just boxes." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Trusting the client.** Hiding a button is not authorization. Price, user id and permissions must be decided server-side; a client can send any request, including ones your UI never would.",
          "**Forgetting the network in latency math.** A function call is nanoseconds; a cross-service call is milliseconds and can fail. Chatty designs (50 calls per page between services) multiply tail latency.",
          "**Storing session state in server memory** and then being surprised when the load balancer sends the next request elsewhere, or a deploy logs everyone out.",
          "**Assuming one request equals one connection.** Modern clients reuse connections and multiplex; per-connection assumptions (rate limits, auth caching, load balancing) break at L7.",
          "**Ignoring the client's own caches.** Browsers, OS and corporate proxies cache DNS and HTTP responses. A \"deployed\" change may not be visible to users until caches expire.",
          "**Treating the database as part of the client path.** Letting browsers or mobile clients talk to a database directly (or via a thin pass-through) removes your ability to enforce rules and scale. Keep a service in between.",
          "**Skipping timeouts.** A client without a timeout waits forever on a dead server and ties up its own resources. Always set connect and read timeouts ([[timeouts-load-shedding]])."
        ] }
      ]
    },
    {
      id: 'numbers',
      title: 'Numbers worth remembering',
      blocks: [
        { t: 'calc', title: 'Latency budget for a cold HTTPS page load (rough, same-continent)', lines: [
          { label: 'Round-trip time browser to edge', expr: 'assume', result: '30 ms' },
          { label: 'DNS (uncached recursive lookup)', expr: '~1-2 RTT to resolver + upstream', result: '20-100 ms' },
          { label: 'TCP handshake', expr: '1 RTT', result: '30 ms' },
          { label: 'TLS 1.3 handshake', expr: '1 RTT', result: '30 ms' },
          { label: 'HTTP request to first byte at the edge (cache hit)', expr: '1 RTT + edge time', result: '~35 ms' },
          { label: 'Total before first byte (cold)', expr: '30 + 30 + 30 + 35 + DNS', result: '~150-230 ms' },
          { label: 'Same page, connection reused and DNS cached', expr: 'only the HTTP RTT', result: '~35 ms' }
        ], note: "The lesson is multiplicative: setup costs three or four round trips, a reused connection costs one. This is the entire motivation for keep-alive, TLS 1.3, QUIC's combined handshake, DNS caching and CDNs placing servers within a few milliseconds of users. For more reference latencies see [[numbers-every-engineer-knows]]." }
      ]
    }
  ],
  takeaways: [
    "The client-server model centralises state and trusted logic on a server you control and keeps clients thin and replaceable; roles are per-conversation, so a server is often also a client.",
    "A cold HTTPS request costs about four sequential steps: DNS lookup, TCP handshake (1 RTT), TLS handshake (1 RTT in TLS 1.3), then the HTTP request (1 RTT). Caching and connection reuse remove most of them.",
    "3-tier (client, stateless application tier, data tier) is the default shape. Statelessness of the middle tier is what lets a load balancer add servers freely.",
    "The client is untrusted: validate and authorize on the server, never ship secrets, and assume any request shape is possible.",
    "If a response is lost after the server did the work, the client cannot tell success from failure. Timeouts, retries and idempotency exist to make this safe.",
    "Use curl -w timing variables to see where time goes: namelookup, connect, appconnect (TLS) and starttransfer (first byte).",
    "In interviews, narrate the URL journey with a cost and an optimisation per step, and state the client-server contract (protocol, tiers, state location) in the first two minutes."
  ],
  interviewQuestions: [
    { q: 'What happens when you type https://shop.example.com/products/42 into a browser and press Enter?', level: 'SDE-2', hint: 'DNS, TCP, TLS, HTTP, server, render, with a cost per step.',
      answer: ["Parse URL, check HSTS and HTTP cache; a fresh cached response short-circuits everything.", "DNS: browser, OS, then recursive resolver; resolver walks root, TLD, authoritative if needed; result cached per TTL.", "TCP three-way handshake to port 443 (1 RTT), then TLS handshake (1 RTT on 1.3) with SNI and certificate validation, ALPN picks HTTP/2 or 1.1 (HTTP/3 instead runs over QUIC, discovered via Alt-Svc or an HTTPS DNS record).", "HTTP request with cookies passes CDN/LB/gateway to a stateless app server, which uses cache then database and returns status, headers and body.", "Browser parses HTML, fetches subresources over multiplexed connections, builds DOM/CSSOM, runs JS, paints.", "Optimisations: keep-alive, DNS and HTTP caching, CDN, TLS resumption, HTTP/3."] },
    { q: 'Why do we split web systems into tiers, and what changes when you add one?', level: 'SDE-2', hint: 'Independent scaling, security, deployment; but extra hops.',
      answer: ["Separation lets each tier scale, deploy and fail independently; the app tier becomes stateless and horizontally scalable.", "Security: only the data tier holds data; clients never get database credentials; authorization is centralised.", "Cost: each tier adds a hop (latency) and a failure mode (timeouts, retries, partial failure).", "Add tiers only when a real constraint demands it; start with 3-tier and a monolith inside the app tier."] },
    { q: 'A client times out calling POST /orders. What do you tell the client to do, and what must the server guarantee?', level: 'SDE-2', hint: 'The client cannot know whether the server processed it.',
      answer: ["Three possibilities: never received, processed but response lost, still processing. The client cannot tell.", "Retrying a non-idempotent POST can create a duplicate order, so require an idempotency key that the server stores with the result.", "Server guarantees: same key returns the same result without re-executing; keys expire after a defined window.", "Alternatively expose GET /orders?client_ref=... so the client can reconcile before retrying."] },
    { q: 'Where would you add caching to speed up the URL journey?', level: 'SDE-2', hint: 'Every step has a cache.',
      answer: ["DNS caches at browser, OS, resolver (TTL-bound).", "Connection reuse (keep-alive, HTTP/2 multiplexing) and TLS session resumption remove handshake cost.", "HTTP caching in browser and CDN via Cache-Control and ETag.", "Application-level cache (Redis) in front of the database, plus read replicas.", "Name the invalidation risk for each, especially TTL staleness."] }
  ],
  quiz: [
    { q: 'A user in Mumbai opens your site for the first time and reports a slow first load, but later pages are fast. Round-trip time to your server is 120 ms. Which explanation fits best?', options: ['The database is slow for new users', 'Setup costs (DNS, TCP, TLS) are paid once and later requests reuse the connection and caches', 'HTTP caches responses permanently after the first visit', 'Browsers throttle first-time visitors'], answer: 1, explain: "A cold load pays DNS plus TCP plus TLS plus HTTP, several 120 ms round trips. Later requests reuse the open connection and cached DNS. A slow database would affect every request, and browsers do not throttle new visitors." },
    { q: 'Your app server keeps each user\'s shopping cart in its own memory. You add a second server behind a round-robin load balancer. What happens?', options: ['Throughput doubles with no other effect', 'The load balancer replicates memory between servers automatically', 'TCP guarantees the same server handles the same user', 'Users randomly see empty or different carts because requests land on different servers'], answer: 3, explain: "In-memory state makes the server stateful, so the next request may reach a server that does not have the cart. Fix by moving state to a shared store or token ([[stateless-vs-stateful]]). TCP only pins one connection, not one user, and load balancers do not replicate server memory." },
    { q: 'In the URL https://a.com/page?x=1#top, which part is NOT sent to the server in the HTTP request?', options: ['The path /page', 'The query x=1', 'The fragment #top', 'The host a.com'], answer: 2, explain: "The fragment is handled entirely by the browser (scrolling or client-side routing). Path and query go in the request line, and the host goes in the Host header or :authority pseudo-header." },
    { q: 'A client sends POST /payments and its connection drops before any response. The server did charge the card. Which design makes a retry safe?', options: ['Retry immediately; POST is idempotent', 'Include an idempotency key; the server returns the stored result for a repeated key', 'Use HTTP/2 so the response cannot be lost', 'Increase the client timeout to 10 minutes'], answer: 1, explain: "POST is not idempotent by definition, so a blind retry can double charge. An idempotency key lets the server deduplicate. HTTP/2 does not make responses reliable across a dropped connection, and a longer timeout only delays the same ambiguity." },
    { q: 'Which statement about client and server roles is correct?', options: ['Your API server is a server to the browser and a client to the database and payment provider', 'A machine is permanently either a client or a server', 'Clients must always initiate and servers can never initiate a connection', 'Only browsers can be clients'], answer: 0, explain: "Roles are per interaction. Backends are clients of databases, caches and third-party APIs. Servers can also initiate connections (webhooks, push), so the strict initiator rule is not true either." },
    { q: 'Compared with TLS 1.2, what does TLS 1.3 change for the cold-load latency budget?', options: ['It removes the TCP handshake', 'It cuts the handshake from two round trips to one', 'It removes the need for certificates', 'It makes DNS unnecessary'], answer: 1, explain: "TLS 1.3 needs one round trip to establish keys (1.2 needs two). It still runs on top of TCP, still uses certificates and does not affect DNS. QUIC is the thing that merges transport and crypto setup." }
  ],
  flashcards: [
    { front: 'Client-server model in one sentence', back: 'Clients request, a central server holds shared state and trusted logic and responds; roles are per interaction so a backend is a client of its dependencies.' },
    { front: 'Round trips on a cold HTTPS request (TLS 1.3)', back: 'DNS lookup (variable), TCP handshake (1 RTT), TLS handshake (1 RTT), then the HTTP request/response (1 RTT) for first byte.' },
    { front: 'Which URL part is never sent to the server?', back: 'The fragment (#section). It is processed only in the browser.' },
    { front: 'What is HSTS?', back: 'A response header telling browsers to use HTTPS only for this host for a set time, so http:// requests are upgraded locally before touching the network.' },
    { front: 'Why must the application tier be stateless?', back: 'So a load balancer can send any request to any server and servers can be added, removed or crash without losing user state; state moves to a shared store or token.' },
    { front: '2-tier vs 3-tier', back: '2-tier has clients talking directly to the database. 3-tier inserts an application tier that enforces rules, pools connections and hides the data tier.' },
    { front: 'What does curl time_appconnect measure?', back: 'Time until the TLS handshake finished (cumulative from start). time_connect is the TCP handshake, time_starttransfer is first byte.' },
    { front: 'The lost-response ambiguity', back: 'After a timeout the client cannot know whether the server never got the request, processed it, or is still working. Solve with idempotency keys and reconciliation endpoints.' },
    { front: 'Thin vs thick client', back: 'Thin clients render server output; thick clients (SPAs, mobile apps) hold logic and state and force the server to stay backward compatible with old versions.' },
    { front: 'Happy Eyeballs', back: 'Clients race IPv6 and IPv4 connection attempts and use whichever connects first, hiding broken IPv6 paths.' }
  ],
  resources: [
    { title: 'What happens when... (alex/what-happens-when)', url: 'https://github.com/alex/what-happens-when', type: 'repo', author: 'Alex Gaynor and contributors', why: 'The most detailed written walkthrough of the type-a-URL question; use it to see how deep each step can go.', free: true },
    { title: 'High Performance Browser Networking', url: 'https://hpbn.co', type: 'book', author: 'Ilya Grigorik', why: 'Free online book that explains the latency cost of DNS, TCP, TLS and HTTP with browser-level detail.', free: true },
    { title: 'An overview of HTTP', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Overview', type: 'docs', author: 'MDN', why: 'Beginner-friendly explanation of clients, servers, proxies and the request/response model.', free: true },
    { title: 'Computer Networks: A Systems Approach', url: 'https://book.systemsapproach.org', type: 'book', author: 'Peterson and Davie', why: 'Free textbook for going deeper on any layer once the overview is clear.', free: true }
  ],
  viz: ['dns-resolution', 'tcp-handshake']
});
