SDH.addTopic({
  id: 'dns',
  track: 'networking',
  kind: 'concept',
  title: 'DNS',
  subtitle: 'The internet\'s distributed, heavily cached phone book, and the quiet reason half of all outages and "it works on my machine" mysteries happen.',
  level: 1,
  minutes: 35,
  importance: 3,
  tags: ['dns', 'ttl', 'caching', 'geodns', 'load-balancing', 'failover', 'anycast', 'resolver'],
  prereqs: ['client-server-model'],
  related: ['tcp-udp', 'load-balancing', 'cdn', 'multi-region-architecture', 'service-discovery', 'https-tls', 'disaster-recovery'],
  summary: "DNS maps names to addresses through a hierarchy of delegated authoritative servers, fronted by recursive resolvers and layers of TTL-based caches. Understanding the resolution path, record types and caching explains DNS load balancing, GeoDNS, failover and why changes take time to take effect.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: a phone book nobody owns',
      blocks: [
        { t: 'p', text: "Machines route packets by IP address, but people remember names. Early on, a single file (`HOSTS.TXT`) listing every name and address was copied around by hand. That stops working when thousands of organisations add and change machines every day: the file is always stale, one server serves everybody, and name collisions are inevitable. DNS (the Domain Name System, designed in the early 1980s) replaced it with a **hierarchical, delegated and cached** database." },
        { t: 'p', text: "*Hierarchical* means names are read right to left: `shop.example.com.` is `shop` inside `example` inside `com` inside the root (the trailing dot). *Delegated* means each level only needs to know who is responsible for the level below: the root knows who runs `.com`, the `.com` servers know who runs `example.com`, and example.com's own name servers know the actual addresses. *Cached* means answers are remembered for a time chosen by the owner, so the vast majority of lookups never travel the full path." },
        { t: 'callout', kind: 'analogy', title: 'Asking for directions', text: "You ask a local clerk (your resolver) for a person's address. The clerk does not know, so they call the national directory (root), which says \"for .com ask this office.\" That office says \"for example.com ask this desk.\" The desk gives the address. The clerk writes it on a sticky note (cache) and answers the next person who asks without making any calls, until the note expires." },
        { t: 'p', text: "What breaks without DNS-style indirection? Hard-coded IP addresses mean you can never move a server, add capacity or fail over without shipping new clients. A name is a level of indirection you control: change what the name points to and, after caches expire, traffic follows. That makes DNS the **first and cheapest traffic-steering mechanism** in every architecture, from a single site to multi-region failover ([[multi-region-architecture]])." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How resolution works',
      blocks: [
        { t: 'h', text: 'The actors' },
        { t: 'list', ordered: false, items: [
          "**Stub resolver**: the tiny client library in your OS or browser. It asks one configured recursive resolver and trusts the answer.",
          "**Recursive resolver** (also called a caching resolver): run by your ISP, your company, or a public service (such as 1.1.1.1 or 8.8.8.8). It does the legwork of walking the hierarchy on your behalf and caches what it learns for everyone who uses it.",
          "**Root servers**: the top of the hierarchy. There are 13 named root server identities (a through m); each is served by many machines worldwide via **anycast**, where the same IP is announced from many locations and each client reaches the nearest.",
          "**TLD servers**: authoritative for top-level domains (`.com`, `.org`, `.in`). They hold delegations (NS records) for every domain registered under them.",
          "**Authoritative servers**: hold the real records for a zone such as `example.com`. You run these yourself or, far more commonly, use a managed DNS provider (Route 53, Cloudflare DNS, Google Cloud DNS, NS1)."
        ] },
        { t: 'h', text: 'The full path for a cold cache' },
        { t: 'p', text: "Suppose your laptop looks up `shop.example.com` and nothing is cached anywhere. The recursive resolver does **iterative** queries: it asks each server in turn and is *referred* to the next one, until it gets an authoritative answer. Your laptop's own query to the resolver is **recursive** (\"please get me the final answer\")." },
        { t: 'sequence', caption: 'Cold-cache resolution of shop.example.com. Every response carries a TTL; the resolver caches each one (the NS referrals as well as the final A record).',
          actors: [{ id: 'c', label: 'Browser / stub' }, { id: 'r', label: 'Recursive resolver' }, { id: 'root', label: 'Root server' }, { id: 'tld', label: '.com TLD server' }, { id: 'auth', label: 'example.com auth NS' }],
          steps: [
            { from: 'c', to: 'r', text: 'A shop.example.com ? (recursion desired)' },
            { from: 'r', to: 'root', text: 'A shop.example.com ?' },
            { from: 'root', to: 'r', text: 'Referral: .com NS = a.gtld-servers.net ... (+ glue IPs)', note: 'Root does not know the answer, only who is responsible for .com' },
            { from: 'r', to: 'tld', text: 'A shop.example.com ?' },
            { from: 'tld', to: 'r', text: 'Referral: example.com NS = ns1.example-dns.net ...', note: 'Delegation records, typically TTL of about 2 days' },
            { from: 'r', to: 'auth', text: 'A shop.example.com ?' },
            { from: 'auth', to: 'r', text: 'Answer: 203.0.113.10, TTL 300 (aa flag)', note: 'aa = authoritative answer' },
            { from: 'r', to: 'c', text: '203.0.113.10, TTL 300', note: 'Cached by resolver, OS and browser for up to the TTL' }
          ] },
        { t: 'viz', id: 'dns-resolution', caption: 'Resolve a name step by step. Toggle which caches are warm, change TTLs, and watch how many round trips each path costs and how stale an answer can be after a record changes.' },
        { t: 'p', text: "Notice what each answer type is. A **referral** says \"I am not authoritative, ask these name servers\" and arrives with **glue** (the IP addresses of those name servers, needed when the name server's own name lies inside the zone it serves, which would otherwise be circular). A **final answer** from an authoritative server has the `aa` flag. A name that does not exist yields `NXDOMAIN`, a name with no record of the asked type yields `NOERROR` with an empty answer (`NODATA`), and both are cached too (**negative caching**, with the duration taken from the zone's SOA record)." },
        { t: 'code', lang: 'text', caption: 'dig +trace shop.example.com (heavily trimmed, illustrative addresses and TTLs)', code: `.                      518400  IN  NS   a.root-servers.net.
 ... (13 root NS records) ...
;; Received from a.root-servers.net

com.                   172800  IN  NS   a.gtld-servers.net.
 ... (13 .com NS records) ...
;; Received from a.gtld-servers.net

example.com.           172800  IN  NS   ns1.example-dns.net.
example.com.           172800  IN  NS   ns2.example-dns.net.
;; Received from the .com servers

shop.example.com.      300     IN  A    203.0.113.10
;; Received from ns1.example-dns.net (203.0.113.53)` },
        { t: 'p', text: "The first number after the name is the TTL in seconds: the root's NS set lives for days, the delegation to your zone for about two days, and your own A record for 5 minutes. Plain `dig shop.example.com` against a resolver shows the TTL *counting down* on repeated queries, because the resolver is serving the answer from its cache." },
        { t: 'h', text: 'On the wire' },
        { t: 'p', text: "A classic DNS query is a single UDP datagram to port 53 (a 12-byte header plus the question), and the answer comes back in one datagram. Historically responses were limited to 512 bytes; EDNS0 raised that, and resolvers typically advertise a buffer near 1232 bytes to avoid IP fragmentation. If an answer is truncated the server sets the `TC` flag and the client retries over **TCP** on port 53. Encrypted transports exist for the stub-to-resolver hop: DNS over TLS (port 853) and DNS over HTTPS. The UDP-first design is a textbook use of the trade-off in [[tcp-udp]]: one tiny question, one tiny answer, no handshake." }
      ]
    },
    {
      id: 'records',
      title: 'Record types you must know',
      blocks: [
        { t: 'table', head: ['Type', 'Maps', 'Example', 'Notes'], rows: [
          ['A', 'name to IPv4 address', 'shop.example.com. 300 IN A 203.0.113.10', 'Several A records on one name gives several addresses (round-robin DNS).'],
          ['AAAA', 'name to IPv6 address', 'shop.example.com. 300 IN AAAA 2001:db8::10', 'Clients prefer IPv6 if it connects.'],
          ['CNAME', 'name to another name (alias)', 'www.example.com. IN CNAME shop.example.com.', 'Cannot coexist with other records at the same name, so it cannot sit at the zone apex (example.com itself).'],
          ['NS', 'zone to its authoritative servers', 'example.com. IN NS ns1.example-dns.net.', 'Delegation; set at the registrar/parent and in the zone.'],
          ['MX', 'domain to mail servers', 'example.com. IN MX 10 mail.example.com.', 'Lower preference number is tried first.'],
          ['TXT', 'free-form text', 'example.com. IN TXT "v=spf1 include:_spf.example.net -all"', 'SPF, DKIM, domain verification, ACME challenges.'],
          ['SRV', 'service to host + port + weight', '_sip._tcp.example.com. IN SRV 10 60 5060 sip1.example.com.', 'Used by service discovery systems such as Consul DNS and Kubernetes headless services.'],
          ['PTR', 'IP to name (reverse DNS)', '10.113.0.203.in-addr.arpa. IN PTR shop.example.com.', 'Mail servers and logs use it.'],
          ['SOA', 'zone metadata', 'serial, refresh, retry, expire, negative-cache TTL', 'The last field governs how long NXDOMAIN answers are cached.'],
          ['CAA', 'which CAs may issue certificates', 'example.com. IN CAA 0 issue "letsencrypt.org"', 'Checked by CAs before issuing; see [[https-tls]].']
        ], caption: 'Zone-file style. The number after the name is the TTL in seconds, IN is the class.' },
        { t: 'h', text: 'The apex problem and ALIAS records' },
        { t: 'p', text: "You want `example.com` (no `www`) to point at a CDN or load balancer whose address changes, so you would use a CNAME. The DNS standard forbids a CNAME at the apex because the apex must also carry SOA, NS and often MX records, and a CNAME means \"this name is an alias for another name and has nothing else.\" Providers work around this with **ALIAS / ANAME / CNAME flattening** or, in AWS Route 53, an **alias record**: the authoritative server resolves the target itself and answers with plain A records, so clients never see a CNAME." }
      ]
    },
    {
      id: 'caching',
      title: 'Caching layers and TTL',
      blocks: [
        { t: 'p', text: "A single browser navigation may consult up to five DNS caches, each honouring (or sometimes ignoring) the TTL:" },
        { t: 'diagram', caption: 'A lookup stops at the first layer that holds a fresh answer. Every layer below can hold a stale value for up to the TTL, which is why a change cannot be pushed everywhere at once.', dir: 'LR',
          nodes: [
            { id: 'app', label: 'App / language runtime', kind: 'client', sub: 'JVM, Go, Node caches' },
            { id: 'br', label: 'Browser DNS cache', kind: 'cache', sub: 'about 1 min' },
            { id: 'os', label: 'OS stub resolver', kind: 'cache', sub: 'systemd-resolved, mDNSResponder' },
            { id: 'rec', label: 'Recursive resolver', kind: 'dns', sub: 'ISP / public, shared by many users' },
            { id: 'auth', label: 'Authoritative servers', kind: 'dns', sub: 'source of truth' }
          ],
          edges: [{ from: 'app', to: 'br', label: 'miss' }, { from: 'br', to: 'os', label: 'miss' }, { from: 'os', to: 'rec', label: 'miss' }, { from: 'rec', to: 'auth', label: 'miss (iterative)' }] },
        { t: 'list', ordered: false, items: [
          "**TTL is the owner's promise** about how long an answer may be reused. Short TTL (30-60 s) means fast change and more query load and latency; long TTL (hours to a day) means low load and slow change.",
          "**Resolvers may clamp TTLs**: some enforce a minimum (to protect themselves) or maximum, and a few ignore TTL on purpose. You cannot rely on exact expiry.",
          "**Applications often cache on their own.** Historically the JVM could cache successful lookups for a long time depending on configuration and security manager settings; long-running services that resolve a hostname once at startup and hold the IP never see the change at all. Check how your HTTP client and connection pool re-resolve.",
          "**Negative answers are cached** (NXDOMAIN uses the SOA minimum). If you query a name before creating the record, the resolver may remember \"does not exist\" for a while after you create it."
        ] },
        { t: 'h', text: 'Why DNS "propagation" is slow (and why the word is misleading)' },
        { t: 'p', text: "Nothing is actually pushed anywhere. When you edit a record at your authoritative server, the new value is available there immediately. What is slow is **expiry of copies**: every resolver that fetched the old record keeps serving it until its own TTL runs out. Each cache began its countdown at a different moment, so for up to one TTL, different users see different answers. Changing **name servers** is slower still because the delegation lives in the parent zone (`.com`) with a TTL of about two days, and the registry publishes updates on its own schedule." },
        { t: 'callout', kind: 'tip', title: 'The migration playbook', text: "To move a service safely: (1) lower the TTL to 60 s at least one old-TTL ahead of the change, (2) switch the record, (3) keep the old endpoint serving until traffic drains, because stragglers will linger, (4) raise the TTL back afterwards. Lowering the TTL only helps for caches that fetch it after you lowered it, which is why step 1 must happen a full old TTL beforehand." }
      ]
    },
    {
      id: 'traffic-steering',
      title: 'DNS as a traffic-steering tool',
      blocks: [
        { t: 'p', text: "Because the authoritative server decides the answer at query time, it can make the answer depend on who is asking, whether backends are healthy, and a weighting. This is the cheapest form of global load balancing, and the first layer in front of [[load-balancing]]." },
        { t: 'compare', title: 'DNS-based routing policies', items: [
          { name: 'Round-robin / multi-value', pros: ['Zero configuration: return several A records and clients try them', 'Works with any provider'], cons: ['No health awareness unless the provider checks and removes dead IPs', 'Clients choose which address to use, so distribution is uneven', 'A dead address is retried until TTL expiry'], useWhen: 'Crude spreading across a small number of already-redundant endpoints, such as multiple load balancer IPs.' },
          { name: 'Weighted', pros: ['Send 5% of traffic to a new region or version for canarying', 'Gradual migrations'], cons: ['Weights apply to queries, not requests; a resolver serving 100k users counts as one asker', 'Slow to adjust because of TTL'], useWhen: 'Canary or gradual cutover between two stacks.' },
          { name: 'Latency or geolocation (GeoDNS)', pros: ['Answer with the region closest to the resolver (latency-based) or in a given country (geo)', 'Data residency routing'], cons: ['The authoritative server sees the resolver\'s IP, not the user\'s; users of a distant public resolver get a wrong region (mitigated by EDNS Client Subnet)', 'Needs accurate IP geolocation data'], useWhen: 'Multi-region apps and legal or data-residency requirements.' },
          { name: 'Health-checked failover', pros: ['Provider probes the primary; if unhealthy, answers switch to a standby', 'Active-passive disaster recovery with no client changes'], cons: ['Detection time plus TTL (plus clients that ignore TTL) adds up to minutes of impact', 'Standby must be warm and capacity-ready'], useWhen: 'Region-level failover as a backstop; pair with a lower TTL (30-60 s) on the failover record.' }
        ] },
        { t: 'p', text: "A concrete example: Route 53 supports simple, weighted, latency-based, failover, geolocation, geoproximity and multivalue answer policies, with health checks that probe an endpoint from several locations and mark a record unhealthy so it stops being returned. Cloudflare, NS1 and Google Cloud DNS offer comparable steering features." },
        { t: 'h', text: 'Anycast: the other half' },
        { t: 'p', text: "DNS steering picks *which address* a user gets. **Anycast** makes one address reachable from many places: many data centres announce the same IP prefix via BGP and the internet's routing sends each client to the topologically closest one. Root servers, public resolvers and CDNs use it, and it is why one IP like 1.1.1.1 can answer in a few milliseconds from anywhere. CDN edge networks combine both: DNS to select a point of presence, and anycast to absorb attacks and failures ([[cdn]])." },
        { t: 'diagram', caption: 'Global traffic steering with GeoDNS and health-checked failover. The authoritative DNS service answers differently per asker; the load balancers behind each answer do the per-request balancing.', dir: 'LR',
          nodes: [
            { id: 'u1', label: 'User in Europe', kind: 'user' },
            { id: 'u2', label: 'User in US', kind: 'user' },
            { id: 'dns', label: 'Authoritative DNS', kind: 'dns', sub: 'geo + health checks' },
            { id: 'eu', label: 'eu-west LB', kind: 'lb', sub: '198.51.100.7' },
            { id: 'us', label: 'us-east LB', kind: 'lb', sub: '203.0.113.7' },
            { id: 'hc', label: 'Health checks', kind: 'cron' }
          ],
          edges: [
            { from: 'u1', to: 'dns', label: 'lookup' }, { from: 'u2', to: 'dns', label: 'lookup' },
            { from: 'u1', to: 'eu', label: 'answer: eu IP' }, { from: 'u2', to: 'us', label: 'answer: us IP' },
            { from: 'hc', to: 'eu', label: 'probe', dashed: true }, { from: 'hc', to: 'us', label: 'probe', dashed: true },
            { from: 'hc', to: 'dns', label: 'mark unhealthy', dashed: true }
          ] },
        { t: 'callout', kind: 'warn', title: 'DNS failover is a slow, coarse tool', text: "Failover time is roughly: health-check detection (e.g. three failed probes at 10 s intervals) + TTL (say 60 s) + clients and resolvers that hold the old IP longer than they should. Expect one to several minutes, not seconds. For fast failover inside a region use a load balancer with health checks or anycast; use DNS for regional or whole-site failover where minutes are acceptable." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs, security and failure modes',
      blocks: [
        { t: 'table', head: ['Design choice', 'Gain', 'Cost'], rows: [
          ['Short TTL (30-60 s)', 'Fast failover and migration', 'More queries (cost, latency at the resolver), more exposure to authoritative outages (nobody caches through them), more load on your provider'],
          ['Long TTL (hours)', 'Fewer queries; survives short authoritative outages in cache', 'Slow change; an incident fix may take hours to reach everyone'],
          ['Single DNS provider', 'Simple operations', 'Provider outage makes your entire domain unreachable; see the Dyn incident below'],
          ['Multiple DNS providers', 'Resilience to one provider failing', 'Keeping zones in sync, features differ (alias, geo), harder DNSSEC'],
          ['DNS for load balancing', 'No extra component, global reach', 'Coarse, TTL-delayed, uneven; clients ignore health'],
          ['Split-horizon DNS', 'Internal names resolve to private IPs, external to public', 'Two sources of truth to maintain and debug']
        ] },
        { t: 'h', text: 'Security issues' },
        { t: 'list', ordered: false, items: [
          "**Cache poisoning**: an attacker tricks a resolver into caching a forged answer. Defences: randomised source ports and query IDs, and **DNSSEC**, where zones sign their records and resolvers validate a chain of trust from the root. DNSSEC authenticates answers; it does not encrypt queries.",
          "**Privacy**: classic DNS is plaintext. DNS over HTTPS and TLS encrypt the stub-to-resolver hop, but the resolver still sees everything.",
          "**Amplification DDoS**: spoofed UDP queries for large answers make open resolvers flood a victim. Operators rate-limit and avoid open recursion.",
          "**Dangling records and subdomain takeover**: a CNAME that still points to a deleted cloud resource lets someone else claim that resource and serve content on your subdomain. Clean up DNS when you delete infrastructure."
        ] },
        { t: 'h', text: 'DNS is a dependency of everything' },
        { t: 'p', text: "In October 2016 an attack on the managed DNS provider Dyn made many popular sites unreachable for hours even though their servers were healthy: users simply could not resolve their names. In October 2021 Facebook's outage was triggered by a configuration change that withdrew the network routes to its DNS servers; the servers were fine, but nobody could reach them, so the names stopped resolving and so did the apps, including internal tools needed to fix it. Two lessons: DNS availability bounds your availability, and your recovery tooling should not depend on the thing that is down ([[failure-modes-spof]])." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**CDNs** hand customers a CNAME (`www.example.com` to `example.com.cdn-provider.net`). The CDN's authoritative DNS then returns an edge server near the resolver, often with a short TTL of 20-60 seconds so it can shift load quickly ([[cdn]]).",
          "**AWS**: Route 53 routes with latency, weighted, geolocation and failover records plus health checks. ELBs publish DNS names resolving to several IPs that change as the load balancer scales, which is why you must always use the DNS name and never pin an ELB's IP.",
          "**Kubernetes** gives each Service a DNS name resolved by CoreDNS inside the cluster. A normal Service returns one stable virtual IP; a *headless* Service returns the pod IPs directly, which clients can use for client-side balancing ([[service-discovery]]).",
          "**Service discovery systems** such as Consul expose DNS interfaces (A and SRV) for services and use very short TTLs.",
          "**Email** depends on MX, SPF (TXT), DKIM (TXT) and DMARC (TXT) records; many production incidents are \"someone changed DNS and mail stopped\".",
          "**Certificate issuance** uses DNS: ACME DNS-01 challenges prove domain control by publishing a TXT record, and CAA records limit which authority may issue ([[https-tls]])."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: how does DNS resolution work?', text: "\"The client's stub resolver asks a recursive resolver, which checks its cache. On a miss it asks a root server, which refers it to the TLD servers for .com, which refer it to the domain's authoritative name servers, which return the A record with a TTL. Each answer is cached at the resolver, OS and browser for up to its TTL, so most lookups are served from cache. Because of that caching, DNS changes are not pushed but expire over time, which is why we lower TTLs before migrations.\"" },
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: how would you use DNS for global load balancing and failover?', text: "\"I would use a managed DNS with latency or geo routing and health checks: users get the IP of the nearest healthy region, and each region has its own load balancer for per-request balancing. Failover is health-check detection plus TTL, so I would use a 30 to 60 second TTL on those records and accept that it takes minutes. DNS decides the region; a load balancer decides the server; and I would keep an anycast or CDN layer in front if I need fast failover.\"" },
        { t: 'h', text: 'Where DNS shows up in system design questions' },
        { t: 'list', ordered: false, items: [
          "**Multi-region designs** and disaster recovery: GeoDNS plus health-checked failover ([[multi-region-architecture]], [[disaster-recovery]]).",
          "**CDN and video platforms**: DNS-based edge selection.",
          "**URL shortener, Pastebin, anything with a custom domain**: CNAME onboarding, apex limitations, certificate issuance via DNS challenge.",
          "**Service discovery**: when DNS is enough and when you need a registry with health checks and fast updates.",
          "**Why not use DNS round-robin as the only load balancer?** No health awareness, clients cache and pin addresses, uneven distribution, and TTL-delayed changes."
        ] },
        { t: 'callout', kind: 'sde2', title: 'SDE-2 signal', text: "Mention that DNS balancing works per resolver, not per user, so one big ISP resolver can send a whole city to one IP; that failover time is detection plus TTL plus misbehaving clients; and that long-lived processes may never re-resolve. Then propose the fix: a load balancer or anycast front for fast failure handling, with DNS as the coarse regional layer." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Raising or lowering TTL at the moment of the change.** Caches that already hold the old record keep it for the old TTL. Lower it a full old-TTL beforehand.",
          "**CNAME at the apex**, or a CNAME alongside MX/TXT records at the same name. Use ALIAS/flattening or A records.",
          "**Pinning IPs of managed endpoints** (load balancers, CDNs, SaaS APIs) in firewall rules or config. Their addresses rotate; use names or published ranges.",
          "**Not re-resolving in long-lived clients.** A pooled connection or a process-lifetime cache keeps hitting a decommissioned IP. Limit connection lifetime or honour TTL.",
          "**Relying on DNS for fast failover** or for request-level balancing.",
          "**Forgetting negative caching.** Testing a hostname before creating its record and then wondering why it \"still does not exist\".",
          "**Single DNS provider, single registrar account.** Both are availability and security single points of failure; enable registry lock and MFA on the registrar.",
          "**Dangling CNAMEs** after tearing down infrastructure: a subdomain takeover waiting to happen.",
          "**Debugging against the wrong resolver.** Use `dig @8.8.8.8` and `dig @ns1.provider.net` to compare what a public resolver sees against the authoritative truth; `dig +trace` to walk the hierarchy; `dig +norecurse` to inspect a resolver's cache."
        ] }
      ]
    }
  ],
  takeaways: [
    "DNS is a hierarchical, delegated, cached database: root, then TLD, then authoritative servers, reached by a recursive resolver on behalf of the stub resolver.",
    "Every answer carries a TTL and is cached at several layers (app, browser, OS, resolver); most lookups never leave the cache, and negative answers are cached too.",
    "'Propagation' is really expiry of cached copies, bounded by the old TTL (and about two days for name-server delegations). Lower the TTL a full old-TTL before a migration.",
    "A, AAAA, CNAME, NS, MX, TXT, SRV, PTR, SOA and CAA cover almost every interview; a CNAME cannot live at the zone apex, so use ALIAS/flattening.",
    "DNS can steer traffic (weighted, latency, geo, health-checked failover) but at the granularity of resolvers and with TTL-sized delay, so use it for regional steering and put load balancers or anycast in front for fast, per-request balancing.",
    "GeoDNS sees the resolver's address, not the user's, unless EDNS Client Subnet is used; failover time is detection plus TTL plus clients that ignore TTL.",
    "Treat DNS as a critical dependency: use multiple providers for critical domains, protect the registrar, avoid dangling records, and keep recovery tooling independent of it.",
    "Queries are small UDP datagrams on port 53 (TCP for large answers); DNSSEC signs answers, while DoH/DoT encrypt the stub-to-resolver hop."
  ],
  interviewQuestions: [
    { q: 'Describe the full DNS resolution path for www.example.com with cold caches.', level: 'SDE-2', hint: 'Stub, recursive, root, TLD, authoritative; referrals vs answers; TTLs.',
      answer: ["Stub resolver checks browser/OS cache then asks the recursive resolver (recursive query).", "Resolver asks a root server, gets a referral to the .com servers, asks them and gets a referral (with glue) to example.com's authoritative servers, and asks those for the A record (iterative queries).", "The authoritative server returns the answer with a TTL; the resolver caches referrals and the answer and returns it to the client.", "Mention UDP/53 with TCP fallback, anycast roots, and negative caching."] },
    { q: 'You are migrating a service to a new IP. How do you do it with minimal user impact, and why does it not switch instantly?', level: 'SDE-2', hint: 'Caches hold copies until TTL expiry.',
      answer: ["DNS changes are not pushed; resolvers keep the old record until its TTL expires, and some clients cache longer.", "Lower the TTL at least one old-TTL before the move, change the record, keep the old endpoint serving (or proxying to the new) until traffic drains, then raise the TTL.", "Verify with dig against authoritative and public resolvers; watch traffic on the old IP.", "Long-lived clients with pooled connections may need a restart or connection age limit."] },
    { q: 'Can you use DNS as your load balancer? What are the limits?', level: 'SDE-2', hint: 'Per-resolver, TTL-delayed, no health knowledge by default.',
      answer: ["DNS can return multiple IPs or weighted/geo-selected IPs; it is the cheapest global distribution layer.", "Limits: resolvers cache so one resolver pins many users to one IP; no per-request balancing; clients choose among IPs; failover is health check delay plus TTL plus misbehaving caches.", "Use DNS for region selection and put L4/L7 load balancers behind each answer; consider anycast for fast failover.", "Add health-checked records and short TTLs for the records that need to move."] },
    { q: 'Why can\'t you put a CNAME on example.com, and what do people do instead?', level: 'SDE-2', hint: 'A CNAME excludes other records at that name.',
      answer: ["The apex must hold SOA and NS (and usually MX/TXT) records; a CNAME means the name is only an alias, so the two cannot coexist.", "Providers offer ALIAS/ANAME/CNAME flattening, or Route 53 alias records, which resolve the target server-side and answer with A/AAAA.", "Alternative: redirect the apex to www with an HTTP redirect, or use A records pointing at stable anycast IPs."] },
    { q: 'How does GeoDNS decide where to send a user, and where can it go wrong?', level: 'SDE-2', hint: 'Who does the authoritative server actually see?',
      answer: ["It maps the source IP of the query to a region using a geolocation database and returns that region's endpoint.", "The source IP is the recursive resolver's, not the user's; users on distant public resolvers get misrouted unless the resolver forwards EDNS Client Subnet.", "Geolocation databases are imperfect, and caches hold answers for the TTL, so it is approximate steering rather than precise control.", "Latency-based policies use measured latency between regions and resolver networks instead of geography."] }
  ],
  quiz: [
    { q: 'You change the A record for api.example.com from the old IP to a new one at 10:00. The record had a TTL of 3600 seconds. At 10:30 some users still reach the old IP and others the new one. What explains this?', options: ['DNS servers push updates in random order', 'Resolvers that cached the old record before 10:00 keep serving it until their own TTL expires, and each started its countdown at a different time', 'The authoritative server has not applied the change yet', 'Browsers ignore DNS and use a CDN instead'], answer: 1, explain: "Nothing is pushed. Each cache expires independently up to an hour after it fetched the record. The authoritative server serves the new value immediately." },
    { q: 'Your DNS failover is configured with health checks and a 300 s TTL. The primary region dies. About how long can some users keep hitting the dead region?', options: ['Under 1 second because DNS is distributed', 'Exactly 300 s for all users', 'Until the next deployment', 'Roughly health-check detection time plus up to the TTL, and longer for clients that ignore TTL'], answer: 3, explain: "Failover needs the provider to mark the record unhealthy (several failed probes) and then caches to expire (up to 300 s), and some clients and resolvers hold answers even longer. That is why DNS failover is minutes-scale." },
    { q: 'A user in Germany uses a public DNS resolver whose anycast node that day is in the US. Your GeoDNS gives region-based answers. Which region does that user most likely get, absent EDNS Client Subnet?', options: ['The region nearest Germany, because DNS sees the user IP', 'A random region', 'The US region, because the authoritative server sees the resolver\'s IP', 'The region with the lowest load'], answer: 2, explain: "Authoritative servers only see the resolver's address. EDNS Client Subnet passes a truncated client prefix and corrects this, but not every resolver sends it." },
    { q: 'You want example.com (the apex) to point to a load balancer with a changing set of IPs, and you also need MX records on example.com. What should you use?', options: ['An ALIAS/ANAME/alias record or CNAME flattening provided by your DNS host', 'A CNAME at the apex to the load balancer\'s name', 'A TXT record containing the load balancer name', 'Hard-code the load balancer IPs permanently'], answer: 0, explain: "CNAME cannot coexist with MX/SOA/NS at the same name. ALIAS-style records resolve server-side and return A/AAAA so the apex stays valid. Hard-coded IPs break when the load balancer scales." },
    { q: 'A long-running service resolves db.internal.example.com once at startup. After a failover, the DNS record points to the new primary but the service keeps failing. Why?', options: ['DNS TTLs are always ignored by services', 'The service cached the old IP for its lifetime and never re-resolved', 'The new primary is not in the NS records', 'UDP port 53 was blocked'], answer: 1, explain: "Process-lifetime or long-lived pooled connections do not follow DNS changes. Fix by re-resolving per connection, limiting connection lifetime, or using a proxy or discovery layer that handles failover." },
    { q: 'You create the record for new.example.com but a teammate who queried it five minutes earlier still gets NXDOMAIN. What is happening?', options: ['The zone file has a syntax error', 'DNSSEC validation failed', 'The resolver is negatively caching the NXDOMAIN for the SOA-defined period', 'The registrar has not renewed the domain'], answer: 2, explain: "Negative answers are cached too, using the SOA minimum/negative TTL. The record exists at the authoritative server; the resolver will re-ask when the negative entry expires." }
  ],
  flashcards: [
    { front: 'Recursive vs iterative DNS query', back: 'Recursive: the client asks a resolver to return the final answer. Iterative: the resolver asks each server in turn and follows referrals (root, TLD, authoritative).' },
    { front: 'What is a referral and glue?', back: 'A referral says "ask these name servers" instead of answering. Glue records supply those name servers\' IPs in the parent zone so the lookup is not circular.' },
    { front: 'Why is DNS propagation slow?', back: 'Nothing propagates; cached copies expire independently after their TTL. Name server changes also depend on parent-zone delegation TTLs (about 2 days for .com).' },
    { front: 'CNAME at the zone apex', back: 'Not allowed because the apex needs SOA/NS (and MX/TXT) and a CNAME excludes other records. Use ALIAS/ANAME/flattening or Route 53 alias.' },
    { front: 'Safe DNS migration steps', back: 'Lower TTL one old-TTL ahead, switch the record, keep old endpoint serving until drained, then restore a longer TTL.' },
    { front: 'Why does GeoDNS misroute some users?', back: 'The authoritative server sees the resolver\'s IP, not the user\'s. EDNS Client Subnet partially fixes this.' },
    { front: 'Negative caching', back: 'NXDOMAIN and NODATA answers are cached for a duration taken from the SOA record, so a newly created record can stay invisible for a while.' },
    { front: 'DNS transport', back: 'UDP port 53 for most queries (tiny, no handshake), TCP when the answer is truncated or for zone transfers; DoT (853) and DoH encrypt the stub-to-resolver leg.' },
    { front: 'Anycast', back: 'The same IP is announced from many locations and routing delivers each client to the nearest. Used by root servers, public resolvers and CDNs for latency and DDoS absorption.' },
    { front: 'What does DNSSEC provide?', back: 'Authenticity and integrity of DNS answers via signed records and a chain of trust to the root. It does not encrypt or hide queries.' },
    { front: 'DNS failover time', back: 'Health-check detection + TTL + clients that ignore TTL, typically minutes. Use load balancers or anycast for faster failover.' }
  ],
  resources: [
    { title: 'How DNS Works (comic)', url: 'https://howdns.works', type: 'article', author: 'DNSimple', why: 'A friendly illustrated walk through the resolver hierarchy; ideal first read.', free: true },
    { title: 'RFC 1035: Domain Names, Implementation and Specification', url: 'https://www.rfc-editor.org/rfc/rfc1035', type: 'docs', author: 'P. Mockapetris, IETF', why: 'The original message format and resolution algorithm; skim sections 2-4 and 7.', free: true },
    { title: 'RFC 2308: Negative Caching of DNS Queries', url: 'https://www.rfc-editor.org/rfc/rfc2308', type: 'docs', author: 'IETF', why: 'Explains how NXDOMAIN/NODATA answers are cached and what the SOA field means.', free: true },
    { title: 'High Performance Browser Networking: DNS and connection setup', url: 'https://hpbn.co/primer-on-web-performance/', type: 'book', author: 'Ilya Grigorik', why: 'Puts DNS lookup in the context of the web performance latency budget.', free: true }
  ],
  viz: ['dns-resolution']
});
