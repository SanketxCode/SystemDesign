SDH.addTopic({
  id: 'proxies',
  track: 'networking',
  kind: 'concept',
  title: 'Forward & Reverse Proxies',
  subtitle: 'The middlemen that hide, protect, cache, balance and observe nearly every request on the internet.',
  level: 1,
  minutes: 30,
  importance: 2,
  tags: ['proxy', 'reverse-proxy', 'nginx', 'envoy', 'haproxy', 'caching', 'tls-termination', 'x-forwarded-for'],
  prereqs: ['client-server-model'],
  related: ['load-balancing', 'api-gateway', 'cdn', 'https-tls', 'service-mesh', 'http-evolution', 'caching-fundamentals'],
  summary: "A proxy is a server that forwards requests on behalf of someone else. Forward proxies act for clients (filtering, anonymity, egress control); reverse proxies act for servers (load balancing, TLS termination, caching, routing). Nginx, Envoy and HAProxy are the workhorses, and most 'load balancers', gateways and CDNs are reverse proxies with extra features.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the receptionist and the mail room',
      blocks: [
        { t: 'p', text: "A direct connection between a client and a server is simple, but it means the server sees exactly who the client is, the client sees exactly where the server is, and nobody in the middle can help. Insert an intermediary and you gain a place to **enforce policy, absorb load, cache, translate and observe** without changing either end." },
        { t: 'p', text: "There are two mirror-image roles. Picture a large company. Employees who want to reach the outside world send their requests through the **mail room**, which can block certain destinations, log everything, and send packages under the company's return address. That is a **forward proxy**: it acts *on behalf of clients*. Visitors who want to reach someone inside the company talk to the **receptionist**, who checks who they are, decides which department to forward them to and handles overflow when the lobby is busy. That is a **reverse proxy**: it acts *on behalf of servers*, and the visitor never learns which desk actually handled them." },
        { t: 'callout', kind: 'analogy', title: 'The one-line test', text: "Ask who the proxy works for. If the **client** configured it (or the network forced it on the client) and the server does not know it exists, it is a forward proxy. If the **server's operator** deployed it and the client thinks it is talking to the origin, it is a reverse proxy." },
        { t: 'p', text: "The reverse proxy matters far more in system design, because almost every production architecture puts one in front of the application: it is the thing called a load balancer, an API gateway, an ingress controller, or a CDN edge. Understanding the underlying proxy model lets you reason about all of them ([[load-balancing]], [[api-gateway]], [[cdn]])." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How proxies work',
      blocks: [
        { t: 'diagram', caption: 'Forward proxy (left) acts for clients and may block, log and cache; reverse proxy (right) acts for servers and balances, terminates TLS and caches. The two sides of the internet only see the proxy.', dir: 'LR',
          nodes: [
            { id: 'c1', label: 'Employee laptop', kind: 'client' },
            { id: 'fp', label: 'Forward proxy', kind: 'gateway', sub: 'Squid, corporate egress' },
            { id: 'net', label: 'Internet', kind: 'external' },
            { id: 'c2', label: 'Public client', kind: 'user' },
            { id: 'rp', label: 'Reverse proxy', kind: 'lb', sub: 'Nginx / Envoy / HAProxy' },
            { id: 's1', label: 'App server 1', kind: 'service' },
            { id: 's2', label: 'App server 2', kind: 'service' }
          ],
          edges: [
            { from: 'c1', to: 'fp', label: 'configured proxy' }, { from: 'fp', to: 'net', label: 'source IP = proxy' },
            { from: 'c2', to: 'rp', label: 'thinks it is the origin' }, { from: 'rp', to: 's1' }, { from: 'rp', to: 's2' }
          ],
          groups: [{ label: 'Forward: acts for clients', nodes: ['c1', 'fp'] }, { label: 'Reverse: acts for servers', nodes: ['rp', 's1', 's2'] }] },
        { t: 'h', text: 'Forward proxy' },
        { t: 'p', text: "The client is configured (manually, through a PAC file, or by network policy) to send requests to the proxy, which opens its own connection to the destination. For plain HTTP the client sends the full URL to the proxy (`GET http://example.com/ HTTP/1.1`). For HTTPS the client asks the proxy to open a blind tunnel with the `CONNECT` method; after that, the proxy relays encrypted bytes and cannot read them (unless the organisation deploys TLS inspection with its own root certificate on every device)." },
        { t: 'sequence', caption: 'HTTPS through a forward proxy using CONNECT. The proxy sees the destination host and port but not the encrypted content (without TLS interception).',
          actors: [{ id: 'c', label: 'Client' }, { id: 'p', label: 'Forward proxy' }, { id: 's', label: 'example.com:443' }],
          steps: [
            { from: 'c', to: 'p', text: 'CONNECT example.com:443 HTTP/1.1', note: 'Proxy checks policy: is this destination allowed?' },
            { from: 'p', to: 's', text: 'TCP connect to example.com:443' },
            { from: 'p', to: 'c', text: 'HTTP/1.1 200 Connection Established' },
            { from: 'c', to: 's', text: 'TLS handshake and HTTPS, relayed as opaque bytes', note: 'End-to-end TLS: the proxy cannot read it' },
            { from: 's', to: 'c', text: 'Encrypted response, relayed' }
          ] },
        { t: 'list', ordered: false, items: [
          "**Egress control and security**: allow-list destinations, block malware sites, stop data exfiltration, force all outbound traffic through one auditable choke point. Cloud workloads often use an egress proxy or NAT so third parties see one stable IP to allow-list.",
          "**Anonymity and geo-shifting**: the destination sees the proxy's IP, not the client's (VPNs and commercial proxies).",
          "**Caching**: a shared cache for a whole office saves bandwidth for popular downloads (less common now that most traffic is HTTPS).",
          "**Scraping and crawling**: rotating forward proxies to spread requests across many IPs."
        ] },
        { t: 'h', text: 'Reverse proxy' },
        { t: 'p', text: "Clients resolve a name ([[dns]]) that points at the proxy and connect to it as if it were the origin. The proxy terminates the client's connection, chooses a backend, and opens (or reuses) a **separate connection** to it. Two connections, one logical request. This decoupling is the source of most of its power: the client-facing side can speak HTTP/3 and TLS 1.3 while the backend side speaks plain HTTP/1.1 over a pooled keep-alive connection, and the proxy absorbs slow clients so that backend workers are not tied up trickling bytes to a phone on a bad network (called *request buffering* and *slow-client protection*)." },
        { t: 'table', head: ['Reverse proxy job', 'What it does', 'Why it matters'], rows: [
          ['Load balancing', 'Spreads requests across a pool of backends (round robin, least connections, hashing), with health checks and failover', 'Horizontal scale and no single backend as a point of failure ([[load-balancing]])'],
          ['TLS termination', 'Holds certificates, does handshakes, speaks HTTP to backends', 'One place for certs and ciphers; backends skip crypto ([[https-tls]])'],
          ['Caching', 'Stores responses by URL and headers and serves repeats without touching the backend', 'Cuts latency and origin load; see below'],
          ['Routing', 'Picks a backend by host, path, header or cookie (`/api` to service A, `/static` to storage)', 'One public entry point for many services; basis of gateways and ingress ([[api-gateway]])'],
          ['Compression and protocol translation', 'gzip/brotli, HTTP/3 to clients and HTTP/1.1 to backends, gRPC-Web to gRPC', 'Smaller payloads and modern protocols without app changes ([[http-evolution]])'],
          ['Security shield', 'Hides backend topology, rate limits, WAF rules, request size caps, blocks bad paths', 'First line of defence; limits blast radius of attacks'],
          ['Observability', 'Access logs, metrics and trace headers for every request', 'The best single place to measure latency and errors per route']
        ] },
        { t: 'h', text: 'Transparent (intercepting) proxies' },
        { t: 'p', text: "A **transparent proxy** sits in the network path and intercepts traffic *without the client being configured*. A router redirects port 80 or 443 traffic to the proxy (via policy routing or NAT). Captive portals at hotels and airports, ISP caches, and corporate content filters work this way. Because clients do not know about it, it is hard to authenticate users, it breaks end-to-end encryption unless it performs TLS interception, and it can cause hard-to-diagnose failures. Service meshes use a *kernel-level* variant on purpose: a sidecar proxy (Envoy) intercepts all of a pod's traffic using iptables rules so applications gain mTLS, retries and metrics without code changes ([[service-mesh]])." },
        { t: 'compare', title: 'Forward vs reverse vs transparent', items: [
          { name: 'Forward proxy', pros: ['Controls and audits outbound traffic', 'Hides client identity', 'Shared caching'], cons: ['Clients must be configured (or forced)', 'HTTPS means blind tunnels or intrusive TLS inspection'], useWhen: 'Corporate egress control, anonymity, scraping, or giving a fleet one stable outbound IP.' },
          { name: 'Reverse proxy', pros: ['Balancing, TLS, caching, routing, security for the server side', 'Transparent to clients', 'The foundation of gateways, ingress and CDNs'], cons: ['An extra hop and a potential single point of failure unless run redundantly', 'Misconfiguration affects every service behind it'], useWhen: 'Essentially every production web or API deployment.' },
          { name: 'Transparent proxy', pros: ['No client configuration', 'Can be enforced network-wide'], cons: ['Surprising behaviour, breaks some protocols', 'TLS interception raises security and privacy issues'], useWhen: 'Captive portals, enforced filtering, or mesh sidecars where interception is deliberate.' }
        ] }
      ]
    },
    {
      id: 'tools',
      title: 'The big three: Nginx, HAProxy and Envoy',
      blocks: [
        { t: 'table', head: ['', 'Nginx', 'HAProxy', 'Envoy'], rows: [
          ['Origin and style', 'Event-driven web server that is also a reverse proxy; started as a high-concurrency alternative to Apache', 'Purpose-built, very fast L4/L7 load balancer, famed for stability', 'Cloud-native L7 proxy created at Lyft, a CNCF project; built for service-to-service traffic'],
          ['Strengths', 'Static files, caching, TLS, simple config, huge ecosystem, doubles as web server', 'Maximum balancing performance and observability of connections, stick tables, sophisticated health checks and ACLs', 'Dynamic configuration (xDS APIs), rich telemetry, retries, circuit breaking, outlier detection, HTTP/2 and gRPC first, HTTP/3'],
          ['Config model', 'Static files, reloaded gracefully', 'Static file, reloads without dropping connections', 'Static or fully dynamic from a control plane (Istio, Consul, Contour)'],
          ['Typical role', 'Edge reverse proxy, ingress controller, API cache, static content', 'Front-line TCP/HTTP balancer in front of databases and web fleets', 'Sidecar in a service mesh, edge/gateway proxy, ingress'],
          ['Pick it when', 'You want one familiar tool for TLS, caching and routing', 'You need very high throughput L4/L7 balancing with fine-grained health checks', 'You run many microservices with dynamic membership and need uniform telemetry and resilience policy']
        ], caption: 'Also common: Traefik and Caddy (automatic discovery and certificates), cloud-managed proxies (AWS ALB/NLB, Google Cloud Load Balancing, Azure Application Gateway), and Squid as a classic forward proxy.' },
        { t: 'code', lang: 'text', caption: 'Nginx reverse proxy with TLS termination, load balancing, caching and forwarded headers', code: `upstream app_pool {
    least_conn;
    server 10.0.1.11:8080 max_fails=3 fail_timeout=10s;
    server 10.0.1.12:8080 max_fails=3 fail_timeout=10s;
    keepalive 64;                       # reuse upstream TCP connections
}

proxy_cache_path /var/cache/nginx levels=1:2 keys_zone=api_cache:50m
                 max_size=2g inactive=10m use_temp_path=off;

server {
    listen 443 ssl;
    http2 on;
    server_name shop.example.com;
    ssl_certificate     /etc/ssl/shop.example.com.fullchain.pem;
    ssl_certificate_key /etc/ssl/shop.example.com.key;
    ssl_protocols       TLSv1.2 TLSv1.3;

    location /api/ {
        proxy_pass http://app_pool;
        proxy_http_version 1.1;
        proxy_set_header Connection "";                 # needed for upstream keepalive
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_cache api_cache;
        proxy_cache_valid 200 30s;
        proxy_cache_lock on;                            # coalesce concurrent misses
        proxy_cache_use_stale error timeout updating http_502 http_503;
        proxy_connect_timeout 2s;
        proxy_read_timeout 10s;
    }
}` },
        { t: 'p', text: "Read this config as the whole reverse-proxy story in miniature. `upstream` is the pool and balancing policy with passive health checks. `listen 443 ssl` is TLS termination. `proxy_set_header` lines restore the information the extra hop hides. The cache directives implement shared caching with **request coalescing** (`proxy_cache_lock`: if 500 requests miss on the same key simultaneously, only one goes to the backend, preventing a stampede; see [[cache-pitfalls]]) and **stale-while-failing** (`proxy_cache_use_stale` serves an old copy when the backend is erroring, a cheap resilience gain). The two timeouts are not optional: a proxy without them can let slow backends consume all connections ([[timeouts-load-shedding]])." }
      ]
    },
    {
      id: 'headers',
      title: 'What the proxy hides, and the headers that give it back',
      blocks: [
        { t: 'p', text: "A reverse proxy opens its own connection to the backend, so the backend's TCP peer is the proxy, not the user. Information about the original request must travel in headers:" },
        { t: 'table', head: ['Header', 'Meaning', 'Example'], rows: [
          ['X-Forwarded-For', 'Chain of client and proxy IPs, each hop appends the address it saw', 'X-Forwarded-For: 198.51.100.7, 10.0.0.4'],
          ['X-Forwarded-Proto', 'Scheme the client used (http or https)', 'X-Forwarded-Proto: https'],
          ['X-Forwarded-Host / Host', 'The host the client asked for', 'X-Forwarded-Host: shop.example.com'],
          ['Forwarded (RFC 7239)', 'The standardised form combining the above', 'Forwarded: for=198.51.100.7;proto=https;host=shop.example.com'],
          ['Via', 'Which proxies handled the message (useful for debugging)', 'Via: 1.1 edge-proxy'],
          ['PROXY protocol (HAProxy)', 'A small prefix line sent on the TCP connection itself carrying original addresses, for non-HTTP traffic or TLS passthrough', 'PROXY TCP4 198.51.100.7 10.0.0.4 51234 443']
        ] },
        { t: 'callout', kind: 'warn', title: 'X-Forwarded-For is only as trustworthy as the first proxy you control', text: "Clients can send their own `X-Forwarded-For: 1.2.3.4`, and each hop appends. If your rate limiter or audit log reads the **left-most** value, an attacker simply spoofs it. Take the right-most address your own trusted proxies appended (count back by the number of trusted hops), or have the outermost proxy discard incoming forwarded headers and set fresh ones. Mistakes here defeat IP-based rate limiting ([[rate-limiting-algorithms]]) and geo-blocking." },
        { t: 'p', text: "Also remember **hop-by-hop headers** (`Connection`, `Keep-Alive`, `Transfer-Encoding`, `Upgrade`): they describe one connection, not the end-to-end message, and proxies must not blindly forward them. WebSockets are the famous exception: the proxy has to be told explicitly to pass the `Upgrade` and `Connection: upgrade` headers, or the handshake fails ([[realtime-comms]])." }
      ]
    },
    {
      id: 'caching',
      title: 'Caching in a proxy',
      blocks: [
        { t: 'p', text: "A shared cache in a proxy (or CDN) is the most cost-effective performance tool in a web architecture. It works from HTTP's own rules, so the origin controls it with headers:" },
        { t: 'code', lang: 'text', code: `HTTP/1.1 200 OK
Cache-Control: public, max-age=60, s-maxage=300, stale-while-revalidate=30, stale-if-error=600
ETag: "v42-a1b2c3"
Vary: Accept-Encoding, Accept-Language
Content-Type: application/json

# Later, the cache revalidates cheaply:
GET /api/products/42 HTTP/1.1
If-None-Match: "v42-a1b2c3"

HTTP/1.1 304 Not Modified` },
        { t: 'list', ordered: false, items: [
          "**`max-age`** is for any cache including the browser; **`s-maxage`** overrides it for *shared* caches (proxies, CDNs). `private` forbids shared caching (per-user data), `no-store` forbids storing at all, `no-cache` means store but revalidate every time.",
          "**`ETag` plus `If-None-Match`** (or `Last-Modified` plus `If-Modified-Since`) let a cache confirm its copy is still valid with a tiny 304 instead of re-downloading the body.",
          "**`Vary`** says which request headers change the response. A cache keyed only on the URL would serve a French page to an English reader; `Vary: Accept-Language` makes the cache key include that header. Over-broad `Vary` (for example `Vary: Cookie`) destroys the hit rate.",
          "**`stale-while-revalidate` and `stale-if-error`** serve a stale copy while refreshing in the background or while the origin is down: free latency and resilience.",
          "**Never cache personalised responses in a shared cache** without `private` or a correct `Vary`, or one user's data may be served to another. This is a real, recurring class of security incident."
        ] },
        { t: 'p', text: "Cache keys, invalidation, purging and hit-ratio engineering are covered in [[caching-fundamentals]] and [[cdn]]; the proxy-specific point is that you can cache *at the reverse proxy in front of your own app* even without a CDN, which smooths read-heavy spikes for a few lines of config." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and failure modes',
      blocks: [
        { t: 'table', head: ['Concern', 'Detail', 'Mitigation'], rows: [
          ['Extra hop', 'Adds a network round trip and a parse step; usually sub-millisecond to a few ms inside a data centre', 'Keep it close to backends; reuse upstream connections; avoid chaining many proxies'],
          ['Single point of failure', 'If the only proxy dies, everything behind it is unreachable', 'Run several behind DNS, anycast, a cloud LB or VRRP/keepalived; test failover'],
          ['Throughput bottleneck', 'All traffic and TLS work funnels through it; connection limits and file descriptors', 'Scale horizontally; tune worker processes and file limits; offload TLS to hardware or the edge'],
          ['Config blast radius', 'One bad route or regex can break every service', 'Config review, staged rollout, config tests, canary the proxy tier, fast rollback'],
          ['Timeout and retry stacks', 'Client, CDN, proxy and app each add timeouts and retries; they multiply (3 layers x 3 tries = 27 attempts)', 'Budget timeouts so inner < outer, retry in one layer only, retry only idempotent calls ([[retries-backoff-jitter]])'],
          ['Hidden state', 'Caches, connection pools and sticky sessions in the proxy affect behaviour', 'Observe hit ratios; prefer stateless backends ([[stateless-vs-stateful]])'],
          ['Header trust', 'Spoofable X-Forwarded-* headers', 'Overwrite at the edge; trust only known proxy addresses']
        ] },
        { t: 'callout', kind: 'tip', title: 'Proxy, load balancer, gateway: how the words relate', text: "All three are reverse proxies. A **load balancer** specialises in spreading traffic and health checking (L4 or L7). An **API gateway** adds API concerns: authentication, rate limiting, request transformation, versioning and developer-facing features ([[api-gateway]]). A **CDN** is a geographically distributed fleet of caching reverse proxies. An **ingress controller** is a reverse proxy configured from Kubernetes objects. A **service mesh sidecar** is a proxy next to every service instance. Same machinery, different default features and where it is deployed." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Almost every web company** runs Nginx, HAProxy or Envoy (or a managed equivalent) at the edge. Cloud load balancers such as AWS ALB are managed L7 reverse proxies; NLB is an L4 balancer.",
          "**Kubernetes ingress**: Ingress and Gateway API resources are implemented by controllers built on Nginx, Envoy (Contour, Emissary, Istio gateways), HAProxy or Traefik.",
          "**Service meshes** (Istio, Linkerd, Consul Connect) deploy a proxy next to each workload; Envoy is the data plane in Istio. Retries, timeouts, mTLS and telemetry become infrastructure instead of library code ([[service-mesh]]).",
          "**CDNs** (Cloudflare, Fastly, CloudFront, Akamai) are global reverse proxy networks with cache and security features ([[cdn]]).",
          "**Corporate networks** use forward proxies (Squid and commercial secure web gateways) to enforce egress policy; cloud teams use NAT gateways or egress proxies to give third-party allow-lists a fixed IP.",
          "**Database proxies**: PgBouncer and ProxySQL pool connections and route reads and writes; Envoy and HAProxy also front TCP services. The proxy idea applies to any protocol, not just HTTP."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: forward vs reverse proxy', text: "\"A forward proxy sits in front of clients and sends requests on their behalf, so the server sees the proxy's address; it is used for egress control, filtering, anonymity and shared caching. A reverse proxy sits in front of servers: clients think they are talking to the origin, while the proxy terminates TLS, load balances across backends, caches, routes by path or host, and shields the servers. Nginx, HAProxy and Envoy are the common ones, and load balancers, API gateways, ingress controllers and CDN edges are all reverse proxies with different feature sets.\"" },
        { t: 'h', text: 'Where proxies show up in designs' },
        { t: 'list', ordered: false, items: [
          "Draw a reverse proxy / load balancer in every design: it is how you justify horizontal scaling, health checks and zero-downtime deploys.",
          "**Cache in front of an origin** for read-heavy systems (news, product pages, URL redirects).",
          "**Rate limiting and auth at the edge** (gateway) so backends are protected and simple ([[rate-limiting-algorithms]], [[api-gateway]]).",
          "**Service mesh sidecars** when asked how services get mTLS and retries uniformly.",
          "**Egress proxy** when a design needs a stable outbound IP for partner allow-lists (webhook senders, crawlers: see [[webhooks]])."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What interviewers probe', text: "\"How does the backend know the client IP?\" (forwarded headers and how to trust them); \"what happens when the proxy fails?\" (redundant pairs, health checks, DNS or anycast); \"how do you avoid the proxy being a bottleneck?\" (scale out, L4 in front of L7, offload TLS); \"what is the difference between L4 and L7 proxying?\" (L4 forwards connections by IP and port, cheaper but blind; L7 understands HTTP and can route by content, at higher cost; see [[load-balancing]]); \"which layer retries?\"." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Trusting the left-most X-Forwarded-For** for rate limits or access control.",
          "**Forgetting WebSocket upgrade headers** and wondering why connections fail only behind the proxy; also idle timeouts (default 60 s in many proxies) killing quiet connections.",
          "**Default body-size and header-size limits** causing mysterious 413 or 431 errors for large uploads or big cookies.",
          "**No upstream keep-alive**: every request opens a fresh backend connection, burning ports (TIME_WAIT, see [[tcp-udp]]) and latency.",
          "**Caching authenticated responses** in a shared cache, leaking data between users. Mark them `private` or `no-store`.",
          "**Stacked retries** at CDN, proxy and client multiply load during an incident and turn a brownout into an outage.",
          "**Health checks that only test the proxy's TCP port**, not the app. Check a real endpoint that exercises dependencies lightly, and distinguish liveness from readiness.",
          "**DNS caching inside the proxy.** Nginx resolves upstream hostnames at startup unless configured otherwise; if backend IPs change (for example a cloud load balancer), the proxy keeps sending to stale addresses ([[dns]]).",
          "**Single proxy instance** presented as 'highly available'."
        ] }
      ]
    }
  ],
  takeaways: [
    "A forward proxy acts for clients (egress control, anonymity, filtering); a reverse proxy acts for servers (balancing, TLS termination, caching, routing, protection). Ask who the proxy works for.",
    "Load balancers, API gateways, ingress controllers, CDN edges and service-mesh sidecars are all reverse proxies with different feature sets and placement.",
    "A reverse proxy terminates the client connection and opens a separate one to the backend, which enables protocol translation, connection pooling and slow-client protection, and also hides the client IP unless forwarded headers or PROXY protocol are used.",
    "X-Forwarded-For is spoofable: trust only values appended by your own proxies, and overwrite incoming forwarded headers at the edge.",
    "HTTPS through a forward proxy uses CONNECT to create a blind tunnel; reading the content requires TLS interception with a locally trusted root.",
    "Shared caches obey Cache-Control (s-maxage, private, no-store), ETag revalidation and Vary; request coalescing and stale-if-error give stampede protection and resilience.",
    "Nginx is the versatile web server and proxy, HAProxy the high-performance balancer, Envoy the dynamically configured, telemetry-rich proxy for service meshes.",
    "A proxy tier needs redundancy, timeout budgets, health checks that test real readiness and a careful configuration rollout, since it is both a single point of failure and a blast-radius multiplier."
  ],
  interviewQuestions: [
    { q: 'What is the difference between a forward proxy and a reverse proxy? Give an example of each.', level: 'SDE-2', hint: 'Who is it working for, and who is aware of it?',
      answer: ["Forward proxy represents clients: the client is configured to use it, the server sees the proxy IP; examples are Squid for corporate egress filtering, a VPN or a NAT/egress proxy giving a stable outbound IP.", "Reverse proxy represents servers: clients think it is the origin; examples are Nginx, HAProxy, Envoy, AWS ALB and CDN edges doing load balancing, TLS termination, caching and routing.", "HTTPS through a forward proxy uses CONNECT tunnels; reverse proxies terminate TLS themselves."] },
    { q: 'Your backend logs show every request coming from the same few IPs. How do you get the real client IP, and how do you avoid spoofing?', level: 'SDE-2', hint: 'Forwarded headers and trust boundaries.',
      answer: ["The proxy is the TCP peer, so pass the original address in X-Forwarded-For/Forwarded, or PROXY protocol for L4.", "The edge proxy should discard any client-supplied forwarded headers and set its own; internal hops append.", "The backend takes the right-most address added by a trusted hop (count trusted proxies) or uses a real_ip module with a trusted-proxies list.", "Never rate limit or authorise on the left-most value."] },
    { q: 'Where would you place caching in a read-heavy API and how would you control it?', level: 'SDE-2', hint: 'Cache-Control, s-maxage, Vary, ETag.',
      answer: ["Browser cache, CDN or reverse proxy cache, then the application cache (Redis), then the database.", "Control with Cache-Control (public, s-maxage for shared caches, private for per-user data), ETag/If-None-Match revalidation, correct Vary.", "Use request coalescing and stale-while-revalidate / stale-if-error to prevent stampedes and survive origin errors.", "Be explicit about invalidation: short TTLs, versioned URLs, or purge APIs."] },
    { q: 'You introduce an Nginx reverse proxy in front of your service and now see sporadic 502s and port exhaustion. What do you check?', level: 'SDE-2', hint: 'Upstream connections and timeouts.',
      answer: ["Upstream keep-alive disabled, so each request opens a new TCP connection and leaves TIME_WAIT sockets; enable `keepalive` with HTTP/1.1 and an empty Connection header.", "Idle timeout mismatch: the backend closes keep-alive connections before the proxy does; set the backend timeout longer.", "Health checks and timeouts (connect, read), worker connection and file descriptor limits.", "Check whether the backend is overloaded or restarting; add retries only for idempotent requests."] },
    { q: 'Compare Nginx, HAProxy and Envoy and say when you would choose each.', level: 'SDE-2', hint: 'Static edge vs balancer vs dynamic mesh.',
      answer: ["Nginx: edge reverse proxy and web server, TLS, caching, simple config; good default for ingress and static content.", "HAProxy: very high-performance L4/L7 balancing with rich health checks and stick tables; strong in front of web fleets and TCP services.", "Envoy: dynamic configuration via xDS, deep telemetry, retries and circuit breaking, gRPC and HTTP/2 first; the standard sidecar for meshes and modern gateways.", "In managed clouds you often use ALB/NLB or CDN instead of running these yourself."] }
  ],
  quiz: [
    { q: 'A company wants all employee web traffic to pass through a checkpoint that blocks malware sites and logs destinations, while the destination sites see one corporate IP. Which is the right tool?', options: ['A reverse proxy in front of each destination', 'A forward proxy configured on employee devices', 'A DNS round-robin record', 'A CDN edge'], answer: 1, explain: "Egress control and a shared outbound identity are forward-proxy jobs: it acts for clients. A reverse proxy protects servers you operate, which these destinations are not." },
    { q: 'Behind your reverse proxy, the rate limiter keys on the left-most X-Forwarded-For value. A bot starts sending requests with a random X-Forwarded-For per request. What happens?', options: ['Nothing, the proxy removes the header', 'The limiter becomes stricter', 'The bot evades the limit because it controls the value being used as the key', 'The bot is blocked by TLS'], answer: 2, explain: "Clients can send arbitrary forwarded headers; each proxy only appends. Use the address your trusted edge proxy observed (right-most trusted hop) or have the edge overwrite the header." },
    { q: 'Your API returns personalised account data and a team adds a shared proxy cache with Cache-Control: public, max-age=60 by mistake. What is the most serious consequence?', options: ['Slightly slower responses', 'Cache hit ratio will be 100%', 'The proxy will refuse to start', 'One user may receive another user\'s cached response'], answer: 3, explain: "A shared cache keys on URL (and Vary headers), so if two users request the same URL, the second may be served the first's private data. Personalised responses need private or no-store, or a Vary that distinguishes users." },
    { q: 'Your site works over HTTPS directly but WebSocket connections fail when going through Nginx. What is the most likely missing configuration?', options: ['Forwarding the Upgrade and Connection headers and using HTTP/1.1 to the upstream', 'A larger cache zone', 'Setting X-Forwarded-For', 'Enabling gzip'], answer: 0, explain: "Upgrade and Connection are hop-by-hop headers that proxies do not forward by default, so the WebSocket handshake never reaches the backend as an upgrade request. Configure proxy_http_version 1.1 and pass the Upgrade headers; also raise idle read timeouts." },
    { q: 'A proxy in front of 4 backends keeps a long-lived HTTP/2 connection from one big client. The load looks unbalanced. Which feature of the proxy would help?', options: ['L4 balancing by client IP', 'L7 balancing that distributes each request (stream) across backends', 'A longer TCP keepalive', 'Disabling TLS'], answer: 1, explain: "With multiplexed connections a per-connection decision pins all requests to one backend. An L7 proxy that understands HTTP/2 can pick a backend for every request." },
    { q: 'A client behind a corporate forward proxy visits https://bank.example. Without TLS interception, what can the proxy see?', options: ['The full URL path and body', 'Nothing at all, including the destination', 'The destination host and port from CONNECT, and the amount of data, but not the content', 'Only the cookies'], answer: 2, explain: "CONNECT reveals the host:port the client wants to tunnel to, then bytes are end-to-end encrypted. Seeing paths or bodies requires the organisation to intercept TLS using a root certificate installed on the client." }
  ],
  flashcards: [
    { front: 'Forward proxy vs reverse proxy', back: 'Forward acts for clients (client configured, server sees the proxy). Reverse acts for servers (client thinks it is the origin): balancing, TLS termination, caching, routing.' },
    { front: 'What is a transparent proxy?', back: 'A proxy that intercepts traffic via network routing without client configuration (captive portals, ISP caches, mesh sidecars via iptables).' },
    { front: 'HTTP CONNECT method', back: 'Asks a forward proxy to open a TCP tunnel to host:port, used for HTTPS; the proxy then relays opaque encrypted bytes.' },
    { front: 'X-Forwarded-For', back: 'Header listing client and proxy IPs, appended per hop. Spoofable by clients, so trust only addresses added by your own proxies.' },
    { front: 'PROXY protocol', back: 'A prefix on the TCP stream (from HAProxy) carrying original client and server addresses, for L4 proxies and non-HTTP traffic.' },
    { front: 'Nginx vs HAProxy vs Envoy', back: 'Nginx: web server + versatile edge proxy and cache. HAProxy: high-performance L4/L7 balancer. Envoy: dynamic xDS-configured proxy with rich telemetry for meshes.' },
    { front: 's-maxage', back: 'Cache-Control directive setting freshness for shared caches (proxies, CDNs), overriding max-age there; private data should use private or no-store.' },
    { front: 'Vary header', back: 'Lists request headers that affect the response so caches include them in the key (for example Accept-Encoding). Over-broad Vary reduces hit rate.' },
    { front: 'proxy_cache_lock / request coalescing', back: 'On a miss only one request fetches from the origin while others wait for the result, preventing a thundering herd.' },
    { front: 'Why can a reverse proxy protect slow-client scenarios?', back: 'It buffers the whole request or response with the client over a slow link and talks to the backend quickly, freeing backend workers.' },
    { front: 'Load balancer vs API gateway vs CDN', back: 'All are reverse proxies: LB distributes traffic and health checks; gateway adds auth, rate limits, transformation; CDN is a geographically distributed caching proxy fleet.' }
  ],
  resources: [
    { title: 'takeUforward: Forward vs reverse proxy with request flow', url: 'https://takeuforward.org/blogs/system-design/forward-vs-reverse-proxy-servers-with-request-flow', type: 'article', author: 'takeUforward', why: 'Starts from the one-line difference (a forward proxy represents clients, a reverse proxy represents servers) and traces a request through both.', free: true },
    { title: 'Nginx Beginner\'s Guide', url: 'https://nginx.org/en/docs/beginners_guide.html', type: 'docs', author: 'nginx.org', why: 'Official walkthrough of serving static content and proxying requests with the config you saw above.', free: true },
    { title: 'What is Envoy?', url: 'https://www.envoyproxy.io/docs/envoy/latest/intro/what_is_envoy', type: 'docs', author: 'Envoy project', why: 'Explains the design goals of a modern L7 proxy: out-of-process architecture, dynamic config, observability.', free: true },
    { title: 'HAProxy: The Reliable, High Performance TCP/HTTP Load Balancer', url: 'https://www.haproxy.org/', type: 'docs', author: 'HAProxy project', why: 'Home of the documentation and configuration manual; read the section on health checks and stick tables.', free: true },
    { title: 'MDN: Proxy servers and tunneling', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Proxy_servers_and_tunneling', type: 'docs', author: 'MDN', why: 'Clear beginner definitions of forward, reverse and tunnelling proxies, CONNECT and the forwarding headers.', free: true },
    { title: 'RFC 9111: HTTP Caching', url: 'https://www.rfc-editor.org/rfc/rfc9111', type: 'docs', author: 'IETF', why: 'The authoritative rules for shared caches, Cache-Control directives and validation.', free: true }
  ],
  viz: []
});
