SDH.addTopic({
  id: 'http-evolution',
  track: 'networking',
  kind: 'concept',
  title: 'HTTP/1.1, HTTP/2, HTTP/3 & QUIC',
  subtitle: 'Three generations of the web\'s protocol, each one a fix for the previous generation\'s bottleneck.',
  level: 2,
  minutes: 35,
  importance: 2,
  tags: ['http', 'http2', 'http3', 'quic', 'hpack', 'multiplexing', 'head-of-line-blocking', 'keep-alive'],
  prereqs: ['tcp-udp', 'client-server-model'],
  related: ['https-tls', 'grpc-protobuf', 'proxies', 'cdn', 'load-balancing', 'realtime-comms'],
  summary: "HTTP/1.1 reuses connections but serves one response at a time per connection; HTTP/2 multiplexes many streams and compresses headers over one TCP connection but inherits TCP head-of-line blocking; HTTP/3 moves to QUIC over UDP so streams are independent and connection setup is faster.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: one checkout lane versus many',
      blocks: [
        { t: 'p', text: "HTTP is the request-response language of the web: a client sends a request (method, path, headers, optional body) and the server answers (status, headers, body). The *semantics* have barely changed in 25 years: `GET`, `POST`, status codes, headers, caching rules (now specified in RFC 9110). What changed is how those messages are **carried on the wire**, because the web changed. In 1996 a page was one HTML file and a couple of images. Today a typical page loads dozens to a hundred or more resources from several hostnames, and the dominant cost is not bandwidth but round trips." },
        { t: 'p', text: "Think of a supermarket. HTTP/1.0 gave every shopper a new store: walk in, buy one item, leave, come back for the next (a new connection per request, so a handshake per resource). HTTP/1.1 let you stay in the store but there is a **single checkout lane per connection**: you must be served in order, so one slow item delays everything behind it. HTTP/2 opens many lanes within one store entrance, interleaving customers, but the one doorway (TCP) still blocks everybody if someone trips in it. HTTP/3 gives each lane its own door." },
        { t: 'callout', kind: 'analogy', title: 'Where the cost lives', text: "Setup cost: DNS + TCP + TLS handshakes before the first byte. Per-request cost: headers (hundreds of bytes, often with kilobytes of cookies) repeated on every request. Concurrency cost: how many requests can be in flight at once. Each protocol generation attacks one of these three." }
      ]
    },
    {
      id: 'http1',
      title: 'HTTP/1.1: persistent connections and their limits',
      blocks: [
        { t: 'p', text: "HTTP/1.0 closed the TCP connection after every response, so each image paid a fresh handshake and a fresh slow start ([[tcp-udp]]). HTTP/1.1 (1997, now RFC 9112) made **persistent connections (keep-alive)** the default, added the mandatory `Host` header (so one IP can serve many sites, the basis of virtual hosting), chunked transfer encoding (stream a body of unknown length), and a much fuller caching model. Here is a real exchange; HTTP/1.1 is human-readable text, which is why you can type it into `telnet` or `nc`:" },
        { t: 'code', lang: 'text', caption: 'An HTTP/1.1 request and response, exactly as sent', code: `GET /products/42 HTTP/1.1
Host: shop.example.com
User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1.15
Accept: text/html,application/xhtml+xml
Accept-Encoding: gzip, br
Accept-Language: en-US,en;q=0.9
Cookie: sid=9f2c41e7a1b04c5d; theme=dark; cart=7f3a...; _ga=GA1.2.1234567890.1700000000
Connection: keep-alive

HTTP/1.1 200 OK
Date: Tue, 03 Dec 2024 10:15:00 GMT
Content-Type: text/html; charset=utf-8
Content-Encoding: br
Content-Length: 9120
Cache-Control: public, max-age=60
ETag: "a1b2c3"
Vary: Accept-Encoding

<!doctype html>...` },
        { t: 'p', text: "Even with keep-alive, a connection handles **one request at a time**: the client sends a request, waits for the full response, then sends the next. The theoretical fix was **pipelining**: send several requests back to back without waiting. But responses must return in request order, so a slow first response blocks the others (**HTTP-level head-of-line blocking**), and broken proxies mishandled it. Browsers shipped with pipelining disabled, and it is effectively dead." },
        { t: 'p', text: "Browsers therefore work around the limit by opening **about six parallel TCP connections per hostname**. The whole 2000s craft of web performance was fighting this limit: **domain sharding** (spread assets over `static1.`, `static2.` to get more connections, at the cost of more DNS and handshakes), **CSS sprites** and **bundling** (fewer, larger files), and **inlining** small resources. HTTP/2 makes most of these hacks unnecessary and some counterproductive." },
        { t: 'compare', title: 'Costs of HTTP/1.1 under a 100-resource page', items: [
          { name: 'What it does well', pros: ['Simple, text-based, easy to debug with curl, telnet and any proxy', 'Ubiquitous; every client and server speaks it', 'Keep-alive removes per-request handshakes'], cons: [], useWhen: 'Simple services, internal tools, anything where concurrency per client is low.' },
          { name: 'Where it hurts', pros: ['Predictable, one request at a time per connection'], cons: ['Max ~6 connections per host means requests queue', 'Headers are plain text and resent in full every request (cookies can be several KB)', 'Each extra connection costs its own TCP and TLS handshake and slow start', 'Pipelining is unusable, so there is no true multiplexing'], useWhen: 'Avoid for chatty, many-small-requests pages; prefer HTTP/2 or 3.' }
        ] },
        { t: 'callout', kind: 'note', title: 'Keep-alive is about the server too', text: "A persistent connection holds a socket (and memory) on the server even when idle. Servers set idle timeouts (Nginx defaults to 75 s `keepalive_timeout`) and a max requests per connection. When the backend's idle timeout is shorter than the load balancer's, the backend closes a connection that the balancer still thinks is open; the balancer's next request on it is reset, producing sporadic 502s on the first request after a pause. Set the backend's idle timeout longer than the load balancer's, so the balancer is always the side that closes an idle connection first." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'HTTP/2: one connection, many streams',
      blocks: [
        { t: 'p', text: "HTTP/2 (RFC 9113, originating in Google's SPDY experiment and standardised in 2015) keeps the HTTP semantics but replaces the text format with a **binary framing layer**. Every message is split into frames, each tagged with a **stream ID**. Many streams share **one TCP connection**, their frames interleaved. A slow response no longer blocks a fast one at the HTTP level, and the six-connection hack becomes unnecessary: one connection per origin is the norm." },
        { t: 'sequence', caption: 'Three concurrent requests multiplexed on one HTTP/2 connection. Frames from different streams interleave; stream 3 (a large image) does not block stream 5 (small JSON).',
          actors: [{ id: 'c', label: 'Browser' }, { id: 's', label: 'Server' }],
          steps: [
            { from: 'c', to: 's', text: 'SETTINGS (max concurrent streams, initial window)', note: 'Preface and settings are exchanged once per connection' },
            { from: 'c', to: 's', text: 'HEADERS stream 1: GET /app.js' },
            { from: 'c', to: 's', text: 'HEADERS stream 3: GET /hero.jpg' },
            { from: 'c', to: 's', text: 'HEADERS stream 5: GET /api/cart' },
            { from: 's', to: 'c', text: 'HEADERS stream 5: 200', note: 'Small API response finishes first' },
            { from: 's', to: 'c', text: 'DATA stream 5 (END_STREAM)' },
            { from: 's', to: 'c', text: 'DATA stream 3 (chunk 1)' },
            { from: 's', to: 'c', text: 'DATA stream 1 (END_STREAM)' },
            { from: 's', to: 'c', text: 'DATA stream 3 (chunk 2, END_STREAM)', note: 'Frames interleave; no stream waits for another at the HTTP layer' }
          ] },
        { t: 'h', text: 'What you see: the same request in HTTP/2' },
        { t: 'p', text: "HTTP/2 headers are lower-case and the request line becomes **pseudo-headers** starting with a colon. Tools like `curl -v --http2` or browser devtools show the decoded form (the bytes on the wire are binary):" },
        { t: 'code', lang: 'text', code: `:method: GET
:scheme: https
:authority: shop.example.com
:path: /products/42
user-agent: Mozilla/5.0 ...
accept-encoding: gzip, br
cookie: sid=9f2c41e7a1b04c5d; theme=dark; cart=7f3a...; _ga=GA1.2.1234567890.1700000000

:status: 200
content-type: text/html; charset=utf-8
content-encoding: br
cache-control: public, max-age=60` },
        { t: 'h', text: 'HPACK: header compression' },
        { t: 'p', text: "Headers repeat massively between requests on a connection: the same host, user agent, accept headers and a multi-hundred-byte cookie. **HPACK** (RFC 7541) exploits this with three tools. A **static table** of 61 common header fields (for example index 2 is `:method: GET`, index 7 is `:scheme: https`) lets a whole header be sent as one byte. A **dynamic table**, built per connection, remembers headers seen so far so a repeated `cookie: ...` is sent as a small index. And **Huffman coding** compresses new literal strings. In practice the first request pays the full cost, while later requests on the connection carry only a few bytes to tens of bytes of headers instead of hundreds to thousands. HPACK was designed this way rather than reusing gzip because compressing secret cookies together with attacker-chosen data in a general compressor leaked secrets (the CRIME attack)." },
        { t: 'h', text: 'Other HTTP/2 features' },
        { t: 'list', ordered: false, items: [
          "**Stream-level flow control**: each stream and the connection have a window, so a slow consumer of one stream does not buffer unboundedly or starve others. It is the same idea as TCP's receive window ([[tcp-udp]]), one layer up.",
          "**Prioritisation**: the original dependency-tree scheme was complex and inconsistently implemented; RFC 9113 deprecated it in favour of a simpler Extensible Priorities scheme (RFC 9218) using a `priority` header.",
          "**Server push**: the server could send resources it predicted the client would need. In practice it was hard to use well (it wasted bandwidth by pushing cached resources) and Chrome removed support in 2022. Treat it as a historical feature; `103 Early Hints` and preload links are the modern alternative.",
          "**ALPN**: during the TLS handshake the client advertises `h2` and `http/1.1`, and the server picks. Browsers speak HTTP/2 only over TLS, so deploying HTTP/2 effectively means deploying HTTPS ([[https-tls]]).",
          "**Concurrency limit**: `SETTINGS_MAX_CONCURRENT_STREAMS` (commonly 100 or more) bounds how many requests can be in flight."
        ] },
        { t: 'callout', kind: 'warn', title: 'HTTP/2 does not make every site faster', text: "One TCP connection means one congestion window and one in-order byte stream. On a lossy network a single dropped packet freezes every stream (TCP head-of-line blocking, see [[tcp-udp]]), and the single connection can be worse than six HTTP/1.1 connections when loss is high. Also, unbundling files to exploit multiplexing helps less than expected because compression works better on larger files and per-request overhead remains." }
      ]
    },
    {
      id: 'http3',
      title: 'HTTP/3 and QUIC: leaving TCP behind',
      blocks: [
        { t: 'p', text: "TCP's in-order delivery is in the kernel of every device and middlebox on the internet, so it cannot be changed. So the fix was to build a new transport **on top of UDP**, which every network passes: **QUIC** (RFC 9000, 2021), designed at Google and standardised by the IETF. HTTP/3 (RFC 9114) is HTTP semantics mapped onto QUIC streams. QUIC reimplements what TCP offers (reliability, congestion control, flow control) in user space, and adds three structural improvements." },
        { t: 'list', ordered: false, items: [
          "**Independent streams.** QUIC knows about streams natively. A lost packet only delays the stream(s) whose data was in it; others continue. This removes transport-level head-of-line blocking.",
          "**Merged handshake.** TLS 1.3 is built into QUIC. A first connection needs **one round trip** to be ready for requests (versus TCP + TLS needing two or three), and a resumed connection can send data in the very first flight (**0-RTT**; replay-safe requests only, see [[https-tls]]).",
          "**Connection IDs and migration.** A TCP connection is identified by the 4-tuple of addresses and ports, so it dies when your phone moves from Wi-Fi to cellular. A QUIC connection is identified by a connection ID chosen by the endpoints, so it survives network changes.",
          "**Always encrypted.** Almost all of QUIC's headers and payload are encrypted, which prevents middleboxes from meddling and ossifying the protocol (TCP's evolution was blocked for years by middleboxes that dropped unfamiliar options)."
        ] },
        { t: 'diagram', caption: 'Protocol stacks side by side. QUIC folds transport and security together on top of UDP; HTTP/3 uses QPACK, an HPACK variant that tolerates out-of-order delivery.', dir: 'TB',
          nodes: [
            { id: 'h1', label: 'HTTP/1.1 (text)', kind: 'service' },
            { id: 'h2', label: 'HTTP/2 (binary, HPACK)', kind: 'service' },
            { id: 'h3', label: 'HTTP/3 (QPACK)', kind: 'service' },
            { id: 'tls', label: 'TLS 1.2 / 1.3', kind: 'gateway', sub: 'separate layer' },
            { id: 'tcp', label: 'TCP', kind: 'lb', sub: 'one ordered byte stream' },
            { id: 'quic', label: 'QUIC', kind: 'lb', sub: 'streams + TLS 1.3 + congestion control' },
            { id: 'udp', label: 'UDP', kind: 'external' },
            { id: 'ip', label: 'IP', kind: 'external' }
          ],
          edges: [
            { from: 'h1', to: 'tls' }, { from: 'h2', to: 'tls' }, { from: 'tls', to: 'tcp' }, { from: 'tcp', to: 'ip' },
            { from: 'h3', to: 'quic' }, { from: 'quic', to: 'udp' }, { from: 'udp', to: 'ip' }
          ] },
        { t: 'p', text: "Browsers do not know in advance that a server speaks HTTP/3. The first visit usually uses HTTP/2 over TCP, and the server advertises HTTP/3 with an `Alt-Svc` response header; newer deployments also publish an `HTTPS` DNS record that lets the client skip that first trip. The client then races or switches to QUIC and silently falls back to TCP if UDP is blocked, which still happens on some corporate and mobile networks." },
        { t: 'code', lang: 'text', code: `HTTP/2 200
content-type: text/html; charset=utf-8
alt-svc: h3=":443"; ma=86400
...

# Client on its next request: UDP packet to :443 carrying a QUIC Initial packet
# containing a TLS 1.3 ClientHello with ALPN "h3"; response is a QUIC handshake,
# then HTTP/3 request frames on a bidirectional QUIC stream.` },
        { t: 'h', text: 'Costs of HTTP/3' },
        { t: 'list', ordered: false, items: [
          "**CPU.** QUIC runs in user space with per-packet encryption and historically lacked the offloads TCP enjoys, so servers pay more CPU per byte. This gap has narrowed with UDP segmentation offload and optimised stacks but is a real operating cost for large operators.",
          "**Middlebox and firewall friction.** Some networks rate-limit or block UDP/443; clients must always keep a TCP fallback.",
          "**Load balancing and observability.** An L4 balancer that hashes the 4-tuple breaks when a client migrates; QUIC-aware balancers route on the connection ID. Packet captures are mostly opaque, so you depend on endpoint logs and qlog.",
          "**Gains are situational.** The biggest wins are on high-latency, lossy or mobile networks and for connection setup; on a fast, clean wired path HTTP/2 and HTTP/3 perform similarly."
        ] }
      ]
    },
    {
      id: 'compare',
      title: 'Side by side',
      blocks: [
        { t: 'table', head: ['', 'HTTP/1.1', 'HTTP/2', 'HTTP/3'], rows: [
          ['Spec', 'RFC 9112 (originally 1997)', 'RFC 9113 (2015, revised 2022)', 'RFC 9114 over QUIC RFC 9000 (2022)'],
          ['Wire format', 'Text', 'Binary frames', 'Binary frames in QUIC streams'],
          ['Transport', 'TCP (+TLS optional)', 'TCP + TLS in browsers', 'QUIC over UDP, TLS 1.3 built in'],
          ['Concurrency per connection', '1 request (pipelining unused)', 'Many multiplexed streams', 'Many independent streams'],
          ['Header compression', 'None', 'HPACK', 'QPACK'],
          ['Head-of-line blocking', 'HTTP level, per connection', 'Removed at HTTP, remains at TCP', 'Removed at both'],
          ['Handshake before first request', 'TCP 1 RTT (+ TLS 1-2 RTT)', 'Same as HTTP/1.1 over TLS', '1 RTT total; 0 RTT on resumption'],
          ['Survives network change', 'No', 'No', 'Yes (connection ID)'],
          ['Typical connections per origin', 'About 6', '1', '1'],
          ['Debuggability', 'Excellent (plain text)', 'Good with tools', 'Needs qlog / endpoint logs']
        ], caption: 'Semantics (methods, status codes, caching) are identical across all three, so application code does not change.' },
        { t: 'calc', title: 'Why multiplexing matters: 100 small resources, RTT 50 ms, one server', lines: [
          { label: 'HTTP/1.1, 6 connections', expr: '100 / 6 = ~17 rounds of requests per connection', result: '~17 RTT x 50 ms = ~850 ms plus 6 handshakes' },
          { label: 'HTTP/2, 1 connection, all requests in flight', expr: '1 RTT for the batch, bounded by bandwidth and max concurrent streams (100)', result: '~50-150 ms of waiting' },
          { label: 'Header bytes, 100 requests, ~800 B each', expr: '100 x 800 B (HTTP/1.1)', result: '~80 KB upstream' },
          { label: 'Header bytes with HPACK', expr: '800 B once + 99 x ~30 B', result: '~4 KB upstream' }
        ], note: "The numbers are illustrative, but the shape is right: HTTP/2 turns a queue of sequential round trips into one batch and shrinks repeated headers by more than an order of magnitude. Upstream bandwidth on mobile links is scarce, so header compression matters more than it appears." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and what to choose',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Default for public websites and APIs:** serve HTTP/2 and HTTP/3 at the edge (CDN or load balancer) and let clients negotiate. The origin can speak HTTP/1.1 or HTTP/2 to the edge.",
          "**Terminate at the edge.** It is common for the CDN or L7 load balancer to speak HTTP/3 to users and HTTP/1.1 or HTTP/2 to your origin. Your application gets the multiplexing benefit where it matters, over the long internet path, without changing its code ([[proxies]], [[https-tls]]).",
          "**Internal service-to-service:** HTTP/2 (always, if you use gRPC, see [[grpc-protobuf]]) keeps long-lived multiplexed connections and avoids per-call handshakes. Remember that long-lived connections defeat naive L4 load balancing: all requests from one client pile onto one backend. Use L7 balancing or client-side balancing ([[load-balancing]]).",
          "**Debugging simplicity:** HTTP/1.1 is still excellent for internal tools; do not add complexity for no gain.",
          "**Large downloads:** protocol version matters less; TCP/QUIC congestion control and the CDN dominate.",
          "**Real-time:** WebSockets start as an HTTP/1.1 Upgrade (and can ride HTTP/2 via extended CONNECT); server-sent events use ordinary HTTP responses that multiplexing handles well. See [[realtime-comms]]."
        ] },
        { t: 'callout', kind: 'tip', title: 'Domain sharding and bundling advice flipped', text: "On HTTP/1.1 you shard domains to get more connections. On HTTP/2 sharding hurts: it splits one multiplexed connection into several, each with its own congestion window and handshake, and defeats header compression state. Reasonable bundling (a few hundred KB chunks) is still better than thousands of tiny files, but you no longer need to cram everything into one file." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Google** developed SPDY (which became HTTP/2) and QUIC, and has served much of its own traffic (Search, YouTube, Chrome-to-Google) over QUIC for years.",
          "**Cloudflare, Fastly, Akamai and major cloud CDNs** support HTTP/3 at the edge, usually enabled with a toggle. A growing and substantial fraction of web traffic uses it.",
          "**Meta** has published results of deploying QUIC and HTTP/3 in its apps, citing improvements on long-tail mobile networks for latency and error rates; the gains concentrated where networks were worst.",
          "**gRPC** requires HTTP/2 (trailers, bidirectional streaming); that is why gRPC through some proxies needs explicit HTTP/2 support ([[grpc-protobuf]]).",
          "**Nginx, Envoy, HAProxy** all handle HTTP/1.1 and HTTP/2 downstream and upstream; Envoy and Nginx support HTTP/3 downstream ([[proxies]]).",
          "**curl** can show what happened: `curl -sI --http3 https://example.com`, `curl --http2 -v ...`, and `-w '%{http_version}'` prints the negotiated version."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: how did HTTP evolve?', text: "\"HTTP/1.1 added persistent connections but handles one request at a time per connection, so browsers open about six connections and sites resorted to hacks like sharding and bundling. HTTP/2 keeps the semantics but multiplexes many streams over one TCP connection with binary framing and HPACK header compression, which fixes HTTP-level head-of-line blocking; but TCP still delivers bytes in order, so one lost packet stalls every stream. HTTP/3 runs over QUIC on UDP, with independent streams, a combined TLS 1.3 handshake in one round trip, and connection migration, so loss on one stream does not block the others and mobile clients survive network switches.\"" },
        { t: 'h', text: 'Likely follow-ups' },
        { t: 'list', ordered: false, items: [
          "**\"Is HTTP/2 always faster than HTTP/1.1?\"** No: on lossy links the single TCP connection can lose to several connections; and for few requests there is little to gain.",
          "**\"Why is QUIC built on UDP and not a new IP protocol?\"** Middleboxes and NATs only pass TCP and UDP; UDP is the only deployable substrate, and user-space implementation allows fast iteration.",
          "**\"What happens if UDP is blocked?\"** The client falls back to TCP-based HTTP/2; that is why servers advertise HTTP/3 through Alt-Svc rather than demanding it.",
          "**\"How does HTTP/2 change load balancing?\"** Long-lived multiplexed connections concentrate many requests on one backend; balance at L7 per request, not per connection.",
          "**\"What is 0-RTT and what is the risk?\"** Resumed connections can send early data in the first flight; it can be replayed by an attacker, so only idempotent requests should be accepted early ([[https-tls]]).",
          "**\"Why did server push fail?\"** Hard to predict what the client already has cached; wasted bandwidth; removed from Chrome in 2022."
        ] },
        { t: 'callout', kind: 'sde2', title: 'SDE-2 signal', text: "Distinguish the three kinds of head-of-line blocking (HTTP/1.1 per connection; HTTP/2 none at HTTP but TCP-level; HTTP/3 none) and connect the protocol to an architecture choice: terminate HTTP/3 at the CDN, HTTP/2 or gRPC internally, L7 balancing for multiplexed connections." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Assuming one connection per request** when sizing connection pools, rate limits or load balancers. With HTTP/2, thousands of requests ride one connection; limit by requests or streams, not connections.",
          "**L4 load balancing in front of gRPC/HTTP/2.** All requests from a client stick to the one backend that accepted its connection. Use an L7 proxy or client-side balancing.",
          "**Mismatched idle timeouts** between clients, load balancers and servers cause intermittent resets and 502/504 on the first request after idle.",
          "**Keeping HTTP/1.1 optimisations on HTTP/2:** domain sharding, giant sprite sheets. They slow things down.",
          "**Huge cookies.** HPACK helps on a warm connection but the first request and every request on HTTP/1.1 carry them; cookies are also sent for static assets unless you use a cookieless domain or CDN.",
          "**Believing HTTP/3 is automatic.** You must enable UDP/443 on firewalls and load balancers and publish Alt-Svc; test the fallback.",
          "**Sending secrets on 0-RTT** or non-idempotent requests; replay risk.",
          "**Forgetting head-of-line effects of a slow handler.** HTTP/2 multiplexing does not help if the server processes streams from one connection sequentially; ensure the application server handles streams concurrently."
        ] }
      ]
    }
  ],
  takeaways: [
    "HTTP semantics (methods, status codes, caching) are stable; versions 1.1, 2 and 3 differ in how messages are carried: text vs binary frames, TCP vs QUIC, and how many requests share a connection.",
    "HTTP/1.1 reuses connections via keep-alive but serves one request at a time per connection; pipelining failed, so browsers open about six connections per host and sites resorted to sharding and bundling.",
    "HTTP/2 multiplexes streams over one TCP connection and compresses headers with HPACK (static table, dynamic table, Huffman), eliminating HTTP-level head-of-line blocking, but TCP-level blocking remains on lossy paths.",
    "HTTP/3 runs on QUIC over UDP: independent streams (no transport HOL blocking), TLS 1.3 integrated for a 1-RTT setup and optional 0-RTT, connection IDs for migration, QPACK headers.",
    "Browsers discover HTTP/3 via the Alt-Svc header or HTTPS DNS records and fall back to TCP if UDP is blocked; deploy it at the CDN/edge first.",
    "Long-lived multiplexed connections break per-connection load balancing; use L7 or client-side balancing for HTTP/2 and gRPC.",
    "HTTP/1.1 optimisations (domain sharding, spriting) hurt on HTTP/2. Server push is effectively dead.",
    "0-RTT early data is replayable, so accept it only for safe, idempotent requests."
  ],
  interviewQuestions: [
    { q: 'What problem does HTTP/2 solve over HTTP/1.1, and what problem does it not solve?', level: 'SDE-2', hint: 'Multiplexing and header compression vs TCP-level head-of-line blocking.',
      answer: ["Solves HTTP-level head-of-line blocking and connection overhead: many streams multiplexed on one connection, binary framing, HPACK header compression.", "Does not solve TCP head-of-line blocking: a lost segment stalls all streams, so lossy mobile networks can see little or negative benefit.", "Also one congestion window per connection and still needs TLS in browsers.", "HTTP/3 over QUIC addresses the transport-level problem."] },
    { q: 'Explain how QUIC differs from TCP and why it runs over UDP.', level: 'SDE-2', hint: 'Streams, merged handshake, connection IDs, ossification.',
      answer: ["QUIC implements reliability, congestion control and flow control in user space with native independent streams, so loss affects only the stream concerned.", "Integrates TLS 1.3: 1-RTT setup, optional 0-RTT resumption.", "Connection IDs allow migration between networks without reconnecting.", "Runs over UDP because middleboxes only reliably pass TCP and UDP, and TCP is baked into kernels and middleboxes and cannot be evolved quickly."] },
    { q: 'You put an L4 load balancer in front of three gRPC servers, but one server is overloaded while two are idle. Why?', level: 'SDE-2', hint: 'HTTP/2 holds one long-lived connection per client.',
      answer: ["L4 balances connections, and gRPC clients open few long-lived HTTP/2 connections that multiplex all calls, so connection-level balancing yields uneven request load.", "Fix with an L7 proxy (Envoy, Nginx, ALB with gRPC support) that balances per request, or client-side load balancing with service discovery, or periodic connection recycling (max connection age).", "Mention health checks and max concurrent streams."] },
    { q: 'How does HPACK reduce header overhead, and why not just gzip the headers?', level: 'SDE-2', hint: 'Tables plus Huffman; CRIME.',
      answer: ["Static table (61 common headers), a per-connection dynamic table of previously sent headers, and Huffman coding for literals; repeated headers cost a few bytes.", "General-purpose compression of headers mixing secrets and attacker-controlled data leaked secrets through compressed size (CRIME), so HPACK compresses header by header with controlled behaviour.", "Result: after the first request, headers shrink from hundreds of bytes to tens."] },
    { q: 'A mobile app user walks from Wi-Fi to cellular during a download. What happens under HTTP/2 versus HTTP/3?', level: 'SDE-2', hint: 'Connection identity.',
      answer: ["HTTP/2 over TCP: the connection is identified by the address/port 4-tuple, which changes, so the connection breaks and the client must reconnect (DNS, TCP, TLS) and resume the download via range requests.", "HTTP/3: QUIC connection IDs let the connection migrate after path validation, so the transfer continues with at most a brief stall.", "Mention that servers and L4 balancers must route on connection ID for migration to work."] }
  ],
  quiz: [
    { q: 'Your page loads 80 small assets from one origin over HTTP/2 on a network with 3% packet loss. Users report it is slower than the old HTTP/1.1 site that used six connections. What is the best explanation?', options: ['HTTP/2 disables caching', 'One lost TCP segment stalls every stream on the single connection, and there is only one congestion window', 'HPACK compression fails when loss occurs', 'HTTP/2 requires a new handshake for each stream'], answer: 1, explain: "TCP head-of-line blocking applies to all multiplexed streams, and loss shrinks the single connection's cwnd. Six HTTP/1.1 connections contain the damage to a subset of requests. HTTP/3 over QUIC addresses this." },
    { q: 'A site shards assets over static1..static4 domains for HTTP/1.1 and then upgrades to HTTP/2. What is the likely effect?', options: ['Large improvement because there are now 24 connections', 'No effect because browsers coalesce all domains', 'Worse performance than a single origin, since multiplexing is split across several connections with extra DNS and handshakes', 'HTTP/2 requires sharding'], answer: 2, explain: "Sharding defeats multiplexing and HPACK state by splitting traffic over several connections that each pay handshakes and slow start. Connection coalescing can reduce but not reliably eliminate the cost. Consolidate onto fewer origins." },
    { q: 'An internal service is moved from REST/HTTP/1.1 to gRPC behind the same L4 load balancer. Soon one backend gets most traffic. What should you do?', options: ['Switch the balancer to per-request (L7) or use client-side balancing, since HTTP/2 multiplexes all calls over one connection', 'Add more backends', 'Disable keep-alive on the clients permanently', 'Lower the TCP window size'], answer: 0, explain: "An L4 balancer picks a backend per connection; with HTTP/2 a client holds one connection for all calls. Balancing must occur per request. Disabling keep-alive removes HTTP/2's benefits and adds handshake cost." },
    { q: 'A browser first visits a site and uses HTTP/2. A later visit uses HTTP/3. How did the browser learn the server supports HTTP/3?', options: ['It tries UDP on every site first', 'HTTP/3 is announced by the TLS certificate', 'The browser reads it from robots.txt', 'The server advertised it with an Alt-Svc response header (or an HTTPS DNS record)'], answer: 3, explain: "Alt-Svc (for example h3=\":443\"; ma=86400) tells the client an alternative service on UDP. If UDP is blocked the client falls back to TCP. The certificate and robots.txt play no role." },
    { q: 'A request for a payment is sent in QUIC 0-RTT early data and an on-path attacker replays the packet. What is the risk and the standard mitigation?', options: ['None, QUIC prevents replay entirely', 'The client certificate is revealed', 'The server may process the payment twice; accept only safe/idempotent requests in early data or require idempotency keys', 'The connection is downgraded to HTTP/1.1'], answer: 2, explain: "0-RTT data has no replay protection at the protocol level, so servers must treat early data as replayable (reject unsafe methods or dedupe via idempotency keys). It does not reveal certificates or downgrade the protocol." },
    { q: 'You see sporadic 502 errors on the first request after a quiet period for connections going through a load balancer with a 60 s idle timeout to a backend whose keep-alive timeout is 30 s. What is going on?', options: ['The backend closes first and the client sees HTTP/2 push', 'The backend closes idle connections at 30 s while the load balancer still considers them open for 60 s, so its next reused connection is reset; the backend timeout should exceed the load balancer\'s', 'The TLS certificate expires after 60 s', 'DNS TTL is below 60 s'], answer: 1, explain: "Mismatched idle timeouts race: one side reuses a connection the other has already closed, giving a reset and a 502/504. Configure the upstream (backend) idle timeout to be longer than the proxy in front of it, and use connection validation or retries on idempotent requests." }
  ],
  flashcards: [
    { front: 'HTTP/1.1 head-of-line blocking', back: 'Responses on a connection must be returned in request order, so one slow response blocks later ones. Pipelining never worked in practice; browsers open about 6 connections per host.' },
    { front: 'HTTP/2 key features', back: 'Binary framing, multiplexed streams over one connection, HPACK header compression, stream flow control, priorities (now extensible), server push (effectively dead).' },
    { front: 'HPACK in one line', back: 'Static table of 61 headers + per-connection dynamic table + Huffman coding, so repeated headers cost a few bytes.' },
    { front: 'Why does HTTP/2 still have HOL blocking?', back: 'All streams share one TCP connection and TCP delivers an ordered byte stream, so a lost segment stalls every stream until retransmitted.' },
    { front: 'What is QUIC?', back: 'A UDP-based transport with built-in TLS 1.3, independent streams, user-space congestion control and connection IDs; HTTP/3 is HTTP mapped onto QUIC.' },
    { front: 'How do clients discover HTTP/3?', back: 'Via the Alt-Svc response header (h3=":443") or an HTTPS DNS record; they fall back to TCP if UDP is blocked.' },
    { front: 'What is ALPN?', back: 'TLS extension where the client lists application protocols (h2, http/1.1, h3) and the server picks one during the handshake, with no extra round trip.' },
    { front: 'QUIC connection migration', back: 'Connections are identified by connection IDs, not the IP/port 4-tuple, so a device changing networks keeps the connection.' },
    { front: 'Why does HTTP/2 break L4 load balancing balance?', back: 'A client keeps one long-lived connection carrying all requests, so connection-level balancing pins all load on one backend; use L7 or client-side balancing.' },
    { front: 'Domain sharding on HTTP/2', back: 'Counterproductive: splits multiplexing across connections, adds DNS and handshakes, defeats HPACK state.' },
    { front: '0-RTT risk', back: 'Early data can be replayed by an attacker, so only safe/idempotent requests should be accepted in 0-RTT.' }
  ],
  resources: [
    { title: 'HTTP/2 explained', url: 'https://http2-explained.haxx.se', type: 'book', author: 'Daniel Stenberg', why: 'Short, readable free book by the curl author on how and why HTTP/2 works.', free: true },
    { title: 'HTTP/3 explained', url: 'https://http3-explained.haxx.se', type: 'book', author: 'Daniel Stenberg', why: 'Equivalent free book for QUIC and HTTP/3; the best on-ramp before the RFCs.', free: true },
    { title: 'High Performance Browser Networking: HTTP/2', url: 'https://hpbn.co/http2/', type: 'book', author: 'Ilya Grigorik', why: 'Explains multiplexing, flow control and HPACK in the context of browser performance.', free: true },
    { title: 'RFC 9113: HTTP/2', url: 'https://www.rfc-editor.org/rfc/rfc9113', type: 'docs', author: 'IETF', why: 'Authoritative frame, stream and flow-control definitions; read section 5 for streams.', free: true },
    { title: 'RFC 9114: HTTP/3', url: 'https://www.rfc-editor.org/rfc/rfc9114', type: 'docs', author: 'IETF', why: 'How HTTP semantics map onto QUIC streams, and QPACK.', free: true },
    { title: 'How Facebook is bringing QUIC to billions', url: 'https://engineering.fb.com/2020/10/21/networking-traffic/how-facebook-is-bringing-quic-to-billions/', type: 'article', author: 'Meta Engineering', why: 'A real production rollout with measured effects on mobile networks.', free: true }
  ],
  viz: []
});
